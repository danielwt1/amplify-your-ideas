import type { Shape, XYZ } from './sculpture.ts';

/** Continuous implicit fields; signs are exact for the primitives. Distance
 * magnitudes are conservative approximations for non-uniform shapes. */
export function primitiveDistance(shape:Shape, size:XYZ,x:number,y:number,z:number) {
  const rx=size[0]/2,ry=size[1]/2,rz=size[2]/2;
  if(shape==='cube') {
    const a=Math.abs(x)-rx,b=Math.abs(y)-ry,c=Math.abs(z)-rz;
    return Math.hypot(Math.max(a,0),Math.max(b,0),Math.max(c,0))+Math.min(Math.max(a,b,c),0);
  }
  if(shape==='sphere') {
    const n=Math.hypot(x/rx,y/ry,z/rz);
    const g=Math.hypot(x/(rx*rx),y/(ry*ry),z/(rz*rz));
    return g>1e-8?(n-1)*n/g:-Math.min(rx,ry,rz);
  }
  const radial=Math.hypot(x/rx,z/rz);
  if(shape==='torus')return (Math.hypot(radial-.68,y/ry*.32)-.32)*Math.min(rx,rz,ry/.32);
  const radius=radial>1e-8?Math.hypot(x,z)/radial:Math.min(rx,rz);
  const side=shape==='cone'?(radial-(1-y/ry)/2)*radius/Math.hypot(1,radius/(2*ry)):(radial-1)*radius;
  const cap=Math.abs(y)-ry;
  return Math.max(side,cap);
}

