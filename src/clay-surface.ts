import { type Surface } from './mesh.ts';
import { faceNeighbors, type Volume } from './geometry.ts';

const corners = [[0,0,0], [1,0,0], [1,1,0], [0,1,0], [0,0,1], [1,0,1], [1,1,1], [0,1,1]] as const;
const tetrahedra = [[0,5,1,6], [0,1,2,6], [0,2,3,6], [0,3,7,6], [0,7,4,6], [0,4,5,6]] as const;
const isovalue = 8;

export function claySurface(volume: Volume): Surface {
  const { width, height, depth, cells } = volume;
  const row = width + 2, layer = row * (depth + 2);
  const field = new Uint8Array(layer * (height + 2));
  let minX = width, minY = height, minZ = depth, maxX = 0, maxY = 0, maxZ = 0;
  let found = false;
  for (let y = 0; y < height; y++) for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++) {
    if (!cells[(y * depth + z) * width + x]) continue;
    const id = (y + 1) * layer + (z + 1) * row + x + 1;
    field[id] += 9;
    for (const [dx, dy, dz] of faceNeighbors) field[id + dy * layer + dz * row + dx]++;
    minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x + 1); maxY = Math.max(maxY, y + 1); maxZ = Math.max(maxZ, z + 1);
    found = true;
  }
  const surface: Surface = { positions: [], indices: [] };
  if (!found) return surface;
  const { positions, indices } = surface;
  const offsets = corners.map(([x,y,z]) => y * layer + z * row + x);
  const edges = new Map<number, number>();
  const ids = new Uint32Array(8);
  const weights = new Uint8Array(8);

  for (let y = minY; y <= maxY; y++) for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
    const cell = y * layer + z * row + x;
    let insideCount = 0;
    for (let i = 0; i < 8; i++) {
      ids[i] = cell + offsets[i];
      weights[i] = field[ids[i]];
      insideCount += Number(weights[i] > isovalue);
    }
    if (insideCount === 0 || insideCount === 8) continue;

    const edgeVertex = (a: number, b: number) => {
      const low = Math.min(ids[a], ids[b]), high = Math.max(ids[a], ids[b]);
      const key = low * field.length + high;
      const old = edges.get(key);
      if (old !== undefined) return old;
      const index = positions.length / 3;
      const t = (isovalue - weights[a]) / (weights[b] - weights[a]);
      const p = corners[a], q = corners[b];
      positions.push(x - .5 + p[0] + t * (q[0] - p[0]), y - .5 + p[1] + t * (q[1] - p[1]),
        z - .5 + p[2] + t * (q[2] - p[2]));
      edges.set(key, index);
      return index;
    };

    const triangle = (a: number, b: number, c: number, inner: number, outer: number) => {
      const p = a * 3, q = b * 3, r = c * 3;
      const ux = positions[q] - positions[p], uy = positions[q + 1] - positions[p + 1], uz = positions[q + 2] - positions[p + 2];
      const vx = positions[r] - positions[p], vy = positions[r + 1] - positions[p + 1], vz = positions[r + 2] - positions[p + 2];
      const i = corners[inner], o = corners[outer];
      const outward = (uy * vz - uz * vy) * (o[0] - i[0]) + (uz * vx - ux * vz) * (o[1] - i[1]) +
        (ux * vy - uy * vx) * (o[2] - i[2]);
      if (outward < 0) indices.push(a, c, b);
      else indices.push(a, b, c);
    };

    for (const tetra of tetrahedra) {
      const inside = tetra.filter(i => weights[i] > isovalue);
      const outside = tetra.filter(i => weights[i] < isovalue);
      if (!inside.length || !outside.length) continue;
      if (inside.length === 1 || outside.length === 1) {
        const single = inside.length === 1 ? inside[0] : outside[0];
        const face = inside.length === 1 ? outside : inside;
        const [a,b,c] = face.map(corner => edgeVertex(single, corner));
        triangle(a, b, c, inside[0], outside[0]);
      } else {
        const [i,j] = inside, [o,p] = outside;
        const a = edgeVertex(i,o), b = edgeVertex(i,p), c = edgeVertex(j,p), d = edgeVertex(j,o);
        triangle(a,b,c,i,o);
        triangle(a,c,d,i,o);
      }
    }
  }
  return surface;
}
