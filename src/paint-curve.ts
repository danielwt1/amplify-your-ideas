import type {Painting,Stroke} from './painting.ts';
type Point={x:number;y:number};
export function mountCurve(paintings:Painting[],active:()=>number,enabled:()=>boolean,brush:()=>{color:string;width:number;eraser:boolean;opacity:number},onCommit:()=>void){
  const panel=document.getElementById('paint-curve-options')!,apply=document.getElementById('paint-curve-apply') as HTMLButtonElement,cancel=document.getElementById('paint-curve-cancel') as HTMLButtonElement,hint=document.getElementById('paint-curve-hint')!;
  const previous=document.createElement('select');
  previous.setAttribute('aria-label','Curva existente de la capa');
  const label=document.createElement('label');label.append('Editar curva ',previous);panel.prepend(label);
  let editing:{index:number;operation:Stroke}|undefined;
  let points:Point[]=[],owner=-1,layer='',drag:{pointer:number;index:number;prior:Point[]}|undefined;
  const overlays=paintings.map(p=>{const c=document.createElement('canvas');c.width=c.height=512;c.className='selection-overlay';c.setAttribute('aria-hidden','true');p.canvas.parentElement!.append(c);return c;});
  function draw(){
    const painting=paintings[active()],state=painting.exportLayers(),activeLayer=state.layers.find(l=>l.id===state.active)!;
    if(editing&&(owner!==active()||layer!==state.active||activeLayer.strokes[editing.index]!==editing.operation)){
      editing=undefined;points=[];drag=undefined;owner=-1;
    }
    const curves=activeLayer.strokes.flatMap((op,index)=>op.tool==='pen'?[{index,op}]:[]);
    previous.replaceChildren(new Option('Nueva curva',''),...curves.map(({index},i)=>new Option('Curva '+(i+1),String(index))));
    previous.value=editing?String(editing.index):'';
    previous.disabled=!painting.editable||!curves.length;
    panel.hidden=!enabled();apply.disabled=points.length!==4||!painting.editable;cancel.disabled=!points.length;
    apply.textContent=editing?'Guardar cambios':'Aplicar curva';
    hint.textContent=points.length===4?(editing?'Ajusta los nodos. Al guardar se recalculan los trazos posteriores.':'Arrastra los nodos y aplica la curva.'): ['Marca el inicio.','Marca el primer control.','Marca el segundo control.','Marca el final.'][points.length];
    overlays.forEach((c,i)=>{
      c.style.width=paintings[i].canvas.style.width||'100%';const ctx=c.getContext('2d')!;ctx.clearRect(0,0,512,512);
      if(!enabled()||owner!==i||!points.length)return;
      ctx.lineWidth=1.5;ctx.strokeStyle='#24594b';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);
      if(points.length===4){const [a,b,c,d]=points;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.bezierCurveTo(b.x,b.y,c.x,c.y,d.x,d.y);ctx.strokeStyle=editing?.operation.color??brush().color;ctx.lineWidth=editing?.operation.width??brush().width;ctx.stroke();}
      points.forEach((p,j)=>{ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.fillStyle=j===0||j===3?'#24594b':'#a2ecd4';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1.5;ctx.stroke();});
    });
  }
  function clear(){points=[];drag=undefined;editing=undefined;owner=-1;draw();}
  previous.onchange=()=>{
    if(previous.value===''){clear();return;}
    const i=active(),p=paintings[i],state=p.exportLayers(),index=Number(previous.value);
    const op=state.layers.find(l=>l.id===state.active)?.strokes[index];
    if(!p.editable||op?.tool!=='pen'){clear();return;}
    owner=i;layer=state.active;editing={index,operation:op};points=op.points.map(q=>({x:q.x,y:q.y}));drag=undefined;draw();
  };
  paintings.forEach((p,i)=>{
    const canvas=p.canvas;
    const point=(e:PointerEvent)=>{const b=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(512,(e.clientX-b.left)*512/b.width)),y:Math.max(0,Math.min(512,(e.clientY-b.top)*512/b.height))};};
    canvas.addEventListener('pointerdown',e=>{
      if(!enabled()||e.button!==0||!p.editable||drag)return;
      if(owner!==i||layer!==p.exportLayers().active){clear();owner=i;layer=p.exportLayers().active;}
      const q=point(e),prior=[...points];let index=points.findIndex(n=>Math.hypot(n.x-q.x,n.y-q.y)<12);
      if(index<0){if(points.length===4)return;index=points.length;points.push(q);}
      drag={pointer:e.pointerId,index,prior};canvas.setPointerCapture(e.pointerId);draw();
    });
    canvas.addEventListener('pointermove',e=>{if(drag?.pointer===e.pointerId){points[drag.index]=point(e);draw();}});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{const ev=e as PointerEvent;if(drag?.pointer!==ev.pointerId)return;if(type!=='pointerup')points=drag.prior;drag=undefined;draw();});
  });
  apply.onclick=()=>{if(owner!==active()||layer!==paintings[owner]?.exportLayers().active)return;if(editing?paintings[owner].editCurve(layer,editing.index,editing.operation,points):paintings[owner].applyCurve(points,brush())){clear();onCommit();}};
  cancel.onclick=clear;
  return {draw,clear};
}
