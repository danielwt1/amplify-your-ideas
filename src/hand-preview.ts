import type { Surface } from './mesh.ts';

/** GPU-ready buffer data prepared outside the UI thread. The same indexed
 * surface is used for rendering and export; no visual-only simplification. */
export type HandPreview={positions:Float32Array;indices:Uint32Array;normals:Float32Array};
export function handPreview(surface:Surface):HandPreview {
  const positions=Float32Array.from(surface.positions),indices=Uint32Array.from(surface.indices),normals=new Float32Array(positions.length);
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
    const vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    for(const at of [a,b,c]){normals[at]+=x;normals[at+1]+=y;normals[at+2]+=z;}
  }
  for(let i=0;i<normals.length;i+=3){
    const length=Math.sqrt(normals[i]**2+normals[i+1]**2+normals[i+2]**2)||1;
    normals[i]/=length;normals[i+1]/=length;normals[i+2]/=length;
  }
  return {positions,indices,normals};
}
