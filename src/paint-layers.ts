import type { PaintOperation } from './painting.ts';

export type PaintLayer = { id: string; name: string; visible: boolean; locked: boolean; opacity: number; blend?:"source-over"|"multiply"|"screen"|"overlay"; strokes: PaintOperation[] };
export type PaintLayers = { active: string; layers: PaintLayer[] };
export type LayerHistoryArchive={operations:PaintOperation[];past:ArchivedState[];future:ArchivedState[]};
type ArchivedState={active:string;layers:(Omit<PaintLayer,'strokes'>&{strokes:number[]})[]};
export const layerLimit = 12;
export const newLayer = (name: string): PaintLayer => ({ id: crypto.randomUUID(), name, visible:true, locked:false, opacity:1, strokes:[] });

/** Immutable layer snapshots share completed strokes; only the modified layer changes. */
export class LayerHistory {
  private past: PaintLayers[] = [];
  private future: PaintLayers[] = [];
  private currentState: PaintLayers;
  constructor(state: PaintLayers) { this.currentState=state; }
  archive():LayerHistoryArchive {
    const operations:PaintOperation[]=[],indices=new Map<PaintOperation,number>();
    const encode=(state:PaintLayers):ArchivedState=>({...state,layers:state.layers.map(layer=>({...layer,strokes:layer.strokes.map(operation=>{
      let i=indices.get(operation);
      if(i===undefined){i=operations.length;indices.set(operation,i);operations.push(operation);}
      return i;
    })}))});
    return {operations,past:this.past.map(encode),future:this.future.map(encode)};
  }
  restoreArchive(archive:LayerHistoryArchive) {
    const decode=(state:ArchivedState):PaintLayers=>({...state,layers:state.layers.map(layer=>({...layer,strokes:layer.strokes.map(i=>archive.operations[i])}))});
    this.past=archive.past.map(decode);this.future=archive.future.map(decode);
  }
  get canUndo(){return this.past.length>0;}
  get canRedo(){return this.future.length>0;}
  get current(): PaintLayers { return this.currentState; }
  replace(next: PaintLayers) { this.currentState=next; }
  record(next: PaintLayers) {
    this.past.push(this.currentState);
    if (this.past.length>30) this.past.shift();
    this.future=[];
    this.currentState=next;
  }
  undo() {
    const next=this.past.pop();
    if (!next) return false;
    this.future.push(this.currentState); this.currentState=next; return true;
  }
  redo() {
    const next=this.future.pop();
    if (!next) return false;
    this.past.push(this.currentState); this.currentState=next; return true;
  }
}
export function moveLayer(state: PaintLayers, id: string, delta: -1 | 1): PaintLayers {
  const index=state.layers.findIndex(l=>l.id===id);
  const other=index+delta;
  if (index<0 || other<0 || other>=state.layers.length) return state;
  const layers=state.layers.slice();
  [layers[index],layers[other]]=[layers[other],layers[index]];
  return {...state,layers};
}

/** Replace exactly one confirmed cubic path, not the raster it draws.
 * The expected object guards against a stale selection after undo/reorder. */
export function replaceCurveNodes(state:PaintLayers,layerId:string,index:number,expected:PaintOperation,
  points:readonly {x:number;y:number}[]):PaintLayers|undefined {
  const layer=state.layers.find(l=>l.id===layerId);
  if(state.active!==layerId||!layer?.visible||layer.locked||layer.strokes[index]!==expected||
      expected.tool!=='pen'||points.length!==4||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>512||p.y>512))return;
  if(expected.points.every((p,i)=>p.x===points[i].x&&p.y===points[i].y))return;
  const strokes=[...layer.strokes];
  strokes[index]={...expected,points:points.map(p=>({x:p.x,y:p.y}))};
  return {...state,layers:state.layers.map(l=>l===layer?{...layer,strokes}:l)};
}

/** Blended pairs depend on the backdrop. Their lowest safe flattening unit
 * is the entire prefix through the active layer, not just the two layers. */
export function mergeLayerPlan(state:PaintLayers):{start:number;end:number;dependent:boolean}|undefined{
  const end=state.layers.findIndex(l=>l.id===state.active);
  if(end<1)return;
  const pair=state.layers.slice(end-1,end+1);
  const dependent=pair.some(l=>l.blend&&l.blend!=='source-over');
  const start=dependent?0:end-1;
  if(!state.layers.slice(start,end+1).every(l=>l.visible&&!l.locked))return;
  return {start,end,dependent};
}
/** Compare visible colors in premultiplied space; transparent RGB is not
 * observable. Allow at most one 8-bit unit for Canvas quantization. */
export function sameVisiblePixels(a:Uint8ClampedArray,b:Uint8ClampedArray,tolerance=1):boolean{
  if(a.length!==b.length||a.length%4)return false;
  for(let i=0;i<a.length;i+=4){
    if(Math.abs(a[i+3]-b[i+3])>tolerance)return false;
    for(let k=0;k<3;k++)if(Math.abs(a[i+k]*a[i+3]-b[i+k]*b[i+3])>tolerance*255)return false;
  }
  return true;
}
