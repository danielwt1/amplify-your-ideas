import type { Volume } from './geometry.ts';
import { voxelIndex } from './geometry.ts';
import type { XYZ } from './sculpture.ts';

const dimensions = (v: Volume): XYZ => [v.width,v.height,v.depth];
export function occupiedCells(v: Volume): XYZ[] {
  const cells: XYZ[] = [];
  for(let y=0;y<v.height;y++) for(let z=0;z<v.depth;z++) for(let x=0;x<v.width;x++)
    if(v.cells[voxelIndex(v,x,y,z)]) cells.push([x,y,z]);
  return cells;
}

/** Each column contains the first and last occupied cell along the axis.
 * Unlike a bounding box this sees the actual silhouette, including tilted
 * surfaces, thin plates and grouped primitives. */
function profile(cells: XYZ[], dims: XYZ, axis: number) {
  const u=(axis+1)%3,w=(axis+2)%3;
  const min=new Int32Array(dims[u]*dims[w]).fill(1e6);
  const max=new Int32Array(min.length).fill(-1);
  let first=Infinity,last=-Infinity;
  for(const c of cells) {
    const i=c[u]+c[w]*dims[u];
    min[i]=Math.min(min[i],c[axis]); max[i]=Math.max(max[i],c[axis]);
    first=Math.min(first,c[axis]); last=Math.max(last,c[axis]);
  }
  return {min,max,span:last-first+1};
}

export type Placement = {shift: XYZ; axis: number; contact: number};

/** Compare six directions, favor broad contact over tip-to-tip attachment.
 * A small penetration allowance is limited by the thinner source. No source
 * primitive is individually relocated and no global rotation is imposed. */
export function chooseContact(a: Volume,b: Volume): Placement {
  const dims=dimensions(a);
  if(dimensions(b).some((d,i)=>d!==dims[i])) throw new Error('Rejillas de montaje incompatibles.');
  const sources=[occupiedCells(a),occupiedCells(b)];
  let best: (Placement & {score:number})|undefined;
  for(const axis of [1,0,2]) {
    const profiles=sources.map(c=>profile(c,dims,axis));
    const depth=Math.max(1,Math.min(3,Math.floor(Math.min(...profiles.map(p=>p.span))*.12)));
    for(const sign of [1,-1]) {
      const [left,right]=sign===1?profiles:[profiles[1],profiles[0]];
      const gaps:number[]=[];
      for(let i=0;i<left.max.length;i++)
        if(left.max[i]>=0&&right.max[i]>=0) gaps.push(left.max[i]-right.min[i]+1);
      if(!gaps.length) continue;
      gaps.sort((x,y)=>x-y);
      // A robust near-extreme avoids a single protruding voxel choosing the
      // entire alignment. Limit actual penetration, especially thin objects.
      const distance=Math.max(1,gaps[Math.floor((gaps.length-1)*.92)]-depth);
      let contact=0,deep=0;
      for(const gap of gaps) {
        const overlap=gap-distance;
        if(overlap>=-1) contact++;
        if(overlap>depth+1) deep+=overlap-depth-1;
      }
      const score=(contact-deep*1.5)*(axis===1?1.05:1);
      const shift:XYZ=[0,0,0]; shift[axis]=sign*distance;
      if(!best||score>best.score) best={shift,axis,contact,score};
    }
  }
  if(!best||best.contact===0) throw new Error('No se encontró una zona de contacto. Prueba el encaje manual.');
  return {shift:best.shift,axis:best.axis,contact:best.contact};
}

/** Translate complete sampled contributions onto one shared lattice. Padding
 * accommodates the generated seam but never crops original material. */
export function placeContact(a: Volume,b: Volume,placement: Placement,pad: number) {
  const shift=placement.shift;
  const sources=[occupiedCells(a),occupiedCells(b)];
  const min:XYZ=[Infinity,Infinity,Infinity],max:XYZ=[-Infinity,-Infinity,-Infinity];
  sources.forEach((cells,index)=>{
    for(const c of cells) for(let axis=0;axis<3;axis++){
      const n=c[axis]+(index?shift[axis]:0);
      min[axis]=Math.min(min[axis],n); max[axis]=Math.max(max[axis],n);
    }
  });
  const size=max.map((n,i)=>n-min[i]+1+2*pad) as XYZ;
  const grid={width:size[0],height:size[1],depth:size[2]};
  const volumes=sources.map((cells,index)=>{
    const result:Volume={...grid,cells:new Uint8Array(size[0]*size[1]*size[2])};
    for(const c of cells) {
      const [x,y,z]=c.map((n,i)=>n-min[i]+pad+(index?shift[i]:0));
      result.cells[voxelIndex(result,x,y,z)]=1;
    }
    return result;
  });
  return {volumes, offset:min.map(n=>n-pad) as XYZ};
}
