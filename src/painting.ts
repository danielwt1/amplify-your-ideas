import {penTilt,interpolateTilt,tiltFootprint,type PenTilt} from './paint-tilt.ts';
import { blendPigment, diffusePaint } from './paint-pigment.ts';
import { mirrored,type Symmetry } from './paint-color.ts';
import { MASK_SIZE, type Mask } from './geometry.ts';
import { colorAt, fillRegion } from './paint-fill.ts';
import { decodeBlock, encodeBlock, placementMatrix, rasterizeWarp, validRegionEdit, type Rect, type RegionEdit } from './paint-region.ts';
import { LayerHistory, layerLimit, moveLayer, newLayer, replaceCurveNodes, mergeLayerPlan, sameVisiblePixels, type LayerHistoryArchive, type PaintLayer, type PaintLayers } from './paint-layers.ts';

type Point = Readonly<{ x: number; y: number; pressure?: number }> & PenTilt;
export type BrushStyle = "round" | "soft" | "pencil" | "marker" | "watercolor" | "oil" | "charcoal" | "airbrush" | "pastel" | "ink";
const shapeTools = ['line', 'rectangle', 'ellipse', 'triangle', 'gradient'] as const;
export type PaintTool = 'brush' | 'eraser' | 'pen' | 'clone' | 'smudge' | 'blend' | 'fill' | 'sample' | 'pan' | 'select' | (typeof shapeTools)[number];
type Brush = Readonly<{ color: string; width: number; eraser: boolean; tool?: Exclude<PaintTool, 'sample' | 'pan' | 'select'>; solid?: boolean; style?: BrushStyle; opacity?: number; tolerance?: number; smoothing?: number; secondary?:string; gradient?:'linear'|'radial'; symmetry?:Symmetry; hardness?:number; flow?:number; texture?:number; cloneAnchor?:Point; diffuse?:true }>;
type PaintControls = Omit<Brush, 'tool'> & { tool: PaintTool };
export type Stroke = Brush & { points: Point[] };
export type PaintOperation = Stroke | RegionEdit;

import {logicalPaintSize as CANVAS_SIZE,rasterScale,rasterCacheLimit,type PaintResolution} from './paint-resolution.ts';

export class Painting {
  readonly canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;
  private resolution:PaintResolution=512;
  get nativeResolution(){return this.resolution;}
  private get density(){return rasterScale(this.resolution);}
  private scaledContext(canvas:HTMLCanvasElement){const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.setTransform(this.density,0,0,this.density,0,0);return ctx;}
  private rasterImage(ctx=this.context){return ctx.getImageData(0,0,this.resolution,this.resolution);}
  private drawFull(ctx:CanvasRenderingContext2D,canvas:HTMLCanvasElement){ctx.drawImage(canvas,0,0,CANVAS_SIZE,CANVAS_SIZE);}
  private readonly display: CanvasRenderingContext2D;
  private readonly frames = new Map<string, HTMLCanvasElement>();
  private history: LayerHistory;
  private get state() { return this.history.current; }
  private get layer() { return this.state.layers.find(layer=>layer.id===this.state.active)!; }
  private active: { pointer: number; stroke: Stroke; before: ImageData; ink?: CanvasRenderingContext2D } | null = null;
  private cloneAnchor?:Point;
  private cloneCanvas=document.createElement('canvas');
  private inkCanvas = document.createElement('canvas');

  constructor(canvas: HTMLCanvasElement, brush: () => PaintControls, onChange: () => void, onSample: (color: string) => void, onSampleClone?:()=>void) {
    this.canvas = canvas;
    canvas.width = canvas.height = CANVAS_SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas 2D no está disponible.');
    this.display = context;
    const layer = newLayer('Capa 1');
    this.history = new LayerHistory({active:layer.id,layers:[layer]});
    this.context = this.scaledContext(this.frame(layer.id));
    this.compositeLayers();
    this.inkCanvas.width = this.inkCanvas.height = CANVAS_SIZE;

    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.active) return;
      const settings = brush();
      if (settings.tool === 'pan' || settings.tool === 'select' || settings.tool === 'pen') return;
      const point = this.toCanvas(event);
      if (settings.tool === 'sample') {
        const pixel = this.display.getImageData(this.pixel(point.x), this.pixel(point.y), 1, 1);
        const color = colorAt(pixel.data, 1, 0, 0);
        if (color) onSample(color);
        return;
      }
      if (this.layer.locked || !this.layer.visible) return;
      if(settings.tool==='clone'&&(event.altKey||!this.cloneAnchor)){this.cloneAnchor=point;onSampleClone?.();return;}
      const stroke: Stroke = { ...settings, ...(settings.tool==='smudge'?{diffuse:true as const}:{}), tool: settings.tool, points: [point],...(settings.tool==='clone'?{cloneAnchor:this.cloneAnchor}: {}) };
      if (stroke.tool === 'fill') {
        if (this.fill(stroke)) {
          this.commit(stroke);
          this.compositeLayers();
          onChange();
        }
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      const before = this.rasterImage();
      const ink = !this.isShape(stroke) && !this.isPigment(stroke) && stroke.tool!=='clone' && stroke.style ? this.prepareInk() : undefined;
      this.active = { pointer: event.pointerId, stroke, before, ink };
      if(stroke.tool==='clone'){this.prepareClone(before);this.cloneMark(stroke,point,point);}
      else if (ink) { this.stamp(ink, stroke, point); this.previewInk(stroke, before); }
      else if(this.isPigment(stroke))this.pigment(stroke,point);
      else if (!this.isShape(stroke)) this.mark(stroke, point, point);
      this.compositeLayers();
    });
    canvas.addEventListener('pointermove', event => {
      if (this.active?.pointer !== event.pointerId) return;
      const { stroke, before, ink } = this.active;
      if (this.isShape(stroke)) {
        stroke.points[1] = this.toCanvas(event, event.shiftKey ? stroke.points[0] : undefined, stroke.tool);
        this.context.putImageData(before, 0, 0);
        this.drawStroke(stroke);
        this.compositeLayers();
        return;
      }
      const events = event.getCoalescedEvents?.() ?? [];
      for (const sample of events.length ? events : [event]) {
        const raw = this.toCanvas(sample);
        const last = stroke.points[stroke.points.length - 1];
        const smooth = stroke.diffuse ? 0 : stroke.smoothing ?? 0;
        const point = { ...raw, x: raw.x * (1 - smooth) + last.x * smooth, y: raw.y * (1 - smooth) + last.y * smooth };
        if(stroke.diffuse){this.diffuseSegment(stroke,last,point,false);continue;}
        if(stroke.tool==='clone')this.cloneMark(stroke,last,point);
        else if (ink) this.inkSegment(ink, stroke, last, point);
        else if(this.isPigment(stroke))this.pigment(stroke,point);
        else this.mark(stroke, last, point);
        stroke.points.push(point);
      }
      if (ink) this.previewInk(stroke, before);
      this.compositeLayers();
    });
    const finish = (event: PointerEvent) => {
      if (this.active?.pointer !== event.pointerId) return;
      const { stroke, before, ink } = this.active;
      this.active = null;
      if (event.type !== 'pointerup') { this.context.putImageData(before, 0, 0); this.compositeLayers(); return; }
      if (this.isShape(stroke)) {
        this.context.putImageData(before, 0, 0);
        stroke.points[1] = this.toCanvas(event, event.shiftKey ? stroke.points[0] : undefined, stroke.tool);
        this.drawStroke(stroke);
      } else if (stroke.diffuse) {
        this.diffuseSegment(stroke,stroke.points.at(-1)!,this.toCanvas(event),true);
      } else if (ink && stroke.points.length > 1) {
        const last = stroke.points[stroke.points.length - 1];
        const end = { ...this.toCanvas(event), pressure: last.pressure,tiltX:last.tiltX,tiltY:last.tiltY };
        if (Math.hypot(end.x-last.x,end.y-last.y) > .5) {
          this.inkSegment(ink,stroke,last,end);
          stroke.points.push(end);
          this.previewInk(stroke,before);
        }
      }
      this.commit(stroke);
      this.compositeLayers();
      onChange();
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('lostpointercapture', finish);
  }

  get drawing() { return this.active !== null; }
  cancelStroke() {
    if (!this.active) return;
    const {before}=this.active; this.active=null;
    this.context.putImageData(before,0,0); this.compositeLayers();
  }
  previewBrush(ctx:CanvasRenderingContext2D,event:PointerEvent,settings:PaintControls) {
    const brush=this.active?.stroke??settings;
    const point=this.toCanvas(event);
    if(brush.tool!=='brush') return;
    ctx.save();
    this.stamp(ctx,{...brush,flow:(brush.flow??1)*(brush.opacity??1),tool:'brush'},point);
    ctx.restore();
  }
  get cloneSource() { return this.cloneAnchor; }

  addStroke(points: Point[], brush: Brush): void {
    if (this.layer.locked || !this.layer.visible) return;
    const stroke = { ...brush, points: points.map(({ x, y }) => ({ x: x * CANVAS_SIZE, y: y * CANVAS_SIZE })) };
    this.drawStroke(stroke);
    this.commit(stroke);
    this.compositeLayers();
  }

  get canUndo(){return this.history.canUndo;}
  get canRedo(){return this.history.canRedo;}
  get hasPaint(){return this.state.layers.some(layer=>layer.strokes.length>0);}
  clearAll() {
    if(this.active||!this.hasPaint)return false;
    const layer=newLayer('Capa 1');
    this.history.record({active:layer.id,layers:[layer]});
    this.rebuild();return true;
  }
  undo() { if(this.active||!this.history.undo())return false;this.rebuild();return true; }
  redo() { if(this.active||!this.history.redo())return false;this.rebuild();return true; }

  // A stroke list is immutable. Metadata-only changes reuse the same raster.
  // Keep 10 recent frames plus 5 checkpoints (at most 15 MiB per painting).
  private recent=new Map<PaintOperation[],HTMLCanvasElement>();
  private checkpoints=new Map<PaintOperation[],HTMLCanvasElement>();
  private remember(strokes:PaintOperation[],frame:HTMLCanvasElement){
    if(!strokes.length)return;
    const checkpoint=strokes.length%6===0;
    const cache=checkpoint?this.checkpoints:this.recent;
    if(cache.has(strokes))return;
    const copy=document.createElement('canvas');
    copy.width=copy.height=this.resolution;
    copy.getContext('2d')!.drawImage(frame,0,0);
    cache.set(strokes,copy);
    if(cache.size>rasterCacheLimit(this.resolution,checkpoint))cache.delete(cache.keys().next().value!);
  }

  private commit(stroke: PaintOperation): void {
    this.history.record({...this.state, layers:this.state.layers.map(layer=>layer.id===this.state.active ? {...layer,strokes:[...layer.strokes,stroke]} : layer)});
    this.remember(this.layer.strokes,this.frame(this.layer.id));
  }

  exportStrokes(): readonly PaintOperation[] { return this.state.layers.flatMap(layer=>layer.strokes); }
  exportLayers(): PaintLayers { return this.state; }
  exportHistory(): LayerHistoryArchive { return this.history.archive(); }
  restoreHistory(archive: LayerHistoryArchive) { this.history.restoreArchive(archive); }

  restore(strokes: PaintOperation[]): void {
    const layer = {...this.layer,strokes};
    this.restoreLayers({active:layer.id,layers:[layer]});
  }

  /** Changing density is explicit and resets raster caches, never the supplied editable model. */
  restoreResolution(resolution:PaintResolution,rebuild=true){
    if(this.resolution===resolution)return;
    this.cancelStroke();this.resolution=resolution;
    this.canvas.width=this.canvas.height=this.resolution;
    this.inkCanvas.width=this.inkCanvas.height=this.resolution;
    this.scaledContext(this.canvas);this.scaledContext(this.inkCanvas);
    this.recent.clear();this.checkpoints.clear();if(rebuild)this.rebuild();
  }
  restoreLayers(state: PaintLayers,resolution=this.resolution): void { this.restoreResolution(resolution,false);this.recent.clear();this.checkpoints.clear();this.history=new LayerHistory(state); this.rebuild(); }

  selectLayer(id: string) {
    if (this.active || !this.state.layers.some(l=>l.id===id)) return;
    this.resetClone();this.history.replace({...this.state,active:id});
    this.context=this.scaledContext(this.frame(id));
  }

  addLayer() {
    if (this.active || this.state.layers.length>=layerLimit) return;
    const layer=newLayer('Capa '+(this.state.layers.length+1));
    this.history.record({active:layer.id,layers:[...this.state.layers,layer]});
    this.rebuild();
  }

  duplicateLayer(){
    if(this.active||this.state.layers.length>=layerLimit)return;
    const layer={...this.layer,id:crypto.randomUUID(),name:(this.layer.name+' copia').slice(0,64),strokes:[...this.layer.strokes]};
    const layers=[...this.state.layers],index=layers.findIndex(l=>l.id===this.state.active);layers.splice(index+1,0,layer);
    this.history.record({active:layer.id,layers});this.rebuild();
  }
  get mergePlan(){return this.active?undefined:mergeLayerPlan(this.state);}
  get canMergeLayer(){return Boolean(this.mergePlan);}
  mergeLayer(){ 
    const plan=this.mergePlan;if(!plan)return false;
    const layers=[...this.state.layers],group=layers.slice(plan.start,plan.end+1);
    const c=document.createElement('canvas');c.width=c.height=this.resolution;const ctx=c.getContext('2d')!;
    for(const l of group){ctx.globalAlpha=l.opacity;ctx.globalCompositeOperation=l.blend??'source-over';ctx.drawImage(this.frame(l.id),0,0);}
    const source={x:0,y:0,width:CANVAS_SIZE,height:CANVAS_SIZE};
    const pixels=encodeBlock(this.resolution,this.resolution,this.rasterImage(ctx).data);
    const edit:RegionEdit={tool:'region',source,placement:{x:CANVAS_SIZE/2,y:CANVAS_SIZE/2,scale:1,angle:0},mode:'paste',pixels};
    // Replay the exact stored operation (including 8-bit alpha conversion)
    // before committing; preserve current appearance or reject atomically.
    const tile=document.createElement('canvas');tile.width=tile.height=this.resolution;
    this.drawRegion(edit,this.scaledContext(tile));
    const candidate=document.createElement('canvas');candidate.width=candidate.height=this.resolution;
    const next=candidate.getContext('2d')!;
    for(let i=0;i<layers.length;i++){
      if(i===plan.start){next.globalCompositeOperation='source-over';next.globalAlpha=1;next.drawImage(tile,0,0);i=plan.end;continue;}
      const l=layers[i];if(!l.visible)continue;
      next.globalAlpha=l.opacity;next.globalCompositeOperation=l.blend??'source-over';next.drawImage(this.frame(l.id),0,0);
    }
    if(!sameVisiblePixels(this.rasterImage(this.display).data,this.rasterImage(next).data))
      throw Error('No se pueden combinar estas capas sin cambiar su apariencia.');
    const layer={...newLayer(group[0].name),strokes:[edit]};
    layers.splice(plan.start,group.length,layer);this.history.record({active:layer.id,layers});this.rebuild();return true;
  }
  changeLayer(id: string, patch: Partial<Pick<PaintLayer,'name'|'opacity'|'visible'|'locked'|'blend'>>) {
    if (this.active) return;
    const target=this.state.layers.find(layer=>layer.id===id);
    if (!target || Object.entries(patch).every(([key,value])=>target[key as keyof PaintLayer]===value)) return;
    this.history.record({...this.state,layers:this.state.layers.map(layer=>layer.id===id?{...layer,...patch}:layer)});
    this.compositeLayers();
  }

  reorderLayer(id: string, delta: -1|1) {
    if (this.active) return;
    const next=moveLayer(this.state,id,delta);
    if (next===this.state) return;
    this.history.record(next); this.compositeLayers();
  }

  removeLayer(id: string) {
    if (this.active || this.state.layers.length===1) return;
    const layers=this.state.layers.filter(layer=>layer.id!==id);
    if (layers.length===this.state.layers.length) return;
    this.history.record({active:this.state.active===id?layers[layers.length-1].id:this.state.active,layers});
    this.rebuild();
  }

  private frame(id: string): HTMLCanvasElement {
    let canvas=this.frames.get(id);
    if (!canvas) { canvas=document.createElement('canvas'); canvas.width=canvas.height=this.resolution; this.frames.set(id,canvas); }
    return canvas;
  }

  private rebuild() {
    this.resetClone();
    this.frames.clear();
    for (const layer of this.state.layers) {
      this.context=this.scaledContext(this.frame(layer.id));
      const strokes=layer.strokes;
      const cached=this.recent.get(strokes)??this.checkpoints.get(strokes);
      if(cached){this.drawFull(this.context,cached);continue;}
      let start=0;
      for(const [prefix,frame] of this.checkpoints){
        if(prefix.length<=start||prefix.length>strokes.length||!prefix.every((op,i)=>op===strokes[i]))continue;
        this.context.clearRect(0,0,CANVAS_SIZE,CANVAS_SIZE);
        this.drawFull(this.context,frame);start=prefix.length;
      }
      for(let i=start;i<strokes.length;i++)this.drawStroke(strokes[i]);
      this.remember(strokes,this.frame(layer.id));
    }
    this.context=this.scaledContext(this.frame(this.state.active));
    this.compositeLayers();
  }

  private compositeLayers() {
    const ctx=this.display;
    ctx.clearRect(0,0,CANVAS_SIZE,CANVAS_SIZE);
    ctx.save();
    for (const layer of this.state.layers) {
      if (!layer.visible) continue;
      ctx.globalAlpha=layer.opacity;ctx.globalCompositeOperation=layer.blend??"source-over";
      this.drawFull(ctx,this.frame(layer.id));
    }
    ctx.restore();
  }

  readRegion(rect: Rect): ImageData {
    const d=this.density;return this.context.getImageData(rect.x*d,rect.y*d,rect.width*d,rect.height*d);
  }

  get editable(): boolean { return !this.active && !this.layer.locked && this.layer.visible; }

  applyRegion(edit: RegionEdit): boolean {
    if(!this.editable||!validRegionEdit(edit))return false;
    this.drawRegion(edit);
    this.commit(edit);
    this.compositeLayers();
    return true;
  }

  /** Render an edit on a scratch layer, leaving the document and exported canvas untouched. */
  previewRegion(edit: RegionEdit, target: CanvasRenderingContext2D, scratch: HTMLCanvasElement) {
    if(scratch.width!==this.resolution)scratch.width=scratch.height=this.resolution;
    const ctx=this.scaledContext(scratch);
    ctx.clearRect(0,0,CANVAS_SIZE,CANVAS_SIZE);
    this.drawFull(ctx,this.frame(this.state.active));
    this.drawRegion(edit,ctx);
    target.clearRect(0,0,CANVAS_SIZE,CANVAS_SIZE);
    target.save();
    for(const layer of this.state.layers) {
      if(!layer.visible)continue;
      target.globalAlpha=layer.opacity;target.globalCompositeOperation=layer.blend??'source-over';
      this.drawFull(target,layer.id===this.state.active?scratch:this.frame(layer.id));
    }
    target.restore();
  }

  private drawRegion(edit: RegionEdit, ctx=this.context) {
    const {source,placement,mode,mask}=edit;
    const image=mode==='paste' && edit.pixels
      ? new ImageData(new Uint8ClampedArray(decodeBlock(edit.pixels)),edit.pixels.width,edit.pixels.height)
      : ctx.getImageData(source.x*this.density,source.y*this.density,source.width*this.density,source.height*this.density);
    const block=document.createElement('canvas');
    block.width=image.width;block.height=image.height;
    const bc=block.getContext('2d')!;bc.putImageData(image,0,0);
    const path=(ctx:CanvasRenderingContext2D,dx=0,dy=0)=>{ctx.beginPath();ctx.moveTo(mask![0].x+dx,mask![0].y+dy);for(const point of mask!.slice(1))ctx.lineTo(point.x+dx,point.y+dy);ctx.closePath();};
    if(mask&&mode!=='paste'){bc.globalCompositeOperation='destination-in';bc.scale(block.width/source.width,block.height/source.height);path(bc);bc.fill();bc.globalCompositeOperation='source-over';}
    // Prepare the new raster before removing any material from the original.
    const warped=placement.warp?rasterizeWarp(bc.getImageData(0,0,block.width,block.height).data,block.width,block.height,placement.warp,this.density):undefined;
    let tile:HTMLCanvasElement|undefined;
    if(warped){
      tile=document.createElement('canvas');tile.width=warped.width;tile.height=warped.height;
      tile.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(warped.pixels),warped.width,warped.height),0,0);
    }
    ctx.save();
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    if(mode==='move'){if(mask){ctx.save();path(ctx,source.x,source.y);ctx.clip();ctx.clearRect(source.x,source.y,source.width,source.height);ctx.restore();}else ctx.clearRect(source.x,source.y,source.width,source.height);}
    if(warped&&tile){
      ctx.drawImage(tile,warped.x/this.density,warped.y/this.density,warped.width/this.density,warped.height/this.density);
    }else{
      ctx.transform(...placementMatrix(placement));
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      ctx.drawImage(block,-source.width/2,-source.height/2,source.width,source.height);
    }
    ctx.restore();
  }

  resetClone(){this.cloneAnchor=undefined;}
  private prepareClone(before:ImageData){
    this.cloneCanvas.width=this.cloneCanvas.height=this.resolution;
    this.cloneCanvas.getContext('2d')!.putImageData(before,0,0);
  }
  private cloneMark(stroke:Stroke,from:Point,to:Point){
    const anchor=stroke.cloneAnchor;if(!anchor)return;
    const start=stroke.points[0],dx=anchor.x-start.x,dy=anchor.y-start.y;
    const radius=stroke.width/2,dist=Math.hypot(to.x-from.x,to.y-from.y),n=Math.max(1,Math.min(2048,Math.ceil(dist/Math.max(1,radius*.25))));
    const ctx=this.context;
    for(let i=1;i<=n;i++){
      const x=from.x+(to.x-from.x)*i/n,y=from.y+(to.y-from.y)*i/n;
      ctx.save();ctx.globalAlpha=stroke.opacity??1;ctx.globalCompositeOperation='source-over';
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.clip();
      ctx.drawImage(this.cloneCanvas,-dx,-dy,CANVAS_SIZE,CANVAS_SIZE);ctx.restore();
    }
  }
  applyCurve(points:Point[],brush:Omit<Brush,'tool'>){
    if(!this.editable||points.length!==4)return false;
    const stroke:Stroke={...brush,tool:'pen',points:[...points]};
    this.drawStroke(stroke);this.commit(stroke);this.compositeLayers();return true;
  }
  editCurve(layerId:string,index:number,expected:PaintOperation,points:Point[]):boolean {
    if(!this.editable)return false;
    const next=replaceCurveNodes(this.state,layerId,index,expected,points);
    if(!next)return false;
    this.history.record(next);this.rebuild();return true;
  }
  private curve(stroke:Stroke){
    const [a,b,c,d]=stroke.points;if(!d)return;
    const ctx=this.context;ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=stroke.opacity??1;ctx.strokeStyle=stroke.color;ctx.lineWidth=stroke.width;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.bezierCurveTo(b.x,b.y,c.x,c.y,d.x,d.y);ctx.stroke();ctx.restore();
  }
  private isPigment(stroke:Stroke){return stroke.tool==='smudge'||stroke.tool==='blend';}
  private diffuseSegment(stroke:Stroke,from:Point,to:Point,finish:boolean) {
    const distance=Math.hypot(to.x-from.x,to.y-from.y);
    if(!Number.isFinite(distance))return;
    const spacing=Math.max(1,stroke.width*.16,distance/1024);
    for(let offset=spacing;offset<=distance;offset+=spacing){
      const point={x:from.x+(to.x-from.x)*offset/distance,y:from.y+(to.y-from.y)*offset/distance};
      this.pigment(stroke,point);stroke.points.push(point);
    }
    if(finish && distance%spacing>spacing*.25){this.pigment(stroke,to);stroke.points.push(to);}
  }
  private pigment(stroke:Stroke,p:Point){
    const d=this.density,px=p.x*d,py=p.y*d,radius=Math.max(1,stroke.width/2)*d,pad=Math.ceil(radius*1.6),x=Math.max(0,Math.floor(px-pad)),y=Math.max(0,Math.floor(py-pad)),r=Math.min(this.resolution,Math.ceil(px+pad)),b=Math.min(this.resolution,Math.ceil(py+pad));
    if(r<=x||b<=y)return;const image=this.context.getImageData(x,y,r-x,b-y);
    if(stroke.diffuse)diffusePaint(image.data,image.width,image.height,px-x,py-y,radius,stroke.opacity??1);
    else blendPigment(image.data,image.width,image.height,px-x,py-y,radius,stroke.opacity??1,stroke.tool==='blend'?'blend':'smudge');
    this.context.putImageData(image,x,y);
  }
  private drawStroke(stroke: PaintOperation): void {
    if (stroke.tool==='region') { this.drawRegion(stroke); return; }
    if(stroke.tool==='pen'){this.curve(stroke);return;}
    if(stroke.tool==='clone'){this.prepareClone(this.rasterImage());this.cloneMark(stroke,stroke.points[0],stroke.points[0]);for(let i=1;i<stroke.points.length;i++)this.cloneMark(stroke,stroke.points[i-1],stroke.points[i]);return;}
    if(this.isPigment(stroke)){for(const p of stroke.points)this.pigment(stroke,p);return;}
    if (stroke.tool === 'fill') { this.fill(stroke); return; }
    if (this.isShape(stroke)) { this.drawShape(stroke); return; }
    if (stroke.style) {
      const ink = this.prepareInk();
      this.stamp(ink, stroke, stroke.points[0]);
      for (let i = 1; i < stroke.points.length; i++) this.inkSegment(ink, stroke, stroke.points[i - 1], stroke.points[i]);
      this.compositeInk(stroke);
      return;
    }
    this.mark(stroke, stroke.points[0], stroke.points[0]);
    for (let i = 1; i < stroke.points.length; i++) this.mark(stroke, stroke.points[i - 1], stroke.points[i]);
  }

  /** Render vector/stamp layers at output resolution; raster-dependent
   * operations are replayed at their original resolution, then sampled. */
  renderForExport(size:number):HTMLCanvasElement {
    if(![512,1024,2048].includes(size))throw Error('Resolución inválida.');
    if(size===this.resolution)return this.canvas;
    const out=document.createElement('canvas');out.width=out.height=size;const composite=out.getContext('2d')!;
    const savedContext=this.context,savedInk=this.inkCanvas;
    const frame=document.createElement('canvas');frame.width=frame.height=size;
    this.inkCanvas=document.createElement('canvas');this.inkCanvas.width=this.inkCanvas.height=size;
    const scale=size/CANVAS_SIZE;this.inkCanvas.getContext('2d')!.scale(scale,scale);
    try {
      for(const layer of this.state.layers){
        if(!layer.visible)continue;
        const raster=layer.strokes.some(s=>s.tool==='region'||s.tool==='fill'||s.tool==='clone'||s.tool==='smudge'||s.tool==='blend');
        composite.globalAlpha=layer.opacity;composite.globalCompositeOperation=layer.blend??'source-over';
        composite.imageSmoothingQuality='high';
        if(raster){composite.drawImage(this.frame(layer.id),0,0,size,size);continue;}
        const ctx=frame.getContext('2d')!;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,size,size);ctx.scale(scale,scale);
        this.context=ctx;for(const stroke of layer.strokes)this.drawStroke(stroke);
        composite.drawImage(frame,0,0);
      }
    }finally{this.context=savedContext;this.inkCanvas=savedInk;}
    return out;
  }

  snapshot(): Mask {
    const raster = document.createElement('canvas');
    raster.width = raster.height = MASK_SIZE;
    const context = raster.getContext('2d');
    if (!context) throw new Error('Canvas 2D no está disponible.');
    context.drawImage(this.canvas, 0, 0, MASK_SIZE, MASK_SIZE);
    const pixels = context.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
    const cells = Uint8Array.from({ length: MASK_SIZE * MASK_SIZE }, (_, i) => Number(pixels[i * 4 + 3] > 0));
    return { width: MASK_SIZE, height: MASK_SIZE, cells };
  }

  private pixel(value: number): number {
    return Math.min(this.resolution - 1, Math.max(0, Math.floor(value*this.density)));
  }

  private fill(stroke: Stroke): boolean {
    const image = this.rasterImage();
    const { x, y } = stroke.points[0];
    const changed = fillRegion(image.data, this.resolution, this.resolution, this.pixel(x), this.pixel(y), stroke.color, stroke.tolerance, stroke.opacity);
    if (changed) this.context.putImageData(image, 0, 0);
    return changed;
  }

  private isShape(stroke: Stroke): boolean {
    return shapeTools.some(tool => stroke.tool === tool);
  }

  private drawShape(stroke: Stroke): void {
    const [start, end] = stroke.points;
    if (!end) return;
    const { x, y } = start;
    const dx = end.x - x, dy = end.y - y;
    if (Math.hypot(dx, dy) < 1) return;
    const ctx = this.context;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = stroke.opacity ?? 1;
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    if(stroke.tool==='gradient'){
      const g=stroke.gradient==='radial'?ctx.createRadialGradient(x,y,0,x,y,Math.hypot(dx,dy)):ctx.createLinearGradient(x,y,end.x,end.y);
      g.addColorStop(0,stroke.color);g.addColorStop(1,stroke.secondary??'#ffffff');ctx.fillStyle=g;ctx.fillRect(0,0,CANVAS_SIZE,CANVAS_SIZE);ctx.globalAlpha=1;return;
    }
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    switch (stroke.tool) {
      case 'line':
        ctx.moveTo(x, y);
        ctx.lineTo(end.x, end.y);
        break;
      case 'rectangle': ctx.rect(x, y, dx, dy); break;
      case 'ellipse':
        ctx.ellipse(x + dx / 2, y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, Math.PI * 2);
        break;
      case 'triangle':
        ctx.moveTo(x + dx / 2, y);
        ctx.lineTo(end.x, end.y);
        ctx.lineTo(x, end.y);
        ctx.closePath();
        break;
    }
    if (stroke.solid && stroke.tool !== 'line') ctx.fill();
    else ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private toCanvas(event: PointerEvent, from?: Point, tool?: Brush['tool']): Point {
    const box = this.canvas.getBoundingClientRect();
    const point = { x: (event.clientX - box.left) * CANVAS_SIZE / box.width,
      y: (event.clientY - box.top) * CANVAS_SIZE / box.height, ...(event.pointerType === 'pen' && event.pressure > 0 ? { pressure: event.pressure } : {}), ...penTilt(event) };
    if (!from) return point;
    const dx = point.x - from.x, dy = point.y - from.y;
    if (tool === 'line') {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const distance = Math.hypot(dx, dy);
      return { x: from.x + distance * Math.cos(angle), y: from.y + distance * Math.sin(angle) };
    }
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: from.x + size * (dx < 0 ? -1 : 1), y: from.y + size * (dy < 0 ? -1 : 1) };
  }

  private prepareInk(): CanvasRenderingContext2D {
    const ctx = this.inkCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    return ctx;
  }

  private stamp(ctx: CanvasRenderingContext2D, brush: Brush, point: Point): void {
    for(const p of mirrored(point,brush.symmetry??'none'))this.stampOne(ctx,brush,p);
  }
  private stampOne(ctx: CanvasRenderingContext2D, brush: Brush, point: Point): void {
    const style = brush.style ?? 'round';
    const pressure = point.pressure === undefined ? 1 : .2 + .8 * point.pressure;
    const radius = Math.max(.5, brush.width * pressure / 2 * (style === 'pencil' ? .3 : 1));
    ctx.save();
    ctx.translate(point.x, point.y);
    const tilt=tiltFootprint(point);
    if(tilt.amount&&['pencil','charcoal','pastel','ink','marker'].includes(style)){
      ctx.rotate(tilt.angle);ctx.scale(tilt.stretch,tilt.compression);
      if(style==='pencil')ctx.scale(1.25,1.25);
    }
    ctx.globalAlpha=brush.flow??1;
    const texture=brush.texture??.5;
    if(style==='charcoal'||style==='pastel'||style==='oil'){
      // Position-derived deterministic scatter: replay never uses random state.
      const seed=Math.round(point.x*97+point.y*131);
      ctx.fillStyle=brush.color;
      const count=style==='oil'?14:Math.round(16+texture*40);
      for(let i=0;i<count;i++){
        const u=(Math.sin(seed+i*12.9898)*43758.5453)%1, v=(Math.sin(seed+i*78.233+17)*29613.71)%1;
        const angle=u*Math.PI*2,r=radius*Math.sqrt(Math.abs(v));
        ctx.globalAlpha=(brush.flow??1)*(style==='oil'?.84:style==='charcoal'?.45:.68);
        ctx.beginPath();ctx.ellipse(Math.cos(angle)*r,Math.sin(angle)*r,Math.max(.4,radius*(style==='oil'?.32:.1)),Math.max(.35,radius*(style==='oil'?.12:.055)),style==='oil'?.5:angle,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();return;
    }
    ctx.beginPath();
    if (style === 'marker') {
      ctx.rotate(-Math.PI / 5);
      ctx.rect(-radius, -radius * .35, radius * 2, radius * .7);
    } else if(style==='ink'){ctx.ellipse(0,0,radius,radius*.24,-.6,0,Math.PI*2);
    } else {
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
    }
    if (style === 'soft' || style==='watercolor' || style==='airbrush') {
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      gradient.addColorStop(0, brush.color + (style==='watercolor'?'88':'ff'));
      gradient.addColorStop(Math.min(.95,Math.max(.05,style==='airbrush'?.15:style==='watercolor'?.65:(brush.hardness??.45))), brush.color + (style==='watercolor'?'44':'99'));
      gradient.addColorStop(1, brush.color + '00');
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = brush.color;
    }
    ctx.fill();
    ctx.restore();
  }

  private inkSegment(ctx: CanvasRenderingContext2D, brush: Brush, from: Point, to: Point): void {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const step = Math.max(.65, brush.width * (brush.style === 'pencil' ? .035 : .12));
    const count = Math.max(1, Math.min(2048, Math.ceil(distance / step)));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      this.stamp(ctx, brush, { x: from.x + (to.x-from.x)*t, y: from.y + (to.y-from.y)*t,
        pressure: (from.pressure ?? 1) * (1-t) + (to.pressure ?? 1) * t,...interpolateTilt(from,to,t) });
    }
  }

  private compositeInk(stroke: Stroke): void {
    this.context.save();
    this.context.globalAlpha = stroke.opacity ?? 1;
    this.context.globalCompositeOperation = stroke.eraser ? 'destination-out' : 'source-over';
    this.context.drawImage(this.inkCanvas, 0, 0,CANVAS_SIZE,CANVAS_SIZE);
    this.context.restore();
  }

  private previewInk(stroke: Stroke, before: ImageData): void {
    this.context.putImageData(before, 0, 0);
    this.compositeInk(stroke);
  }

  private mark(brush: Brush, from: Point, to: Point): void {
    const ctx = this.context;
    ctx.globalCompositeOperation = brush.eraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = brush.color;
    ctx.lineWidth = brush.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (from.x === to.x && from.y === to.y) {
      ctx.arc(from.x, from.y, brush.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }
}
