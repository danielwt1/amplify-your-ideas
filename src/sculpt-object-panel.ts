import type {Piece} from './sculpture.ts';
import {sculptGeometryStamp,sameSculptGeometry,type SculptGeometryStamp} from './sculpt-geometry-stamp.ts';
import type {ObjectFlag,SculptObjectState} from './sculpt-object-state.ts';
const iconPaths:Record<Piece['shape'],string>={
  sphere:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM12 2c-6 5-6 15 0 20M12 2c6 5 6 15 0 20M3 12h18',
  cube:'M12 2 22 7v10l-10 5L2 17V7Zm0 10L2 7m10 5 10-5M12 12v10',
  cylinder:'M4 6c0-5 16-5 16 0s-16 5-16 0Zm0 0v12c0 5 16 5 16 0V6',
  cone:'M4 18 12 2l8 16M4 18c0-4 16-4 16 0s-16 4-16 0Z',
  torus:'M2 12c0-11 20-11 20 0s-20 11-20 0Zm6 0c0-4 8-4 8 0s-8 4-8 0Z'
};
const SVG='http://www.w3.org/2000/svg';
function icon(path:string){
  const svg=document.createElementNS(SVG,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const line=document.createElementNS(SVG,'path');line.setAttribute('d',path);svg.append(line);return svg;
}
export function mountObjectPanel(host:HTMLElement,actions:{
  select:(id:string)=>void;flag:(id:string,flag:ObjectFlag)=>void;clear:(flag:ObjectFlag)=>void;frame:()=>void;isolate:()=>void;align:(axis:0|1|2)=>void;preview:(canvas:HTMLCanvasElement,id:string)=>boolean;
}){
  const rows=host.querySelector<HTMLElement>('.object-rows')!;
  let signature='';
  const previews=new Map<string,{stamp:SculptGeometryStamp;pose:string;canvas:HTMLCanvasElement;ready:boolean;thumb:HTMLElement}>();
  let job=0;
  const schedule=()=>{if(!job&&host.getClientRects().length&&(host as HTMLDetailsElement).open)job=requestAnimationFrame(draw);};
  function draw(){
    job=0;
    if(!host.getClientRects().length||!(host as HTMLDetailsElement).open)return;
    const bounds=rows.getBoundingClientRect();
    for(const [id,item] of previews){
      if(item.ready||!item.thumb.isConnected||item.thumb.closest<HTMLElement>('.object-row')?.dataset.hidden==='true')continue;
      const r=item.thumb.getBoundingClientRect();
      if(r.bottom<=bounds.top||r.top>=bounds.bottom||!r.width)continue;
      try{
        if(actions.preview(item.canvas,id)){item.ready=true;item.thumb.replaceChildren(item.canvas);schedule();}
      }catch{/* schematic thumbnail remains if WebGL preview cannot be rendered */}
      return; // at most one visible miniature per frame
    }
  }
  host.addEventListener('toggle',schedule);host.addEventListener('sculpt-panel-open',schedule);rows.addEventListener('scroll',schedule,{passive:true});

  host.querySelector<HTMLButtonElement>('[data-clear-flag=hidden]')!.onclick=()=>actions.clear('hidden');
  host.querySelector<HTMLButtonElement>('[data-clear-flag=locked]')!.onclick=()=>actions.clear('locked');
  host.querySelector<HTMLButtonElement>('[data-object-frame]')!.onclick=actions.frame;
  host.querySelector<HTMLButtonElement>('[data-object-isolate]')!.onclick=actions.isolate;
  for(const b of host.querySelectorAll<HTMLButtonElement>('[data-align-axis]'))b.onclick=()=>actions.align(Number(b.dataset.alignAxis) as 0|1|2);
  function update(pieces:readonly Piece[],selected:readonly string[],state:SculptObjectState,label:(p:Piece,i:number)=>string,enabled:boolean,isolated:boolean){
    const editable=state.editableIds(pieces);
    const summary=pieces.map((p,i)=>[p.id,label(p,i),p.shape,Boolean(p.clay),p.group,state.has(p.id,'hidden'),state.has(p.id,'locked'),selected.includes(p.id),editable.has(p.id)]);
    const next=JSON.stringify([summary,enabled,isolated]);
    const ids=new Set(pieces.map(p=>p.id));
    for(const id of previews.keys())if(!ids.has(id))previews.delete(id);
    let stale=false;
    for(const p of pieces){
      const prior=previews.get(p.id),pose=JSON.stringify([p.rotation,p.scale]);
      if(!prior||!sameSculptGeometry(prior.stamp,sculptGeometryStamp(p))||prior.pose!==pose)stale=true;
    }
    if(next===signature&&!stale){schedule();return;}
    signature=next;
    const focused=document.activeElement instanceof HTMLElement?document.activeElement.dataset.objectFocus:undefined;
    rows.replaceChildren();
    for(const [i,p] of pieces.entries()){
      const name=label(p,i),hidden=state.has(p.id,'hidden'),locked=state.has(p.id,'locked');
      const row=document.createElement('div');row.className='object-row';row.dataset.hidden=String(hidden);row.dataset.selected=String(selected.includes(p.id));
      const select=document.createElement('button');select.type='button';select.className='object-select';select.disabled=!enabled||!editable.has(p.id);
      select.dataset.objectFocus=p.id+':select';select.setAttribute('aria-pressed',String(selected.includes(p.id)));
      const thumb=document.createElement('span');thumb.className='object-thumb';thumb.append(icon(p.clay?'M5 14C1 5 9 2 13 5c5-3 10 3 8 8 3 5-4 10-8 7-4 3-9-1-8-6Z':iconPaths[p.shape]));
      const stamp=sculptGeometryStamp(p),pose=JSON.stringify([p.rotation,p.scale]),prior=previews.get(p.id);
      const item=prior&&sameSculptGeometry(prior.stamp,stamp)&&prior.pose===pose?prior:{stamp,pose,canvas:document.createElement('canvas'),ready:false,thumb};
      item.thumb=thumb;previews.set(p.id,item);
      if(item.ready)thumb.replaceChildren(item.canvas);
      const names=document.createElement('span');names.className='object-names';const title=document.createElement('strong');title.textContent=name;
      const meta=document.createElement('small');meta.textContent=[p.group?'Grupo':'',p.clay?'Arcilla':'',hidden?'Oculta':'',locked?'Bloqueada':''].filter(Boolean).join(' · ');
      names.append(title);if(meta.textContent)names.append(meta);
      select.append(thumb,names);select.onclick=()=>actions.select(p.id);row.append(select);
      for(const flag of ['hidden','locked'] as const){
        const active=flag==='hidden'?hidden:locked;
        const b=document.createElement('button');b.type='button';b.className='object-flag';b.disabled=!enabled;b.dataset.objectFocus=p.id+':'+flag;b.dataset.objectId=p.id;b.dataset.objectFlag=flag;
        b.setAttribute('aria-pressed',String(active));b.setAttribute('aria-label',(flag==='hidden'?(active?'Mostrar ':'Ocultar '):(active?'Desbloquear ':'Bloquear '))+name);
        b.title=b.getAttribute('aria-label')!;
        b.append(icon(flag==='hidden'?(active?'M3 3l18 18M10 10a3 3 0 0 0 4 4M2 12s3-5 7-6m5 0c5 1 8 6 8 6s-2 4-6 6M6 17l-4-5':'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'):(active?'M6 11h12v10H6zm2 0V7a4 4 0 0 1 8 0v4':'M6 11h12v10H6zm2 0V7a4 4 0 0 1 7-3')));
        b.onclick=()=>actions.flag(p.id,flag);row.append(b);
      }
      rows.append(row);
    }
    if(!pieces.length){const empty=document.createElement('p');empty.className='object-empty';empty.textContent='Añade una figura para empezar.';rows.append(empty);}
    for(const flag of ['hidden','locked'] as const)host.querySelector<HTMLButtonElement>('[data-clear-flag='+flag+']')!.disabled=!enabled||!pieces.some(p=>state.has(p.id,flag));
    host.querySelector<HTMLButtonElement>('[data-object-frame]')!.disabled=!enabled||!selected.length;
    const isolate=host.querySelector<HTMLButtonElement>('[data-object-isolate]')!;isolate.disabled=!enabled||(!selected.length&&!isolated);isolate.setAttribute('aria-pressed',String(isolated));isolate.textContent=isolated?'Ver todas':'Aislar';
    schedule();
    const units=new Set(pieces.filter(p=>selected.includes(p.id)).map(p=>p.group?'g:'+p.group:'p:'+p.id));
    for(const b of host.querySelectorAll<HTMLButtonElement>('[data-align-axis]'))b.disabled=!enabled||units.size<2;
    if(focused)[...rows.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.dataset.objectFocus===focused&&!b.disabled)?.focus({preventScroll:true});
  }
  function reset(){if(job)cancelAnimationFrame(job);job=0;signature='';previews.clear();}
  return {update,reset};
}
