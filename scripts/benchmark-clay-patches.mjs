import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {applyClayBrush,makeClayBase,clayVolume} from '../src/sculpture.ts';
const v=p=>clayVolume(p.clay,p.grid);
const q=(a,p)=>+a.sort((x,y)=>x-y)[Math.ceil(a.length*p)-1].toFixed(2);
console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version}));
for(const [name,size,r] of [['short',[1.28,1.4,1.28],.64],['large',[3,4,3],1.5]]){
  const p=makeClayBase('cylinder',0,size),cache=new ClaySurfaceCache(),baseline=[],patches=[];
  const start=performance.now();cache.patchSurface(v(p));const cold=performance.now()-start,initial=cache.patchStats.rebuiltPatches;
  let rebuilt=0,fallbacks=0,changed=0;
  for(let j=0;j<72;j++){
    const a=(j%32)*Math.PI/16;
    const modified=applyClayBrush(p,[r*Math.cos(a),.15,r*Math.sin(a)],{tool:j%2?'add':'carve',radius:.16,strength:.85,falloff:.4,normal:[Math.cos(a),0,Math.sin(a)]});
    if(!modified)continue;
    let t=performance.now();const old=claySurface(v(p));const full=performance.now()-t;
    t=performance.now();const next=cache.patchSurface(v(p));const partial=performance.now()-t;
    if(old.indices.length!==next.indices.length)throw Error('triangle count mismatch');
    if(j>=8){baseline.push(full);patches.push(partial);rebuilt+=cache.patchStats.rebuiltPatches;fallbacks+=Number(cache.patchStats.fallback);changed++;}
  }
  console.log(JSON.stringify({name,changed,cold:+cold.toFixed(2),initial,avgRebuilt:+(rebuilt/changed).toFixed(2),fallbacks,fullP50:q(baseline,.5),fullP95:q(baseline,.95),patchP50:q(patches,.5),patchP95:q(patches,.95)}));
}
