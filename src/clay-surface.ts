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
  if (!found) return { positions: [], indices: [] };
  return extractSurface(field, row, layer, threshold, (emit) => {
    for (let y = minY; y <= maxY; y++) for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) emit(x,y,z);
  }, !signed);
}

type FieldValues = Float32Array | Uint8Array;
type EmitCell = (x:number,y:number,z:number)=>void;
function extractSurface(field:FieldValues, row:number, layer:number, threshold:number,
    visit:(emit:EmitCell)=>void, relax:boolean):Surface {
  const surface: Surface = { positions: [], indices: [] };
  const { positions, indices } = surface;
  const offsets = corners.map(([x,y,z]) => y * layer + z * row + x);
  const edges = new Map<number, number>();
  const ids = new Uint32Array(8);
  const weights = new Float32Array(8);

  visit((x,y,z)=>{
    const cell = y * layer + z * row + x;
    let mask = 0;
    for (let i = 0; i < 8; i++) {
      ids[i] = cell + offsets[i];
      weights[i] = field[ids[i]];
      if (weights[i] > threshold) mask |= 1 << i;
    }
    if (mask === 0 || mask === 255) return;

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
  });
  return relax ? relaxClaySurface(surface) : surface;
}

/**
 * Incremental binary-density surface extraction. A changed occupied voxel
 * changes its own lattice sample and six neighbors, but changes the crossing
 * topology only in its eight adjacent tetrahedral cells. Keep the crossing
 * set and density field between gestures, then weld and relax the whole
 * boundary in canonical order. This avoids remarching the interior, while
 * retaining the exact same geometry as the stateless extractor.
 *
 * A single instance is intended for one active editor; it owns its snapshot
 * so mutable buffers, undo/redo and grid growth cannot silently stale the cache.
 */
export class ClaySurfaceCache {
  private snapshot?: Uint8Array;
  private width=0;
  private height=0;
  private depth=0;
  private row=0;
  private layer=0;
  private field=new Uint8Array(0);
  private active=new Set<number>();
  private sorted:number[]=[];
  private orderDirty=false;
  private offsets:number[]=[];
  private changed=0;
  private visited=0;

  get stats() { return {changedVoxels:this.changed, checkedCells:this.visited, boundaryCells:this.active.size}; }

  reset() {
    this.snapshot=undefined; this.field=new Uint8Array(0); this.active.clear();
    this.sorted=[]; this.offsets=[]; this.orderDirty=false; this.changed=0; this.visited=0;
  }

  private locate(index:number) {
    const x=index%this.width, y=Math.floor(index/(this.width*this.depth)), z=Math.floor(index/this.width)%this.depth;
    return (y+1)*this.layer+(z+1)*this.row+x+1;
  }

  private density(id:number, delta:number) {
    this.field[id]+=9*delta;
    for(const [dx,dy,dz] of faceNeighbors) this.field[id+dy*this.layer+dz*this.row+dx]+=delta;
  }

  private mark(cell:number) {
    let mask=0;
    for(let i=0;i<8;i++) if(this.field[cell+this.offsets[i]]>isovalue) mask|=1<<i;
    const crossing=mask!==0&&mask!==255;
    if(crossing&&!this.active.has(cell)){this.active.add(cell);this.orderDirty=true;}
    else if(!crossing&&this.active.delete(cell))this.orderDirty=true;
    this.visited++;
  }

  surface(volume:Volume):Surface {
    const {width,height,depth,cells}=volume;
    if(!Number.isInteger(width)||!Number.isInteger(height)||!Number.isInteger(depth)||width<1||height<1||depth<1||
      cells.length!==width*height*depth) throw new Error('Volumen de superficie incompatible.');
    this.changed=0;this.visited=0;
    if(!this.snapshot||width!==this.width||height!==this.height||depth!==this.depth) {
      this.reset();
      this.width=width;this.height=height;this.depth=depth;
      this.row=width+2;this.layer=this.row*(depth+2);
      this.field=new Uint8Array(this.layer*(height+2));
      this.offsets=corners.map(([x,y,z])=>y*this.layer+z*this.row+x);
      this.snapshot=cells.slice();
      let minX=width,minY=height,minZ=depth,maxX=0,maxY=0,maxZ=0;
      for(let i=0;i<cells.length;i++) {
        if(!cells[i])continue;
        this.density(this.locate(i),1);
        const x=i%width,y=Math.floor(i/(width*depth)),z=Math.floor(i/width)%depth;
        minX=Math.min(minX,x);minY=Math.min(minY,y);minZ=Math.min(minZ,z);
        maxX=Math.max(maxX,x+1);maxY=Math.max(maxY,y+1);maxZ=Math.max(maxZ,z+1);
        this.changed++;
      }
      if(this.changed)for(let y=minY;y<=maxY;y++)for(let z=minZ;z<=maxZ;z++)for(let x=minX;x<=maxX;x++)this.mark(y*this.layer+z*this.row+x);
    } else {
      // Find differences across the immutable snapshots. Preserve compatibility
      // with callers that mutate buffers in place and with batch brush stamps.
      const affected=new Set<number>();
      const previous=this.snapshot;
      for(let i=0;i<cells.length;i++) {
        const before=previous[i],after=cells[i];
        if(before===after)continue;
        const id=this.locate(i);
        this.density(id,after-before);
        previous[i]=after;
        this.changed++;
        for(const offset of this.offsets)affected.add(id-offset);
      }
      // All sample deltas must be applied before refreshing masks.
      for(const cell of affected)this.mark(cell);
    }
    if(this.orderDirty) {this.sorted=Array.from(this.active).sort((a,b)=>a-b);this.orderDirty=false;}
    return extractSurface(this.field,this.row,this.layer,isovalue,emit=>{
      for(const cell of this.sorted) {
        const y=Math.floor(cell/this.layer), z=Math.floor(cell/this.row)%(this.depth+2),x=cell%this.row;
        emit(x,y,z);
      }
    },true);
  }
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
