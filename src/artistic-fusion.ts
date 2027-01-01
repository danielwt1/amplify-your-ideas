import {activationWidth,budgetedSeamWidth,integratedMaterialBudget} from './fusion-seam-budget.ts';
import { contactCandidates, integratedContactCandidates, placeContact, type Placement } from './fusion-placement.ts';
import { source as sourceTag } from './provenance.ts';
import { occupiedBounds } from './assembly.ts';
import { groupField } from './source-field.ts';
import { claySurface,type EdgeRefinement } from './clay-surface.ts';
import { countComponents, faceNeighbors, type Volume } from './geometry.ts';
import { checkSurface } from './mesh.ts';
import {quantizeSurfaceField,unpackSurfaceField,encodeSurfaceField,encodeReferenceTags,edgeRootKey,encodeEdgeRoots} from './surface-reference.ts';
import type { Piece, XYZ } from './sculpture.ts';

export type ArtisticMode = 'hybrid' | 'organic' | 'integrated';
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
export function artisticFusion(aPieces: Piece[], bPieces: Piece[], mode: ArtisticMode, balance=.5, strength=.65, materialBudget=integratedMaterialBudget) {
  if(!aPieces.length||!bPieces.length) throw new Error('Cada escultor necesita aportar material.');
  if(!Number.isFinite(balance)||balance<.2||balance>.8||!Number.isFinite(strength)||strength<.2||strength>1) throw new Error('Ajustes de fusión inválidos.');
  if(!Number.isFinite(materialBudget)||materialBudget<0||materialBudget>integratedMaterialBudget)throw Error('Presupuesto de transición inválido.');
  const sources=[groupField(aPieces),groupField(bPieces)];
  const scales=mode==='hybrid'?[1+(.5-balance)*.6,1+(balance-.5)*.6]:[1,1];
  const sizes=sources.map((s,i)=>s.size.map(n=>n*scales[i]) as XYZ);
  const target=(Math.max(...sizes[0])+Math.max(...sizes[1]))/2;
  const thin=Math.min(...sizes.flat());
  // Resolution bounded by the editable lattice; analytical surfaces are
  // interpolated at sub-cell precision, independent of the occupancy raster.
  const pitch=Math.max(.025,Math.max(...sizes[0].map((n,i)=>n+sizes[1][i]))/(mode==='integrated'?80:112));
  // Polynomial smooth minimum: maximum exterior growth is k/4, not k.
  // Bound k by the thinner contribution and by a few cells of the common grid.
  const wideK=mode==='integrated'?Math.min(thin*.65,target*.26,pitch*8)*strength:Math.min(thin*.8,target*.12,pitch*4)*(mode==='hybrid'?1:.8)*strength;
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
  // Best contact is often valid, but a thin or multi-piece source may
  // connect along another axis. Try the remaining ranked candidates only
  // on failure, without changing source material or extending bridges.
  const candidates=mode==='integrated'?integratedContactCandidates(centered[0],centered[1]):contactCandidates(centered[0],centered[1]);
  let failure:unknown;
  for(const placement of candidates){
    try{return finishPlacement(placement);}
    catch(error){failure??=error;}
  }
  throw failure??new Error('No se encontró un solapamiento que conserve ambos aportes. Ajusta el encaje manualmente.');
  function finishPlacement(placement:Placement){
  const {volumes:[a,b],offset}=placeContact(centered[0],centered[1],placement,4);
  // Preserve a useful transition, but bound the number of exterior cells
  // before meshing. A/B distances are cached for the final occupancy pass.
  let k=wideK;
  let fields:{minimum:Float64Array;difference:Float64Array}|undefined;
  if(mode==='integrated'){
    const minimum=new Float64Array(a.cells.length),difference=new Float64Array(a.cells.length);
    const thresholds:number[]=[];let unionCells=0;
    for(let i=0;i<a.cells.length;i++){
      const [x,y,z]=location(a,i).map((n,j)=>n+offset[j]);
      const da=sample(0,x,y,z),db=sample(1,x-placement.shift[0],y-placement.shift[1],z-placement.shift[2]);
      minimum[i]=Math.min(da,db);difference[i]=Math.abs(da-db);
      if(a.cells[i]||b.cells[i])unionCells++;
      else if(minimum[i]<wideK/4){
        const threshold=activationWidth(da,db);
        if(threshold<=wideK)thresholds.push(threshold);
      }
    }
    const hasEditedClay=sources[0].analyticCount<aPieces.length||sources[1].analyticCount<bPieces.length;
    k=budgetedSeamWidth(hasEditedClay?Math.min(wideK,pitch*4*strength):wideK,thresholds,unionCells,materialBudget);
    fields={minimum,difference};
  }
  let volume: Volume={width:a.width,height:a.height,depth:a.depth,cells:new Uint8Array(a.cells.length)};
  let provenance = new Uint8Array(volume.cells.length);
  let signed=new Float32Array(volume.cells.length);
  let contributionA=0,contributionB=0,shared=0;
  for(let i=0;i<volume.cells.length;i++) {
    const va=a.cells[i],vb=b.cells[i];
    let minimum:number,difference:number;
    if(fields){minimum=fields.minimum[i];difference=fields.difference[i];}
    else{
      const [x,y,z]=location(volume,i).map((n,j)=>n+offset[j]);
      const da=sample(0,x,y,z),db=sample(1,x-placement.shift[0],y-placement.shift[1],z-placement.shift[2]);
      minimum=Math.min(da,db);difference=Math.abs(da-db);
    }
    const h=Math.max(k-difference,0);
    // No global averaging. Exact source field away from the narrow seam.
    const d=minimum-(k>0?h*h/(4*k):0);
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
  if(mode==='integrated'&&(shared<.06*Math.min(contributionA+shared,contributionB+shared)||countComponents(volume)!==1))
    throw new Error('No se logró integrar todos los fragmentos sin inventar puentes. Ajusta el encaje manualmente.');
  const connectors=mode==='integrated'?0:connect(volume,Math.max(1,Math.min(2,Math.round(thin/pitch*.12))),Math.max(3,Math.min(6,target/pitch*.12)));
  let added=0;
  for(let i=0;i<volume.cells.length;i++) if(volume.cells[i]) {
    if(!provenance[i]) {provenance[i]=sourceTag.generated;signed[i]=Math.min(signed[i],-pitch*.35);}
    if(provenance[i]===sourceTag.generated) added++;
  }
  // Never return a technically connected mesh if the seam invented a
  // disproportionate amount of material. Retry a different contact, then
  // report a failed integration rather than publishing an unrecognizable work.
  if(mode==='integrated'&&added>Math.floor(materialBudget*(contributionA+contributionB+shared)))
    throw new Error('La transición añade demasiado material nuevo. Ajusta el encaje manualmente.');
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
  const roots=new Map<number,number>();let residualBefore=0,residualAfter=0;
  const exact=(x:number,y:number,z:number)=>{
    const [px,py,pz]=[x,y,z].map((n,j)=>n+minCrop[j]+offset[j]);
    const da=sample(0,px,py,pz),db=sample(1,px-placement.shift[0],py-placement.shift[1],pz-placement.shift[2]),h=Math.max(k-Math.abs(da-db),0);
    return Math.min(da,db)-(k>0?h*h/(4*k):0);
  };
  const inside=(x:number,y:number,z:number)=>x>=0&&y>=0&&z>=0&&x<volume.width&&y<volume.height&&z<volume.depth;
  const refinement:EdgeRefinement={key:'fusion',root(ax,ay,az,bx,by,bz,t){
    if(!inside(ax,ay,az)||!inside(bx,by,bz))return t;
    const ia=cellIndex(volume,ax,ay,az),ib=cellIndex(volume,bx,by,bz);
    // Artificial bridges have no underlying implicit surface to refine.
    if(mode!=='integrated'&&(provenance[ia]===sourceTag.generated||provenance[ib]===sourceTag.generated))return t;
    const d0=exact(ax,ay,az),d1=exact(bx,by,bz);
    if((d0<0)!==Boolean(volume.cells[ia])||(d1<0)!==Boolean(volume.cells[ib])||(d0<0)===(d1<0))return t;
    let lo=0,hi=1;
    for(let i=0;i<14;i++){const m=(lo+hi)/2,d=exact(ax+(bx-ax)*m,ay+(by-ay)*m,az+(bz-az)*m);if((d<0)===(d0<0))lo=m;else hi=m;}
    const q=Math.max(328,Math.min(65207,Math.round((lo+hi)/2*65535)));
    const at=(f:number)=>Math.abs(exact(ax+(bx-ax)*f,ay+(by-ay)*f,az+(bz-az)*f));
    residualBefore+=at(t);residualAfter+=at(q/65535);
    roots.set(edgeRootKey(volume.width,volume.depth,ax,ay,az,bx,by,bz),q);
    return q/65535;
  }};
  let surface=claySurface(volume,unpackSurfaceField(band),refinement);
  if(!checkSurface(surface)){roots.clear();surface=claySurface(volume,unpackSurfaceField(band));}
  const referenceRoots=roots.size?encodeEdgeRoots(roots):undefined;
  if(components!==1||!checkSurface(surface)) throw new Error('La fusión no produce una superficie cerrada. Ajusta la transición o prueba otro modo.');
  const sourceCounts=centered.map(v=>v.cells.reduce((sum,cell)=>sum+cell,0));
  const removed=sourceCounts[0]+sourceCounts[1]-contributionA-contributionB-2*shared;
  if(removed!==0) throw new Error('La fusión perdió material durante el montaje.');
  return {volume,provenance,surface,pitch,origin,reference,referenceTags,referenceRoots,refinedEdges:roots.size,rootResidual:roots.size?{before:residualBefore/roots.size,after:residualAfter/roots.size}:undefined,components,added,removed,connectors,contributionA,contributionB,shared,placement,sourceCounts,scales,analyticCount:sources.reduce((n,s)=>n+s.analyticCount,0),seamWidth:k};
  }
}

