import type { Stroke } from './painting.ts';

export type PaintLayer = { id: string; name: string; visible: boolean; locked: boolean; opacity: number; strokes: Stroke[] };
export type PaintLayers = { active: string; layers: PaintLayer[] };
export const layerLimit = 12;
export const newLayer = (name: string): PaintLayer => ({ id: crypto.randomUUID(), name, visible:true, locked:false, opacity:1, strokes:[] });

/** Immutable layer snapshots share completed strokes; only the modified layer changes. */
export class LayerHistory {
  private past: PaintLayers[] = [];
  private future: PaintLayers[] = [];
  private currentState: PaintLayers;
  constructor(state: PaintLayers) { this.currentState=state; }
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
