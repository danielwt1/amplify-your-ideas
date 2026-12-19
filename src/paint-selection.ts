import type { Painting } from './painting.ts';
import { contains, corners, decodeBlock, encodeBlock, fitPlacement, originalPlacement, placementMatrix, regionBetween, type PixelBlock, type Placement, type Rect, type RegionEdit } from './paint-region.ts';

type Selection={author:number;layer:string;source:Rect;placement:Placement;image:ImageData;paste?:PixelBlock;mask?:{x:number;y:number}[]};
type Gesture={pointer:number;author:number;start:{x:number;y:number};prior?:Selection;placement?:Placement;path?:{x:number;y:number}[]};
const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
export function mountPaintSelection(paintings:Painting[],active:()=>number,isSelecting:()=>boolean,onCommit:()=>void,status:(text:string)=>void) {
  const kind=get<HTMLSelectElement>('paint-region-kind');const panel=get('paint-selection-options'), scale=get<HTMLInputElement>('paint-region-scale'),angle=get<HTMLInputElement>('paint-region-angle');
  const stretch=get<HTMLInputElement>('paint-region-stretch'),shear=get<HTMLInputElement>('paint-region-shear');
  const button=(id:string)=>get<HTMLButtonElement>(id);
  const clipboard:({source:Rect;block:PixelBlock}|undefined)[]=[undefined,undefined];
  const overlays=paintings.map(p=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=512;canvas.className='selection-overlay';canvas.setAttribute('aria-hidden','true');
    p.canvas.parentElement!.append(canvas);return canvas;
  });
  let selection:Selection|undefined,gesture:Gesture|undefined,marquee:Rect|undefined;
  kind.onchange=()=>clear();
  function valid() {
    return selection && selection.author===active() && selection.layer===paintings[active()].exportLayers().active && paintings[active()].editable;
  }
  function transformed(s:Selection) {
    const p=originalPlacement(s.source),q=s.placement;
    return Boolean(s.paste)||Math.abs(p.x-q.x)>.01||Math.abs(p.y-q.y)>.01||Math.abs(q.scale-1)>.001||q.angle!==0||(q.stretch??1)!==1||Boolean(q.shear||q.flipX||q.flipY);
  }
  function draw() {
    overlays.forEach((overlay,index)=>{
      overlay.style.width=paintings[index].canvas.style.width||'100%';
      const ctx=overlay.getContext('2d')!;ctx.clearRect(0,0,512,512);
      const s=selection?.author===index?selection:undefined;
      const r=gesture?.author===index&&marquee?marquee:undefined;
      if(!isSelecting()||(!s&&!r))return;
      if(gesture?.author===index&&gesture.path?.length){const pts=gesture.path;ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))ctx.lineTo(p.x,p.y);ctx.strokeStyle='#24594b';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);return;}
      const rect=r??s!.source,placement=r?originalPlacement(rect):s!.placement;
      if(s&&!r&&transformed(s)) {
        const temp=document.createElement('canvas');temp.width=s.image.width;temp.height=s.image.height;
        temp.getContext('2d')!.putImageData(s.image,0,0);
        ctx.save();ctx.globalAlpha=.76;ctx.transform(...placementMatrix(placement));ctx.drawImage(temp,-rect.width/2,-rect.height/2);ctx.restore();
      }
      const pts=corners(rect,placement);
      ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();
      ctx.strokeStyle='#ffffff';ctx.lineWidth=2.5;ctx.stroke();
      ctx.strokeStyle='#24594b';ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);
      for(const p of pts) {ctx.fillStyle='#a2ecd4';ctx.fillRect(p.x-3,p.y-3,6,6);ctx.strokeStyle='#24594b';ctx.strokeRect(p.x-3,p.y-3,6,6);}
    });
  }
  function sync() {
    panel.hidden=!isSelecting();
    const s=valid()?selection:undefined;
    for(const id of ['paint-region-copy','paint-region-duplicate','paint-region-cancel'])button(id).disabled=!s;
    button('paint-region-apply').disabled=!s||!transformed(s);
    button('paint-region-paste').disabled=!clipboard[active()]||!paintings[active()].editable;
    scale.disabled=angle.disabled=stretch.disabled=shear.disabled=!s;
    stretch.value=String(Math.round((s?.placement.stretch??1)*100));shear.value=String(Math.round((s?.placement.shear??0)*100));
    for(const [id,key] of [['paint-region-flip-x','flipX'],['paint-region-flip-y','flipY']] as const){button(id).disabled=!s;button(id).setAttribute('aria-pressed',String(Boolean(s?.placement[key])));}
    scale.value=String(Math.round((s?.placement.scale??1)*100));angle.value=String(Math.round(s?.placement.angle??0));
    get('paint-region-scale-value').textContent=scale.value+'%';get('paint-region-angle-value').textContent=angle.value+'°';
    get('paint-selection-hint').textContent=s ? 'Arrastra para mover; aplica o cancela los cambios.' : 'Arrastra sobre la capa activa para seleccionar.';
    draw();
  }
  function clear() {selection=gesture=marquee=undefined;sync();}
  function point(canvas:HTMLCanvasElement,event:PointerEvent) {
    const box=canvas.getBoundingClientRect();
    return {x:Math.max(0,Math.min(512,(event.clientX-box.left)*512/box.width)),y:Math.max(0,Math.min(512,(event.clientY-box.top)*512/box.height))};
  }
  paintings.forEach((painting,index)=>{
    const canvas=painting.canvas;
    canvas.addEventListener('pointerdown',event=>{
      if(!isSelecting()||event.button!==0||!painting.editable||gesture)return;
      const p=point(canvas,event);
      const s=valid()?selection:undefined;
      const moving=s&&contains(s.source,s.placement,p);
      gesture={pointer:event.pointerId,author:index,start:p,prior:s,placement:moving?{...s.placement}:undefined,...(!moving&&kind.value==="lasso"?{path:[p]}:{})};
      if(!moving) {selection=undefined;marquee={x:p.x,y:p.y,width:0,height:0};}
      canvas.setPointerCapture(event.pointerId);draw();
    });
    canvas.addEventListener('pointermove',event=>{
      if(gesture?.pointer!==event.pointerId||gesture.author!==index)return;
      const p=point(canvas,event);
      if(gesture.placement&&selection) {
        const q=gesture.placement;
        selection={...selection,placement:fitPlacement(selection.source,{...q,x:q.x+p.x-gesture.start.x,y:q.y+p.y-gesture.start.y})};
      } else {marquee=regionBetween(gesture.start,p);if(gesture.path&&gesture.path.length<4095)gesture.path.push(p);}
      sync();
    });
    function finish(event:PointerEvent) {
      if(gesture?.pointer!==event.pointerId||gesture.author!==index)return;
      const g=gesture;gesture=undefined;
      if(event.type!=='pointerup') {selection=g.prior;marquee=undefined;sync();return;}
      if(!g.placement) {
        const end=point(canvas,event);
        const path=g.path?[...g.path,end]:undefined;
        const source=path?regionBetween({x:Math.min(...path.map(p=>p.x)),y:Math.min(...path.map(p=>p.y))},{x:Math.max(...path.map(p=>p.x)),y:Math.max(...path.map(p=>p.y))}):regionBetween(g.start,end);
        const mask=path&&path.length>=3?path.map(p=>({x:p.x-source.x,y:p.y-source.y})):undefined;
        if(source.width>1&&source.height>1) {
          let image=painting.readRegion(source);
          if(mask){const c=document.createElement('canvas');c.width=source.width;c.height=source.height;const ctx=c.getContext('2d')!;ctx.putImageData(image,0,0);ctx.globalCompositeOperation='destination-in';ctx.beginPath();ctx.moveTo(mask[0].x,mask[0].y);for(const p of mask.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fill();image=ctx.getImageData(0,0,c.width,c.height);}
          if(image.data.some((v,i)=>i%4===3&&v!==0))selection={author:index,layer:painting.exportLayers().active,source,placement:originalPlacement(source),image,...(mask?{mask}:{})};
          else status('La región seleccionada no contiene material en la capa activa.');
        }
      }
      marquee=undefined;sync();
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,finish as EventListener);
  });
  function change() {
    if(!valid())return;
    const s=selection!;
    selection={...s,placement:fitPlacement(s.source,{...s.placement,scale:scale.valueAsNumber/100,angle:angle.valueAsNumber,stretch:stretch.valueAsNumber/100,shear:shear.valueAsNumber/100})};
    // Do not overwrite active slider position while the pointer is dragging.
    get('paint-region-scale-value').textContent=Math.round(selection.placement.scale*100)+'%';
    get('paint-region-angle-value').textContent=angle.value+'°';
    button('paint-region-apply').disabled=!transformed(selection);draw();
  }
  scale.oninput=angle.oninput=stretch.oninput=shear.oninput=change;scale.onchange=angle.onchange=stretch.onchange=shear.onchange=sync;
  for(const [id,key] of [['paint-region-flip-x','flipX'],['paint-region-flip-y','flipY']] as const)button(id).onclick=()=>{
    if(!valid())return;const s=selection!;selection={...s,placement:fitPlacement(s.source,{...s.placement,[key]:!s.placement[key]})};sync();
  };
  function apply(duplicate=false) {
    if(!valid())return;
    const s=selection!;
    let placement=s.placement;
    if(duplicate&&!transformed(s))placement=fitPlacement(s.source,{...placement,x:placement.x+Math.max(12,s.source.width*.25),y:placement.y+Math.max(12,s.source.height*.25)});
    if(!duplicate&&!transformed(s))return;
    const edit:RegionEdit={tool:'region',source:s.source,placement,mode:s.paste?'paste':duplicate?'duplicate':'move',...(s.paste?{pixels:s.paste}:{}),...(s.mask?{mask:s.mask}:{})};
    if(paintings[s.author].applyRegion(edit)) {clear();onCommit();}
  }
  function copy() {
    if(!valid())return;
    const s=selection!;
    clipboard[s.author]={source:s.source,block:encodeBlock(s.image.width,s.image.height,s.image.data)};
    status('Región copiada al portapapeles del taller.');sync();
  }
  function paste() {
    const author=active(),p=paintings[author],clip=clipboard[author];
    if(!p.editable||!clip)return;
    const source=clip.source,original=originalPlacement(source);
    selection={author,layer:p.exportLayers().active,source,placement:fitPlacement(source,{...original,x:original.x+16,y:original.y+16}),
      image:new ImageData(new Uint8ClampedArray(decodeBlock(clip.block)),source.width,source.height),paste:clip.block};
    sync();
  }
  button('paint-region-copy').onclick=copy;button('paint-region-paste').onclick=paste;
  button('paint-region-apply').onclick=()=>apply();button('paint-region-duplicate').onclick=()=>apply(true);
  button('paint-region-cancel').onclick=clear;
  return {clear,sync,draw,copy,paste,apply,hasSelection:()=>Boolean(valid()),hasClipboard:()=>Boolean(clipboard[active()])};
}

