/** A touch-first presentation of the same workshop commands and history.
 * On desktop the original controls remain unchanged. */
export function mountMobileSculptDock(root: HTMLElement, dock: HTMLElement) {
  const media=window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)');
  const tabs=[...dock.querySelectorAll<HTMLButtonElement>('[data-mobile-panel]')];
  const mirrors=[...dock.querySelectorAll<HTMLButtonElement>('[data-mobile-command]')];
  const piece=root.querySelector<HTMLSelectElement>('#mobile-piece')!;
  const sourcePiece=document.querySelector<HTMLSelectElement>('#piece')!;
  const lift=root.querySelector<HTMLElement>('#mobile-lift')!;
  piece.onchange=()=>{sourcePiece.value=piece.value;sourcePiece.dispatchEvent(new Event('change',{bubbles:true}));};
  for(const btn of lift.querySelectorAll<HTMLButtonElement>('[data-mobile-lift]')){
    btn.onclick=()=>{
      const field=document.querySelector<HTMLInputElement>('#pose-y')!;
      if(lift.hidden||!Number.isFinite(field.valueAsNumber))return;
      field.value=String(Math.max(Number(field.min),Math.min(Number(field.max),field.valueAsNumber+Number(btn.dataset.mobileLift)*.25)));
      field.dispatchEvent(new Event('change',{bubbles:true}));
    };
  }
  let enabled=false, panel='',compact=new URLSearchParams(location.search).get('sculptControls')!=='full';
  const restore=root.querySelector<HTMLButtonElement>('#mobile-compact-tools')!;
  function open(next:string) {
    panel=next;
    root.dataset.mobilePanel=panel;
    for(const tab of tabs)tab.setAttribute('aria-expanded',String(tab.dataset.mobilePanel===panel));
    if(panel==='clay') (document.getElementById('sculpt-precision') as HTMLDetailsElement).open=true;
  }
  function update(active:boolean, label:string){
    enabled=active;
    const mobile=enabled&&media.matches&&compact;
    restore.hidden=!(enabled&&media.matches&&!compact);
    dock.hidden=!mobile;
    root.dataset.mobileWorkspace=String(mobile);
    if(!mobile&&panel)open('');
    dock.querySelector('#mobile-active-tool')!.textContent=label;
    if(mobile){
      const options=[...sourcePiece.options];
      if(piece.options.length!==options.length||options.some((o,i)=>piece.options[i]?.value!==o.value||piece.options[i]?.text!==o.text)){
        piece.replaceChildren(...options.map(o=>new Option(o.text,o.value)));
      }
      piece.value=sourcePiece.value;piece.disabled=sourcePiece.disabled;
      lift.hidden=document.querySelector('[data-tool="translate"]')?.getAttribute('aria-pressed')!=='true'||!piece.value;
    }
    for(const btn of mirrors){
      const source=document.querySelector<HTMLButtonElement>(btn.dataset.mobileCommand!);
      btn.disabled=!source||source.disabled;
    }
  }
  const refresh=()=>update(enabled,dock.querySelector('#mobile-active-tool')!.textContent??'');
  dock.querySelector<HTMLButtonElement>('#mobile-full-tools')!.onclick=()=>{compact=false;open('');refresh();};
  restore.onclick=()=>{compact=true;refresh();};
  for(const tab of tabs)tab.onclick=()=>{
    const target=tab.dataset.mobilePanel!;
    if(panel===target){open('');return;}
    if(target==='objects'&&!root.querySelector('[data-tool][aria-pressed=true],#sculpt-select[aria-pressed=true],#sculpt-multi[aria-pressed=true]')){
      const select=root.querySelector<HTMLButtonElement>('#sculpt-select');
      if(select&&!select.disabled)select.click();
    }
    open(target);
  };
  for(const btn of mirrors)btn.onclick=()=>document.querySelector<HTMLButtonElement>(btn.dataset.mobileCommand!)?.click();
  root.addEventListener('click',event=>{
    if(!enabled||!media.matches||!compact||!panel||!(event.target instanceof Element))return;
    const btn=event.target.closest<HTMLButtonElement>('button');
    if(!btn||btn.disabled)return;
    if(btn.matches('[data-shape],[data-template],#free-clay,[data-tool],[data-clay-tool],#sculpt-select,#navigate,#front-view,#side-view,#top-view,#frame,#center-selection,#duplicate-piece,#remove-piece'))open('');
  });
  root.querySelector('.sculpt-stage')?.addEventListener('pointerdown',()=>{if(panel)open('');},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel)open('');});
  media.addEventListener('change',()=>update(enabled,dock.querySelector('#mobile-active-tool')!.textContent??''));
  return {update,close:()=>open('')};
}
