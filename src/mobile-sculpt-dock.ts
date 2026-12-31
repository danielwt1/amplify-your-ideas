import { sculptViewportHeight } from './sculpt-viewport-layout.ts';

/** Contextual HUD; all actions and brush settings use the canonical workshop controls.
 * Compact is the mobile default and is opt-in on desktop. */
export function mountMobileSculptDock(root: HTMLElement, dock: HTMLElement) {
  const media=window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)');
  const tabs=[...dock.querySelectorAll<HTMLButtonElement>('[data-mobile-panel]')];
  const mirrors=[...root.querySelectorAll<HTMLButtonElement>('[data-mobile-command]')];
  const stage=root.querySelector<HTMLElement>('.sculpt-stage')!;
  const piece=root.querySelector<HTMLSelectElement>('#mobile-piece')!;
  const sourcePiece=document.querySelector<HTMLSelectElement>('#piece')!;
  const lift=root.querySelector<HTMLElement>('#mobile-lift')!;
  const hud=root.querySelector<HTMLElement>('#sculpt-hud')!;
  const status=root.querySelector<HTMLElement>('#mobile-active-tool')!;
  const brushToggle=root.querySelector<HTMLButtonElement>('#mobile-brush-toggle')!;
  const brushSettings=root.querySelector<HTMLElement>('#mobile-brush-settings')!;
  const handMode=root.querySelector<HTMLSelectElement>('#mobile-hand-mode')!;
  const sourceHandMode=root.querySelector<HTMLSelectElement>('#sculpt-hand-mode')!;
  const objectQuick=dock.querySelector<HTMLElement>('#mobile-object-quick')!;
  const clayQuick=dock.querySelector<HTMLElement>('#mobile-clay-quick')!;
  const brushInputs=[...brushSettings.querySelectorAll<HTMLInputElement>('[data-brush-source]')].map(field=>{
    const source=root.querySelector<HTMLInputElement>('#'+field.dataset.brushSource)!;
    field.min=source.min;field.max=source.max;field.step=source.step;
    field.oninput=()=>{source.value=field.value;source.dispatchEvent(new Event('input',{bubbles:true}));};
    return {field,source};
  });
  handMode.replaceChildren(...[...sourceHandMode.options].map(o=>new Option(o.text,o.value)));
  handMode.onchange=()=>{sourceHandMode.value=handMode.value;sourceHandMode.dispatchEvent(new Event('input',{bubbles:true}));};
  piece.onchange=()=>{sourcePiece.value=piece.value;sourcePiece.dispatchEvent(new Event('change',{bubbles:true}));};
  for(const btn of lift.querySelectorAll<HTMLButtonElement>('[data-mobile-lift]')){
    btn.onclick=()=>{
      const field=document.querySelector<HTMLInputElement>('#pose-y')!;
      if(lift.hidden||!Number.isFinite(field.valueAsNumber))return;
      field.value=String(Math.max(Number(field.min),Math.min(Number(field.max),field.valueAsNumber+Number(btn.dataset.mobileLift)*.25)));
      field.dispatchEvent(new Event('change',{bubbles:true}));
    };
  }
  let enabled=false, panel='', preference: boolean | undefined = new URLSearchParams(location.search).get('sculptControls')==='full'?false:undefined;
  let quickCategory='objects', frame=0;
  const restore=root.querySelector<HTMLButtonElement>('#mobile-compact-tools')!;
  const compact=()=> preference ?? media.matches;
  function setBrushOpen(value:boolean){
    brushSettings.hidden=!value;
    brushToggle.setAttribute('aria-expanded',String(value));
  }
  function measure(){
    frame=0;
    if(dock.hidden||!stage.getClientRects().length)return;
    const height=dock.getBoundingClientRect().height;
    const top=stage.getBoundingClientRect().top+window.scrollY;
    const viewport=window.visualViewport?.height ?? window.innerHeight;
    const cssHeight=sculptViewportHeight(viewport,top,height);
    root.style.setProperty('--sculpt-dock-height',height+'px');
    root.style.setProperty('--sculpt-viewport-height',cssHeight+'px');
  }
  function scheduleMeasure(){if(!frame)frame=requestAnimationFrame(measure);}
  const observer=new ResizeObserver(scheduleMeasure);
  observer.observe(dock);
  const header=document.querySelector('.masthead');if(header)observer.observe(header);
  window.addEventListener('resize',scheduleMeasure);
  window.visualViewport?.addEventListener('resize',scheduleMeasure);
  function open(next:string) {
    panel=next;
    root.dataset.mobilePanel=panel;
    for(const tab of tabs)tab.setAttribute('aria-expanded',String(tab.dataset.mobilePanel===panel));
    if(panel){setBrushOpen(false);}
    if(panel==='clay') (document.getElementById('sculpt-precision') as HTMLDetailsElement).open=true;
    if(panel==='objects'){const objects=document.getElementById('sculpt-object-panel') as HTMLDetailsElement;objects.open=true;objects.dispatchEvent(new Event('sculpt-panel-open'));}
  }
  function update(active:boolean, label:string){
    enabled=active;
    const immersive=enabled&&compact();
    restore.hidden=!(enabled&&!compact());
    dock.hidden=hud.hidden=!immersive;
    root.dataset.mobileWorkspace=String(immersive);
    if(!immersive){if(panel)open('');setBrushOpen(false);}
    if(status.textContent!==label)status.textContent=label;
    const activeBrush=root.querySelector<HTMLButtonElement>('[data-clay-tool][aria-pressed=true]');
    const navigating=root.querySelector('#navigate')?.getAttribute('aria-pressed')==='true';
    const activeObject=!navigating&&root.querySelector('[data-tool][aria-pressed=true],#sculpt-select[aria-pressed=true],#sculpt-multi[aria-pressed=true]');
    if(panel==='clay'||panel==='objects')quickCategory=panel;
    else if(activeBrush)quickCategory='clay';
    else if(activeObject)quickCategory='objects';
    objectQuick.hidden=quickCategory!=='objects';
    clayQuick.hidden=quickCategory!=='clay';
    for(const tab of tabs)tab.toggleAttribute('data-current',tab.dataset.mobilePanel===quickCategory);
    brushToggle.hidden=!immersive||!activeBrush;
    if(brushToggle.hidden)setBrushOpen(false);
    const kind=activeBrush?.dataset.clayTool==='hands'?'hands':'precision';
    for(const label of brushSettings.querySelectorAll<HTMLElement>('[data-brush-kind]'))label.hidden=label.dataset.brushKind!==kind;
    for(const {field,source} of brushInputs)if(field.value!==source.value)field.value=source.value;
    handMode.value=sourceHandMode.value;
    if(immersive){
      const options=[...sourcePiece.options];
      if(piece.options.length!==options.length||options.some((o,i)=>piece.options[i]?.value!==o.value||piece.options[i]?.text!==o.text)){
        piece.replaceChildren(...options.map(o=>new Option(o.text,o.value)));
      }
      piece.value=sourcePiece.value;piece.disabled=sourcePiece.disabled;
      lift.hidden=root.querySelector('[data-tool="translate"]')?.getAttribute('aria-pressed')!=='true'||!piece.value;
      scheduleMeasure();
    }
    for(const btn of mirrors){
      const source=root.querySelector<HTMLButtonElement>(btn.dataset.mobileCommand!);
      btn.disabled=!source||source.disabled;
      const pressed=source?.getAttribute('aria-pressed');
      if(pressed!=null)btn.setAttribute('aria-pressed',source?.matches('[data-tool]')&&navigating?'false':pressed);
    }
  }
  const refresh=()=>update(enabled,status.textContent??'');
  dock.querySelector<HTMLButtonElement>('#mobile-full-tools')!.onclick=()=>{preference=false;open('');refresh();};
  restore.onclick=()=>{preference=true;refresh();};
  brushToggle.onclick=()=>{open('');setBrushOpen(Boolean(brushSettings.hidden));};
  for(const tab of tabs)tab.onclick=()=>{
    const target=tab.dataset.mobilePanel!;
    if(panel===target){open('');return;}
    if(target==='objects'&&!root.querySelector('[data-tool][aria-pressed=true],#sculpt-select[aria-pressed=true],#sculpt-multi[aria-pressed=true]')){
      const select=root.querySelector<HTMLButtonElement>('#sculpt-select');
      if(select&&!select.disabled)select.click();
    }
    if(target==='clay'||target==='objects')quickCategory=target;
    open(target);refresh();
  };
  for(const btn of mirrors)btn.onclick=()=>{
    open('');
    root.querySelector<HTMLButtonElement>(btn.dataset.mobileCommand!)?.click();
  };
  root.addEventListener('click',event=>{
    if(!enabled||!compact()||!panel||!(event.target instanceof Element))return;
    const btn=event.target.closest<HTMLButtonElement>('button');
    if(!btn||btn.disabled)return;
    if(btn.matches('[data-shape],[data-template],#free-clay,[data-tool],[data-clay-tool],#sculpt-select,#navigate,#front-view,#side-view,#top-view,#frame,#center-selection,#duplicate-piece,#remove-piece'))open('');
  });
  stage.addEventListener('pointerdown',event=>{if(event.target instanceof HTMLCanvasElement){if(panel)open('');setBrushOpen(false);}},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(panel)open('');setBrushOpen(false);}});
  media.addEventListener('change',refresh);
  return {update,close:()=>{open('');setBrushOpen(false);}};
}
