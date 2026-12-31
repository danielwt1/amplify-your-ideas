import type {Piece} from './sculpture.ts';
export type ObjectFlag = 'hidden' | 'locked';

/** Editor-only flags. Never serialized into the draft, history or final artifact. */
export class SculptObjectState {
  private hidden=new Set<string>();
  private locked=new Set<string>();
  has(id:string,flag:ObjectFlag){return this[flag].has(id);}
  // A group behaves as one object when protecting or hiding it.
  toggle(pieces:readonly Piece[],id:string,flag:ObjectFlag){
    const piece=pieces.find(p=>p.id===id);
    if(!piece)return;
    const ids=piece.group?pieces.filter(p=>p.group===piece.group).map(p=>p.id):[id];
    const next=!ids.every(value=>this[flag].has(value));
    for(const value of ids)next?this[flag].add(value):this[flag].delete(value);
  }
  clear(flag:ObjectFlag){this[flag].clear();}
  prune(pieces:readonly Piece[]){
    const ids=new Set(pieces.map(p=>p.id));
    for(const flag of ['hidden','locked'] as const)for(const id of this[flag])if(!ids.has(id))this[flag].delete(id);
  }
  editable(id:string){return !this.hidden.has(id)&&!this.locked.has(id);}
  /** If history restores a group containing a protected member, keep it atomic. */
  editableIds(pieces:readonly Piece[]){
    const protectedGroups=new Set(pieces.filter(p=>!this.editable(p.id)&&p.group).map(p=>p.group));
    return new Set(pieces.filter(p=>this.editable(p.id)&&(!p.group||!protectedGroups.has(p.group))).map(p=>p.id));
  }
}

/** Align distinct object/group centers on one axis, preserving each group's
 * relative positions. Return a plan, never partially mutate a selection. */
export function alignObjectCenters(pieces:readonly Piece[],primary:string,axis:0|1|2){
  const unit=(p:Piece)=>p.group?'group:'+p.group:'piece:'+p.id;
  const anchor=pieces.find(p=>p.id===primary);if(!anchor)return [];
  const groups=new Map<string,Piece[]>();
  for(const p of pieces){const key=unit(p);const group=groups.get(key)??[];group.push(p);groups.set(key,group);}
  if(groups.size<2)return [];
  const center=(group:Piece[])=>group.reduce((total,p)=>total+p.position[axis],0)/group.length;
  const target=center(groups.get(unit(anchor))!);
  const plan=[...groups.values()].flatMap(group=>{
    const delta=target-center(group);
    return group.map(piece=>({id:piece.id,coordinate:piece.position[axis]+delta}));
  });
  if(plan.some(item=>!Number.isFinite(item.coordinate)||Math.abs(item.coordinate)>30))return [];
  return plan;
}
