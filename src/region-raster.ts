import type { XYZ } from './sculpture.ts';
export type RegionTriangle={vertices:[XYZ,XYZ,XYZ];normal:XYZ};
type P=[number,number];
/** Clip a projected triangle against a unit lattice cell. Touching only a
 * boundary (zero area) must not select the neighboring cell. */
function clip(poly:P[],axis:0|1,edge:number,sign:1|-1):P[]{
  const out:P[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],da=(a[axis]-edge)*sign,db=(b[axis]-edge)*sign;
    if(da>=0)out.push(a);
    if((da>=0)!==(db>=0)){const t=da/(da-db);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}
  }
  return out;
}
export function projectedCellContact(triangle:readonly P[],u:number,v:number):P|undefined{
  let p=clip([...triangle],0,u,1);p=clip(p,0,u+1,-1);p=clip(p,1,v,1);p=clip(p,1,v+1,-1);
  if(p.length<3)return;
  let area=0;
  for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];area+=(a[0]-u)*(b[1]-v)-(b[0]-u)*(a[1]-v);}
  if(Math.abs(area)<1e-9)return;
  return [p.reduce((s,q)=>s+q[0],0)/p.length,p.reduce((s,q)=>s+q[1],0)/p.length];
}
