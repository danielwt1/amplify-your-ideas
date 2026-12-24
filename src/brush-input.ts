/** Keep a bounded, ordered set of contacts between animation frames.
 * Preserve endpoints and the largest turns instead of replaying every
 * hardware sample. BrushTrail performs world-space resampling afterwards. */
export type ScreenContact={clientX:number;clientY:number;pressure:number};
export class BrushInputBuffer<T extends ScreenContact>{
  private contacts:T[]=[];
  readonly capacity:number;
  constructor(capacity=6){if(capacity<2)throw Error('Capacidad inválida');this.capacity=capacity;}
  push(next:T){
    const previous=this.contacts.at(-1);
    if(previous&&previous.clientX===next.clientX&&previous.clientY===next.clientY){
      this.contacts[this.contacts.length-1]=next;return;
    }
    this.contacts.push(next);
    if(this.contacts.length<=this.capacity)return;
    let weakest=1,cost=Infinity;
    for(let i=1;i<this.contacts.length-1;i++){
      const a=this.contacts[i-1],b=this.contacts[i],c=this.contacts[i+1];
      const dx=c.clientX-a.clientX,dy=c.clientY-a.clientY,length=dx*dx+dy*dy;
      const t=length?Math.max(0,Math.min(1,((b.clientX-a.clientX)*dx+(b.clientY-a.clientY)*dy)/length)):0;
      const ux=b.clientX-a.clientX,uy=b.clientY-a.clientY,vx=c.clientX-b.clientX,vy=c.clientY-b.clientY;
      const turn=1-(ux*vx+uy*vy)/(Math.hypot(ux,uy)*Math.hypot(vx,vy)||1);
      const error=1000*turn+(b.clientX-a.clientX-dx*t)**2+(b.clientY-a.clientY-dy*t)**2+16*(b.pressure-a.pressure-(c.pressure-a.pressure)*t)**2+.0025*length;
      if(error<cost){cost=error;weakest=i;}
    }
    this.contacts.splice(weakest,1);
  }
  drain(){const result=this.contacts;this.contacts=[];return result;}
  clear(){this.contacts=[];}
}
