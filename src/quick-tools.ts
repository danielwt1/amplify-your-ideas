/** A viewport-local palette, sharing the canonical commands rather than reimplementing editing. */
type Command = { source: string; label?: string; key?: string };
const groups: Command[][] = [
  [{source: '#sculpt-hands',key:'M'}, {source: '#sculpt-add', label: 'Añadir arcilla', key: '1'}, {source: '#sculpt-carve', key: '2'},
   {source: '#sculpt-smooth', key: '3'}, {source: '#sculpt-pull', key: '4'},
   {source: '#sculpt-pinch', key: '5'}, {source: '#sculpt-flatten', key: '6'}, {source: '#sculpt-drill', key: '7'}],
  [{source: '#sculpt-select', key: 'V'}, {source: '#sculpt-multi'}, {source: '#sculpt-select-all'}, {source: '#remove-piece', key:'Delete'}, {source: '#group-pieces'}, {source: '#ungroup-pieces'}],
  [{source: '[data-tool="translate"]', key: 'G'}, {source: '[data-tool="rotate"]', key: 'R'},
   {source: '[data-tool="scale"]', key: 'S'}, {source: '#navigate', label: 'Navegar', key: 'N'},
   {source: '#frame', key: 'F'}],
  [{source: '#copy-piece'}, {source: '#paste-piece'}, {source: '#duplicate-piece'}, {source: '#sculpt-undo'}, {source: '#sculpt-redo'}],
];
export function mountQuickTools(host: HTMLElement, trigger: HTMLButtonElement, menu: HTMLElement,
    options: { active: () => boolean; selectAt: (x: number, y: number) => void; focus: () => void; touchContext?:()=>boolean; cancelGesture?:()=>void; frameSelection?:()=>void }) {
  let touch: {id:number;x:number;y:number;timer:ReturnType<typeof setTimeout>;long:boolean}|undefined;
  let lastTap:{x:number;y:number;time:number}|undefined;
  const touchIds=new Set<number>();
  function clearTouch(){if(touch)clearTimeout(touch.timer);touch=undefined;}
  let right: {x: number; y: number; moved: boolean} | undefined;
  let last: {x: number; y: number} | undefined;
  const find = (command: Command) => document.querySelector<HTMLButtonElement>(command.source)!;
  const scope = () => !document.getElementById('sculpt')!.hidden && options.active();
  function close(focus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (focus) options.focus();
  }
  function invoke(command: Command) {
    const btn = find(command);
    if (!scope() || btn.disabled || btn.closest('[hidden]')) return false;
    close(); btn.click(); options.focus(); return true;
  }
  function open(x: number, y: number, pick = false) {
    if (!scope()) return;
    if (pick) options.selectAt(x, y);
    menu.replaceChildren();
    for (const group of groups) {
      if (menu.childElementCount) {
        const divider = document.createElement('div');
        divider.className = 'quick-divider'; menu.append(divider);
      }
      for (const command of group) {
        const source = find(command);
        if (source.closest('[hidden]')) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.command = command.source;
        btn.disabled = source.disabled;
        const svg = source.querySelector('svg');
        if (svg) btn.append(svg.cloneNode(true));
        btn.append(command.label ?? source.textContent!.trim());
        if (command.key) {
          const key = document.createElement('kbd'); key.textContent = command.key; btn.append(key);
        }
        if (source.hasAttribute('aria-pressed')) btn.setAttribute('aria-pressed', source.getAttribute('aria-pressed')!);
        btn.onclick = () => invoke(command);
        menu.append(btn);
      }
    }
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll: true});
  }
  function openAtTrigger() {
    const rect = trigger.getBoundingClientRect();
    open(rect.right - 326, rect.bottom + 5);
  }
  trigger.onclick = () => menu.hidden ? openAtTrigger() : close(true);
  host.addEventListener('contextmenu', event => event.preventDefault());
  host.addEventListener('pointerdown', event => {
    if(event.pointerType==='touch'){
      touchIds.add(event.pointerId);
      if(touchIds.size!==1||!options.touchContext?.()){clearTouch();lastTap=undefined;return;}
      const {clientX:x,clientY:y,pointerId:id}=event;
      const timer=setTimeout(()=>{
        if(!touch||touch.id!==id||touchIds.size!==1||!scope()||!options.touchContext?.())return;
        touch.long=true;lastTap=undefined;options.cancelGesture?.();open(x,y,true);
      },520);
      touch={id,x,y,timer,long:false};
      return;
    }
    if (event.button === 2) right = {x: event.clientX, y: event.clientY, moved: false};
  }, true);
  host.addEventListener('pointermove', event => {
    if(touch?.id===event.pointerId&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>9){clearTouch();lastTap=undefined;}
    last = {x: event.clientX, y: event.clientY};
    if (right && Math.hypot(right.x - event.clientX, right.y - event.clientY) > 6) right.moved = true;
  });
  host.addEventListener('pointerup', event => {
    if(event.pointerType==='touch'){
      const candidate=touch;touchIds.delete(event.pointerId);
      if(candidate?.id!==event.pointerId)return;
      clearTouch();
      if(candidate.long||!options.touchContext?.())return;
      const now=performance.now();
      if(lastTap&&now-lastTap.time<320&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<24){
        lastTap=undefined;options.frameSelection?.();
      }else lastTap={x:event.clientX,y:event.clientY,time:now};
      return;
    }
    if (event.button !== 2) return;
    const start = right; right = undefined;
    if (start && !start.moved && Math.hypot(start.x - event.clientX, start.y - event.clientY) <= 6) {
      open(event.clientX, event.clientY, true);
    }
  });
  host.addEventListener('pointercancel', event => {right=undefined;touchIds.delete(event.pointerId);clearTouch();lastTap=undefined;});
  window.addEventListener('pointerup',event=>{if(event.pointerType==='touch'&&!host.contains(event.target as Node)){touchIds.delete(event.pointerId);clearTouch();lastTap=undefined;}});
  window.addEventListener('pointercancel',event=>{touchIds.delete(event.pointerId);clearTouch();lastTap=undefined;});
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target as Node) && !trigger.contains(event.target as Node)) {
      // First click outside dismisses, without applying a brush behind the palette.
      if (host.contains(event.target as Node) && event.button === 0) {
        event.preventDefault(); event.stopPropagation(); close(true);
      } else close();
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (!scope() || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.matches('input,textarea,select') || target.isContentEditable ||
        (target !== document.body && !target.closest('#sculpt')))) return;
    if (event.key === 'Escape' && !menu.hidden) { event.preventDefault(); event.stopImmediatePropagation(); close(true); return; }
    if (!menu.hidden && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
        (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus(); event.preventDefault(); return;
    }
    if (event.key.toLowerCase() === 'q') {
      if (!menu.hidden) close(true);
      else if (last && host.matches(':hover')) open(last.x, last.y, true);
      else openAtTrigger();
      event.preventDefault(); return;
    }
    const command = groups.flat().find(command => command.key?.toLowerCase() === event.key.toLowerCase());
    if (command && invoke(command)) event.preventDefault();
  });
  window.addEventListener('resize', () => {
    if (menu.hidden) return;
    menu.style.left = `${Math.max(8, Math.min(menu.offsetLeft, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(menu.offsetTop, innerHeight - menu.offsetHeight - 8))}px`;
  });
  return {close, update: () => { trigger.hidden = !scope(); if (!scope()) {close();clearTouch();lastTap=undefined;} }};
}
