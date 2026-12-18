export type Mask = Readonly<{ width: number; height: number; cells: Uint8Array }>;
export type Volume = Readonly<{ width: number; height: number; depth: number; cells: Uint8Array }>;

export const MASK_SIZE = 64;

export function voxelIndex(volume: Volume, x: number, y: number, z: number): number {
  return (y * volume.depth + z) * volume.width + x;
}

export const faceNeighbors = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
] as const;

export function occupied(volume: Volume, x: number, y: number, z: number): boolean {
  return x >= 0 && x < volume.width && y >= 0 && y < volume.height &&
    z >= 0 && z < volume.depth && volume.cells[voxelIndex(volume, x, y, z)] === 1;
}

export function countComponents(volume: Volume): number {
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

