import {projectedCellContact,type RegionTriangle} from './region-raster.ts';
import {regionAffine} from './region-interaction.ts';
import {primitiveDistance} from './primitive-field.ts';
import {preservedClayData} from './preserved-clay.ts';
import {squaredDistances} from './distance-field.ts';
import {handWarp,reflectHandGesture,type HandGesture} from './hand-deformation.ts';
import {encodeSurfaceField,quantizeSurfaceField,editedReferenceTags,encodeReferenceTags,decodeSurfaceField,decodeReferenceTags,decodeEdgeRoots,encodeEdgeRoots,edgeRootKey,referenceOffset,type SurfaceReference} from './surface-reference.ts';
import { occupied, voxelIndex, countComponents, type Volume } from './geometry.ts';

export type Shape = 'sphere' | 'cube' | 'cylinder' | 'cone' | 'torus';
export type XYZ = [number, number, number];
export type Participant = 'A' | 'B';
export type ClayGrid = { dimensions: XYZ; origin: XYZ; pitch: number };
export type Piece = {
  id: string;
  shape: Shape;
  position: XYZ;
  rotation: XYZ;
  scale: XYZ;
  name?: string;
  group?: string;
  clay?: Uint8Array;
  grid?: ClayGrid;
  baseSize?: XYZ;
  surfaceReference?:SurfaceReference;
};

export const shapes: Record<Shape, string> = { sphere: 'Esfera', cube: 'Cubo', cylinder: 'Cilindro', cone: 'Cono', torus:'Toroide' };
export const resolution = 28;
export const claySize = 2.8;
const cellCount = resolution ** 3;
const cellSize = claySize / resolution;
export const standardGrid: ClayGrid = {
  dimensions: [resolution, resolution, resolution], origin: [-claySize / 2, -claySize / 2, -claySize / 2], pitch: cellSize,
};

function point(i: number): number { return (i + .5) * cellSize - claySize / 2; }
function index(x: number, y: number, z: number): number { return (y * resolution + z) * resolution + x; }

export function newPiece(shape: Shape, existing: number): Piece {
  return {
    id: crypto.randomUUID(), shape, position: [existing ? (existing % 5) * .42 : 0, .76, 0],
    rotation: [0, 0, 0], scale: [1, 1, 1],
  };
}

export function clayFrom(shape: Shape): Uint8Array {
  const cells = new Uint8Array(cellCount);
  for (let y = 0; y < resolution; y++) {
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) {
        const px = point(x), py = point(y), pz = point(z);
        const r = Math.hypot(px, pz);
        const occupied = shape === 'sphere' ? Math.hypot(px, py, pz) <= .75 :
          shape === 'cube' ? Math.max(Math.abs(px), Math.abs(py), Math.abs(pz)) <= .68 :
          shape === 'cylinder' ? Math.abs(py) <= .7 && r <= .64 :
          shape === 'torus' ? Math.hypot(r/.7-.68,py/.5*.32)<=.32 :
          Math.abs(py) <= .7 && r <= .65 * (.7 - py) / 1.4;
        cells[index(x, y, z)] = Number(occupied);
      }
    }
  }
  return cells;
}

export function clayVolume(cells: Uint8Array, grid = standardGrid): Volume {
  const [width, height, depth] = grid.dimensions;
  return { width, height, depth, cells };
}

export function joinedPiece(volume: Volume, origin: XYZ, pitch: number, encodedReference?:string, referenceTags?:string,referenceRoots?:string): Piece {
  const sourceDimensions: XYZ = [volume.width, volume.height, volume.depth];
  if (sourceDimensions.some(value => value > maxGridAxis)) throw new Error('La unión supera el límite de detalle de arcilla.');
  const padding = sourceDimensions.map(value => Math.min(Math.ceil(.75 / pitch), Math.floor((maxGridAxis - value) / 2))) as XYZ;
  const dimensions = sourceDimensions.map((value, axis) => value + padding[axis] * 2) as XYZ;
  const center = origin.map((value, axis) => value + ([volume.width, volume.height, volume.depth][axis] * pitch) / 2) as XYZ;
  const clay = new Uint8Array(dimensions[0] * dimensions[1] * dimensions[2]);
  const grid: ClayGrid = { dimensions, origin: dimensions.map(value => -value * pitch / 2) as XYZ, pitch };
  const padded = clayVolume(clay, grid);
  for (let y = 0; y < volume.height; y++) for (let z = 0; z < volume.depth; z++) {
    const start = voxelIndex(volume, 0, y, z);
    clay.set(volume.cells.subarray(start, start + volume.width), voxelIndex(padded, padding[0], y + padding[1], z + padding[2]));
  }
  const surfaceReference=encodedReference?{grid:{dimensions:sourceDimensions,origin:origin.map((n,i)=>n-center[i]) as XYZ,pitch},encoded:encodedReference,...(referenceTags?{tags:referenceTags}:{}),...(referenceRoots?{roots:referenceRoots}:{})}:undefined;
  return { ...newPiece('cube', 0), position: center, clay, grid, ...(surfaceReference?{surfaceReference}:{}) };
}

export function brushClay(cells: Uint8Array, center: XYZ, radius: number, add: boolean, grid = standardGrid): boolean {
  const minimum = center.map((value, axis) => Math.max(0, Math.floor((value - radius - grid.origin[axis]) / grid.pitch)));
  const maximum = center.map((value, axis) => Math.min(grid.dimensions[axis] - 1, Math.floor((value + radius - grid.origin[axis]) / grid.pitch)));
  const volume = clayVolume(cells, grid);
  const axisPoint = (value: number, axis: number) => grid.origin[axis] + (value + .5) * grid.pitch;
  const ink = Number(add);
  let changed = false;
  for (let y = minimum[1]; y <= maximum[1]; y++) {
    for (let z = minimum[2]; z <= maximum[2]; z++) {
      for (let x = minimum[0]; x <= maximum[0]; x++) {
        const target = voxelIndex(volume, x, y, z);
        if (cells[target] !== ink && Math.hypot(axisPoint(x, 0) - center[0], axisPoint(y, 1) - center[1], axisPoint(z, 2) - center[2]) <= radius) {
          cells[target] = ink;
          changed = true;
        }
      }
    }
  }
  return changed;
}

/** Existing v1 occupancy with twice the linear resolution when starting a new shape.
 * Keep the editable field separate from the derived render mesh. Sizes are chosen
 * before insertion; large pieces use a coarser pitch instead of silently clipping.
 */
export const detailPitch = .05;
const maxGridAxis = 128;
export type ClayBrush = 'add' | 'carve' | 'smooth' | 'pull' | 'pinch' | 'flatten' | 'drill';
export type ClaySymmetry = 'none' | 'x' | 'y' | 'z';
export type ClayBrushOptions = {
  tool: ClayBrush;
  radius: number;
  strength: number;
  falloff: number;
  /** Ratio of brush extent along the surface normal; 1 preserves original behavior. */
  depth?: number;
  normal?: XYZ;
  direction?: XYZ;
  symmetry?: ClaySymmetry;
};
type Field = { grid: ClayGrid; clay: Uint8Array };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const product = (values: XYZ) => values[0] * values[1] * values[2];
const normalized = (v: XYZ | undefined, fallback: XYZ): XYZ => {
  const length = v ? Math.hypot(...v) : 0;
  return v && Number.isFinite(length) && length > 1e-8
    ? v.map(value => value / length) as XYZ : fallback;
};
const defaultSize: Record<Shape, XYZ> = {
  sphere: [1.5, 1.5, 1.5], cube: [1.4, 1.4, 1.4],
  cylinder: [1.28, 1.4, 1.28], cone: [1.3, 1.4, 1.3], torus:[1.4,1,1.4],
};

export function parameterGrid(size:XYZ):ClayGrid {
  if (!size.every(value => Number.isFinite(value) && value >= .1 && value <= 16)) {
    throw new Error('Las dimensiones de la arcilla deben estar entre 0,1 y 16.');
  }
  const pitch = Math.max(detailPitch, Math.max(...size) / (maxGridAxis - 18));
  // Slight padding avoids a reallocation on the first brush stroke.
  const dimensions = size.map(value => Math.min(maxGridAxis, Math.ceil(value / pitch) + 16)) as XYZ;
  return { dimensions, origin: dimensions.map(value => -value * pitch / 2) as XYZ, pitch };
}

function baseField(shape: Shape, size: XYZ): Field {
  const grid=parameterGrid(size),{dimensions,pitch}=grid;
  const clay = new Uint8Array(product(dimensions));
  let index = 0;
  for (let y = 0; y < dimensions[1]; y++) {
    const py = (grid.origin[1] + (y + .5) * pitch) * 2 / size[1];
    for (let z = 0; z < dimensions[2]; z++) {
      const pz = (grid.origin[2] + (z + .5) * pitch) * 2 / size[2];
      for (let x = 0; x < dimensions[0]; x++, index++) {
        const px = (grid.origin[0] + (x + .5) * pitch) * 2 / size[0];
        const radial = px * px + pz * pz;
        const coneRadius = (1 - py) / 2;
        clay[index] = Number(shape === 'sphere' ? radial + py * py <= 1 :
          shape === 'cube' ? Math.max(Math.abs(px), Math.abs(py), Math.abs(pz)) <= 1 :
          shape === 'cylinder' ? Math.abs(py) <= 1 && radial <= 1 :
          shape === 'torus' ? Math.hypot(Math.sqrt(radial)-.68,py*.32)<=.32 :
          Math.abs(py) <= 1 && radial <= coneRadius * coneRadius);
      }
    }
  }
  return { grid, clay };
}

export function makeClayBase(shape: Shape, existing: number, dimensions: XYZ = defaultSize[shape]): Piece {
  const piece = newPiece(shape, existing);
  piece.position[1] = dimensions[1] / 2;
  const field=baseField(shape, dimensions);
  if(!field.clay.includes(1))throw Error('La figura es demasiado delgada para la resolución de arcilla. Aumenta el espesor.');
  return Object.assign(piece, field, {baseSize:[...dimensions] as XYZ});
}

// Keep only a few private immutable reference templates. Rebuilding a whole
// parametric volume every frame just to detect a changed cell is unnecessary.
const referenceBases = new Map<string, Field>();
function referenceBase(shape: Shape, size: XYZ): Field {
  const key=JSON.stringify([shape,size]);
  const previous=referenceBases.get(key);
  if(previous) { referenceBases.delete(key); referenceBases.set(key,previous); return previous; }
  const template=baseField(shape,size);
  referenceBases.set(key,template);
  if(referenceBases.size>4)referenceBases.delete(referenceBases.keys().next().value!);
  return template;
}

/** Recover analytic geometry only when every stored cell matches its base.
 * This also recognizes old unmodified parameterized drafts. Never undo a brush. */
export function pristineSize(piece: Piece): XYZ | undefined {
  if(piece.surfaceReference)return undefined;
  if(!piece.clay) return defaultSize[piece.shape].slice() as XYZ;
  if(!piece.grid) return undefined;
  const g=piece.grid;
  const inferred=g.dimensions.map(n=>(n-16)*g.pitch) as XYZ;
  const candidates=piece.baseSize?[piece.baseSize]:[inferred,inferred.map(n=>Math.round(n*10)/10) as XYZ];
  for(const size of candidates) {
    if(!size.every(n=>n>=.1&&n<=16)) continue;
    const expected=referenceBase(piece.shape,size);
    if(expected.grid.pitch!==g.pitch||expected.grid.dimensions.some((n,i)=>n!==g.dimensions[i])||
      expected.grid.origin.some((n,i)=>Math.abs(n-g.origin[i])>1e-8)) continue;
    if(expected.clay.length===piece.clay.length&&expected.clay.every((n,i)=>n===piece.clay![i])) return [...size] as XYZ;
  }
  return undefined;
}

/** Convert old v1 brush data without resampling away occupied regions.
 * Repeating cells preserves the old occupancy exactly, while subsequent edits use
 * the finer lattice. Already editable joined pieces keep their original pitch.
 */
function editableField(piece: Piece): Field {
  if (piece.clay && piece.grid) return { clay: piece.clay, grid: piece.grid };
  if (!piece.clay) return baseField(piece.shape, defaultSize[piece.shape]);
  const pitch = detailPitch;
  const dimensions = standardGrid.dimensions.map(value => value * 2) as XYZ;
  const clay = new Uint8Array(product(dimensions));
  let index = 0;
  for (let y = 0; y < dimensions[1]; y++)
    for (let z = 0; z < dimensions[2]; z++)
      for (let x = 0; x < dimensions[0]; x++, index++) {
        clay[index] = piece.clay[((y >> 1) * resolution + (z >> 1)) * resolution + (x >> 1)];
      }
  return { grid: { dimensions, origin: [...standardGrid.origin], pitch }, clay };
}

/** Extend only as many cells as required for the gesture, conserving all existing
 * occupied physical locations. A failed extension leaves the piece unchanged.
 */
function fieldGrowth(grid:ClayGrid,min:XYZ,max:XYZ){
  const prefix = min.map((value, axis) => Math.max(0, Math.ceil((grid.origin[axis] - value) / grid.pitch-1e-8))) as XYZ;
  const suffix = max.map((value, axis) => Math.max(0, Math.ceil((value - grid.origin[axis]) / grid.pitch - grid.dimensions[axis]-1e-8))) as XYZ;
  const dimensions = grid.dimensions.map((value, axis) => value + prefix[axis] + suffix[axis]) as XYZ;
  const origin = grid.origin.map((value, axis) => value - prefix[axis] * grid.pitch) as XYZ;
  if (dimensions.some(value => value > maxGridAxis) || origin.some(value => Math.abs(value) > 160)) {
    throw new Error('Alcanzaste el límite de volumen de esta pieza. Reduce el pincel o añade otra pieza.');
  }
  return {prefix,suffix,grid:{dimensions,origin,pitch:grid.pitch}};
}
function extendField(field: Field, min: XYZ, max: XYZ): Field {
  const {grid,clay}=field,{prefix,suffix,grid:expandedGrid}=fieldGrowth(grid,min,max);
  if (![...prefix, ...suffix].some(Boolean)) return field;
  const {dimensions}=expandedGrid;
  const expanded = new Uint8Array(product(dimensions));
  const target = clayVolume(expanded, expandedGrid);
  const source = clayVolume(clay, grid);
  for (let y = 0; y < source.height; y++) for (let z = 0; z < source.depth; z++) {
    const row = voxelIndex(source, 0, y, z);
    expanded.set(clay.subarray(row, row + source.width), voxelIndex(target, prefix[0], y + prefix[1], z + prefix[2]));
  }
  return { grid: expandedGrid, clay: expanded };
}

type Stamp = { point: XYZ; normal: XYZ; direction: XYZ };

function influence(distance: number, radius: number, falloff: number): number {
  const t = clamp(1 - distance / radius, 0, 1);
  if (t <= 0) return 0;
  if (falloff < .001) return 1;
  const softness = clamp(t / falloff, 0, 1);
  return softness * softness * (3 - 2 * softness);
}

function sampled(volume: Volume, grid: ClayGrid, x: number, y: number, z: number): number {
  // Trilinear inverse sampling avoids directly moving voxels (which leaves
  // holes for elongation and collisions for contraction).
  x = (x - grid.origin[0]) / grid.pitch - .5;
  y = (y - grid.origin[1]) / grid.pitch - .5;
  z = (z - grid.origin[2]) / grid.pitch - .5;
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const dx = x - ix, dy = y - iy, dz = z - iz;
  let result = 0;
  for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) {
    if (occupied(volume, ix + i, iy + j, iz + k))
      result += (i ? dx : 1 - dx) * (j ? dy : 1 - dy) * (k ? dz : 1 - dz);
  }
  return result >= .5 ? 1 : 0;
}

/** Immutable starting field and continuous source, reused during the gesture. */
export function prepareHandSource(piece:Piece){
  const field=editableField(piece),{grid,clay}=field,volume=clayVolume(clay,grid);
  const exact=pristineSize(piece);
  let signed:Float32Array|undefined;
  if(!exact){
    const preserved=preservedClayData({...piece,grid,clay});
    if(preserved)signed=Float32Array.from(preserved.signed,v=>v*grid.pitch);
    else {
      const inside=squaredDistances(volume,1),outside=squaredDistances(volume,0);
      signed=Float32Array.from(clay,(v,i)=>(v?-1:1)*Math.max(.5,Math.sqrt(v?outside[i]:inside[i])-.5)*grid.pitch);
    }
  }
  const tags=editedReferenceTags({...piece,grid,clay});
  function sampleDistance(p:XYZ){
    if(exact)return primitiveDistance(piece.shape,exact,...p);
    const x=(p[0]-grid.origin[0])/grid.pitch-.5,y=(p[1]-grid.origin[1])/grid.pitch-.5,z=(p[2]-grid.origin[2])/grid.pitch-.5;
    const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),dx=x-ix,dy=y-iy,dz=z-iz;
    const {width,height,depth}=volume,values=signed!;
    // Most inverse samples are inside the existing grid. Read the eight
    // neighboring values directly instead of allocating and checking 8 tuples.
    if(ix>=0&&iy>=0&&iz>=0&&ix+1<width&&iy+1<height&&iz+1<depth){
      const i=(iy*depth+iz)*width+ix,row=width,layer=width*depth;
      const a=values[i]+(values[i+1]-values[i])*dx,b=values[i+row]+(values[i+row+1]-values[i+row])*dx;
      const c=values[i+layer]+(values[i+layer+1]-values[i+layer])*dx,d=values[i+layer+row]+(values[i+layer+row+1]-values[i+layer+row])*dx;
      const q=a+(b-a)*dz,r=c+(d-c)*dz;
      return q+(r-q)*dy;
    }
    let result=0;
    for(let k=0;k<=1;k++)for(let j=0;j<=1;j++)for(let i=0;i<=1;i++){
      const xx=ix+i,yy=iy+j,zz=iz+k;
      const value=xx<0||yy<0||zz<0||xx>=width||yy>=height||zz>=depth?2*grid.pitch:values[(yy*depth+zz)*width+xx];
      result+=value*(i?dx:1-dx)*(j?dy:1-dy)*(k?dz:1-dz);
    }
    return result;
  }
  function tagAt(p:XYZ){
    if(!tags)return 128;
    const [x,y,z]=p.map((n,i)=>Math.floor((n-grid.origin[i])/grid.pitch));
    return x<0||y<0||z<0||x>=volume.width||y>=volume.height||z>=volume.depth?128:tags[voxelIndex(volume,x,y,z)]||128;
  }
  // Cache the immutable narrow band and occupied bounds once per drag.
  // Empty padding never needs inverse sampling.
  const lo:XYZ=[Infinity,Infinity,Infinity],hi:XYZ=[-Infinity,-Infinity,-Infinity];
  const band=new Float32Array(clay.length);
  const [w,h,d]=grid.dimensions;
  for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++){
    const i=(y*d+z)*w+x;
    const p:XYZ=[grid.origin[0]+(x+.5)*grid.pitch,grid.origin[1]+(y+.5)*grid.pitch,grid.origin[2]+(z+.5)*grid.pitch];
    const n=exact?sampleDistance(p):signed![i];
    band[i]=clay[i]?Math.min(-1e-7,n):Math.max(1e-7,n);
    if(clay[i])for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p[a]);hi[a]=Math.max(hi[a],p[a]);}
  }
  return {field,sampleDistance,tagAt,hasTags:Boolean(tags),tags,band,lo,hi};

}
export type HandSource=ReturnType<typeof prepareHandSource>;

/** Deform the continuous implicit surface with an inverse warp and derive
 * occupancy and reference from that same field. No separate decorative mesh.
 * The encoded reference is saved in native files and consumed by STL export.
 */
export function deformClayByHand(piece:Piece,gesture:HandGesture,symmetry:ClaySymmetry='none',prepared?:HandSource):boolean{
  const {radius,strength,falloff}=gesture;
  if(!['grab','press','stretch','bend','squeeze','twist','pair'].includes(gesture.mode)||
     ![...gesture.anchor,...gesture.normal,...gesture.tangent,...gesture.delta,gesture.horizontal,gesture.vertical,radius,strength,falloff].every(Number.isFinite)||
     (gesture.mode==='pair'&&(!gesture.pair||![gesture.pair.logScale,gesture.pair.angle].every(Number.isFinite)))||
     radius<.05||radius>4||strength<0||strength>1||falloff<0||falloff>1)throw Error('Los parámetros de las manos no son válidos.');
  const axis=['x','y','z'].indexOf(symmetry);
  if(!handWarp(gesture).active)return false;
  const baseline=prepared??prepareHandSource(piece);
  const originalGrid=baseline.field.grid,pitch=originalGrid.pitch;
  // Reserve only the occupied envelope plus a conservative displacement/band.
  // If it cannot fit, reduce force progressively rather than aborting a drag.
  let effective=gesture,gestures:HandGesture[]=[],warps:ReturnType<typeof handWarp>[]=[];
  let min:XYZ=[0,0,0],max:XYZ=[0,0,0];
  let fits=false;
  for(let attempt=0;attempt<10;attempt++){
    gestures=axis<0?[effective]:[effective,reflectHandGesture(effective,axis)];
    warps=gestures.map(handWarp);
    if(!warps[0].active)return false;
    const reach=warps[0].reach,margin=pitch*5;
    min=effective.anchor.map((_,i)=>Math.max(baseline.lo[i]+Math.min(...warps.map(w=>w.shiftMin[i]))-margin,Math.min(...gestures.map(g=>g.anchor[i]))-reach-pitch)) as XYZ;
    max=effective.anchor.map((_,i)=>Math.min(baseline.hi[i]+Math.max(...warps.map(w=>w.shiftMax[i]))+margin,Math.max(...gestures.map(g=>g.anchor[i]))+reach+pitch)) as XYZ;
    if(min.some((n,i)=>n>max[i]))return false;
    fits=min.every((n,i)=>originalGrid.dimensions[i]+Math.max(0,Math.ceil((originalGrid.origin[i]-n)/pitch))+Math.max(0,Math.ceil((max[i]-originalGrid.origin[i])/pitch-originalGrid.dimensions[i]))<=maxGridAxis);
    if(fits)break;
    effective={...effective,strength:effective.strength*.65};
  }
  if(!fits)return false;
  const {grid,clay}=extendField(baseline.field,min,max),volume=clayVolume(clay,grid);
  const result=clay.slice(),signed=new Float32Array(clay.length).fill(2*pitch);
  const tags=baseline.hasTags?new Uint8Array(clay.length):undefined;
  const [w,h,d]=grid.dimensions,[ow,oh,od]=originalGrid.dimensions;
  const offset=originalGrid.origin.map((n,i)=>Math.round((n-grid.origin[i])/pitch));
  for(let y=0;y<oh;y++)for(let z=0;z<od;z++){
    const i=(y*od+z)*ow,j=((y+offset[1])*d+z+offset[2])*w+offset[0];
    signed.set(baseline.band.subarray(i,i+ow),j);
    if(tags&&baseline.tags)tags.set(baseline.tags.subarray(i,i+ow),j);
  }
  const lower=min.map((n,i)=>Math.max(0,Math.floor((n-grid.origin[i])/pitch)));
  const upper=max.map((n,i)=>Math.min(grid.dimensions[i]-1,Math.ceil((n-grid.origin[i])/pitch)));
  // Local volume compensation: shift the implicit boundary only inside the
  // hand influence. Rank candidate crossings to match the starting voxel
  // count; constrain the correction so it cannot overwhelm the gesture.
  const scores:number[]=[],indices:number[]=[],weights:number[]=[],sourceTags:number[]=[];
  let targetCount=0,rawCount=0;
  const correctionLimit=Math.min(3*pitch,effective.radius*.22);
  for(let y=lower[1];y<=upper[1];y++)for(let z=lower[2];z<=upper[2];z++)for(let x=lower[0];x<=upper[0];x++){
    const p:XYZ=[grid.origin[0]+(x+.5)*pitch,grid.origin[1]+(y+.5)*pitch,grid.origin[2]+(z+.5)*pitch];
    const a=warps[0].weight(p),b=warps[1]?.weight(p)??0,weight=Math.max(a,b);
    if(!weight)continue;
    let source:XYZ;
    if(a&&b){
      const u=warps[0].inverse(p),v=warps[1].inverse(p);
      // Overlapping mirrored influences blend continuously, including an
      // anchor exactly on the plane. Opposed motions vanish at the seam.
      let mix=a/(a+b);
      if(Math.abs(effective.anchor[axis])<1e-8){
        const direction=Math.sign(effective.delta[axis]||effective.normal[axis]||effective.tangent[axis]||1);
        const t=clamp(.5+p[axis]*direction/(4*pitch),0,1);
        mix=t*t*(3-2*t);
      }
      source=u.map((n,i)=>n*mix+v[i]*(1-mix)) as XYZ;
    }else source=(a?warps[0]:warps[1]).inverse(p);
    const i=voxelIndex(volume,x,y,z),distance=baseline.sampleDistance(source);
    const score=Math.round(distance/weight/pitch*1e6)*pitch/1e6;
    targetCount+=clay[i];rawCount+=Number(score<=0);
    signed[i]=distance;indices.push(i);weights.push(weight);
    if(Math.abs(score)<=correctionLimit)scores.push(score);
    if(tags)sourceTags.push(baseline.tagAt(source));
  }
  let correction=0;
  if(rawCount!==targetCount&&scores.length){
    scores.sort((a,b)=>a-b);
    const zero=scores.findIndex(n=>n>0),base=zero<0?scores.length:zero;
    const desired=Math.max(0,Math.min(scores.length,base+targetCount-rawCount));
    // Equal crossings (especially mirrored pairs) must move together.
    let edge=desired===0?-correctionLimit:desired===scores.length?correctionLimit:(scores[desired-1]+scores[desired])/2;
    if(desired>0&&desired<scores.length&&scores[desired-1]===scores[desired]){
      let lo=desired-1,hi=desired;
      while(lo>0&&scores[lo-1]===edge)lo--;
      while(hi+1<scores.length&&scores[hi+1]===edge)hi++;
      if(desired-lo<hi+1-desired)edge=lo? (scores[lo-1]+edge)/2:Math.max(-correctionLimit,edge-pitch/1e6);
    }
    correction=clamp(edge,-correctionLimit,correctionLimit);
  }
  let changed=false;
  for(let n=0;n<indices.length;n++){
    const i=indices[n],distance=signed[i]-correction*weights[n];
    const value=Number(Math.round(signed[i]/weights[n]/pitch*1e6)*pitch/1e6<=correction);
    result[i]=value;signed[i]=value?Math.min(-1e-7,distance):Math.max(1e-7,distance);
    if(tags)tags[i]=value?sourceTags[n]:0;
    if(value!==clay[i])changed=true;
  }
  if(!changed)return false;
  if(!result.includes(1))return false;

  const encoded=encodeSurfaceField(quantizeSurfaceField(clayVolume(result,grid),signed,grid.pitch));
  const retainedRoots=new Map<number,number>();
  const ref=piece.surfaceReference;
  if(ref?.roots){
    const shift=referenceOffset(ref.grid,grid);
    if(shift){
      const [rw,,rd]=ref.grid.dimensions;
      for(const [key,fraction] of decodeEdgeRoots(ref.roots,product(ref.grid.dimensions))){
        const id=Math.floor(key/27),dir=key%27,x=id%rw,y=Math.floor(id/(rw*rd)),z=Math.floor(id/rw)%rd;
        const ax=x+shift[0],ay=y+shift[1],az=z+shift[2],bx=ax+dir%3-1,by=ay+Math.floor(dir/9)-1,bz=az+Math.floor(dir/3)%3-1;
        const world=(x:number,y:number,z:number):XYZ=>[grid.origin[0]+(x+.5)*pitch,grid.origin[1]+(y+.5)*pitch,grid.origin[2]+(z+.5)*pitch];
        if(warps.some(w=>w.weight(world(ax,ay,az))||w.weight(world(bx,by,bz))))continue;
        retainedRoots.set(edgeRootKey(w,d,ax,ay,az,bx,by,bz),fraction);
      }
    }
  }
  const reference:SurfaceReference={grid,encoded,...(tags?{tags:encodeReferenceTags(tags)}:{}),...(retainedRoots.size?{roots:encodeEdgeRoots(retainedRoots)}:{})};
  piece.grid=grid;piece.clay=result;piece.surfaceReference=reference;delete piece.baseSize;
  return true;
}

/** Radius of the intersection of the brush stamp with its tangent plane.
 * Used by the viewport so low-intensity add/carve does not promise a wider cut
 * than the actual spherical cap. The voxel surface may deviate by one cell.
 */
export function brushFootprintRadius(tool: ClayBrush, radius: number, strength: number, falloff: number): number {
  if (tool === 'drill') return radius*(1-clamp(falloff,0,1)*.18)*Math.sqrt(clamp(strength,0,1));
  if (tool !== 'add' && tool !== 'carve') return radius;
  const s = clamp(strength, 0, 1);
  const stampRadius = radius * (1 - clamp(falloff, 0, 1) * .18);
  return stampRadius * Math.sqrt(1 - (1 - s) ** 2);
}

/** Traverse only a narrow conservative cross-section of the finite bore.
 * The final cylinder membership test is identical to the old full-box scan. */
function drillField(grid:ClayGrid,clay:Uint8Array,stamps:Stamp[],radius:number,length:number):Uint8Array|undefined {
  const volume=clayVolume(clay,grid),pitch=grid.pitch,r2=radius*radius;
  let result:Uint8Array|undefined;
  for(const {point,normal} of stamps){
    const axis=normal.reduce((best,n,i)=>Math.abs(n)>Math.abs(normal[best])?i:best,0);
    const [a,b]=[0,1,2].filter(i=>i!==axis);
    const half=radius/Math.abs(normal[axis]);
    const end=point[axis]-normal[axis]*length,start=point[axis]+normal[axis]*pitch*1.5;
    const lo=Math.max(0,Math.floor((Math.min(end,start)-radius-grid.origin[axis])/pitch));
    const hi=Math.min(grid.dimensions[axis]-1,Math.floor((Math.max(end,start)+radius-grid.origin[axis])/pitch));
    const p=[0,0,0] as XYZ;
    for(let slice=lo;slice<=hi;slice++){
      p[axis]=slice;
      const coord=grid.origin[axis]+(slice+.5)*pitch;
      const t=(coord-point[axis])/normal[axis];
      const ca=point[a]+normal[a]*t,cb=point[b]+normal[b]*t;
      const minA=Math.max(0,Math.floor((ca-half-grid.origin[a])/pitch));
      const maxA=Math.min(grid.dimensions[a]-1,Math.floor((ca+half-grid.origin[a])/pitch));
      const minB=Math.max(0,Math.floor((cb-half-grid.origin[b])/pitch));
      const maxB=Math.min(grid.dimensions[b]-1,Math.floor((cb+half-grid.origin[b])/pitch));
      for(let u=minA;u<=maxA;u++)for(let v=minB;v<=maxB;v++){
        p[a]=u;p[b]=v;
        const index=voxelIndex(volume,...p);
        if(!(result??clay)[index])continue;
        const dx=grid.origin[0]+(p[0]+.5)*pitch-point[0],dy=grid.origin[1]+(p[1]+.5)*pitch-point[1],dz=grid.origin[2]+(p[2]+.5)*pitch-point[2];
        const axial=dx*normal[0]+dy*normal[1]+dz*normal[2];
        if(axial>pitch*1.5||axial< -length)continue;
        if(Math.max(0,dx*dx+dy*dy+dz*dz-axial*axial)<r2)(result??=clay.slice())[index]=0;
      }
    }
  }
  return result;
}

/** Apply one local brush sample; return true only when occupancy changes.
 * Old grids and buffers remain immutable so a gesture can restore its prior
 * state. Symmetry uses the strongest overlapping stamp, never two passes over
 * the same cells. The caller owns pointer interpolation and gesture history.
 */
export function applyClayBrush(piece: Piece, center: XYZ, options: ClayBrushOptions): boolean {
  const { tool, radius } = options;
  if (!center.every(Number.isFinite) || !Number.isFinite(radius) || radius <= 0 || radius > 16 ||
      !Number.isFinite(options.strength) || !Number.isFinite(options.falloff) ||
      (options.depth !== undefined && (!Number.isFinite(options.depth) || options.depth < .2 || options.depth > 2))) {
    throw new Error('Los parámetros del pincel no son válidos.');
  }
  const strength = clamp(options.strength, 0, 1);
  const falloff = clamp(options.falloff, 0, 1);
  if (!strength) return false;
  let field = editableField(piece);
  const normal = normalized(options.normal, [0, 0, 1]);
  const direction = normalized(options.direction, normal);
  const hasNormal = Boolean(options.normal);
  const drill=tool==='drill';
  if(drill&&(!options.normal||!options.normal.every(Number.isFinite)||Math.hypot(...options.normal)<1e-8))throw new Error('Perfora desde una superficie de la pieza.');
  const addOrCarve = tool === 'add' || tool === 'carve';
  const depth = addOrCarve && hasNormal ? (options.depth ?? 1) : 1;
  // A low intensity stamp penetrates a shallow cap; a hard full-intensity
  // stamp uses its full spherical footprint. For a deposit on a work plane,
  // no normal is required and intensity changes the deposit's radius.
  const stampRadius = drill?brushFootprintRadius(tool,radius,strength,falloff):addOrCarve ? radius * (1 - falloff * .18) * (hasNormal ? 1 : .25 + strength * .75) : radius;
  const offset = addOrCarve && hasNormal ? (tool === 'add' ? -1 : 1) * stampRadius * depth * (1 - strength) : 0;
  const point = center.map((value, axis) => value + normal[axis] * offset) as XYZ;
  const stamps: Stamp[] = [{ point, normal, direction }];
  const mirror = ['x', 'y', 'z'].indexOf(options.symmetry ?? 'none');
  if (mirror >= 0) {
    const reflect = (v: XYZ) => v.map((value, axis) => axis === mirror ? -value : value) as XYZ;
    stamps.push({ point: reflect(point), normal: reflect(normal), direction: reflect(direction) });
  }
  const margin = stampRadius * Math.max(1,depth) + field.grid.pitch;
  // The straight bore follows the inward normal through the selected piece.
  // Its length spans the grid diagonal; it never extends the editable grid.
  const boreLength=drill?Math.hypot(...field.grid.dimensions)*field.grid.pitch:0;
  if(drill){
    const result=drillField(field.grid,field.clay,stamps,stampRadius,boreLength);
    if(!result)return false;
    if(!result.includes(1))throw new Error('El pincel eliminaría toda la pieza. Reduce su tamaño o intensidad.');
    piece.grid=field.grid;piece.clay=result;
    return true;
  }
  const bounds=stamps.map(stamp=>stamp.point);
  const lower = [0, 1, 2].map(axis => Math.min(...bounds.map(point => point[axis])) - margin) as XYZ;
  const upper = [0, 1, 2].map(axis => Math.max(...bounds.map(point => point[axis])) + margin) as XYZ;
  if (tool !== 'carve') field = extendField(field, lower, upper);
  const { grid, clay } = field;
  let result:Uint8Array|undefined;
  const volume = clayVolume(clay, grid);
  const min = lower.map((value, axis) => Math.max(0, Math.floor((value - grid.origin[axis]) / grid.pitch))) as XYZ;
  const max = upper.map((value, axis) => Math.min(grid.dimensions[axis] - 1, Math.floor((value - grid.origin[axis]) / grid.pitch))) as XYZ;
  for (let y = min[1]; y <= max[1]; y++) for (let z = min[2]; z <= max[2]; z++) for (let x = min[0]; x <= max[0]; x++) {
    const px = grid.origin[0] + (x + .5) * grid.pitch;
    const py = grid.origin[1] + (y + .5) * grid.pitch;
    const pz = grid.origin[2] + (z + .5) * grid.pitch;
    const index = voxelIndex(volume, x, y, z);
    // Material already equal to the requested stamp cannot change. Avoid
    // calculating distance/normal/falloff for these cells on every sample.
    if(addOrCarve&&clay[index]===Number(tool==='add'))continue;
    let stamp = stamps[0], distance = Infinity;
    for (const candidate of stamps) {
      const dx=px-candidate.point[0],dy=py-candidate.point[1],dz=pz-candidate.point[2];
      let squared=dx*dx+dy*dy+dz*dz;
      if(depth!==1) {
        const normalDistance=dx*candidate.normal[0]+dy*candidate.normal[1]+dz*candidate.normal[2];
        // Ellipsoidal stamp: preserve the tangent-plane footprint, but scale
        // penetration independently of radius. Clamp floating-point roundoff.
        squared=Math.max(0,squared+normalDistance*normalDistance*(1/(depth*depth)-1));
      }
      if (squared < distance) { stamp = candidate; distance = squared; }
    }
    if (distance > stampRadius ** 2) continue;
    const weight = influence(Math.sqrt(distance), stampRadius, falloff) * strength;
    if (weight <= 0) continue;
    let value = clay[index];
    if (addOrCarve) {
      value = Number(tool === 'add');
    } else if (tool === 'smooth') {
      // A weighted 3x3x3 neighborhood neutralizes peaks and cavities; exposure
      // depends on stroke falloff and intensity and reads the original field.
      let neighbors = 0, total = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const d = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
        if (!d) continue;
        const w = 1 / d;
        total += w;
        if (occupied(volume, x + dx, y + dy, z + dz)) neighbors += w;
      }
      const average = neighbors / total;
      // A strict .44 dead zone made ordinary strokes on rough clay
      // effectively inert at the default intensity. Keep the soft edge
      // inactive, but let the central region remove small peaks.
      if (weight < .1) continue;
      const threshold = .5 + (1 - weight) * .22;
      if (!value && average > threshold) value = 1;
      else if (value && average < 1 - threshold) value = 0;
    } else {
      const [nx, ny, nz] = stamp.normal;
      const rx = px - stamp.point[0], ry = py - stamp.point[1], rz = pz - stamp.point[2];
      const height = rx * nx + ry * ny + rz * nz;
      let dx = 0, dy = 0, dz = 0;
      if (tool === 'pull') {
        // A continuous local inverse warp stretched along the stroke direction.
        [dx, dy, dz] = stamp.direction.map(v => -v * radius * .34 * weight);
      } else if (tool === 'pinch') {
        const amount = weight * .6;
        dx = (rx - height * nx) * amount;
        dy = (ry - height * ny) * amount;
        dz = (rz - height * nz) * amount;
      } else if (tool === 'flatten') {
        const amount = height * weight * .72;
        dx = nx * amount; dy = ny * amount; dz = nz * amount;
      }
      value = sampled(volume, grid, px + dx, py + dy, pz + dz);
    }
    if (value !== clay[index]) { (result??=clay.slice())[index] = value; }
  }
  if (!result) return false;
  if (!result.includes(1)) throw new Error('El pincel eliminaría toda la pieza. Reduce su tamaño o intensidad.');
  piece.grid = grid;
  piece.clay = result;
  return true;
}

function encodeGridCells(cells: Uint8Array): string {
  const packed = new Uint8Array(Math.ceil(cells.length / 8));
  cells.forEach((value, index) => { packed[index >> 3] |= value << (index % 8); });
  let bytes = '';
  for (let i = 0; i < packed.length; i += 8192) bytes += String.fromCharCode(...packed.subarray(i, i + 8192));
  return btoa(bytes);
}

function decodeGridCells(encoded: string, count: number): Uint8Array {
  if (encoded.length !== Math.ceil(Math.ceil(count / 8) / 3) * 4) throw new Error('Unión inválida.');
  const packed = atob(encoded);
  if (packed.length !== Math.ceil(count / 8)) throw new Error('Unión inválida.');
  const cells = new Uint8Array(count);
  for(let i=0;i<count;i++)cells[i]=(packed.charCodeAt(i >> 3) >> (i % 8)) & 1;
  if (!cells.includes(1)) throw new Error('La unión está vacía.');
  return cells;
}

export function encodePieces(pieces: Piece[]): string {
  return JSON.stringify({ version: 1, pieces: pieces.map(piece => ({
    ...piece, clay: piece.clay ? (piece.grid ? encodeGridCells(piece.clay) : Array.from(piece.clay).join('')) : undefined,
  })) });
}

function triple(value: unknown, bound: number, floor = -bound): value is XYZ {
  return Array.isArray(value) && value.length === 3 &&
    value.every(entry => typeof entry === 'number' && Number.isFinite(entry) && entry >= floor && entry <= bound);
}

export const pieceLimit = 24;
export const workshopFileLimit = 8_000_000;

function decodeGrid(value: unknown): ClayGrid {
  if (!value || typeof value !== 'object') throw new Error('Unión inválida.');
  const { dimensions, origin, pitch } = value as Record<string, unknown>;
  if (!triple(dimensions, maxGridAxis, 1) || !dimensions.every(Number.isInteger) || !triple(origin, 160) ||
      typeof pitch !== 'number' || !Number.isFinite(pitch) || pitch < .02 || pitch > 8) throw new Error('Unión inválida.');
  return { dimensions, origin, pitch };
}

export function decodePieces(json: string): Piece[] {
  if (json.length > workshopFileLimit) throw new Error('El archivo es demasiado grande.');
  const value: unknown = JSON.parse(json);
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 ||
      !('pieces' in value) || !Array.isArray(value.pieces) || value.pieces.length > pieceLimit) {
    throw new Error('El archivo no contiene una escultura compatible.');
  }
  const identifiers = new Set<string>();
  return value.pieces.map((data: unknown) => {
    if (!data || typeof data !== 'object') throw new Error('Una pieza del archivo no es válida.');
    const { id, shape, position, rotation, scale, clay, grid, name, group, baseSize, surfaceReference } = data as Record<string, unknown>;
    if (typeof id !== 'string' || !id || id.length > 80 || identifiers.has(id) ||
        typeof shape !== 'string' || !Object.hasOwn(shapes, shape) ||
        !triple(position, 40) || !triple(rotation, Math.PI * 8) || !triple(scale, 8, .1) ||
        (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 80)) ||
        (group !== undefined && (typeof group !== 'string' || !group.trim() || group.length > 80)) ||
        (baseSize !== undefined && !triple(baseSize,16,.1)) ||
        (grid !== undefined && typeof clay !== 'string') ||
        (surfaceReference!==undefined&&(grid===undefined||baseSize!==undefined||!surfaceReference||typeof surfaceReference!=='object')) ||
        (grid === undefined && clay !== undefined && (typeof clay !== 'string' || clay.length !== cellCount ||
          /[^01]/.test(clay) || !clay.includes('1')))) {
      throw new Error('Una pieza del archivo no es válida.');
    }
    identifiers.add(id);
    const metadata = { ...(triple(baseSize,16,.1)?{baseSize}:{}), ...(typeof name === 'string' ? { name } : {}), ...(typeof group === 'string' ? { group } : {}) };
    if (grid !== undefined && typeof clay === 'string') {
      const decodedGrid = decodeGrid(grid);
      let reference:SurfaceReference|undefined;
      if(surfaceReference!==undefined){
        const raw=surfaceReference as Record<string,unknown>,refGrid=decodeGrid(raw.grid);
        if(typeof raw.encoded!=='string'||!referenceOffset(refGrid,decodedGrid))throw Error('Referencia de superficie inválida.');
        const count=refGrid.dimensions.reduce((n,v)=>n*v,1);
        const band=decodeSurfaceField(raw.encoded,count);
        if(raw.tags!==undefined){
          if(typeof raw.tags!=='string')throw Error('Mapa de unión inválido.');
          const tags=decodeReferenceTags(raw.tags,count);
          if(tags.some((n,i)=>Boolean(n)!==(band[i]<0)))throw Error('Mapa de unión inválido.');
        }
        if(raw.roots!==undefined){if(typeof raw.roots!=='string')throw Error('Raíces de unión inválidas.');decodeEdgeRoots(raw.roots,count);}
        reference={grid:refGrid,encoded:raw.encoded,...(typeof raw.roots==='string'?{roots:raw.roots}:{}),...(typeof raw.tags==='string'?{tags:raw.tags}:{})};
      }
      return { id, shape: shape as Shape, position, rotation, scale, ...metadata, grid: decodedGrid,
        clay: decodeGridCells(clay, decodedGrid.dimensions.reduce((product, value) => product * value, 1)),...(reference?{surfaceReference:reference}:{}) };
    }
    return { id, shape: shape as Shape, position, rotation, scale, ...metadata,
      clay: typeof clay === 'string' ? Uint8Array.from(clay, Number) : undefined };
  });
}

/** A selectable quadrilateral of the editable lattice, expressed in local
 * coordinates rather than indices so grid expansion cannot invalidate it. */
export const MAX_REGION_COLUMNS=8192; // bounded to a full 4u square at normal pitch
export type RegionFace = {center:XYZ; axis:0|1|2; sign:-1|1; pitch:number};
export function regionFaceKey(face:RegionFace):string {
  return [face.axis,face.sign,...face.center.map(n=>Math.round(n*1e6))].join(':');
}

/** Pick exposed square faces near the visible ray contact, not arbitrary
 * triangle IDs (which are unstable after clay is remeshed). */
export function selectRegionFaces(piece:Piece,point:XYZ,normal:XYZ,width:number,prepared?:Field):RegionFace[] {
  if(!point.every(Number.isFinite)||!normal.every(Number.isFinite)||!Number.isInteger(width)||width<1||width>9||width%2===0)
    throw new Error('Región inválida.');
  const {grid,clay}=prepared??editableField(piece), volume=clayVolume(clay,grid);
  const axis=normal.reduce<number>((best,n,i)=>Math.abs(n)>Math.abs(normal[best])?i:best,0) as 0|1|2;
  const sign=normal[axis]>=0?1:-1;
  const ids=[0,1,2].filter(i=>i!==axis);
  const cell=point.map((n,i)=>Math.floor((n-grid.origin[i])/grid.pitch)) as XYZ;
  const exposed=(p:XYZ)=>{
    const q=[...p] as XYZ;q[axis]+=sign;
    return occupied(volume,...p)&&!occupied(volume,...q);
  };
  let best:XYZ|undefined,score=Infinity;
  const faceCenter=(p:XYZ)=>p.map((n,i)=>grid.origin[i]+(n+.5+(i===axis?sign*.5:0))*grid.pitch) as XYZ;
  // A smooth reference surface can deviate slightly from voxel face positions.
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)for(let c=-2;c<=2;c++){
    const p=[cell[0]+a,cell[1]+b,cell[2]+c] as XYZ;
    if(!exposed(p))continue;
    const d=faceCenter(p).reduce((sum,n,i)=>sum+(n-point[i])**2,0);
    if(d<score){score=d;best=p;}
  }
  if(!best||score>(grid.pitch*1.75)**2)return [];
  const anchor=best,half=(width-1)/2,faces:RegionFace[]=[];
  for(let u=-half;u<=half;u++)for(let v=-half;v<=half;v++){
    const p=[...anchor] as XYZ;p[ids[0]]+=u;p[ids[1]]+=v;
    // Follow the local curvature, but never jump to a distant back surface.
    for(let d=0;d<=Math.max(2,half+1);d++){
      const candidates=d===0?[0]:[d,-d];
      const offset=candidates.find(n=>{p[axis]=anchor[axis]+n;return exposed(p);});
      if(offset===undefined)continue;
      p[axis]=anchor[axis]+offset;
      faces.push({center:p.map((n,i)=>grid.origin[i]+(n+.5)*grid.pitch) as XYZ,axis,sign,pitch:grid.pitch});break;
    }
  }
  return faces;
}

/** Plan exact, unique voxel changes and column travel. A recess cannot
 * drill through the last cell of a wall; explicit drilling is a separate tool.
 * All coordinates refer to the original grid, including outward expansion. */
export function regionExtrusionPlan(piece:Piece,faces:readonly RegionFace[],steps:number){
  if(!Number.isInteger(steps)||!steps||Math.abs(steps)>20||!faces.length||faces.length>MAX_REGION_COLUMNS)
    throw Error('Selecciona una región y una profundidad de 1 a 20 celdas.');
  const field=editableField(piece),{grid,clay}=field,volume=clayVolume(clay,grid);
  if(faces.some(f=>f.pitch!==grid.pitch||!f.center.every(Number.isFinite)||![0,1,2].includes(f.axis)||![-1,1].includes(f.sign)))
    throw Error('La región ya no corresponde a la malla.');
  const protectedCells=new Set<string>();
  const changes=new Map<string,XYZ>(),paths:{face:RegionFace;depth:number}[]=[];
  const key=(p:XYZ)=>p.join(':');
  const current=(p:XYZ)=>changes.has(key(p))?steps>0:occupied(volume,...p);
  for(const face of [...new Map(faces.map(f=>[regionFaceKey(f),f])).values()].sort((a,b)=>regionFaceKey(a).localeCompare(regionFaceKey(b)))){
    const p=face.center.map((n,i)=>Math.round((n-grid.origin[i])/grid.pitch-.5)) as XYZ;
    if(!occupied(volume,...p)||!current(p))continue;
    const outside=[...p] as XYZ;outside[face.axis]+=face.sign;
    if(occupied(volume,...outside))continue;
    let depth=0;
    for(let d=0;d<Math.abs(steps);d++){
      const q=[...p] as XYZ;q[face.axis]+=face.sign*(steps>0?d+1:-d);
      if(steps>0){
        if(occupied(volume,...q))break;
      }else{
        const next=[...q] as XYZ;next[face.axis]-=face.sign;
        // Preserve the back wall. Check the accumulated plan as well, so
        // intersecting cuts cannot remove each other's last backing cell.
        if(protectedCells.has(key(q))||!current(q)||!current(next))break;
      }
      changes.set(key(q),q);depth++;
    }
    if(depth){paths.push({face,depth});if(steps<0){const backing=[...p] as XYZ;backing[face.axis]-=face.sign*depth;protectedCells.add(key(backing));}}
  }
  const cells=[...changes.values()];
  let bounds:{low:XYZ;high:XYZ}|undefined;
  if(steps>0&&cells.length){
    const low:XYZ=[Infinity,Infinity,Infinity],high:XYZ=[-Infinity,-Infinity,-Infinity];
    for(const p of cells)for(let i=0;i<3;i++){low[i]=Math.min(low[i],grid.origin[i]+p[i]*grid.pitch-grid.pitch);high[i]=Math.max(high[i],grid.origin[i]+(p[i]+2)*grid.pitch);}
    fieldGrowth(grid,low,high);bounds={low,high}; // preflight, no allocation
  }
  return {field,cells,paths,bounds,requested:Math.abs(steps),clipped:paths.length<new Set(faces.map(regionFaceKey)).size||paths.some(p=>p.depth<Math.abs(steps))};
}

/** Apply the same plan displayed by the viewer, transactionally. */
export function extrudeRegionFaces(piece:Piece,faces:readonly RegionFace[],steps:number):boolean {
  const plan=regionExtrusionPlan(piece,faces,steps);
  if(!plan.cells.length)return false;
  const original=plan.field.grid,pitch=original.pitch;
  let field=plan.field;
  if(plan.bounds)field=extendField(field,plan.bounds.low,plan.bounds.high);
  const {grid,clay}=field,volume=clayVolume(clay,grid),result=clay.slice();
  const offset=original.origin.map((v,i)=>Math.round((v-grid.origin[i])/pitch));
  for(const p of plan.cells){const q=p.map((v,i)=>v+offset[i]) as XYZ;result[voxelIndex(volume,...q)]=Number(steps>0);}
  if(!result.includes(1)||steps<0&&countComponents(clayVolume(result,grid))>countComponents(volume))
    throw Error('Hundir separaría material. Reduce el paso o usa una región más pequeña.');
  piece.grid=grid;piece.clay=result;return true;
}

export type RegionOperation='extrude'|'move'|'stretch'|'scale'|'rotate';
export type RegionAnchor='center'|'point'|'min'|'max';
export function regionPivot(faces:readonly RegionFace[],anchor:RegionAnchor='center',axis:0|1|2=1,contact?:XYZ):XYZ{
  const center=faces.reduce((p,f)=>p.map((n,i)=>n+f.center[i]/faces.length) as XYZ,[0,0,0] as XYZ);
  if(!faces.length)return center;
  if(anchor==='point'&&contact?.every(Number.isFinite)){
    // Snap the requested point to the actual mapped surface, never an
    // unrelated triangle or a point outside the selected material.
    let best:XYZ|undefined,score=Infinity;
    for(const face of faces){
      const p=[...face.center] as XYZ;p[face.axis]+=face.sign*face.pitch/2;
      const d=p.reduce((sum,v,i)=>sum+(v-contact[i])**2,0);
      if(d<score){score=d;best=p;}
    }
    return best??center;
  }
  if(anchor==='min'||anchor==='max'){
    const extent=faces.map(f=>f.center[axis]+(anchor==='min'?-1:1)*f.pitch/2);
    center[axis]=anchor==='min'?Math.min(...extent):Math.max(...extent);
  }
  return center;
}
/** Rasterize projected triangles into actual exposed lattice columns.
 * Coverage is order-independent; no point-sampling or neighbor-column jump.
 * Area and depth are measured in grid units to avoid scale-dependent epsilons. */
export function regionFacesFromTriangles(piece:Piece,triangles:readonly RegionTriangle[]):RegionFace[]{
  const field=editableField(piece),{grid,clay}=field,volume=clayVolume(clay,grid),faces=new Map<string,RegionFace>();
  let budget=0;
  for(const {vertices,normal} of triangles){
    if(!normal.every(Number.isFinite)||Math.hypot(...normal)<1e-8||vertices.some(v=>!v.every(Number.isFinite)))continue;
    const axis=normal.reduce<number>((best,n,i)=>Math.abs(n)>Math.abs(normal[best])?i:best,0) as 0|1|2;
    const sign=normal[axis]>=0?1:-1,[u,v]=[0,1,2].filter(i=>i!==axis);
    const corners=vertices.map(p=>p.map((n,i)=>(n-grid.origin[i])/grid.pitch));
    const projected=corners.map(p=>[p[u],p[v]] as [number,number]);
    const minU=Math.max(0,Math.floor(Math.min(...projected.map(p=>p[0]))+1e-6)),maxU=Math.min(grid.dimensions[u]-1,Math.ceil(Math.max(...projected.map(p=>p[0]))-1e-6)-1);
    const minV=Math.max(0,Math.floor(Math.min(...projected.map(p=>p[1]))+1e-6)),maxV=Math.min(grid.dimensions[v]-1,Math.ceil(Math.max(...projected.map(p=>p[1]))-1e-6)-1);
    budget+=Math.max(0,maxU-minU+1)*Math.max(0,maxV-minV+1);
    if(budget>120000)throw Error('La región es demasiado densa. Usa Área local para editar una zona.');
    for(let i=minU;i<=maxU;i++)for(let j=minV;j<=maxV;j++){
      const contact=projectedCellContact(projected,i,j);if(!contact)continue;
      const depth=corners[0][axis]-(normal[u]*(contact[0]-corners[0][u])+normal[v]*(contact[1]-corners[0][v]))/normal[axis];
      const q:XYZ=[0,0,0];q[u]=i;q[v]=j;
      let best=-1,distance=1.75+1e-8;
      // Select only an exposed face in this very column with the same orientation.
      // No jumping sideways to fill a missing/hollow part of the volume.
      for(let k=Math.max(0,Math.floor(depth)-2);k<=Math.min(grid.dimensions[axis]-1,Math.floor(depth)+2);k++){
        q[axis]=k;if(!occupied(volume,...q))continue;
        const next=[...q] as XYZ;next[axis]+=sign;if(occupied(volume,...next))continue;
        const d=Math.abs(k+.5+sign*.5-depth);
        if(d<distance-1e-9){distance=d;best=k;}
      }
      if(best<0)continue;q[axis]=best;
      const face:RegionFace={center:q.map((n,k)=>grid.origin[k]+(n+.5)*grid.pitch) as XYZ,axis,sign,pitch:grid.pitch};
      faces.set(regionFaceKey(face),face);
      if(faces.size>MAX_REGION_COLUMNS)throw Error('La región supera el límite de edición. Usa Área local.');
    }
  }
  return [...faces.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,f])=>f);
}

/** Local inverse deformation. One bounded calculation per finished gesture;
 * the weights are fixed to the chosen surface columns, not a global brush. */
export function transformRegionFaces(piece:Piece,faces:readonly RegionFace[],kind:Exclude<RegionOperation,'extrude'>,axis:0|1|2,amount:number,smooth:boolean,anchor:RegionAnchor='center',contact?:XYZ):boolean{
  if(!faces.length||faces.length>MAX_REGION_COLUMNS||!Number.isFinite(amount)||!amount||![0,1,2].includes(axis))return false;
  if(!['move','stretch','scale','rotate'].includes(kind))return false;
  let field=editableField(piece);
  const pitch=field.grid.pitch;
  if(faces.some(f=>f.pitch!==pitch||!f.center.every(Number.isFinite)))return false;
  const pivot=regionPivot(faces,anchor,axis,contact);
  const affine=regionAffine(kind,axis,amount,pitch,pivot);
  const reach=smooth?6:4;
  const original=field.grid;
  const lo=pivot.map((_,i)=>Math.max(original.origin[i],Math.min(...faces.map(f=>f.center[i]))-reach*pitch)) as XYZ;
  const hi=pivot.map((_,i)=>Math.min(original.origin[i]+original.dimensions[i]*pitch,Math.max(...faces.map(f=>f.center[i]))+reach*pitch)) as XYZ;
  const corners:XYZ[]=[];
  for(const x of [lo[0],hi[0]])for(const y of [lo[1],hi[1]])for(const z of [lo[2],hi[2]])corners.push([x,y,z],affine([x,y,z]));
  const invariant=(i:number)=>kind==='scale'?false:kind==='rotate'?i===axis:i!==axis;
  const low=lo.map((_,i)=>invariant(i)?lo[i]:Math.min(...corners.map(p=>p[i]))-pitch) as XYZ;
  const high=hi.map((_,i)=>invariant(i)?hi[i]:Math.max(...corners.map(p=>p[i]))+pitch) as XYZ;
  field=extendField(field,low,high);
  const {grid,clay}=field,volume=clayVolume(clay,grid),result=clay.slice();
  const weights=new Float32Array(clay.length);
  const radius=smooth?3:0;
  for(const f of faces){
    const center=f.center.map((n,i)=>Math.round((n-grid.origin[i])/pitch-.5));
    for(let a=-radius;a<=radius;a++)for(let b=-radius;b<=radius;b++)for(let d=-reach;d<=reach;d++){
      const ids=[0,1,2].filter(i=>i!==f.axis),q=[...center] as XYZ;q[ids[0]]+=a;q[ids[1]]+=b;q[f.axis]+=d;
      if(q.some((n,i)=>n<0||n>=grid.dimensions[i]))continue;
      const t=radius?Math.max(0,1-Math.hypot(a,b)/(radius+1)):1;
      const depth=Math.max(0,1-Math.max(0,Math.abs(d)-1)/reach);
      const w=t*t*(3-2*t)*depth*depth*(3-2*depth),i=voxelIndex(volume,...q);
      if(w>weights[i])weights[i]=w;
    }
  }
  function weight(p:XYZ){
    const q=p.map((n,i)=>Math.round((n-grid.origin[i])/pitch-.5)) as XYZ;
    return q.some((n,i)=>n<0||n>=grid.dimensions[i])?0:weights[voxelIndex(volume,...q)];
  }
  const lower=low.map((n,i)=>Math.max(0,Math.floor((n-grid.origin[i])/pitch)));
  const upper=high.map((n,i)=>Math.min(grid.dimensions[i]-1,Math.ceil((n-grid.origin[i])/pitch)));
  let changed=false;
  for(let y=lower[1];y<=upper[1];y++)for(let z=lower[2];z<=upper[2];z++)for(let x=lower[0];x<=upper[0];x++){
    const i=voxelIndex(volume,x,y,z),p:XYZ=[x,y,z].map((n,a)=>grid.origin[a]+(n+.5)*pitch) as XYZ;
    const q=affine(p,true),w=Math.max(weights[i],weight(q));
    if(!w)continue;
    const source=p.map((n,a)=>n+(q[a]-n)*w) as XYZ;
    const value=sampled(volume,grid,...source);if(value!==clay[i]){result[i]=value;changed=true;}
  }
  if(!changed)return false;
  if(!result.includes(1)||countComponents(clayVolume(result,grid))>countComponents(volume))throw Error('El movimiento separaría material. Reduce el paso o usa transición suave.');
  piece.grid=grid;piece.clay=result;return true;
}
