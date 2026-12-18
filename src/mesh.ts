import { faceNeighbors, occupied, type Volume } from './geometry.ts';

type Corner = readonly [number, number, number];
export type Surface = { positions: number[]; indices: number[] };

const faces: ReadonlyArray<readonly Corner[]> = [
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
];

export function surfaceOf(volume: Volume): Surface {
  const positions: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  const row = volume.width + 1;
  const layer = row * (volume.depth + 1);

  for (let y = 0; y < volume.height; y++) {
    for (let z = 0; z < volume.depth; z++) {
      for (let x = 0; x < volume.width; x++) {
        if (!occupied(volume, x, y, z)) continue;
        faceNeighbors.forEach(([dx, dy, dz], face) => {
          if (occupied(volume, x + dx, y + dy, z + dz)) return;
          const [a, b, c, d] = faces[face].map(([ox, oy, oz]) => {
            const key = (y + oy) * layer + (z + oz) * row + x + ox;
            const vertex = vertices.get(key);
            if (vertex !== undefined) return vertex;
            const index = positions.length / 3;
            positions.push(x + ox, y + oy, z + oz);
            vertices.set(key, index);
            return index;
          });
          indices.push(a, b, c, a, c, d);
        });
      }
    }
  }
  return { positions, indices };
}

export function checkSurface({ positions, indices }: Surface): boolean {
  if (!indices.length) return false;
  const edges = new Map<number, { count: number; balance: number }>();
  const vertexCount = positions.length / 3;
  const fans = Array.from({ length: vertexCount }, () => new Map<number, number>());
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3);
    for (let j = 0; j < 3; j++) {
      const a = triangle[j];
      const b = triangle[(j + 1) % 3];
      const c = triangle[(j + 2) % 3];
      if (fans[a].has(b)) return false;
      fans[a].set(b, c);
      const key = Math.min(a, b) * vertexCount + Math.max(a, b);
      const edge = edges.get(key) ?? { count: 0, balance: 0 };
      edge.count++;
      edge.balance += a < b ? 1 : -1;
      edges.set(key, edge);
    }
  }
  for (const edge of edges.values()) {
    if (edge.count !== 2 || edge.balance !== 0) return false;
  }
  // An edge can be manifold even when two surface patches meet only at a vertex.
  for (const fan of fans) {
    const start = fan.keys().next().value;
    if (start === undefined) return false;
    let next = fan.get(start);
    let length = 1;
    while (next !== start && next !== undefined && length < fan.size) {
      length++;
      next = fan.get(next);
    }
    if (next !== start || length !== fan.size) return false;
  }
  return true;
}

export function stlOf(surface: Surface, heightMm: number): ArrayBuffer {
  if (!Number.isFinite(heightMm) || heightMm <= 0) throw new RangeError('Altura en milímetros inválida.');
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < surface.positions.length; i += 3) {
    bounds[0] = Math.min(bounds[0], surface.positions[i]);
    bounds[1] = Math.min(bounds[1], surface.positions[i + 1]);
    bounds[2] = Math.max(bounds[2], surface.positions[i + 2]);
    bounds[3] = Math.max(bounds[3], surface.positions[i + 1]);
  }
  const scale = heightMm / (bounds[3] - bounds[1]);
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('La superficie está vacía.');
  const count = surface.indices.length / 3;
  const bytes = new ArrayBuffer(84 + count * 50);
  const data = new DataView(bytes);
  data.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    const vertices = Array.from({ length: 3 }, (_, j) => {
      const offset = surface.indices[i * 3 + j] * 3;
      const [x, y, z] = surface.positions.slice(offset, offset + 3);
      // STL uses Z as the build axis. This turn preserves winding.
      return [(x - bounds[0]) * scale, (bounds[2] - z) * scale, (y - bounds[1]) * scale];
    });
    const [a, b, c] = vertices;
    const u = b.map((v, j) => v - a[j]);
    const v = c.map((value, j) => value - a[j]);
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const magnitude = Math.hypot(...normal);
    [...normal.map(value => value / magnitude), ...vertices.flat()].forEach((value, j) => {
      data.setFloat32(84 + i * 50 + j * 4, value, true);
    });
  }
  return bytes;
}

// Operates on the lattice surface before scaling it into world or print coordinates.
export function roundSurface(surface: Surface): Surface {
  const original = surface.positions;
  const positions = original.slice();
  const neighbors = Array.from({ length: original.length / 3 }, () => new Set<number>());
  let floor = Infinity;
  for (let i = 1; i < original.length; i += 3) floor = Math.min(floor, original[i]);
  for (let i = 0; i < surface.indices.length; i += 3) {
    for (let side = 0; side < 3; side++) {
      const a = surface.indices[i + side];
      const b = surface.indices[i + (side + 1) % 3];
      const p = a * 3, q = b * 3;
      const distance = Math.abs(original[p] - original[q]) +
        Math.abs(original[p + 1] - original[q + 1]) + Math.abs(original[p + 2] - original[q + 2]);
      if (distance !== 1) continue;
      neighbors[a].add(b);
      neighbors[b].add(a);
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    const source = positions.slice();
    for (const [vertex, adjacent] of neighbors.entries()) {
      if (adjacent.size < 3) continue;
      const index = vertex * 3;
      for (let axis = 0; axis < 3; axis++) {
        if (axis === 1 && original[index + axis] === floor) continue;
        let offset = 0;
        for (const neighbor of adjacent) offset += source[neighbor * 3 + axis] - source[index + axis];
        const coordinate = source[index + axis] + (offset / adjacent.size) * .3;
        positions[index + axis] = Math.min(original[index + axis] + .2, Math.max(original[index + axis] - .2, coordinate));
      }
    }
  }
  return { positions, indices: surface.indices };
}
