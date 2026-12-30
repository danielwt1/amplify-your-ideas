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
export function contactCandidates(a: Volume,b: Volume): Placement[] {
  const dims=dimensions(a);
  if(dimensions(b).some((d,i)=>d!==dims[i])) throw new Error('Rejillas de montaje incompatibles.');
  const sources=[occupiedCells(a),occupiedCells(b)];
  const candidates: (Placement & {score:number})[]=[];
  const lateralCandidates:typeof candidates=[];
  for(const axis of [1,0,2]) {
    const profiles=sources.map(c=>profile(c,dims,axis));
    const depth=Math.max(1,Math.min(3,Math.floor(Math.min(...profiles.map(p=>p.span))*.12)));
    const u=(axis+1)%3,w=(axis+2)%3;
    const lateral: [number,number][]=[[0,0]];
    for(const fraction of [.15,.3]) {
      const du=Math.max(1,Math.round(dims[u]*fraction)),dw=Math.max(1,Math.round(dims[w]*fraction));
      lateral.push([du,0],[-du,0],[0,dw],[0,-dw]);
    }
    for(const [du,dw] of lateral) for(const sign of [1,-1]) {
      const [left,right]=sign===1?profiles:[profiles[1],profiles[0]];
      const gaps:number[]=[];
      for(let i=0;i<left.max.length;i++) {
        if(left.max[i]<0)continue;
        const x=i%dims[u]-sign*du,y=Math.floor(i/dims[u])-sign*dw;
        if(x<0||y<0||x>=dims[u]||y>=dims[w])continue;
        const j=x+y*dims[u];
        if(right.max[j]>=0)gaps.push(left.max[i]-right.min[j]+1);
      }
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
      shift[u]=du;shift[w]=dw;
      if(contact>0)(du||dw?lateralCandidates:candidates).push({shift,axis,contact,score});
    }
  }
  if(!candidates.length&&!lateralCandidates.length) throw new Error('No se encontró una zona de contacto. Prueba el encaje manual.');
  // Preserve the established preferred centered encage. Only attempt a
  // bounded set of lateral offsets if all centered candidates fail.
  return [...candidates.sort((a,b)=>b.score-a.score),...lateralCandidates.sort((a,b)=>b.score-a.score).slice(0,8)]
    .map(({shift,axis,contact})=>({shift,axis,contact}));
}

/** Search for substantial shared volume, rather than the first touching silhouette.
 * Keep both sources exposed. The candidates are deterministic and bounded. */
export function integratedContactCandidates(a: Volume,b: Volume): Placement[] {
  const as=occupiedCells(a),bs=occupiedCells(b),dims=dimensions(a);
  const smaller=Math.min(as.length,bs.length);
  const ranked: (Placement & {score:number})[]=[];
  const seen=new Set<string>();
  for(const base of contactCandidates(a,b)) {
    for(const fraction of [.2,.35,.5,.65,.8,1]) {
      const shift=[...base.shift] as XYZ;
      shift[base.axis]=Math.round(shift[base.axis]*(1-fraction));
      const key=shift.join(',');
      if(seen.has(key))continue;seen.add(key);
      let shared=0;
      for(const [bx,by,bz] of bs){
        const x=bx+shift[0],y=by+shift[1],z=bz+shift[2];
        if(x>=0&&y>=0&&z>=0&&x<dims[0]&&y<dims[1]&&z<dims[2]&&a.cells[voxelIndex(a,x,y,z)])shared++;
      }
      const ratio=shared/smaller;
      if(ratio<.06||ratio>.65)continue;
      const lateral=shift.reduce((n,v,i)=>n+(i===base.axis?0:Math.abs(v)/dims[i]),0);
      // Aim for a meaningful intersection without hiding a whole object.
      ranked.push({shift,axis:base.axis,contact:shared,score:-Math.abs(ratio-.27)-lateral*.14+(base.axis===1?.015:0)});
    }
  }
  return ranked.sort((a,b)=>b.score-a.score).slice(0,8).map(({shift,axis,contact})=>({shift,axis,contact}));
}

export function chooseContact(a:Volume,b:Volume):Placement{return contactCandidates(a,b)[0];}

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

