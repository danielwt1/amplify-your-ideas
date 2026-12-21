import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {preservedClayData} from '../src/preserved-clay.ts';
import {makeClayBase,applyClayBrush,clayVolume} from '../src/sculpture.ts';
const v=p=>clayVolume(p.clay,p.grid);
const q=(a,p)=>+a.sort((x,y)=>x-y)[Math.ceil(a.length*p)-1].toFixed(2);
console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version}));
for(const [name,size,r] of [['short',[1.28,1.4,1.28],.64],['large',[3,4,3],1.5]]){
 const p=makeClayBase('cylinder',0,size),oldCache=new ClaySurfaceCache(),cache=new ClaySurfaceCache();
 const old=[],next=[];
 let data=preservedClayData(p),t=performance.now();
 if(name==='large')cache.patchSurface(v(p),data.signed,data.refinement);else claySurface(v(p),data.signed,data.refinement);
 const cold=performance.now()-t;
 if(name==='large')oldCache.patchSurface(v(p),data.signed);
 let fallbacks=0;
 for(let j=0;j<72;j++){
   const a=j%32*Math.PI/16;
   if(!applyClayBrush(p,[r*Math.cos(a),.15,r*Math.sin(a)],{tool:j%2?'add':'carve',radius:.16,strength:.85,falloff:.4,normal:[Math.cos(a),0,Math.sin(a)]}))continue;
   const volume=v(p);t=performance.now();data=preservedClayData(p);const field=performance.now()-t;
   t=performance.now();const previous=name==='large'?oldCache.patchSurface(volume,data.signed):claySurface(volume,data.signed);const oldMs=performance.now()-t;
   t=performance.now();const refined=name==='large'?cache.patchSurface(volume,data.signed,data.refinement):claySurface(volume,data.signed,data.refinement);const nextMs=performance.now()-t;
   if(previous.indices.length!==refined.indices.length)throw Error('refinement changed topology');
   if(j>=8){old.push(field+oldMs);next.push(field+nextMs);fallbacks+=Number(cache.patchStats.fallback);}
 }
 console.log(JSON.stringify({name,updates:old.length,cold:+cold.toFixed(2),fallbacks,oldP50:q(old,.5),oldP95:q(old,.95),refinedP50:q(next,.5),refinedP95:q(next,.95)}));
}
