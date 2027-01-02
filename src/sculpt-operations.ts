import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { assemble, occupiedBounds, type BooleanMode } from './assembly.ts';
import { countComponents, faceNeighbors, occupied, voxelIndex, type Volume } from './geometry.ts';
import {claySurface} from './clay-surface.ts';
import {tessellateCurved} from './curved-tessellation.ts';
import {preservedClayData} from './preserved-clay.ts';
import type {Surface} from './mesh.ts';
import { clayFrom, clayVolume, encodePieces, joinedPiece, pieceLimit, pristineSize, standardGrid, workshopFileLimit, type ClayGrid, type Piece, type XYZ } from './sculpture.ts';

export type CutAxis = 'x' | 'y' | 'z' | 'xy' | 'xz' | 'yz';
export type CutKeep = 'both' | 'negative' | 'positive';
const axes: Partial<Record<CutAxis, 0|1|2>> = { x: 0, y: 1, z: 2 };
const normals: Record<CutAxis, XYZ> = { x:[1,0,0], y:[0,1,0], z:[0,0,1],
  xy:[Math.SQRT1_2,Math.SQRT1_2,0], xz:[Math.SQRT1_2,0,Math.SQRT1_2], yz:[0,Math.SQRT1_2,Math.SQRT1_2] };


export function clonePieces(pieces: Piece[], offset: XYZ = [.4, 0, 0]): Piece[] {
  const groups = new Map<string, string>();
  return pieces.map(piece => {
    const copy = structuredClone(piece);
    copy.id = crypto.randomUUID();
    copy.position = copy.position.map((coordinate, i) => coordinate + offset[i]) as XYZ;
    if (copy.group) {
      if (!groups.has(copy.group)) groups.set(copy.group, crypto.randomUUID());
      copy.group = groups.get(copy.group);
    }
    return copy;
  });
}

/** Prepare an append transaction without mutating the project, so a rejected
 * import/copy cannot consume a position or history frame. The optional guard
 * enforces the stricter room payload budget before modifying an online draft. */
export function prepareComponentCopies(project: Piece[], source: Piece[], inPlace=false,
    validate?: (encoded:string)=>unknown): Piece[] {
  if (!source.length) throw new Error('El archivo no trae piezas.');
  if (project.length+source.length>pieceLimit) throw new Error('El taller admite hasta 24 piezas.');
  const copies=clonePieces(source,inPlace||!project.length?[0,0,0]:groupCopyOffset(source,project));
  const encoded=encodePieces([...project,...copies]);
  if (encoded.length>workshopFileLimit) throw new Error('El taller supera el límite de 8 MB.');
  validate?.(encoded);
  return copies;
}

function sourceOf(piece: Piece) {
  const grid = piece.grid ?? standardGrid;
  const volume = clayVolume(piece.clay ?? clayFrom(piece.shape), grid);
  return { grid, volume };
}

/** Find a clear side of the assembly using transformed bounds, not a tiny
 * fixed offset that leaves copied components inside the originals. */
export function groupCopyOffset(source: Piece[], scene: Piece[]): XYZ {
  const boundsOf = (pieces: Piece[]) => {
    const result = new Box3();
    for (const piece of pieces) {
      const size = pristineSize(piece);
      let bounds: Box3;
      if (size) {
        const half = new Vector3(...size).multiplyScalar(.5);
        bounds = new Box3(half.clone().negate(), half);
      } else {
        const {grid, volume} = sourceOf(piece);
        const {min,max} = occupiedBounds(volume);
        const origin = new Vector3(...grid.origin);
        bounds = new Box3(new Vector3(...min).multiplyScalar(grid.pitch).add(origin),
          new Vector3(...max).addScalar(1).multiplyScalar(grid.pitch).add(origin));
      }
      const pose = new Matrix4().compose(new Vector3(...piece.position),
        new Quaternion().setFromEuler(new Euler(...piece.rotation)), new Vector3(...piece.scale));
      result.union(bounds.applyMatrix4(pose));
    }
    return result;
  };
  const original = boundsOf(source);
  const occupied = boundsOf(scene.length ? scene : source);
  const candidates: XYZ[] = [];
  for (const axis of [0,2]) {
    for (const delta of [occupied.max.getComponent(axis) - original.min.getComponent(axis) + .25,
      occupied.min.getComponent(axis) - original.max.getComponent(axis) - .25]) {
      const offset: XYZ = [0,0,0]; offset[axis] = delta;
      if (source.every(piece => piece.position.every((v,i) => Math.abs(v+offset[i]) <= 30))) candidates.push(offset);
    }
  }
  // Prefer X where possible so front view reveals the new group beside the original.
  if (!candidates.length) throw new Error('No hay espacio para una copia separada; mueve el conjunto hacia el centro del taller.');
  return candidates[0];
}

/** Compute the same snapped local plane for the preview and the cut operation. */
function cutBoundary(grid: ClayGrid, volume: Volume, axis: CutAxis, fraction: number) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new Error('La posición del corte debe estar entre 0 y 1.');
  const index = axes[axis];
  if (index === undefined) throw new Error('Eje de corte inválido.');
  const { min, max } = occupiedBounds(volume);
  return Math.round(min[index] + fraction * (max[index] - min[index] + 1));
}

type CutPlane = { normal: XYZ; distance: number; min: number; max: number };
function planeFor(grid: ClayGrid, volume: Volume, axis: CutAxis, fraction: number): CutPlane {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new Error('La posición del corte debe estar entre 0 y 1.');
  const normal = Object.hasOwn(normals,axis) ? normals[axis] : undefined;
  if (!normal) throw new Error('Eje de corte inválido.');
  const dimension = axes[axis];
  if (dimension !== undefined) {
    const bounds=occupiedBounds(volume);
    return {normal:[...normal], distance:grid.origin[dimension]+cutBoundary(grid,volume,axis,fraction)*grid.pitch,
      min:grid.origin[dimension]+(bounds.min[dimension]+.5)*grid.pitch,
      max:grid.origin[dimension]+(bounds.max[dimension]+.5)*grid.pitch};
  }
  const originProjection=grid.origin.reduce((acc,n,i)=>acc+n*normal[i],0);
  let min=Infinity,max=-Infinity;
  for(let y=0;y<volume.height;y++)for(let z=0;z<volume.depth;z++)for(let x=0;x<volume.width;x++){
    if(!volume.cells[voxelIndex(volume,x,y,z)])continue;
    const projected=originProjection+grid.pitch*((x+.5)*normal[0]+(y+.5)*normal[1]+(z+.5)*normal[2]);
    min=Math.min(min,projected);max=Math.max(max,projected);
  }
  if(!Number.isFinite(min))throw new Error('No hay material que cortar.');
  const half=grid.pitch*(Math.abs(normal[0])+Math.abs(normal[1])+Math.abs(normal[2]))/2;
  return {normal:[...normal],distance:min-half+fraction*(max-min+2*half),min,max};
}

/** Preview and classification share the same local plane and transform. */
export function cutPlane(piece: Piece, axis: CutAxis, fraction: number) {
  const {grid,volume}=sourceOf(piece);
  const {normal,distance}=planeFor(grid,volume,axis,fraction);
  return {normal,distance};
}
export function cutPosition(piece: Piece, axis: CutAxis, fraction: number): number {
  return cutPlane(piece,axis,fraction).distance;
}

function location(volume: Volume, id: number): XYZ {
  return [id % volume.width, Math.floor(id / (volume.width * volume.depth)), Math.floor(id / volume.width) % volume.depth];
}

/** Partition the local voxel centers with the selected plane, preserving every connected fragment independently.
 * New pivots are centered on each fragment, and world-space poses remain unchanged.
 */
export function splitPiece(piece: Piece, axis: CutAxis, fraction: number, keep: CutKeep): Piece[] {
  if (keep !== 'both' && keep !== 'negative' && keep !== 'positive') throw new Error('Tipo de corte inválido.');
  return partition(piece, axis, [fraction], keep);
}

/** Parallel slices in the original local space. All material is classified
 * once, so repeated cuts cannot drift as fragment bounds change. */
export function partitionPiece(piece: Piece, axis: CutAxis, sections: number): Piece[] {
  return partition(piece,axis,sectionFractions(sections),'both');
}
export function sectionFractions(sections: number): number[] {
  if (!Number.isInteger(sections)||sections<2||sections>8) throw new Error('Elige entre 2 y 8 secciones.');
  return Array.from({length:sections-1},(_,i)=>(i+1)/sections);
}
function partition(piece:Piece,axis:CutAxis,fractions:number[],keep:CutKeep):Piece[] {
  const {grid,volume}=sourceOf(piece);
  const planes=fractions.map(f=>planeFor(grid,volume,axis,f));
  if(planes.some((plane,i)=>plane.distance<=plane.min||plane.distance>plane.max||(i>0&&plane.distance<=planes[i-1].distance)))
    throw new Error('El plano no divide la pieza. Reduce las secciones o colócalo dentro del material.');
  const normal=planes[0].normal;
  const originProjection=grid.origin.reduce((acc,n,i)=>acc+n*normal[i],0);
  const sideOf=(point:XYZ):number=>{
    const projected=originProjection+grid.pitch*((point[0]+.5)*normal[0]+(point[1]+.5)*normal[1]+(point[2]+.5)*normal[2]);
    return planes.reduce((n,plane)=>n+Number(projected>=plane.distance-1e-10),0);
  };
  const visited = new Uint8Array(volume.cells.length);
  const queue = new Uint32Array(volume.cells.length);
  const fragments: Piece[] = [];
  const pose = new Matrix4().compose(new Vector3(...piece.position),
    new Quaternion().setFromEuler(new Euler(...piece.rotation)), new Vector3(...piece.scale));
  for (let seed = 0; seed < volume.cells.length; seed++) {
    if (!volume.cells[seed] || visited[seed]) continue;
    const first = location(volume, seed);
    const side = sideOf(first);
    if (keep !== 'both' && side !== (keep==='negative'?0:1)) continue;
    if (fragments.length >= pieceLimit) throw new Error('El corte genera demasiados fragmentos. Ajusta el plano.');
    const min = [...first] as XYZ, max = [...first] as XYZ;
    let size = 1;
    queue[0] = seed;
    visited[seed] = 1;
    for (let cursor = 0; cursor < size; cursor++) {
      const point = location(volume, queue[cursor]);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], point[i]);
        max[i] = Math.max(max[i], point[i]);
      }
      for (const [dx, dy, dz] of faceNeighbors) {
        const neighbor: XYZ = [point[0] + dx, point[1] + dy, point[2] + dz];
        if (sideOf(neighbor) !== side || !occupied(volume, ...neighbor)) continue;
        const id = voxelIndex(volume, ...neighbor);
        if (visited[id]) continue;
        visited[id] = 1;
        queue[size++] = id;
      }
    }

    if(size===1)throw new Error('El corte genera un fragmento de una sola celda. Ajusta el plano para conservar más material.');
    const dimensions = max.map((value, i) => value - min[i] + 1) as XYZ;
    const center = dimensions.map((value, i) => grid.origin[i] + (min[i] + value / 2) * grid.pitch) as XYZ;
    const metadata: ClayGrid = {
      dimensions,
      origin: dimensions.map(value => -value * grid.pitch / 2) as XYZ,
      pitch: grid.pitch,
    };
    const clay = new Uint8Array(dimensions.reduce((product, value) => product * value, 1));
    const cropped = clayVolume(clay, metadata);
    for (let i = 0; i < size; i++) {
      const [x, y, z] = location(volume, queue[i]);
      clay[voxelIndex(cropped, x - min[0], y - min[1], z - min[2])] = 1;
    }
    const position = new Vector3(...center).applyMatrix4(pose).toArray();
    const suffix = fractions.length===1?(side===0?'A':'B'):String(side+1);
    const name = (piece.name ? piece.name + ' · ' : 'Fragmento ') + suffix + ' ' + (fragments.length + 1);
    const {baseSize: _baseSize,surfaceReference: _surfaceReference,...fragmentSource}=piece;
    fragments.push({
      ...fragmentSource,
      id: crypto.randomUUID(),
      name: name.slice(0, 80),
      group: undefined,
      position,
      rotation: [...piece.rotation],
      scale: [...piece.scale],
      grid: metadata,
      clay,
    });
  }
  if (!fragments.length) throw new Error('El corte deja la pieza vacía.');
  return fragments;
}

export function booleanResult(pieces: Piece[], mode: BooleanMode) {
  if (pieces.length < 2) throw new Error('Selecciona al menos dos piezas.');
  return assemble(pieces.map(piece => ({ piece, offset: 0 })), { mode, allowDisconnected: true, smooth: true });
}

/** The order is significant for subtraction: the first piece is the target. */
export function booleanPieces(pieces: Piece[], mode: BooleanMode): Piece {
  const { volume, origin, pitch, components } = booleanResult(pieces, mode);
  if (mode === 'union' && components !== 1) throw new Error('Acerca las piezas hasta formar un solo cuerpo.');
  const result = joinedPiece(volume, origin, pitch);
  result.name = { union: 'Unión', difference: 'Diferencia', intersection: 'Intersección' }[mode];
  return result;
}


/** A single parameterized clay piece exports the same sampled surface as
 * the editor, without voxelizing it again into a world-space union grid. */
export function selectionSurface(pieces:Piece[]):Surface {
  const piece=pieces.length===1?pieces[0]:undefined;
  const data=piece&&preservedClayData(piece);
  // An individual clay fragment already has a connected local grid. Do not
  // resample into world voxels: a rotated thin wall can split during sampling.
  if(piece&&piece.clay&&(data||!pristineSize(piece))){
    const grid=piece.grid??standardGrid,volume=clayVolume(piece.clay,grid);
    if(countComponents(volume)!==1)throw new Error('La selección debe formar un solo cuerpo.');
    let surface=claySurface(volume,data?.signed,data?.refinement);
    if(data?.project)surface=tessellateCurved(surface,data.project);
    const matrix=new Matrix4().compose(new Vector3(...piece.position),new Quaternion().setFromEuler(new Euler(...piece.rotation)),new Vector3(...piece.scale));
    const v=new Vector3(),origin=new Vector3(...grid.origin);
    for(let i=0;i<surface.positions.length;i+=3){
      v.fromArray(surface.positions,i).multiplyScalar(grid.pitch).add(origin).applyMatrix4(matrix);
      v.toArray(surface.positions,i);
    }
    return surface;
  }
  return assemble(pieces.map(piece=>({piece,offset:0})),{smooth:true}).surface;
}
