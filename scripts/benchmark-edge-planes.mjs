import {performance} from 'node:perf_hooks';
import {claySurface as before} from '../src/.bench-before.ts';
import {claySurface as after} from '../src/clay-surface.ts';
import {makeClayBase, clayVolume, applyClayBrush, joinedPiece} from '../src/sculpture.ts';
import {artisticFusion} from '../src/artistic-fusion.ts';
import {preservedClayData} from '../src/preserved-clay.ts';
import {createHash} from 'node:crypto';
const f=artisticFusion([makeClayBase('cylinder',0,[.9,1.1,.9])],[makeClayBase('sphere',0,[.85,.85,.85])],'hybrid');
const q=(a,p)=>+a.toSorted((x,y)=>x-y)[Math.ceil(a.length*p)-1].toFixed(2);
for(const [label,p] of [['cylinder',makeClayBase('cylinder',0,[1.28,1.4,1.28])],['union',joinedPiece(f.volume,f.origin,f.pitch,f.reference,f.referenceTags,f.referenceRoots)]]){
 let times=[[],[]], count=0; const volume=()=>clayVolume(p.clay,p.grid);
 const hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
 for(let i=0;i<64;i++){
  const a=i*Math.PI/16;
  if(label==='cylinder')applyClayBrush(p,[.64*Math.cos(a),.15,.64*Math.sin(a)],{tool:i%2?'add':'carve',radius:.16,strength:.85,falloff:.4,normal:[Math.cos(a),0,Math.sin(a)]});
  const d=preservedClayData(p),v=volume(),s=[];
  for(const k of i%2?[1,0]:[0,1]){const t=performance.now();s[k]=(k?after:before)(v,d?.signed,d?.refinement);const dt=performance.now()-t;if(i>=8)times[k].push(dt);}
  if(hash(s[0])!==hash(s[1]))throw Error('surface mismatch');count++;
 }
 console.log(JSON.stringify({label,cells:volume().cells.length,samples:count,baseline:[q(times[0],.5),q(times[0],.95)],optimized:[q(times[1],.5),q(times[1],.95)]}));
}
