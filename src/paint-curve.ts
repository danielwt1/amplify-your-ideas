import type {Painting} from './painting.ts';
type Point={x:number;y:number};
export function mountCurve(paintings:Painting[],active:()=>number,enabled:()=>boolean,brush:()=>{color:string;width:number;eraser:boolean;opacity:number},onCommit:()=>void){
  const panel=document.getElementById('paint-curve-options')!,apply=document.getElementById('paint-curve-apply') as HTMLButtonElement,cancel=document.getElementById('paint-curve-cancel') as HTMLButtonElement,hint=document.getElementById('paint-curve-hint')!;
  let points:Point[]=[],owner=-1,layer='',drag:{pointer:number;index:number;prior:Point[]}|undefined;
  const overlays=paintings.map(p=>{const c=document.createElement('canvas');c.width=c.height=512;c.className='selection-overlay';c.setAttribute('aria-hidden','true');p.canvas.parentElement!.append(c);return c;});
  function draw(){
    panel.hidden=!enabled();apply.disabled=points.length!==4;cancel.disabled=!points.length;
    hint.textContent=points.length===4?'Arrastra los nodos y aplica la curva.': ['Marca el inicio.','Marca el primer control.','Marca el segundo control.','Marca el final.'][points.length];
    overlays.forEach((c,i)=>{
      c.style.width=paintings[i].canvas.style.width||'100%';const ctx=c.getContext('2d')!;ctx.clearRect(0,0,512,512);
      if(!enabled()||owner!==i||!points.length)return;
      ctx.lineWidth=1.5;ctx.strokeStyle='#24594b';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);
      if(points.length===4){const [a,b,c,d]=points;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.bezierCurveTo(b.x,b.y,c.x,c.y,d.x,d.y);ctx.strokeStyle=brush().color;ctx.lineWidth=brush().width;ctx.stroke();}
      points.forEach((p,j)=>{ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.fillStyle=j===0||j===3?'#24594b':'#a2ecd4';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1.5;ctx.stroke();});
    });
  }
  function clear(){points=[];drag=undefined;owner=-1;draw();}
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
  apply.onclick=()=>{if(owner!==active()||layer!==paintings[owner]?.exportLayers().active)return;if(paintings[owner].applyCurve(points,brush())){clear();onCommit();}};
  cancel.onclick=clear;
  return {draw,clear};
}
