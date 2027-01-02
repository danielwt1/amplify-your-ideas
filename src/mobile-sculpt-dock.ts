import { sculptViewportHeight } from './sculpt-viewport-layout.ts';

/** One canonical tool rail in both modes. Immersive changes the canvas budget,
 * never the set of visible tools. No mirrored commands or hidden categories. */
export function mountMobileSculptDock(root: HTMLElement) {
  const media = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)');
  const stage = root.querySelector<HTMLElement>('.sculpt-stage')!;
  const rail = root.querySelector<HTMLElement>('#sculpt-tool-rail')!;
  const enter = root.querySelector<HTMLButtonElement>('#mobile-compact-tools')!;
  const exit = root.querySelector<HTMLButtonElement>('#mobile-full-tools')!;
  const piece = root.querySelector<HTMLSelectElement>('#mobile-piece')!;
  const sourcePiece = root.querySelector<HTMLSelectElement>('#piece')!;
  const lift = root.querySelector<HTMLElement>('#mobile-lift')!;
  let enabled = false, frame = 0;
  let preference: boolean|undefined = new URLSearchParams(location.search).get('sculptControls')==='full' ? false : undefined;
  piece.onchange = () => { sourcePiece.value=piece.value; sourcePiece.dispatchEvent(new Event('change',{bubbles:true})); };
  for (const btn of lift.querySelectorAll<HTMLButtonElement>('[data-mobile-lift]')) {
    btn.onclick=()=>{
      const field=root.querySelector<HTMLInputElement>('#pose-y')!;
      if(lift.hidden||!Number.isFinite(field.valueAsNumber))return;
      field.value=String(Math.max(Number(field.min),Math.min(Number(field.max),field.valueAsNumber+Number(btn.dataset.mobileLift)*.25)));
      field.dispatchEvent(new Event('change',{bubbles:true}));
    };
  }
  function measure(){
    frame=0;
    if(!enabled||root.dataset.mobileWorkspace!=='true'||!stage.getClientRects().length)return;
    const viewport=window.visualViewport?.height ?? window.innerHeight;
    const top=stage.getBoundingClientRect().top+window.scrollY;
    const dockHeight=media.matches?rail.getBoundingClientRect().height:0;
    root.style.setProperty('--sculpt-viewport-height',sculptViewportHeight(viewport,top,dockHeight)+'px');
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(measure);}
  const observer=new ResizeObserver(schedule);
  observer.observe(rail);
  const header=document.querySelector('.masthead'); if(header)observer.observe(header);
  window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);
  function update(active:boolean,_label:string){
    enabled=active;
    const immersive=enabled&&(preference??media.matches);
    root.dataset.mobileWorkspace=String(immersive);
    enter.hidden=!enabled||immersive;exit.hidden=!immersive;
    const options=[...sourcePiece.options];
    if(piece.options.length!==options.length||options.some((o,i)=>piece.options[i]?.value!==o.value||piece.options[i]?.text!==o.text))
      piece.replaceChildren(...options.map(o=>new Option(o.text,o.value)));
    piece.value=sourcePiece.value;piece.disabled=sourcePiece.disabled;
    lift.hidden=root.querySelector('[data-tool="translate"]')?.getAttribute('aria-pressed')!=='true'||!piece.value;
    schedule();
  }
  const refresh=()=>update(enabled,'');
  enter.onclick=()=>{preference=true;refresh();};
  exit.onclick=()=>{preference=false;refresh();};
  media.addEventListener('change',refresh);
  return {update,close:()=>{}};
}
