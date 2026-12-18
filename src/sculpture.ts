import type { Volume } from './geometry.ts';

export type Shape = 'sphere' | 'cube' | 'cylinder' | 'cone';
export type XYZ = [number, number, number];
export type Participant = 'A' | 'B';
export type Piece = {
  id: string;
  shape: Shape;
  position: XYZ;
  rotation: XYZ;
  scale: XYZ;
  clay?: Uint8Array;
};

export const shapes: Record<Shape, string> = { sphere: 'Esfera', cube: 'Cubo', cylinder: 'Cilindro', cone: 'Cono' };
export const resolution = 28;
export const claySize = 2.8;
const cellCount = resolution ** 3;
const cellSize = claySize / resolution;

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

export function clayVolume(cells: Uint8Array): Volume {
  return { width: resolution, height: resolution, depth: resolution, cells };
}

export function brushClay(cells: Uint8Array, center: XYZ, radius: number, add: boolean): boolean {
  const minimum = center.map(value => Math.max(0, Math.floor((value - radius + claySize / 2) / cellSize)));
  const maximum = center.map(value => Math.min(resolution - 1, Math.floor((value + radius + claySize / 2) / cellSize)));
  const ink = Number(add);
  let changed = false;
  for (let y = minimum[1]; y <= maximum[1]; y++) {
    for (let z = minimum[2]; z <= maximum[2]; z++) {
      for (let x = minimum[0]; x <= maximum[0]; x++) {
        const target = index(x, y, z);
        if (cells[target] !== ink && Math.hypot(point(x) - center[0], point(y) - center[1], point(z) - center[2]) <= radius) {
          cells[target] = ink;
          changed = true;
        }
      }
    }
  }
  return changed;
}

export function encodePieces(pieces: Piece[]): string {
  return JSON.stringify({ version: 1, pieces: pieces.map(piece => ({
    ...piece, clay: piece.clay ? Array.from(piece.clay).join('') : undefined,
  })) });
}

function triple(value: unknown, bound: number, floor = -bound): value is XYZ {
  return Array.isArray(value) && value.length === 3 &&
    value.every(entry => typeof entry === 'number' && Number.isFinite(entry) && entry >= floor && entry <= bound);
}

export const pieceLimit = 24;

export function decodePieces(json: string): Piece[] {
  if (json.length > pieceLimit * (cellCount + 512) + 1024) throw new Error('El archivo es demasiado grande.');
  const value: unknown = JSON.parse(json);
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 ||
      !('pieces' in value) || !Array.isArray(value.pieces) || value.pieces.length > pieceLimit) {
    throw new Error('El archivo no contiene una escultura compatible.');
  }
  const identifiers = new Set<string>();
  return value.pieces.map((data: unknown) => {
    if (!data || typeof data !== 'object') throw new Error('Una pieza del archivo no es válida.');
    const { id, shape, position, rotation, scale, clay } = data as Record<string, unknown>;
    if (typeof id !== 'string' || !id || id.length > 80 || identifiers.has(id) ||
        typeof shape !== 'string' || !Object.hasOwn(shapes, shape) ||
        !triple(position, 40) || !triple(rotation, Math.PI * 8) || !triple(scale, 8, .1) ||
        (clay !== undefined && (typeof clay !== 'string' || clay.length !== cellCount ||
          /[^01]/.test(clay) || !clay.includes('1')))) {
      throw new Error('Una pieza del archivo no es válida.');
    }
    identifiers.add(id);
    return { id, shape: shape as Shape, position, rotation, scale,
      clay: clay === undefined ? undefined : Uint8Array.from(clay, Number) };
  });
}
