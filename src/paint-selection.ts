import type { Painting } from './painting.ts';
import { contains, corners, decodeBlock, encodeBlock, fitPlacement, originalPlacement, mapRegionPoint, regionBetween, validWarp, type PixelBlock, type Placement, type Rect, type RegionEdit, type WarpCorners } from './paint-region.ts';

import {decodeStamps,stampEdit,stampLimit,stampSizeLimit,type CustomStamp} from './paint-stamps.ts';

type Selection={author:number;layer:string;source:Rect;placement:Placement;image:ImageData;paste?:PixelBlock;duplicate?:boolean;mask?:{x:number;y:number}[]};
type Gesture={pointer:number;author:number;start:{x:number;y:number};prior?:Selection;placement?:Placement;resize?:{x:number;y:number};warpCorner?:number;stamp?:{model:CustomStamp;layer:string;scale:number};path?:{x:number;y:number}[]};
const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
export function mountPaintSelection(paintings:Painting[],active:()=>number,isSelecting:()=>boolean,onCommit:()=>void,status:(text:string)=>void) {
  const kind=get<HTMLSelectElement>('paint-region-kind');const panel=get('paint-selection-options'), scale=get<HTMLInputElement>('paint-region-scale'),angle=get<HTMLInputElement>('paint-region-angle');
  const stretch=get<HTMLInputElement>('paint-region-stretch'),shear=get<HTMLInputElement>('paint-region-shear');
  const button=(id:string)=>get<HTMLButtonElement>(id);
  const stampChoice=get<HTMLSelectElement>('paint-stamp-choice'),stampScale=get<HTMLInputElement>('paint-stamp-scale');
  // These palettes are deliberately local to this device and author. Do not
  // expose local artwork when an online room occupies the same editor.
  const local=()=>document.body.dataset.paintScope!=='online';
  const stampKey=(author:number)=>'shadowverse-local-stamps-'+author;
  const palettes:CustomStamp[][]=paintings.map((_,index)=>{
    try{return decodeStamps(localStorage.getItem(stampKey(index))??'[]');}catch{return [];}
  });
  const chosen:string[]=palettes.map(p=>p[0]?.id??'');
  let warpMode=false,stampMode=false,drawFrame=0,previousLocal=true;
  let stampHover:{author:number;x:number;y:number}|undefined;
  let stampPreview:{id:string;canvas:HTMLCanvasElement}|undefined;
  const selectedStamp=()=>palettes[active()].find(v=>v.id===chosen[active()]);
  function persistStamps(){
    try{localStorage.setItem(stampKey(active()),JSON.stringify(palettes[active()]));}
    catch{status('No se pudo guardar la paleta en el dispositivo; sigue disponible en esta sesión.');}
  }
  const clipboard:({source:Rect;block:PixelBlock}|undefined)[]=[undefined,undefined];
  const overlays=paintings.map(p=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=512;canvas.className='selection-overlay';canvas.setAttribute('aria-hidden','true');
    p.canvas.parentElement!.append(canvas);return canvas;
  });
  const scratch=document.createElement('canvas');scratch.width=scratch.height=512;
  let selection:Selection|undefined,gesture:Gesture|undefined,marquee:Rect|undefined;
  kind.onchange=()=>clear();
  function valid() {
    return selection && selection.author===active() && selection.layer===paintings[active()].exportLayers().active && paintings[active()].editable;
  }
  function transformed(s:Selection) {
    const p=originalPlacement(s.source),q=s.placement;
    return Boolean(s.paste||s.duplicate||q.warp)||Math.abs(p.x-q.x)>.01||Math.abs(p.y-q.y)>.01||Math.abs(q.scale-1)>.001||q.angle!==0||(q.stretch??1)!==1||Boolean(q.shear||q.flipX||q.flipY);
  }
  function draw() {
    overlays.forEach((overlay,index)=>{
      overlay.style.width=paintings[index].canvas.style.width||'100%';
      const ctx=overlay.getContext('2d')!;ctx.clearRect(0,0,512,512);overlay.style.background='transparent';
      const s=selection?.author===index?selection:undefined;
      const r=gesture?.author===index&&marquee?marquee:undefined;
      if(!isSelecting())return;
      if(stampMode&&local()&&stampHover?.author===index){
        const model=selectedStamp();
        if(model){
          if(stampPreview?.id!==model.id){
            const canvas=document.createElement('canvas');canvas.width=model.block.width;canvas.height=model.block.height;
            canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(decodeBlock(model.block)),canvas.width,canvas.height),0,0);
            stampPreview={id:model.id,canvas};
          }
          const {placement}=stampEdit(model,stampHover,stampScale.valueAsNumber/100),w=model.block.width*placement.scale,h=model.block.height*placement.scale;
          ctx.save();ctx.globalAlpha=.65;ctx.drawImage(stampPreview.canvas,placement.x-w/2,placement.y-h/2,w,h);ctx.restore();
          ctx.strokeStyle='#24594b';ctx.setLineDash([4,3]);ctx.strokeRect(placement.x-w/2,placement.y-h/2,w,h);ctx.setLineDash([]);
        }
        return;
      }
      if(!s&&!r)return;
      if(gesture?.author===index&&gesture.path?.length){const pts=gesture.path;ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))ctx.lineTo(p.x,p.y);ctx.strokeStyle='#24594b';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);return;}
      const rect=r??s!.source,placement=r?originalPlacement(rect):s!.placement;
      if(s&&!r&&transformed(s)) {
        overlay.style.background=getComputedStyle(paintings[index].canvas).background;
        paintings[index].previewRegion(editFor(s),ctx,scratch);
      }
      const pts=corners(rect,placement);
      ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();
      ctx.strokeStyle='#ffffff';ctx.lineWidth=2.5;ctx.stroke();
      ctx.strokeStyle='#24594b';ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);
      const size=9*512/Math.max(1,paintings[index].canvas.getBoundingClientRect().width);
      for(const p of pts) {ctx.fillStyle='#a2ecd4';ctx.fillRect(p.x-size/2,p.y-size/2,size,size);ctx.strokeStyle='#24594b';ctx.strokeRect(p.x-size/2,p.y-size/2,size,size);}
    });
  }
  function sync() {
    panel.hidden=!isSelecting();
    const editable=paintings[active()].editable;
    if(previousLocal!==local()){clipboard[0]=clipboard[1]=undefined;previousLocal=local();}
    if(!local()){warpMode=stampMode=false;}
    const palette=local()?palettes[active()]:[];
    // Avoid rebuilding a native dropdown when dragging a selection handle.
    const key=palette.map(v=>v.id).join(',');
    if(stampChoice.dataset.palette!==key){
      stampChoice.replaceChildren(...palette.map(stamp=>{const option=document.createElement('option');option.value=stamp.id;option.textContent=stamp.name;return option;}));
      stampChoice.dataset.palette=key;
    }
    if(local()&&!palette.some(v=>v.id===chosen[active()]))chosen[active()]=palette[0]?.id??'';
    stampChoice.value=chosen[active()];
    const stamp=local()?selectedStamp():undefined;
    stampChoice.disabled=!stamp||!editable;
    stampScale.disabled=button('paint-stamp-use').disabled=button('paint-stamp-remove').disabled=!stamp||!editable;
    button('paint-stamp-use').setAttribute('aria-pressed',String(stampMode));
    const s=valid()?selection:undefined;
    for(const id of ['paint-region-copy','paint-region-duplicate','paint-region-cancel'])button(id).disabled=!s;
    button('paint-region-duplicate').disabled=!s||Boolean(s.duplicate||s.paste);
    button('paint-region-paste').disabled=!clipboard[active()]||!paintings[active()].editable;
    button('paint-stamp-save').disabled=!s||!local()||palette.length>=stampLimit||Boolean(s?.paste||s?.duplicate);
    button('paint-region-warp').disabled=!s||!local();
    button('paint-region-warp').setAttribute('aria-pressed',String(warpMode));
    scale.disabled=angle.disabled=stretch.disabled=shear.disabled=!s||Boolean(s?.placement.warp);
    stretch.value=String(Math.round((s?.placement.stretch??1)*100));shear.value=String(Math.round((s?.placement.shear??0)*100));
    for(const [id,key] of [['paint-region-flip-x','flipX'],['paint-region-flip-y','flipY']] as const){button(id).disabled=!s;button(id).setAttribute('aria-pressed',String(Boolean(s?.placement[key])));}
    scale.value=String(Math.round((s?.placement.scale??1)*100));angle.value=String(Math.round(s?.placement.angle??0));
    get('paint-region-scale-value').textContent=scale.value+'%';get('paint-region-angle-value').textContent=angle.value+'°';
    get('paint-selection-hint').textContent=stampMode?'Toca el lienzo para aplicar el sello. Esc termina.':warpMode&&s?'Arrastra una esquina para deformar. No se permiten pliegues.':s?.duplicate||s?.paste?'Arrastra la copia o toca dónde colocarla. Esc cancela.':s?'Arrastra para mover; tira de una esquina para escalar.':'Arrastra sobre la capa activa para seleccionar.';
    button('paint-region-cancel').disabled=!s&&!stampMode;
    button('paint-region-cancel').textContent=stampMode?'Terminar sellos':s&&transformed(s)?'Cancelar':'Deseleccionar';
    if(gesture?.warpCorner!==undefined){
      if(!drawFrame)drawFrame=requestAnimationFrame(()=>{drawFrame=0;draw();});
    }else{
      if(drawFrame)cancelAnimationFrame(drawFrame);drawFrame=0;draw();
    }
  }
  function clear() {selection=gesture=marquee=undefined;stampMode=warpMode=false;stampHover=undefined;for(const p of paintings)p.canvas.style.cursor='';sync();}
  function point(canvas:HTMLCanvasElement,event:PointerEvent) {
    const box=canvas.getBoundingClientRect();
    return {x:Math.max(0,Math.min(512,(event.clientX-box.left)*512/box.width)),y:Math.max(0,Math.min(512,(event.clientY-box.top)*512/box.height))};
  }
  function handle(s:Selection,p:{x:number;y:number},canvas:HTMLCanvasElement,event:PointerEvent) {
    const pts=corners(s.source,s.placement);
    const radius=Math.min((event.pointerType==='touch'?20:12)*512/Math.max(1,canvas.getBoundingClientRect().width),Math.min(Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),Math.hypot(pts[0].x-pts[3].x,pts[0].y-pts[3].y))*.35);
    return pts.find(q=>Math.hypot(q.x-p.x,q.y-p.y)<=radius);
  }
  function updateGesture(g:Gesture,p:{x:number;y:number}) {
    if(!g.placement||!selection)return;
    const q=g.placement;
    if(g.warpCorner!==undefined){
      const pts=corners(selection.source,q).map(v=>({...v})) as WarpCorners;
      const i=g.warpCorner;
      if(Math.hypot(p.x-g.start.x,p.y-g.start.y)<.01){selection={...selection,placement:q};return;}
      pts[i]={x:Math.max(0,Math.min(512,pts[i].x+p.x-g.start.x)),y:Math.max(0,Math.min(512,pts[i].y+p.y-g.start.y))};
      if(validWarp(pts))selection={...selection,placement:{...q,warp:pts}};
      return;
    }
    const factor=g.resize?1+((p.x-g.start.x)*g.resize.x+(p.y-g.start.y)*g.resize.y)/(g.resize.x**2+g.resize.y**2):1;
    selection={...selection,placement:fitPlacement(selection.source,g.resize?{...q,scale:q.scale*factor}:{...q,x:q.x+p.x-g.start.x,y:q.y+p.y-g.start.y})};
  }
  paintings.forEach((painting,index)=>{
    const canvas=painting.canvas;
    canvas.addEventListener('pointerdown',event=>{
      if(!isSelecting()||event.button!==0||!painting.editable||gesture)return;
      const p=point(canvas,event);
      if(stampMode&&local()){
        const model=selectedStamp();if(!model||active()!==index)return;
        gesture={pointer:event.pointerId,author:index,start:p,stamp:{model,layer:painting.exportLayers().active,scale:stampScale.valueAsNumber/100}};
        canvas.setPointerCapture(event.pointerId);return;
      }
      const s=valid()&&selection?.author===index?selection:undefined;
      const corner=s&&handle(s,p,canvas,event);
      const pending=s&&(s.duplicate||s.paste);
      const inside=s&&contains(s.source,s.placement,p);
      const moving=s&&(corner||inside||pending);
      const placement=moving?{...s.placement}:undefined;
      if(placement&&pending&&!inside&&!corner){placement.x=p.x;placement.y=p.y;}
      gesture={pointer:event.pointerId,author:index,start:p,prior:s,placement,...(corner&&s?(warpMode?{warpCorner:corners(s.source,s.placement).findIndex(v=>v.x===corner.x&&v.y===corner.y)}:{resize:{x:corner.x-s.placement.x,y:corner.y-s.placement.y}}):{}),...(!moving&&kind.value==="lasso"?{path:[p]}:{})};
      if(moving)updateGesture(gesture,p);
      if(!moving) {selection=undefined;marquee={x:p.x,y:p.y,width:0,height:0};}
      canvas.setPointerCapture(event.pointerId);draw();
    });
    canvas.addEventListener('pointermove',event=>{
      const p=point(canvas,event);
      if(stampMode&&local()&&index===active()){
        stampHover={author:index,...p};canvas.style.cursor='crosshair';draw();return;
      }
      if(gesture?.pointer!==event.pointerId||gesture.author!==index){
        const s=isSelecting()&&valid()&&selection?.author===index?selection:undefined;
        canvas.style.cursor=stampMode&&local()?'crosshair':s?(handle(s,p,canvas,event)?(warpMode?'crosshair':'nwse-resize'):contains(s.source,s.placement,p)||s.duplicate||s.paste?'move':''):'';
        return;
      }
      if(gesture.stamp)return;
      if(gesture.placement&&selection) {
        updateGesture(gesture,p);
      } else {marquee=regionBetween(gesture.start,p);if(gesture.path&&gesture.path.length<4095)gesture.path.push(p);}
      sync();
    });
    canvas.addEventListener('pointerleave',()=>{if(stampHover?.author===index){stampHover=undefined;draw();}});
    function finish(event:PointerEvent) {
      if(gesture?.pointer!==event.pointerId||gesture.author!==index)return;
      const g=gesture;gesture=undefined;
      if(event.type!=='pointerup') {selection=g.prior;marquee=undefined;sync();return;}
      if(g.stamp){
        if(local()&&active()===index&&painting.editable&&painting.exportLayers().active===g.stamp.layer){
          const edit=stampEdit(g.stamp.model,point(canvas,event),g.stamp.scale);
          if(painting.applyRegion(edit)){onCommit();stampMode=true;sync();}
        }
        return;
      }
      if(g.placement){updateGesture(g,point(canvas,event));apply();}
      else {
        const end=point(canvas,event);
        const path=g.path?[...g.path,end]:undefined;
        const source=path?regionBetween({x:Math.min(...path.map(p=>p.x)),y:Math.min(...path.map(p=>p.y))},{x:Math.max(...path.map(p=>p.x)),y:Math.max(...path.map(p=>p.y))}):regionBetween(g.start,end);
        const mask=path&&path.length>=3?path.map(p=>({x:p.x-source.x,y:p.y-source.y})):undefined;
        if(source.width>1&&source.height>1) {
          selection=readSelection(index,source,mask);
          if(!selection)status('La región seleccionada no contiene material en la capa activa.');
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
    draw();
  }
  scale.oninput=angle.oninput=stretch.oninput=shear.oninput=change;scale.onchange=angle.onchange=stretch.onchange=shear.onchange=()=>{change();apply();sync();};
  for(const [id,key] of [['paint-region-flip-x','flipX'],['paint-region-flip-y','flipY']] as const)button(id).onclick=()=>{
    if(!valid())return;const s=selection!;selection={...s,placement:fitPlacement(s.source,{...s.placement,[key]:!s.placement[key]})};apply();sync();
  };
  function editFor(s:Selection):RegionEdit {
    return {tool:'region',source:s.source,placement:s.placement,mode:s.paste?'paste':s.duplicate?'duplicate':'move',...(s.paste?{pixels:s.paste}:{}),...(s.mask?{mask:s.mask}:{})};
  }
  function readSelection(author:number,source:Rect,mask?:Selection['mask']):Selection|undefined {
    if(source.width<1||source.height<1)return;
    const painting=paintings[author];
    let image=painting.readRegion(source);
    if(mask){const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.putImageData(image,0,0);ctx.globalCompositeOperation='destination-in';ctx.scale(image.width/source.width,image.height/source.height);ctx.beginPath();ctx.moveTo(mask[0].x,mask[0].y);for(const p of mask.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fill();image=ctx.getImageData(0,0,c.width,c.height);}
    if(image.data.some((v,i)=>i%4===3&&v!==0))return {author,layer:painting.exportLayers().active,source,placement:originalPlacement(source),image,...(mask?{mask}:{})};
  }
  function apply() {
    if(!valid()||!transformed(selection!))return;
    const s=selection!;
    const pts=corners(s.source,s.placement);
    const source=regionBetween({x:Math.min(...pts.map(p=>p.x)),y:Math.min(...pts.map(p=>p.y))},{x:Math.max(...pts.map(p=>p.x)),y:Math.max(...pts.map(p=>p.y))});
    const maskPoints=s.mask??[];
    // Diagonal lasso edges become curves under bilinear deformation.
    const dense=s.placement.warp&&maskPoints.length?maskPoints.flatMap((p,i)=>{
      const q=maskPoints[(i+1)%maskPoints.length],n=Math.min(Math.max(1,Math.floor(4096/maskPoints.length)),Math.max(1,Math.ceil(Math.hypot(q.x-p.x,q.y-p.y)/4)));
      return Array.from({length:n},(_,j)=>({x:p.x+(q.x-p.x)*j/n,y:p.y+(q.y-p.y)*j/n}));
    }):maskPoints;
    const outline=dense.length?dense.map(p=>mapRegionPoint(s.source,s.placement,p)):pts;
    const mask=outline.map(p=>({x:Math.max(0,Math.min(source.width,p.x-source.x)),y:Math.max(0,Math.min(source.height,p.y-source.y))}));
    const rectangular=!s.mask&&!s.placement.warp&&(s.placement.angle===0||Math.abs(s.placement.angle)===180)&&!s.placement.shear&&pts.every(p=>Number.isInteger(p.x)&&Number.isInteger(p.y));
    if(paintings[s.author].applyRegion(editFor(s))) {
      onCommit(); // refresh layers and persist exactly one history edit
      selection=readSelection(s.author,source,rectangular?undefined:mask);
      sync();
    }
  }
  function duplicate() {
    if(!valid())return;
    const s=selection!;
    if(s.duplicate||s.paste)return;
    const placement=fitPlacement(s.source,{...s.placement,x:s.placement.x+Math.max(12,s.source.width*.25),y:s.placement.y+Math.max(12,s.source.height*.25)});
    selection={...s,placement,duplicate:true};sync();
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
      image:new ImageData(new Uint8ClampedArray(decodeBlock(clip.block)),clip.block.width,clip.block.height),paste:clip.block};
    sync();
  }
  button('paint-region-copy').onclick=copy;button('paint-region-paste').onclick=paste;
  button('paint-region-duplicate').onclick=duplicate;
  button('paint-region-cancel').onclick=clear;
  button('paint-region-warp').onclick=()=>{if(valid()&&local()){warpMode=!warpMode;stampMode=false;sync();}};
  button('paint-stamp-save').onclick=()=>{
    if(!valid()||!local()||palettes[active()].length>=stampLimit||selection!.paste||selection!.duplicate)return;
    const s=selection!,ratio=Math.min(1,stampSizeLimit/Math.max(s.image.width,s.image.height));
    const original=document.createElement('canvas');original.width=s.image.width;original.height=s.image.height;
    original.getContext('2d')!.putImageData(s.image,0,0);
    const tile=document.createElement('canvas');tile.width=Math.max(1,Math.round(original.width*ratio));tile.height=Math.max(1,Math.round(original.height*ratio));
    const ctx=tile.getContext('2d')!;ctx.imageSmoothingQuality='high';ctx.drawImage(original,0,0,tile.width,tile.height);
    const palette=palettes[active()],names=new Set(palette.map(v=>v.name));let n=1;while(names.has('Sello '+n))n++;
    const model={id:crypto.randomUUID(),name:'Sello '+n,block:encodeBlock(tile.width,tile.height,ctx.getImageData(0,0,tile.width,tile.height).data)};
    try{decodeStamps(JSON.stringify([...palette,model]));}
    catch{status('El sello está vacío. Selecciona una zona con pintura.');return;}
    palette.push(model);chosen[active()]=model.id;status('Sello guardado. Selecciónalo y pulsa Estampar.');persistStamps();sync();
  };
  stampChoice.onchange=()=>{chosen[active()]=stampChoice.value;sync();};
  stampScale.oninput=draw;
  button('paint-stamp-remove').onclick=()=>{
    if(!local()||!selectedStamp())return;
    palettes[active()]=palettes[active()].filter(v=>v.id!==chosen[active()]);
    stampMode=false;stampHover=undefined;stampPreview=undefined;persistStamps();sync();
  };
  button('paint-stamp-use').onclick=()=>{
    if(!local()||!selectedStamp()||!paintings[active()].editable)return;
    const next=!stampMode;clear();stampMode=next;sync();
  };
  return {clear,sync,draw,copy,paste,apply,duplicate,hasSelection:()=>Boolean(valid()),hasClipboard:()=>Boolean(clipboard[active()])};
}

