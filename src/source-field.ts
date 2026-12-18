import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clayVolume, clayFrom, pristineSize, standardGrid, type Piece, type XYZ, type Shape } from './sculpture.ts';
import { occupiedBounds } from './assembly.ts';
import { squaredDistances } from './distance-field.ts';
import { voxelIndex, type Volume } from './geometry.ts';

export type FieldSource = { bounds:Box3; sample:(x:number,y:number,z:number)=>number; analytic:boolean };

/** Continuous implicit fields; signs are exact for the primitives. Distance
 * magnitudes are conservative approximations for non-uniform shapes. */
export function primitiveDistance(shape:Shape, size:XYZ,x:number,y:number,z:number) {
  const [rx,ry,rz]=size.map(n=>n/2);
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

/** Sample the original clay's signed distance field, with one interpolation
 * instead of repeated binary rasterization. Include outside padding. */
function claySampler(piece:Piece) {
  const grid=piece.grid??standardGrid, v=clayVolume(piece.clay??clayFrom(piece.shape),grid);
  const padded:Volume={width:v.width+2,height:v.height+2,depth:v.depth+2,
    cells:new Uint8Array((v.width+2)*(v.height+2)*(v.depth+2))};
  for(let y=0;y<v.height;y++) for(let z=0;z<v.depth;z++) {
    const i=voxelIndex(v,0,y,z);
    padded.cells.set(v.cells.subarray(i,i+v.width),voxelIndex(padded,1,y+1,z+1));
  }
  const inside=squaredDistances(padded,0),outside=squaredDistances(padded,1);
  const values=Float32Array.from(padded.cells,(c,i)=>(c?.5-Math.sqrt(inside[i]):Math.sqrt(outside[i])-.5)*grid.pitch);
  return (x:number,y:number,z:number)=>{
    const fx=(x-grid.origin[0])/grid.pitch+.5,fy=(y-grid.origin[1])/grid.pitch+.5,fz=(z-grid.origin[2])/grid.pitch+.5;
    const cx=Math.max(0,Math.min(padded.width-1.000001,fx)),cy=Math.max(0,Math.min(padded.height-1.000001,fy)),cz=Math.max(0,Math.min(padded.depth-1.000001,fz));
    const ix=Math.floor(cx),iy=Math.floor(cy),iz=Math.floor(cz);
    const tx=cx-ix,ty=cy-iy,tz=cz-iz;
    let sum=0;
    for(let dy=0;dy<2;dy++) for(let dz=0;dz<2;dz++) for(let dx=0;dx<2;dx++)
      sum+=values[voxelIndex(padded,ix+dx,iy+dy,iz+dz)]*(dx?tx:1-tx)*(dy?ty:1-ty)*(dz?tz:1-tz);
    return sum+Math.hypot(fx-cx,fy-cy,fz-cz)*grid.pitch;
  };
}
export function fieldSource(piece:Piece):FieldSource {
  const size=pristineSize(piece);
  const pose=new Matrix4().compose(new Vector3(...piece.position),new Quaternion().setFromEuler(new Euler(...piece.rotation)),new Vector3(...piece.scale));
  const inverse=pose.clone().invert(), local=new Vector3();
  let bounds:Box3, sample:(x:number,y:number,z:number)=>number;
  if(size) {
    const half=new Vector3(...size).multiplyScalar(.5);
    bounds=new Box3(half.clone().negate(),half);
    const scaled=size.map((n,i)=>n*piece.scale[i]) as XYZ;
    sample=(x,y,z)=>primitiveDistance(piece.shape,scaled,x*piece.scale[0],y*piece.scale[1],z*piece.scale[2]);
  } else {
    const grid=piece.grid??standardGrid, b=occupiedBounds(clayVolume(piece.clay??clayFrom(piece.shape),grid));
    const min=new Vector3(...b.min).multiplyScalar(grid.pitch).add(new Vector3(...grid.origin));
    const max=new Vector3(...b.max).addScalar(1).multiplyScalar(grid.pitch).add(new Vector3(...grid.origin));
    bounds=new Box3(min,max);
    sample=claySampler(piece);
  }
  // For edited nonuniformly scaled material use an upper distance bound:
  // a flattened axis must not inflate the seam laterally.
  const scale=size?1:Math.max(...piece.scale);
  return {bounds:bounds.applyMatrix4(pose),analytic:!!size,sample(x,y,z){
    local.set(x,y,z).applyMatrix4(inverse);
    return sample(local.x,local.y,local.z)*scale;
  }};
}
export function groupField(pieces:Piece[]) {
  const sources=pieces.map(fieldSource), bounds=new Box3();
  for(const source of sources) bounds.union(source.bounds);
  const size=bounds.getSize(new Vector3()).toArray() as XYZ, center=bounds.getCenter(new Vector3()).toArray() as XYZ;
  return {size,center,analyticCount:sources.filter(s=>s.analytic).length,sample(x:number,y:number,z:number){
    let value=Infinity;
    for(const s of sources) value=Math.min(value,s.sample(x,y,z));
    return value;
  }};
}
