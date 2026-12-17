export type Mask = Readonly<{ width: number; height: number; cells: Uint8Array }>;
export type Volume = Readonly<{ width: number; height: number; depth: number; cells: Uint8Array }>;

export const MASK_SIZE = 64;

export function voxelIndex(volume: Volume, x: number, y: number, z: number): number {
  return (y * volume.depth + z) * volume.width + x;
}

function validateMask(mask: Mask): void {
  if (!Number.isSafeInteger(mask.width) || !Number.isSafeInteger(mask.height) ||
      mask.width < 1 || mask.height < 1 || mask.width > MASK_SIZE || mask.height > MASK_SIZE ||
      mask.cells.length !== mask.width * mask.height || mask.cells.some(cell => cell > 1)) {
    throw new RangeError('La máscara debe ser una cuadrícula binaria válida de hasta 64 × 64.');
  }
}

function intersectionOverUnion(target: Uint8Array, projection: Uint8Array): number | null {
  let intersection = 0;
  let union = 0;
  let targetArea = 0;
  for (let i = 0; i < target.length; i++) {
    targetArea += target[i];
    intersection += target[i] & projection[i];
    union += target[i] | projection[i];
  }
  return targetArea ? intersection / union : null;
}

export const faceNeighbors = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
] as const;

export function occupied(volume: Volume, x: number, y: number, z: number): boolean {
  return x >= 0 && x < volume.width && y >= 0 && y < volume.height &&
    z >= 0 && z < volume.depth && volume.cells[voxelIndex(volume, x, y, z)] === 1;
}

function countComponents(volume: Volume): number {
  const visited = new Uint8Array(volume.cells.length);
  const queue = new Uint32Array(volume.cells.length);
  const layerSize = volume.width * volume.depth;
  let count = 0;
  for (let seed = 0; seed < volume.cells.length; seed++) {
    if (!volume.cells[seed] || visited[seed]) continue;
    count++;
    let size = 1;
    visited[seed] = 1;
    queue[0] = seed;
    for (let cursor = 0; cursor < size; cursor++) {
      const index = queue[cursor];
      const x = index % volume.width;
      const y = Math.floor(index / layerSize);
      const z = Math.floor(index / volume.width) % volume.depth;
      for (const [dx, dy, dz] of faceNeighbors) {
        const neighbor = voxelIndex(volume, x + dx, y + dy, z + dz);
        if (occupied(volume, x + dx, y + dy, z + dz) && !visited[neighbor]) {
          visited[neighbor] = 1;
          queue[size++] = neighbor;
        }
      }
    }
  }
  return count;
}

export function reconstruct(front: Mask, side: Mask) {
  validateMask(front);
  validateMask(side);
  if (front.height !== side.height) throw new RangeError('Ambas máscaras necesitan la misma altura.');

  const volume: Volume = {
    width: front.width,
    height: front.height,
    depth: side.width,
    cells: new Uint8Array(front.width * front.height * side.width),
  };
  const frontProjection = new Uint8Array(front.cells.length);
  const sideProjection = new Uint8Array(side.cells.length);
  const incompatibleRows: number[] = [];
  let occupiedVoxels = 0;

  for (let row = 0; row < volume.height; row++) {
    // Canvas rows run downwards. The sculpture's Y axis runs upwards.
    const y = volume.height - 1 - row;
    const frontOffset = row * volume.width;
    const sideOffset = row * volume.depth;
    const frontHasPaint = front.cells.subarray(frontOffset, frontOffset + volume.width).includes(1);
    const sideHasPaint = side.cells.subarray(sideOffset, sideOffset + volume.depth).includes(1);
    if (frontHasPaint !== sideHasPaint) incompatibleRows.push(row);
    if (!frontHasPaint || !sideHasPaint) continue;

    for (let z = 0; z < volume.depth; z++) {
      if (!side.cells[sideOffset + z]) continue;
      for (let x = 0; x < volume.width; x++) {
        if (!front.cells[frontOffset + x]) continue;
        volume.cells[voxelIndex(volume, x, y, z)] = 1;
        occupiedVoxels++;
        frontProjection[frontOffset + x] = 1;
        sideProjection[sideOffset + z] = 1;
      }
    }
  }

  return {
    volume,
    front: { ...front, cells: frontProjection },
    side: { ...side, cells: sideProjection },
    incompatibleRows,
    occupiedVoxels,
    components: countComponents(volume),
    frontIoU: intersectionOverUnion(front.cells, frontProjection),
    sideIoU: intersectionOverUnion(side.cells, sideProjection),
  };
}
