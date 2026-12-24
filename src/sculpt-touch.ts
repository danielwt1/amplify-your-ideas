/** Touch routing is independent of the geometry and the mouse tool. */
export type FirstTouchInput={editing:boolean;placing:boolean;onSurface:boolean};
export function firstTouchOrbits({editing,placing,onSurface}:FirstTouchInput):boolean{
  return !placing&&(!editing||!onSurface);
}
/** Once promoted to camera, a session stays camera until all contacts lift. */
export class SculptTouchSession{
  private pointers=new Set<number>();
  camera=false;
  get size(){return this.pointers.size;}
  start(id:number){this.pointers.add(id);return this.size;}
  promote(){this.camera=true;}
  end(id:number){this.pointers.delete(id);if(!this.size)this.camera=false;}
  clear(){this.pointers.clear();this.camera=false;}
  ids(){return [...this.pointers];}
}
export function secondTouchAction(twoFingerClay:boolean,validPair:boolean,alreadyCamera:boolean):'clay'|'camera'{
  return twoFingerClay&&validPair&&!alreadyCamera?'clay':'camera';
}
