// CPU-only benchmark of a representative brush-to-BufferGeometry path.
// Deliberately does not call it FPS: display and GPU upload are absent.
import { performance } from 'node:perf_hooks';
import { cpus, platform, release, arch } from 'node:os';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { applyClayBrush, clayFrom, clayVolume, encodePieces, joinedPiece, makeClayBase, newPiece, standardGrid } from '../src/sculpture.ts';
import { artisticFusion } from '../src/artistic-fusion.ts';
import { claySurface, ClaySurfaceCache } from '../src/clay-surface.ts';
import { preservedClayData } from '../src/preserved-clay.ts';
import { tessellateCurved } from '../src/curved-tessellation.ts';
import { checkSurface } from '../src/mesh.ts';
import { occupiedBounds } from '../src/assembly.ts';

const targetMs=Number(process.env.CLAY_BENCHMARK_MS??10000);
if(!Number.isFinite(targetMs)||targetMs<100||targetMs>60000)throw Error('CLAY_BENCHMARK_MS must be 100..60000');
const volume=p=>clayVolume(p.clay,p.grid);
const q=(a,p)=> +(a.toSorted((x,y)=>x-y)[Math.ceil(a.length*p)-1]).toFixed(2);
const round=n=>+n.toFixed(2);
const mib=n=>round(n/1024/1024);
const bytes=p=>Buffer.byteLength(encodePieces([p]));
const brush=(tool,normal)=>({tool,radius:.12,strength:.85,falloff:.2,normal,depth:.85});
function cpuGeometry(piece,surface){
  const grid=piece.grid??standardGrid;
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(surface.positions,3));
  geometry.setIndex(surface.indices);
  geometry.scale(grid.pitch,grid.pitch,grid.pitch);
  geometry.translate(...grid.origin);
  geometry.computeVertexNormals();
  geometry.dispose();
}
function mesh(piece,mode='hybrid',cache,stages){
  const begin=performance.now();
  const v=volume(piece), data=mode==='binary'?undefined:preservedClayData(piece);
  const fieldDone=performance.now();
  const surface=cache?cache.patchSurface(v,data?.signed,data?.refinement):claySurface(v,data?.signed,data?.refinement);
  if(stages){stages.field=fieldDone-begin;stages.mesh=performance.now()-fieldDone;}
  return mode==='settled'&&data?.project?tessellateCurved(surface,data.project):surface;
}
function oppositeSphereError(piece,s){
  const {pitch,origin}=piece.grid??standardGrid;
  let total=0,count=0;
  for(let i=0;i<s.indices.length;i+=3){
    const coords=origin.map((n,k)=>n+pitch*(s.positions[s.indices[i]*3+k]+s.positions[s.indices[i+1]*3+k]+s.positions[s.indices[i+2]*3+k])/3);
    if(coords[0]>-.25)continue;
    total+=Math.abs(Math.hypot(...coords)-.75);
    count++;
  }
  if(!count)throw Error('comparison hemisphere missing');
  return total/count;
}
function memory(){
  const m=process.memoryUsage();
  return {rss:m.rss,heap:m.heapUsed,arrayBuffers:m.arrayBuffers};
}
function highWater(peak){
  const sample=memory();
  for(const key of Object.keys(peak))peak[key]=Math.max(peak[key],sample[key]);
}
function formattedMemory(m){return Object.fromEntries(Object.entries(m).map(([k,v])=>[k,mib(v)]));}
console.log(JSON.stringify({type:'environment',node:process.version,cpu:cpus()[0]?.model,os:platform(),kernel:release(),arch:arch(),logicalCpus:cpus().length,targetMs,explicitGC:Boolean(global.gc)}));

// Compare a coarse unedited sphere and a fine sphere with a small local
// carving. Only the remote hemisphere is used to compare radial accuracy.
// The three fine routes below receive the exact same field, not new edits.
const old=newPiece('sphere',0);old.clay=clayFrom('sphere');
const fine=makeClayBase('sphere',0,[1.5,1.5,1.5]);
if(!applyClayBrush(fine,[.75,0,0],brush('carve',[1,0,0])))throw Error('static edit missed');
for(const [label,p,mode] of [
  ['legacy-binario',old,'binary'],['fino-binario',fine,'binary'],['fino-hibrido',fine,'hybrid'],['fino-hibrido-teselado',fine,'settled']
]){
  for(let i=0;i<5;i++)cpuGeometry(p,mesh(p,mode));
  global.gc?.();
  const start=memory(),peak={...start},samples=[];let s;
  for(let i=0;i<20;i++){
    const t=performance.now();s=mesh(p,mode);cpuGeometry(p,s);samples.push(performance.now()-t);highWater(peak);
  }
  if(!checkSurface(s))throw Error(label+' not closed');
  console.log(JSON.stringify({type:'static',label,pitch:p.grid?.pitch??standardGrid.pitch,cells:p.clay.length,serializedBytes:bytes(p),triangles:s.indices.length/3,
    remoteFaceCentroidError:oppositeSphereError(p,s),p50:q(samples,.5),p95:q(samples,.95),samples:samples.length,memoryMiB:{start:formattedMemory(start),sampledPeak:formattedMemory(peak)}}));
}

const cylinder=makeClayBase('cylinder',0,[1.28,1.4,1.28]);
const f=artisticFusion([makeClayBase('cylinder',0,[.9,1.1,.9])],[makeClayBase('sphere',0,[.85,.85,.85])],'hybrid');
const union=joinedPiece(f.volume,f.origin,f.pitch,f.reference,f.referenceTags,f.referenceRoots);

for(const [label,seed] of [['cilindro',cylinder],['union-artistica',union]]){
  const bounds=occupiedBounds(volume(seed));
  // Determine a brush contact along each local X scan. Select occupied YZ
  // lines with adequate material so the timed path really modifies clay.
  const contacts=[];
  const {width,height,depth,cells}=volume(seed);
  for(let z=bounds.min[2]+2;z<=bounds.max[2]-2;z+=3){
    const y=Math.round((bounds.min[1]+bounds.max[1])/2);
    for(let x=width-1;x>=0;x--)if(cells[(y*depth+z)*width+x]){
      contacts.push([x+.5,y+.5,z+.5].map((v,k)=>seed.grid.origin[k]+v*seed.grid.pitch));break;
    }
  }
  if(contacts.length<2)throw Error('Not enough contacts '+label);
  let p=structuredClone(seed),s,cache;
  // Same cache eligibility as the individual edit preview. For editing the
  // artistic union workshop, view.editPreview disables the block cache.
  const useCache=label==='cilindro'&&seed.clay.length>=400000;
  const step=i=>{
    if(i%20===0){p=structuredClone(seed);cache=useCache?new ClaySurfaceCache():undefined;}
    const point=contacts[Math.floor(i/2)%contacts.length];
    const t=performance.now();
    const changed=applyClayBrush(p,point,brush(i%2?'add':'carve',[1,0,0]));
    const stages={mutation:performance.now()-t};
    if(changed){
      s=mesh(p,'hybrid',cache,stages);
      const startNormals=performance.now();cpuGeometry(p,s);stages.geometry=performance.now()-startNormals;
    }
    return {changed,ms:performance.now()-t,stages};
  };
  for(let i=0;i<10;i++)step(i);
  global.gc?.();
  const beginning=memory(),peak={...beginning},samples=[];
  let attempts=0;
  const stages={mutation:[],field:[],mesh:[],geometry:[]};
  const begin=performance.now();
  while(performance.now()-begin<targetMs){
    const result=step(attempts++);
    if(result.changed){
      samples.push(result.ms);
      for(const [key,value] of Object.entries(result.stages))stages[key].push(value);
    }
    highWater(peak);
  }
  const elapsed=performance.now()-begin;
  if(!samples.length||!s||!checkSurface(s))throw Error('benchmark path did not yield closed clay '+label);
  console.log(JSON.stringify({type:'stroke',label,elapsedMs:round(elapsed),attempts,updates:samples.length,p50:q(samples,.5),p95:q(samples,.95),
    stageMs:Object.fromEntries(Object.entries(stages).map(([key,values])=>[key,{p50:q(values,.5),p95:q(values,.95)}])),
    cpuUpdatesPerSecond:round(samples.length*1000/elapsed),cells:p.clay.length,seedBytes:bytes(seed),serializedBytes:bytes(p),triangles:s.indices.length/3,cache:useCache,
    memoryMiB:{start:formattedMemory(beginning),sampledPeak:formattedMemory(peak),end:formattedMemory(memory())}}));
}
