import type {XYZ} from './sculpture.ts';

/** Topology of the actual rendered triangles. Cached per immutable geometry.
 * Weld by position so duplicated normals/UV seams do not interrupt selection. */
export class TriangleSelection {
  private edges=new Map<string,number[]>();
  private vertexIds:number[]=[];
  private incident=new Map<number,number[]>();
  private built=false;
  private quadChoices=new Map<number,number>();
  readonly count:number;
  private positions:ArrayLike<number>;
  private indices:ArrayLike<number>;
  constructor(positions:ArrayLike<number>,indices:ArrayLike<number>){
    this.positions=positions;this.indices=indices;
    this.count=Math.floor(indices.length/3);
  }
  private build(){
    if(this.built)return;this.built=true;
    const positions=this.positions,ids=new Map<string,number>();
    for(let i=0;i<positions.length;i+=3){
      const key=[positions[i],positions[i+1],positions[i+2]].map(n=>Math.round(n*1e6)).join(':');
      if(!ids.has(key))ids.set(key,ids.size);
      this.vertexIds.push(ids.get(key)!);
    }
    for(let i=0;i<this.count;i++){
      for(const id of new Set([0,1,2].map(j=>this.vertexIds[this.indices[i*3+j]]))){const list=this.incident.get(id);if(list)list.push(i);else this.incident.set(id,[i]);}
      for(const key of this.keys(i)){
      const list=this.edges.get(key);if(list)list.push(i);else this.edges.set(key,[i]);
    }}
  }
  private keys(face:number){
    const ids=[0,1,2].map(i=>this.vertexIds[this.indices[face*3+i]]);
    return ids.map((a,i)=>{const b=ids[(i+1)%3];return a<b?a+':'+b:b+':'+a;});
  }
  vertices(face:number):[XYZ,XYZ,XYZ]{
    return [0,1,2].map(i=>{
      const v=3*this.indices[face*3+i];return [this.positions[v],this.positions[v+1],this.positions[v+2]];
    }) as [XYZ,XYZ,XYZ];
  }
  normal(face:number):XYZ{
    const [a,b,c]=this.vertices(face),u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);
    const n:XYZ=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const l=Math.hypot(...n)||1;return n.map(x=>x/l) as XYZ;
  }
  patch(seed:number,rings:number):number[]{
    if(!Number.isInteger(seed)||seed<0||seed>=this.count)return [];
    if(rings<=0)return [seed];
    this.build();
    const seen=new Set([seed]);let frontier=[seed];
    for(let ring=0;ring<Math.min(4,Math.max(0,rings));ring++){
      const next:number[]=[];
      for(const face of frontier)for(const key of this.keys(face))for(const n of this.edges.get(key)??[]){
        if(seen.has(n)||seen.size>=1024)continue;
        seen.add(n);next.push(n);
      }
      frontier=next;
    }
    return [...seen];
  }
  vertexPatch(face:number,corner:number):number[]{
    if(face<0||face>=this.count||corner<0||corner>2)return [];
    this.build();return [...(this.incident.get(this.vertexIds[this.indices[face*3+corner]])??[])];
  }
  edgePatch(face:number,edge:number):number[]{
    if(face<0||face>=this.count||edge<0||edge>2)return [];
    this.build();return [...(this.edges.get(this.keys(face)[edge])??[])];
  }
  /** Select an explicit number of connected triangles, without resampling
   * or changing the underlying geometry. */
  patchCount(seed:number,count:number):number[]{
    if(!Number.isInteger(seed)||seed<0||seed>=this.count||!Number.isInteger(count)||count<1)return [];
    this.build();
    const limit=Math.min(1024,count),seen=new Set([seed]),queue=[seed];
    for(let i=0;i<queue.length&&queue.length<limit;i++)for(const key of this.keys(queue[i]))for(const f of this.edges.get(key)??[]){
      if(seen.has(f)||queue.length>=limit)continue;
      seen.add(f);queue.push(f);
    }
    return queue;
  }
  /** Pair neighboring triangles only when they form a convex, near-planar
   * quadrilateral. Mutual preference makes the editing units disjoint and
   * deterministic irrespective of which triangle the user touches. */
  private quadChoice(face:number):number {
    const cached=this.quadChoices.get(face);if(cached!==undefined)return cached;
    this.build();
    const n=this.normal(face),a=this.vertices(face);
    const dot=(u:XYZ,v:XYZ)=>u.reduce((sum,x,i)=>sum+x*v[i],0);
    const sub=(u:XYZ,v:XYZ)=>u.map((x,i)=>x-v[i]) as XYZ;
    const cross=(u:XYZ,v:XYZ):XYZ=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const same=(u:XYZ,v:XYZ)=>Math.hypot(...sub(u,v))<1e-6;
    let best=-1,score=-Infinity;
    for(const key of this.keys(face)){
      const adjacent=this.edges.get(key)??[];if(adjacent.length!==2)continue;
      const other=adjacent.find(f=>f!==face)!;
      const alignment=dot(n,this.normal(other));if(alignment<.97)continue;
      const b=this.vertices(other),shared=a.filter(v=>b.some(w=>same(v,w))),x=a.find(v=>!shared.some(w=>same(v,w))),y=b.find(v=>!shared.some(w=>same(v,w)));
      if(shared.length!==2||!x||!y||same(x,y))continue;
      const [u,v]=shared,diagonal=sub(v,u),opposite=sub(y,x);
      // Both diagonals cross inside the convex polygon.
      if(dot(cross(diagonal,sub(x,u)),n)*dot(cross(diagonal,sub(y,u)),n)>=-1e-18)continue;
      if(dot(cross(opposite,sub(u,x)),n)*dot(cross(opposite,sub(v,x)),n)>=-1e-18)continue;
      const edges=[sub(x,u),sub(x,v),sub(y,u),sub(y,v)].map(p=>Math.hypot(...p));
      const ratio=Math.min(...edges)/Math.max(...edges);
      const value=alignment+ratio+Math.min(1,Math.hypot(...diagonal)/(Math.max(...edges)||1))*.2;
      if(value>score+1e-9||(Math.abs(value-score)<1e-9&&other<best)){score=value;best=other;}
    }
    this.quadChoices.set(face,best);return best;
  }
  quadPatch(seed:number):number[]{
    if(!Number.isInteger(seed)||seed<0||seed>=this.count)return [];
    const other=this.quadChoice(seed);
    return other>=0&&this.quadChoice(other)===seed?[seed,other].sort((a,b)=>a-b):[seed];
  }
  /** Flat connected surface selection. A sharp crease is a boundary,
   * and oversized selections are rejected rather than silently truncated. */
  planarPatch(seed:number,limit=1024):{faces:number[];truncated:boolean}{
    if(!Number.isInteger(seed)||seed<0||seed>=this.count)return {faces:[],truncated:false};
    this.build();
    const normal=this.normal(seed),origin=this.vertices(seed)[0],seen=new Set([seed]),queue=[seed];
    if(Math.hypot(...normal)<.99)return {faces:[seed],truncated:false};
    // Coplanarity measured in local units, tolerant of render float error.
    const extent=Math.max(1,...origin.map(Math.abs)),tol=extent*1e-5;
    for(let i=0;i<queue.length;i++)for(const key of this.keys(queue[i]))for(const f of this.edges.get(key)??[]){
      if(seen.has(f))continue;
      const n=this.normal(f);
      if(n.reduce((sum,v,j)=>sum+v*normal[j],0)<.9999)continue;
      if(this.vertices(f).some(p=>Math.abs(p.reduce((sum,v,j)=>sum+(v-origin[j])*normal[j],0))>tol))continue;
      if(queue.length>=limit)return {faces:[],truncated:true};
      seen.add(f);queue.push(f);
    }
    return {faces:queue,truncated:false};
  }
  /** Samples at lattice resolution, not just triangle centers (large faces
   * must edit their entire visible surface). Bounded for very large triangles. */
  samples(face:number,pitch:number):XYZ[]{
    const [a,b,c]=this.vertices(face);
    const distance=(x:XYZ,y:XYZ)=>Math.hypot(...x.map((n,i)=>n-y[i]));
    const steps=Math.min(64,Math.max(1,Math.ceil(Math.max(distance(a,b),distance(b,c),distance(c,a))/pitch)));
    const points:XYZ[]=[];
    for(let i=0;i<=steps;i++)for(let j=0;j<=steps-i;j++){
      const u=(i+1/3)/(steps+1),v=(j+1/3)/(steps+1);
      points.push(a.map((n,k)=>n+(b[k]-n)*u+(c[k]-n)*v) as XYZ);
    }
    return points;
  }
}
