import { chooseContact, placeContact } from './fusion-placement.ts';
import { source as sourceTag } from './provenance.ts';
import { occupiedBounds } from './assembly.ts';
import { groupField } from './source-field.ts';
import { claySurface } from './clay-surface.ts';
import { countComponents, faceNeighbors, type Volume } from './geometry.ts';
import { checkSurface } from './mesh.ts';
import {quantizeSurfaceField,unpackSurfaceField,encodeSurfaceField,encodeReferenceTags} from './surface-reference.ts';
import type { Piece, XYZ } from './sculpture.ts';

export type ArtisticMode = 'hybrid' | 'organic';
const cellIndex = (v: Volume,x: number,y: number,z: number) => (y*v.depth+z)*v.width+x;
const location = (v: Volume,i: number): XYZ => [i%v.width, Math.floor(i/(v.width*v.depth)), Math.floor(i/v.width)%v.depth];

export { squaredDistances } from './distance-field.ts';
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

/** Compose complete shapes, not an average of incompatible signed fields.
 * Hybrid changes relative scale moderately and blends a wider local seam;
 * organic retains source scale. Neither removes sampled source material. */
export function artisticFusion(aPieces: Piece[], bPieces: Piece[], mode: ArtisticMode, balance=.5, strength=.65) {
  if(!aPieces.length||!bPieces.length) throw new Error('Cada escultor necesita aportar material.');
  if(!Number.isFinite(balance)||balance<.2||balance>.8||!Number.isFinite(strength)||strength<.2||strength>1) throw new Error('Ajustes de fusión inválidos.');
  const sources=[groupField(aPieces),groupField(bPieces)];
  const scales=mode==='hybrid'?[1+(.5-balance)*.6,1+(balance-.5)*.6]:[1,1];
  const sizes=sources.map((s,i)=>s.size.map(n=>n*scales[i]) as XYZ);
  const target=(Math.max(...sizes[0])+Math.max(...sizes[1]))/2;
  const thin=Math.min(...sizes.flat());
  // Resolution bounded by the editable lattice; analytical surfaces are
  // interpolated at sub-cell precision, independent of the occupancy raster.
  const pitch=Math.max(.025,Math.max(...sizes[0].map((n,i)=>n+sizes[1][i]))/112);
  // Polynomial smooth minimum: maximum exterior growth is k/4, not k.
  // Bound k by the thinner contribution and by a few cells of the common grid.
  const k=Math.min(thin*.8,target*.12,pitch*4)*(mode==='hybrid'?1:.8)*strength;
  const dims=[0,1,2].map(axis=>Math.ceil(Math.max(...sizes.map(s=>s[axis]))/pitch)+4);
  const min=dims.map(n=>-n*pitch/2);
  const grid={width:dims[0],height:dims[1],depth:dims[2]};
  const length=dims[0]*dims[1]*dims[2];
  const sample=(i:number,x:number,y:number,z:number)=>{
    const s=sources[i],sc=scales[i];
    return sc*s.sample((min[0]+(x+.5)*pitch)/sc+s.center[0],(min[1]+(y+.5)*pitch)/sc+s.center[1],(min[2]+(z+.5)*pitch)/sc+s.center[2]);
  };
  const centered=sources.map((_,i)=>{
    const cells=new Uint8Array(length);
    let index=0;
    for(let y=0;y<grid.height;y++) for(let z=0;z<grid.depth;z++) for(let x=0;x<grid.width;x++)
      cells[index++]=Number(sample(i,x,y,z)<0);
    if(!cells.includes(1)) throw new Error('Un aporte pierde demasiado detalle en la rejilla de fusión.');
    return {...grid,cells};
  });
  const placement=chooseContact(centered[0],centered[1]);
  const {volumes:[a,b],offset}=placeContact(centered[0],centered[1],placement,4);
  let volume: Volume={width:a.width,height:a.height,depth:a.depth,cells:new Uint8Array(a.cells.length)};
  let provenance = new Uint8Array(volume.cells.length);
  let signed=new Float32Array(volume.cells.length);
  let contributionA=0,contributionB=0,shared=0;
  for(let i=0;i<volume.cells.length;i++) {
    const va=a.cells[i],vb=b.cells[i];
    const [x,y,z]=location(volume,i).map((n,j)=>n+offset[j]);
    const da=sample(0,x,y,z),db=sample(1,x-placement.shift[0],y-placement.shift[1],z-placement.shift[2]);
    const h=Math.max(k-Math.abs(da-db),0);
    // No global averaging. Exact source field away from the narrow seam.
    const d=Math.min(da,db)-(k>0?h*h/(4*k):0);
    const tag=va|(vb<<1);
    signed[i]=d;
    if(tag||d<0) {
      volume.cells[i]=1;
      provenance[i]=tag||sourceTag.generated;
      if(tag===1) contributionA++;
      if(tag===2) contributionB++;
      if(tag===3) shared++;
    }
  }
  // A nearly swallowed source is not an acceptable artistic composition.
  if(contributionA<.35*(contributionA+shared)||contributionB<.35*(contributionB+shared))
    throw new Error('El encaje oculta demasiado un aporte. Cambia el balance o utiliza el encaje manual.');
  const connectors=connect(volume,Math.max(1,Math.min(2,Math.round(thin/pitch*.12))),Math.max(3,Math.min(6,target/pitch*.12)));
  let added=0;
  for(let i=0;i<volume.cells.length;i++) if(volume.cells[i]) {
    if(!provenance[i]) {provenance[i]=sourceTag.generated;signed[i]=Math.min(signed[i],-pitch*.35);}
    if(provenance[i]===sourceTag.generated) added++;
  }
  const components=countComponents(volume);
  // Remove unused working padding so the editor can import the same lattice.
  const occupied=occupiedBounds(volume);
  const minCrop=occupied.min.map(n=>Math.max(0,n-1));
  const maxCrop=occupied.max.map((n,i)=>Math.min([volume.width,volume.height,volume.depth][i]-1,n+1));
  const size=maxCrop.map((n,i)=>n-minCrop[i]+1);
  if(size.some(n=>n>128)) throw new Error('La unión supera el límite de detalle editable.');
  const cropped:Volume={width:size[0],height:size[1],depth:size[2],cells:new Uint8Array(size.reduce((a,b)=>a*b,1))};
  const croppedTags=new Uint8Array(cropped.cells.length);
  const croppedSigned=new Float32Array(cropped.cells.length);
  for(let y=0;y<cropped.height;y++) for(let z=0;z<cropped.depth;z++){
    const from=cellIndex(volume,minCrop[0],y+minCrop[1],z+minCrop[2]);
    const to=cellIndex(cropped,0,y,z);
    cropped.cells.set(volume.cells.subarray(from,from+cropped.width),to);
    croppedTags.set(provenance.subarray(from,from+cropped.width),to);
    croppedSigned.set(signed.subarray(from,from+cropped.width),to);
  }
  volume=cropped; provenance=croppedTags; signed=croppedSigned;
  const bounds=occupiedBounds(volume);
  const origin:XYZ=[-(bounds.min[0]+bounds.max[0]+1)*pitch/2,-bounds.min[1]*pitch,-(bounds.min[2]+bounds.max[2]+1)*pitch/2];
  const band=quantizeSurfaceField(volume,signed,pitch);
  const reference=encodeSurfaceField(band),referenceTags=encodeReferenceTags(provenance);
  const surface=claySurface(volume,unpackSurfaceField(band));
  if(components!==1||!checkSurface(surface)) throw new Error('La fusión no produce una superficie cerrada. Ajusta la transición o prueba otro modo.');
  const sourceCounts=centered.map(v=>v.cells.reduce((sum,cell)=>sum+cell,0));
  const removed=sourceCounts[0]+sourceCounts[1]-contributionA-contributionB-2*shared;
  if(removed!==0) throw new Error('La fusión perdió material durante el montaje.');
  return {volume,provenance,surface,pitch,origin,reference,referenceTags,components,added,removed,connectors,contributionA,contributionB,shared,placement,sourceCounts,scales,analyticCount:sources.reduce((n,s)=>n+s.analyticCount,0),seamWidth:k};
}

