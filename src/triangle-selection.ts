import type {XYZ} from './sculpture.ts';

/** Topology of the actual rendered triangles. Cached per immutable geometry.
 * Weld by position so duplicated normals/UV seams do not interrupt selection. */
export class TriangleSelection {
  private edges=new Map<string,number[]>();
  private vertexIds:number[]=[];
  private built=false;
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
    for(let i=0;i<this.count;i++)for(const key of this.keys(i)){
      const list=this.edges.get(key);if(list)list.push(i);else this.edges.set(key,[i]);
    }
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
