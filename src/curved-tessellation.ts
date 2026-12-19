import type {Surface} from './mesh.ts';
import type {XYZ} from './sculpture.ts';

export type SurfaceProjector=(x:number,y:number,z:number)=>XYZ|undefined;

/** Split shared edges only where their curved midpoint needs correction.
 * Every triangle sees the same midpoint indices, including the one- and
 * two-edge cases, so no T-junctions or new boundaries are introduced.
 * A triangle budget bounds settled-preview/export memory. */
export function tessellateCurved(surface:Surface,project:SurfaceProjector,
  options:{tolerance?:number;maxTriangles?:number;passes?:number}={}):Surface {
  const tolerance=options.tolerance??.0004,maxTriangles=options.maxTriangles??300_000,passes=options.passes??2;
  let result=surface;
  for(let pass=0;pass<passes;pass++){
    const {positions:original,indices:triangles}=result,vertices=original.length/3;
    if(triangles.length/3>=maxTriangles)break;
    const budget=Math.floor((maxTriangles-triangles.length/3)/2);
    if(budget<=0)break;
    const positions=original.slice(),indices:number[]=[],midpoints=new Map<number,number>(),eligible=new Int8Array(vertices);
    let splits=0;
    const allowed=(i:number)=>{
      if(!eligible[i]){
        const p=i*3,q=project(original[p],original[p+1],original[p+2]);
        eligible[i]=q&&Math.hypot(q[0]-original[p],q[1]-original[p+1],q[2]-original[p+2])<=.02?1:-1;
      }
      return eligible[i]===1;
    };
    const midpoint=(a:number,b:number)=>{
      const key=Math.min(a,b)*vertices+Math.max(a,b),old=midpoints.get(key);
      if(old!==undefined)return old;
      let index=-1;
      if(splits<budget&&allowed(a)&&allowed(b)){
        const p=a*3,q=b*3,x=(original[p]+original[q])/2,y=(original[p+1]+original[q+1])/2,z=(original[p+2]+original[q+2])/2;
        const curved=project(x,y,z);
        if(curved){
          const error=Math.hypot(curved[0]-x,curved[1]-y,curved[2]-z);
          if(error>tolerance&&error<.25){
            index=positions.length/3;positions.push(...curved);splits++;
          }
        }
      }
      midpoints.set(key,index);return index;
    };
    const normal=(a:number,b:number,c:number)=>{
      a*=3;b*=3;c*=3;
      const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
      const vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
      return [uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
    };
    // Discover shared midpoint candidates before triangulating. If a sharp
    // region would flip or collapse a face, reject all its candidate edges
    // for both adjacent triangles, not the entire quality pass.
    const key=(a:number,b:number)=>Math.min(a,b)*vertices+Math.max(a,b);
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
      midpoint(a,b);midpoint(b,c);midpoint(c,a);
    }
    if(!splits)break;
    const children=(a:number,b:number,c:number,emit:(u:number,v:number,w:number)=>void)=>{
      let m=midpoints.get(key(a,b))??-1,n=midpoints.get(key(b,c))??-1,p=midpoints.get(key(c,a))??-1;
      const count=Number(m>=0)+Number(n>=0)+Number(p>=0);
      if(!count){emit(a,b,c);return;}
      if(count===3){emit(a,m,p);emit(m,b,n);emit(p,n,c);emit(m,n,p);}
      else if(count===1){
        while(m<0){[a,b,c]=[b,c,a];[m,n,p]=[n,p,m];}
        emit(a,m,c);emit(m,b,c);
      }else{
        while(m<0||n<0){[a,b,c]=[b,c,a];[m,n,p]=[n,p,m];}
        emit(b,n,m);emit(a,m,c);emit(m,n,c);
      }
    };
    let safe=false;
    for(let attempt=0;attempt<6&&!safe;attempt++){
      safe=true;
      for(let i=0;i<triangles.length;i+=3){
        const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
        const edges=[key(a,b),key(b,c),key(c,a)];
        if(!edges.some(e=>(midpoints.get(e)??-1)>=0))continue;
        const ref=normal(a,b,c);let invalid=false;
        children(a,b,c,(u,v,w)=>{
          const q=normal(u,v,w);
          if(Math.hypot(...q)<1e-14||q[0]*ref[0]+q[1]*ref[1]+q[2]*ref[2]<=0)invalid=true;
        });
        if(invalid){
          safe=false;
          for(const e of edges)if((midpoints.get(e)??-1)>=0){midpoints.set(e,-1);splits--;}
        }
      }
    }
    if(!safe||!splits)break;
    const compact=original.slice(),remap=new Map<number,number>();
    const mapped=(v:number)=>{
      if(v<vertices)return v;
      const old=remap.get(v);if(old!==undefined)return old;
      const next=compact.length/3;compact.push(positions[v*3],positions[v*3+1],positions[v*3+2]);remap.set(v,next);return next;
    };
    for(let i=0;i<triangles.length;i+=3)children(triangles[i],triangles[i+1],triangles[i+2],(a,b,c)=>indices.push(mapped(a),mapped(b),mapped(c)));
    result={positions:compact,indices};
  }
  return result;
}
