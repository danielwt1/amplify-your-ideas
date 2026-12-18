import { type Surface } from './mesh.ts';
import { faceNeighbors, type Volume } from './geometry.ts';

const corners = [[0,0,0], [1,0,0], [1,1,0], [0,1,0], [0,0,1], [1,0,1], [1,1,1], [0,1,1]] as const;
const tetrahedra = [[0,5,1,6], [0,1,2,6], [0,2,3,6], [0,3,7,6], [0,7,4,6], [0,4,5,6]] as const;
const isovalue = 8;

// The topology in each cell depends only on its eight above/below samples.
// Compute once instead of allocating arrays/filtering six tetrahedra per
// boundary cell, particularly useful at the finer clay resolution.
type Edge = readonly [number, number];
type CellTriangle = { edges: readonly [Edge, Edge, Edge]; inner: number; outer: number };
const cellTriangles: CellTriangle[][] = Array.from({ length: 256 }, (_, mask) => {
  const triangles: CellTriangle[] = [];
  const edge = (a: number, b: number): Edge => [a, b];
  for (const tetra of tetrahedra) {
    const inside = tetra.filter(i => mask & (1 << i));
    const outside = tetra.filter(i => !(mask & (1 << i)));
    if (!inside.length || !outside.length) continue;
    const push = (a: Edge, b: Edge, c: Edge) => triangles.push({ edges: [a,b,c], inner: inside[0], outer: outside[0] });
    if (inside.length === 1 || outside.length === 1) {
      const single = inside.length === 1 ? inside[0] : outside[0];
      const face = inside.length === 1 ? outside : inside;
      push(edge(single, face[0]), edge(single, face[1]), edge(single, face[2]));
    } else {
      const [i,j] = inside, [o,p] = outside;
      const a = edge(i,o), b = edge(i,p), c = edge(j,p), d = edge(j,o);
      push(a,b,c); push(a,c,d);
    }
  }
  return triangles;
});

export function claySurface(volume: Volume, signed?: Float32Array): Surface {
  const { width, height, depth, cells } = volume;
  const row = width + 2, layer = row * (depth + 2);
  const field = new Float32Array(layer * (height + 2));
  const threshold = signed ? 0 : isovalue;
  if(signed) {
    if(signed.length!==cells.length) throw new Error('Campo de superficie incompatible.');
    field.fill(-1);
  }
  let minX = width, minY = height, minZ = depth, maxX = 0, maxY = 0, maxZ = 0;
  let found = false;
  for (let y = 0; y < height; y++) for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++) {
    const src=(y*depth+z)*width+x;
    const id = (y + 1) * layer + (z + 1) * row + x + 1;
    if(signed) field[id]=cells[src]?Math.max(1e-5,-signed[src]):Math.min(-1e-5,-signed[src]);
    if(!cells[src]) continue;
    if(!signed) {
      field[id] += 9;
      for (const [dx, dy, dz] of faceNeighbors) field[id + dy * layer + dz * row + dx]++;
    }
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
  const weights = new Float32Array(8);

  for (let y = minY; y <= maxY; y++) for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
    const cell = y * layer + z * row + x;
    let mask = 0;
    for (let i = 0; i < 8; i++) {
      ids[i] = cell + offsets[i];
      weights[i] = field[ids[i]];
      if (weights[i] > threshold) mask |= 1 << i;
    }
    if (mask === 0 || mask === 255) continue;

    const edgeVertex = (a: number, b: number) => {
      const low = Math.min(ids[a], ids[b]), high = Math.max(ids[a], ids[b]);
      const key = low * field.length + high;
      const old = edges.get(key);
      if (old !== undefined) return old;
      const index = positions.length / 3;
      const t = (threshold - weights[a]) / (weights[b] - weights[a]);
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

    for (const { edges: [a,b,c], inner, outer } of cellTriangles[mask]) {
      triangle(edgeVertex(a[0],a[1]), edgeVertex(b[0],b[1]), edgeVertex(c[0],c[1]), inner, outer);
    }
  }
  return signed ? surface : relaxClaySurface(surface);
}

/** Bounded Laplacian relaxation of the extracted surface, not of the editable
 * material. Paired positive/negative passes reduce lattice ridges without
 * allowing a vertex to move more than half a cell. Render and STL use this
 * same function; no independent visual-only geometry. */
export function relaxClaySurface(surface: Surface): Surface {
  const {positions: original, indices}=surface;
  if(original.length<60) return surface;
  let positions=Float64Array.from(original);
  const sums=new Float64Array(original.length);
  const degree=new Uint16Array(original.length/3);
  for(let i=0;i<indices.length;i+=3) {
    degree[indices[i]]+=2; degree[indices[i+1]]+=2; degree[indices[i+2]]+=2;
  }
  for(const factor of [.6,-.25]) {
    sums.fill(0);
    for(let i=0;i<indices.length;i+=3) {
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      for(let axis=0;axis<3;axis++) {
        const x=positions[a+axis],y=positions[b+axis],z=positions[c+axis];
        sums[a+axis]+=y+z; sums[b+axis]+=x+z; sums[c+axis]+=x+y;
      }
    }
    const next=new Float64Array(positions.length);
    for(let i=0;i<positions.length;i+=3) {
      const n=degree[i/3];
      if(!n) {next.set(positions.subarray(i,i+3),i);continue;}
      const x=positions[i]+factor*(sums[i]/n-positions[i])-original[i];
      const y=positions[i+1]+factor*(sums[i+1]/n-positions[i+1])-original[i+1];
      const z=positions[i+2]+factor*(sums[i+2]/n-positions[i+2])-original[i+2];
      const scale=Math.min(1,.45/Math.max(1e-8,Math.hypot(x,y,z)));
      next[i]=original[i]+x*scale;next[i+1]=original[i+1]+y*scale;next[i+2]=original[i+2]+z*scale;
    }
    positions=next;
  }
  // Reject a relaxation pass rather than emitting degenerate STL facets.
  for(let i=0;i<indices.length;i+=3) {
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
    const vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
    if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<1e-8) return surface;
  }
  return {positions:Array.from(positions),indices};
}
