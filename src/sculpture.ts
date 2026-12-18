import { voxelIndex, type Volume } from './geometry.ts';

export type Shape = 'sphere' | 'cube' | 'cylinder' | 'cone';
export type XYZ = [number, number, number];
export type Participant = 'A' | 'B';
export type ClayGrid = { dimensions: XYZ; origin: XYZ; pitch: number };
export type Piece = {
  id: string;
  shape: Shape;
  position: XYZ;
  rotation: XYZ;
  scale: XYZ;
  clay?: Uint8Array;
  grid?: ClayGrid;
};

export const shapes: Record<Shape, string> = { sphere: 'Esfera', cube: 'Cubo', cylinder: 'Cilindro', cone: 'Cono' };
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

export function joinedPiece(volume: Volume, origin: XYZ, pitch: number): Piece {
  const padding = Math.ceil(.75 / pitch);
  const dimensions: XYZ = [volume.width, volume.height, volume.depth].map(value => value + padding * 2) as XYZ;
  const center = origin.map((value, axis) => value + ([volume.width, volume.height, volume.depth][axis] * pitch) / 2) as XYZ;
  const clay = new Uint8Array(dimensions[0] * dimensions[1] * dimensions[2]);
  const grid: ClayGrid = { dimensions, origin: dimensions.map(value => -value * pitch / 2) as XYZ, pitch };
  const padded = clayVolume(clay, grid);
  for (let y = 0; y < volume.height; y++) for (let z = 0; z < volume.depth; z++) {
    const start = voxelIndex(volume, 0, y, z);
    clay.set(volume.cells.subarray(start, start + volume.width), voxelIndex(padded, padding, y + padding, z + padding));
  }
  return { ...newPiece('cube', 0), position: center, clay, grid };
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
  const cells = Uint8Array.from({ length: count }, (_, i) => (packed.charCodeAt(i >> 3) >> (i % 8)) & 1);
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
  if (!triple(dimensions, 128, 1) || !dimensions.every(Number.isInteger) || !triple(origin, 160) ||
      typeof pitch !== 'number' || !Number.isFinite(pitch) || pitch < .05 || pitch > 8) throw new Error('Unión inválida.');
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
    const { id, shape, position, rotation, scale, clay, grid } = data as Record<string, unknown>;
    if (typeof id !== 'string' || !id || id.length > 80 || identifiers.has(id) ||
        typeof shape !== 'string' || !Object.hasOwn(shapes, shape) ||
        !triple(position, 40) || !triple(rotation, Math.PI * 8) || !triple(scale, 8, .1) ||
        (grid !== undefined && typeof clay !== 'string') ||
        (grid === undefined && clay !== undefined && (typeof clay !== 'string' || clay.length !== cellCount ||
          /[^01]/.test(clay) || !clay.includes('1')))) {
      throw new Error('Una pieza del archivo no es válida.');
    }
    identifiers.add(id);
    if (grid !== undefined && typeof clay === 'string') {
      const metadata = decodeGrid(grid);
      return { id, shape: shape as Shape, position, rotation, scale, grid: metadata,
        clay: decodeGridCells(clay, metadata.dimensions.reduce((product, value) => product * value, 1)) };
    }
    return { id, shape: shape as Shape, position, rotation, scale,
      clay: typeof clay === 'string' ? Uint8Array.from(clay, Number) : undefined };
  });
}
