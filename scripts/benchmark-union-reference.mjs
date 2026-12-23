// Paired CPU benchmark. Supply baseline modules from the previous commit.
// No display/GPU/FPS inference; both paths receive exactly the same edits.
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {cpus} from 'node:os';
import {artisticFusion} from '../src/artistic-fusion.ts';
import {applyClayBrush,clayVolume,joinedPiece,makeClayBase} from '../src/sculpture.ts';
import {claySurface} from '../src/clay-surface.ts';
import {preservedClayData as current} from '../src/preserved-clay.ts';
const {preservedClayData:previous}=await import('../src/.bench-preserved-before.ts');
const f=artisticFusion([makeClayBase('cylinder',0,[.9,1.1,.9])],[makeClayBase('sphere',0,[.85,.85,.85])],'hybrid');
const seed=joinedPiece(f.volume,f.origin,f.pitch,f.reference,f.referenceTags,f.referenceRoots);
const samples=[[],[]],fields=[[],[]];
const digest=s=>createHash('sha256').update(Buffer.from(Float64Array.from(s.positions).buffer)).update(Buffer.from(Uint32Array.from(s.indices).buffer)).digest('hex');
const q=(x,p)=>+x.toSorted((a,b)=>a-b)[Math.ceil(x.length*p)-1].toFixed(2);
let p=structuredClone(seed),count=0;
const {width,height,depth,cells}=clayVolume(p.clay,p.grid),contacts=[];
for(let z=2;z<depth-2;z+=3){const y=Math.round(height/2);for(let x=width-1;x>=0;x--)if(cells[(y*depth+z)*width+x]){contacts.push([x+.5,y+.5,z+.5].map((v,k)=>p.grid.origin[k]+v*p.grid.pitch));break;}}
for(let i=0;i<64;i++){
  if(i%16===0)p=structuredClone(seed);
  if(!applyClayBrush(p,contacts[Math.floor(i/2)%contacts.length],{tool:i%2?'add':'carve',radius:.12,strength:.85,falloff:.2,normal:[1,0,0],depth:.85}))continue;
  const hashes=[];
  for(const k of i%2?[1,0]:[0,1]){
    const start=performance.now(),data=(k===0?previous:current)(p),field=performance.now()-start;
    const v=clayVolume(p.clay,p.grid);
    const surface=claySurface(v,data.signed,data.refinement);
    const elapsed=performance.now()-start;
    hashes[k]=digest(surface);
    if(i>=8){fields[k].push(field);samples[k].push(elapsed);}
  }
  assert.equal(hashes[0],hashes[1]);count++;
}
assert.ok(samples[0].length>=40);
console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version,cells:seed.clay.length,exactPairs:count,samples:samples[0].length,field:fields.map(x=>({p50:q(x,.5),p95:q(x,.95)})),fieldAndMesh:samples.map(x=>({p50:q(x,.5),p95:q(x,.95)}))}));
