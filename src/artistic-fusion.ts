import { source as sourceTag } from './provenance.ts';
import { assemble, occupiedBounds } from './assembly.ts';
import { claySurface } from './clay-surface.ts';
import { countComponents, faceNeighbors, type Volume } from './geometry.ts';
import { checkSurface } from './mesh.ts';
import type { Piece, XYZ } from './sculpture.ts';

export type ArtisticMode = 'hybrid' | 'organic';
const INF = 1e8;
const cellIndex = (v: Volume,x: number,y: number,z: number) => (y*v.depth+z)*v.width+x;
const location = (v: Volume,i: number): XYZ => [i%v.width, Math.floor(i/(v.width*v.depth)), Math.floor(i/v.width)%v.depth];

/** Exact squared Euclidean distance on a sampled lattice, separable in 3 axes.
 * Each one-dimensional pass computes the lower envelope of parabolas. */
export function squaredDistances(v: Volume, seed: 0 | 1): Float32Array {
  const result = Float32Array.from(v.cells, c => c===seed ? 0 : INF);
  const max = Math.max(v.width,v.height,v.depth);
  const line = new Float64Array(max), output = new Float64Array(max);
  const sites = new Int32Array(max), cut = new Float64Array(max+1);
  function transform(n: number) {
    let k=0; sites[0]=0; cut[0]=-Infinity; cut[1]=Infinity;
    for(let q=1;q<n;q++) {
      let p=sites[k];
      let s=((line[q]+q*q)-(line[p]+p*p))/(2*(q-p));
      while(k>0 && s<=cut[k]) {
        p=sites[--k]; s=((line[q]+q*q)-(line[p]+p*p))/(2*(q-p));
      }
      sites[++k]=q; cut[k]=s; cut[k+1]=Infinity;
    }
    k=0;
    for(let q=0;q<n;q++) {
      while(cut[k+1]<q) k++;
      const p=sites[k];
      output[q]=(q-p)**2+line[p];
    }
  }
  function apply(start: number,stride: number,n: number) {
    for(let i=0;i<n;i++) line[i]=result[start+i*stride];
    transform(n);
    for(let i=0;i<n;i++) result[start+i*stride]=output[i];
  }
  for(let y=0;y<v.height;y++) for(let z=0;z<v.depth;z++) apply(cellIndex(v,0,y,z),1,v.width);
  for(let y=0;y<v.height;y++) for(let x=0;x<v.width;x++) apply(cellIndex(v,x,y,0),v.width,v.depth);
  for(let z=0;z<v.depth;z++) for(let x=0;x<v.width;x++) apply(cellIndex(v,x,0,z),v.width*v.depth,v.height);
  return result;
}

function source(pieces: Piece[]) {
  const a=assemble(pieces.map(piece=>({piece,offset:0})),{allowDisconnected:true});
  const trim=occupiedBounds(a.volume);
  const size=trim.max.map((m,i)=>(m-trim.min[i]+1)*a.pitch) as XYZ;
  const center=trim.min.map((m,i)=>a.origin[i]+(m+(trim.max[i]-m+1)/2)*a.pitch) as XYZ;
  return {...a,size,center};
}

/** Grow a short solid connector between nearest components, rather than
 * rendering disconnected objects as if they were one. Never delete source material. */
function connect(v: Volume,radius: number,maxDistance: number): number {
  let count=0;
  const n=v.cells.length;
  const queue=new Int32Array(n);
  const parent=new Int32Array(n);
  const visit=(i:number, cb:(next:number)=>boolean) => {
    const x=i%v.width, y=Math.floor(i/(v.width*v.depth)), z=Math.floor(i/v.width)%v.depth;
    for(const [dx,dy,dz] of faceNeighbors) {
      const nx=x+dx,ny=y+dy,nz=z+dz;
      if(nx<0||ny<0||nz<0||nx>=v.width||ny>=v.height||nz>=v.depth) continue;
      if(cb(cellIndex(v,nx,ny,nz))) return true;
    }
    return false;
  };
  const seed=v.cells.indexOf(1);
  if(seed<0) throw new Error('Las formas no producen un volumen híbrido. Prueba la fusión orgánica.');
  while(countComponents(v)>1) {
    if(count>=12) throw new Error('Hay demasiados fragmentos separados. Revisa los aportes o usa el encaje manual.');
    parent.fill(-2);
    parent[seed]=-1; queue[0]=seed;
    let size=1;
    for(let i=0;i<size;i++) visit(queue[i],next=>{
      if(v.cells[next]&&parent[next]===-2) {parent[next]=-1;queue[size++]=next;}
      return false;
    });
    let endpoint=-1;
    for(let i=0;i<size && endpoint<0;i++) visit(queue[i],next=>{
      if(parent[next]!==-2) return false;
      parent[next]=queue[i]; queue[size++]=next;
      if(v.cells[next]) {endpoint=next;return true;}
      return false;
    });
    if(endpoint<0) throw new Error('No se pudo conectar el volumen.');
    let root=endpoint;
    while(parent[root]>=0) root=parent[root];
    const a=location(v,root), b=location(v,endpoint);
    const length=Math.hypot(...a.map((p,i)=>b[i]-p));
    if(length>maxDistance) throw new Error('La fusión necesita un puente demasiado largo. Acerca las partes en los talleres o cambia de modo.');
    // Capsule between nearest occupied cells; sample more finely than a voxel.
    const steps=Math.max(1,Math.ceil(length*2));
    for(let i=0;i<=steps;i++) {
      const p=a.map((value,j)=>value+(b[j]-value)*i/steps);
      for(let y=Math.max(0,Math.floor(p[1]-radius));y<=Math.min(v.height-1,Math.ceil(p[1]+radius));y++)
      for(let z=Math.max(0,Math.floor(p[2]-radius));z<=Math.min(v.depth-1,Math.ceil(p[2]+radius));z++)
      for(let x=Math.max(0,Math.floor(p[0]-radius));x<=Math.min(v.width-1,Math.ceil(p[0]+radius));x++) {
        if((x-p[0])**2+(y-p[1])**2+(z-p[2])**2<=radius**2) v.cells[cellIndex(v,x,y,z)]=1;
      }
    }
    count++;
  }
  return count;
}

/** Independent, deterministic composition. Hybrid = interpolate signed fields
 * of centered, uniformly sized contributions; organic = blend distance fields
 * around their overlap, preserving the material of both inputs. */
export function artisticFusion(aPieces: Piece[], bPieces: Piece[], mode: ArtisticMode, balance=.5, strength=.65) {
  if(!aPieces.length||!bPieces.length) throw new Error('Cada escultor necesita aportar material.');
  if(!Number.isFinite(balance)||balance<.2||balance>.8||!Number.isFinite(strength)||strength<.2||strength>1) throw new Error('Ajustes de fusión inválidos.');
  const sources=[source(aPieces),source(bPieces)];
  const spans=sources.map(s=>Math.max(...s.size));
  const target=(spans[0]+spans[1])/2;
  const scales=sources.map((_,i)=>mode==='hybrid'?target/spans[i]:1);
  const sizes=sources.map((s,i)=>s.size.map(n=>n*scales[i]) as XYZ);
  const overlap=Math.min(sizes[0][0],sizes[1][0])*.33;
  const centers: XYZ[]=mode==='hybrid'?[[0,0,0],[0,0,0]]:
    [[-(sizes[0][0]-overlap)/2,0,0],[(sizes[1][0]-overlap)/2,0,0]];
  const minSize=Math.min(...sizes.flat());
  const blendRadius=Math.max(.12,Math.min(target*.4,minSize*.7)*strength);
  const min=[0,1,2].map(axis=>Math.min(...sizes.map((s,i)=>centers[i][axis]-s[axis]/2))-blendRadius) as XYZ;
  const max=[0,1,2].map(axis=>Math.max(...sizes.map((s,i)=>centers[i][axis]+s[axis]/2))+blendRadius) as XYZ;
  const pitch=Math.max(.05,Math.max(...max.map((m,i)=>m-min[i]))/100);
  const dims=max.map((m,i)=>Math.ceil((m-min[i])/pitch)+2);
  const origin=min.map(v=>v-pitch) as XYZ;
  const grid={width:dims[0],height:dims[1],depth:dims[2]};
  const length=dims[0]*dims[1]*dims[2];
  const volumes=sources.map((s,i)=>{
    const cells=new Uint8Array(length);
    const scale=scales[i], center=centers[i];
    const sample=(axis:number,coordinate:number)=>Math.floor(((origin[axis]+(coordinate+.5)*pitch-center[axis])/scale+s.center[axis]-s.origin[axis])/s.pitch);
    const xs=Array.from({length:grid.width},(_,x)=>sample(0,x));
    const ys=Array.from({length:grid.height},(_,y)=>sample(1,y));
    const zs=Array.from({length:grid.depth},(_,z)=>sample(2,z));
    let index=0;
    for(const y of ys) for(const z of zs) for(const x of xs) {
      cells[index++]=x>=0&&y>=0&&z>=0&&x<s.volume.width&&y<s.volume.height&&z<s.volume.depth?s.volume.cells[cellIndex(s.volume,x,y,z)]:0;
    }
    if(!cells.includes(1)) throw new Error('Un aporte pierde demasiado detalle en la rejilla de fusión.');
    return {...grid,cells};
  });
  const [a,b]=volumes;
  const da=squaredDistances(a,1), db=squaredDistances(b,1);
  const insideA=mode==='hybrid'?squaredDistances(a,0):undefined;
  const insideB=mode==='hybrid'?squaredDistances(b,0):undefined;
  const volume: Volume={...grid,cells:new Uint8Array(length)};
  const provenance = new Uint8Array(length);
  let added=0,removed=0,contributionA=0,contributionB=0;
  const blend=blendRadius/pitch;
  for(let i=0;i<length;i++) {
    const va=a.cells[i],vb=b.cells[i];
    if(mode==='hybrid') {
      const sa=va? .5-Math.sqrt(insideA![i]):Math.sqrt(da[i])-.5;
      const sb=vb? .5-Math.sqrt(insideB![i]):Math.sqrt(db[i])-.5;
      volume.cells[i]=Number(sa*(1-balance)+sb*balance<0);
    } else {
      const x=Math.sqrt(da[i]),y=Math.sqrt(db[i]);
      // Fill the saddle between nearby surfaces, not the entire bounding box.
      volume.cells[i]=Number(va||vb||(x+y<=blend && x>0 && y>0));
    }
    if(volume.cells[i]) {
      provenance[i] = (va | (vb << 1)) || sourceTag.generated;
      if(!va&&!vb) added++;
      if(va&&!vb) contributionA++;
      if(vb&&!va) contributionB++;
    } else if(va||vb) removed++;
  }
  const connectors=connect(volume,Math.max(2,Math.round(Math.min(blend*.32, minSize/pitch*.12))),Math.max(6, target/pitch*.6));
  for (let i=0;i<length;i++) if (volume.cells[i] && !provenance[i]) provenance[i]=sourceTag.generated;
  const components=countComponents(volume);
  // Preserve the world-space ground convention for the new, independent work.
  origin[1]=-occupiedBounds(volume).min[1]*pitch;
  const surface=claySurface(volume);
  if(components!==1||!checkSurface(surface)) throw new Error('La fusión no produce una superficie cerrada. Ajusta el balance o prueba otro modo.');
  return {volume,provenance,surface,pitch,origin,components,added,removed,connectors,contributionA,contributionB};
}
