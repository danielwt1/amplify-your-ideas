import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { assemble, occupiedBounds, type BooleanMode } from './assembly.ts';
import { faceNeighbors, occupied, voxelIndex, type Volume } from './geometry.ts';
import { clayFrom, clayVolume, joinedPiece, pieceLimit, standardGrid, type ClayGrid, type Piece, type XYZ } from './sculpture.ts';

export type CutAxis = 'x' | 'y' | 'z';
export type CutKeep = 'both' | 'negative' | 'positive';
const axes = { x: 0, y: 1, z: 2 } as const;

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

function sourceOf(piece: Piece) {
  const grid = piece.grid ?? standardGrid;
  const volume = clayVolume(piece.clay ?? clayFrom(piece.shape), grid);
  return { grid, volume };
}

/** Compute the same snapped local plane for the preview and the cut operation. */
function cutBoundary(grid: ClayGrid, volume: Volume, axis: CutAxis, fraction: number) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new Error('La posición del corte debe estar entre 0 y 1.');
  const index = axes[axis];
  if (index === undefined) throw new Error('Eje de corte inválido.');
  const { min, max } = occupiedBounds(volume);
  return Math.round(min[index] + fraction * (max[index] - min[index] + 1));
}

export function cutPosition(piece: Piece, axis: CutAxis, fraction: number): number {
  const { grid, volume } = sourceOf(piece);
  return grid.origin[axes[axis]] + cutBoundary(grid, volume, axis, fraction) * grid.pitch;
}

function location(volume: Volume, id: number): XYZ {
  return [id % volume.width, Math.floor(id / (volume.width * volume.depth)), Math.floor(id / volume.width) % volume.depth];
}

/** Cut on a local voxel boundary, preserving every connected fragment independently.
 * New pivots are centered on each fragment, and world-space poses remain unchanged.
 */
export function splitPiece(piece: Piece, axis: CutAxis, fraction: number, keep: CutKeep): Piece[] {
  if (keep !== 'both' && keep !== 'negative' && keep !== 'positive') throw new Error('Tipo de corte inválido.');
  const { grid, volume } = sourceOf(piece);
  const boundary = cutBoundary(grid, volume, axis, fraction);
  const dimension = axes[axis];
  const bounds = occupiedBounds(volume);
  if (boundary <= bounds.min[dimension] || boundary > bounds.max[dimension]) {
    throw new Error('El plano no divide la pieza. Colócalo dentro del material.');
  }
  const sideOf = (point: XYZ) => point[dimension] < boundary ? 'negative' : 'positive';
  const visited = new Uint8Array(volume.cells.length);
  const queue = new Uint32Array(volume.cells.length);
  const fragments: Piece[] = [];
  const pose = new Matrix4().compose(new Vector3(...piece.position),
    new Quaternion().setFromEuler(new Euler(...piece.rotation)), new Vector3(...piece.scale));
  for (let seed = 0; seed < volume.cells.length; seed++) {
    if (!volume.cells[seed] || visited[seed]) continue;
    const first = location(volume, seed);
    const side = sideOf(first);
    if (keep !== 'both' && side !== keep) continue;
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
    const suffix = side === 'negative' ? 'A' : 'B';
    const name = (piece.name ? piece.name + ' · ' : 'Fragmento ') + suffix + ' ' + (fragments.length + 1);
    fragments.push({
      ...piece,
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
