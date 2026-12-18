import { voxelIndex, type Volume } from './geometry.ts';
import type { Surface } from './mesh.ts';

/** Participant bits preserve overlaps; reserve a separate bit for synthesis. */
export const source = { A: 1, B: 2, shared: 3, generated: 128 } as const;
export const sourceColors: Readonly<Record<number, readonly [number, number, number]>> = {
  0: [0,0,0], 1: [55,154,137], 2: [219,117,83], 3: [145,112,203], 128: [228,184,72],
};

export function paintProvenance(a: Uint8ClampedArray, b: Uint8ClampedArray, result: Uint8ClampedArray) {
  if (a.length !== b.length || a.length !== result.length || a.length % 4) throw new Error('Lienzos incompatibles.');
  const pixels = new Uint8ClampedArray(result.length);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!result[i + 3]) continue;
    const tag = (Number(a[i + 3] > 0) | (Number(b[i + 3] > 0) << 1)) || source.generated;
    pixels.set(sourceColors[tag], i);
    pixels[i + 3] = result[i + 3];
  }
  return pixels;
}

/** Sample the actual fusion lattice in local voxel coordinates. Surface
 * vertices interpolate adjacent occupied cells; empty space has no authorship. */
export function surfaceProvenance(surface: Surface, volume: Volume, tags: Uint8Array): number[] {
  if (tags.length !== volume.cells.length) throw new Error('Mapa de procedencia incompatible.');
  const colors: number[] = [];
  for (let i = 0; i < surface.positions.length; i += 3) {
    const [x, y, z] = surface.positions.slice(i, i + 3).map(v => v - .5);
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let rgb = [0, 0, 0], total = 0, nearest = Infinity, fallback: readonly number[] = sourceColors[0];
    for (let dy = -1; dy <= 2; dy++) for (let dz = -1; dz <= 2; dz++) for (let dx = -1; dx <= 2; dx++) {
      const px = ix + dx, py = iy + dy, pz = iz + dz;
      if (px < 0 || py < 0 || pz < 0 || px >= volume.width || py >= volume.height || pz >= volume.depth) continue;
      const tag = tags[voxelIndex(volume, px, py, pz)];
      if (!tag) continue;
      const color = sourceColors[tag];
      const dist = (x-px)**2 + (y-py)**2 + (z-pz)**2;
      if (dist < nearest) { nearest = dist; fallback = color; }
      const weight = Math.max(0,1-Math.abs(x-px))*Math.max(0,1-Math.abs(y-py))*Math.max(0,1-Math.abs(z-pz));
      if (!weight) continue;
      for (let c = 0; c < 3; c++) rgb[c] += color[c] * weight;
      total += weight;
    }
    colors.push(...(total ? rgb.map(v => v / total) : fallback));
  }
  return colors;
}
