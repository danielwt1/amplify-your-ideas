import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {preservedClayField} from '../src/preserved-clay.ts';
import {makeClayBase,applyClayBrush,clayVolume} from '../src/sculpture.ts';
const v=p=>clayVolume(p.clay,p.grid);
const q=(a,p)=>+a.sort((x,y)=>x-y)[Math.ceil(a.length*p)-1].toFixed(2);
console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version}));
for(const [name,size,r] of [['short',[1.28,1.4,1.28],.64],['large',[3,4,3],1.5]]){
 const p=makeClayBase('cylinder',0,size),cache=new ClaySurfaceCache(),legacy=new ClaySurfaceCache();
 const full=[],patch=[],old=[],fields=[];
 let t=performance.now();cache.patchSurface(v(p),preservedClayField(p));const cold=performance.now()-t;
 legacy.patchSurface(v(p));let fallback=0;
 for(let j=0;j<72;j++){
   const a=j%32*Math.PI/16;
   if(!applyClayBrush(p,[r*Math.cos(a),.15,r*Math.sin(a)],{tool:j%2?'add':'carve',radius:.16,strength:.85,falloff:.4,normal:[Math.cos(a),0,Math.sin(a)]}))continue;
   const volume=v(p);
   t=performance.now();if(name==='large')legacy.patchSurface(volume);else claySurface(volume);const oldMs=performance.now()-t;
   t=performance.now();const field=preservedClayField(p);const fieldMs=performance.now()-t;
   t=performance.now();const complete=claySurface(volume,field);const fullMs=performance.now()-t;
   t=performance.now();const partial=cache.patchSurface(volume,field);const patchMs=performance.now()-t;
   if(complete.indices.length!==partial.indices.length)throw Error('triangle count mismatch');
   if(j>=8){old.push(oldMs);fields.push(fieldMs);full.push(fieldMs+fullMs);patch.push(fieldMs+patchMs);fallback+=Number(cache.patchStats.fallback);}
 }
 console.log(JSON.stringify({name,updates:old.length,cold:+cold.toFixed(2),fallback,oldP50:q(old,.5),oldP95:q(old,.95),fieldP95:q(fields,.95),fullP50:q(full,.5),fullP95:q(full,.95),patchP50:q(patch,.5),patchP95:q(patch,.95)}));
}
