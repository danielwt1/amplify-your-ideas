import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clayVolume, clayFrom, pristineSize, standardGrid, type Piece, type XYZ } from './sculpture.ts';
import { occupiedBounds } from './assembly.ts';
import { squaredDistances } from './distance-field.ts';
import { voxelIndex, type Volume } from './geometry.ts';
import { primitiveDistance } from './primitive-field.ts';
import { preservedClayField } from './preserved-clay.ts';

export type FieldSource = { bounds:Box3; sample:(x:number,y:number,z:number)=>number; analytic:boolean };

export { primitiveDistance } from './primitive-field.ts';

/** Sample the original clay's signed distance field, with one interpolation
 * instead of repeated binary rasterization. Include outside padding. */
function claySampler(piece:Piece,preserved?:Float32Array) {
  const grid=piece.grid??standardGrid, v=clayVolume(piece.clay??clayFrom(piece.shape),grid);
  const padded:Volume={width:v.width+2,height:v.height+2,depth:v.depth+2,
    cells:new Uint8Array((v.width+2)*(v.height+2)*(v.depth+2))};
  for(let y=0;y<v.height;y++) for(let z=0;z<v.depth;z++) {
    const i=voxelIndex(v,0,y,z);
    padded.cells.set(v.cells.subarray(i,i+v.width),voxelIndex(padded,1,y+1,z+1));
  }
  const inside=squaredDistances(padded,0),outside=squaredDistances(padded,1);
  const values=Float32Array.from(padded.cells,(c,i)=>(c?.5-Math.sqrt(inside[i]):Math.sqrt(outside[i])-.5)*grid.pitch);
  if(preserved)for(let y=0;y<v.height;y++)for(let z=0;z<v.depth;z++){
    const start=voxelIndex(v,0,y,z),target=voxelIndex(padded,1,y+1,z+1);
    for(let x=0;x<v.width;x++){
      // The preserved field is a narrow band, not a global distance field.
      // Beyond two cells it may be saturated (including empty grid padding).
      // A smooth union interprets those flat magnitudes as nearby material
      // and may fill a large rectangular region. Preserve crossing samples
      // and transition back to the Euclidean occupancy distance away from
      // the surface; do not modify the saved clay or its render reference.
      const exact=values[target+x],cached=preserved[start+x]*grid.pitch;
      const weight=Math.max(0,Math.min(1,2.5-Math.abs(exact)/grid.pitch));
      values[target+x]=exact+(cached-exact)*weight;
    }
  }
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
    const preserved=preservedClayField(piece);
    bounds=new Box3(min,max);
    if(preserved)bounds.expandByScalar(grid.pitch);
    sample=claySampler(piece,preserved);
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
