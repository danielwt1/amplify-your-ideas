import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {applyClayBrush,makeClayBase,clayVolume,encodePieces,decodePieces} from '../src/sculpture.ts';
const volume=p=>clayVolume(p.clay,p.grid);
const quantile=(values,p)=>+values.sort((a,b)=>a-b)[Math.ceil(values.length*p)-1].toFixed(2);
const scenarios=[['short-cylinder',makeClayBase('cylinder',0,[1.28,1.4,1.28]),.64],['large-cylinder',makeClayBase('cylinder',0,[3,4,3]),1.5]];
console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version}));
for(const [name,seed,radius] of scenarios){
  const encoded=encodePieces([seed]),samples=64;
  const pieces=[];let piece=decodePieces(encoded)[0];
  for(let j=0;j<samples+8;j++){
    const angle=(j%32)*Math.PI/16;
    applyClayBrush(piece,[radius*Math.cos(angle),.15,radius*Math.sin(angle)],{
      tool:j%2?'add':'carve',radius:.16,strength:.85,falloff:.4,normal:[Math.cos(angle),0,Math.sin(angle)]
    });
    pieces.push(structuredClone(piece));
  }
  const cache=new ClaySurfaceCache(),baseline=[],incremental=[];
  let initial=0,visited=0,changed=0,triangles=0;
  for(let j=0;j<pieces.length;j++){
    const p=volume(pieces[j]);
    let start=performance.now();const old=claySurface(p);const a=performance.now()-start;
    start=performance.now();const next=cache.surface(p);const b=performance.now()-start;
    if(old.indices.length!==next.indices.length||old.positions.some((v,i)=>v!==next.positions[i])||old.indices.some((v,i)=>v!==next.indices[i]))throw new Error('geometry mismatch');
    if(j===0)initial=cache.stats.checkedCells;
    if(j>=8){baseline.push(a);incremental.push(b);visited+=cache.stats.checkedCells;changed+=cache.stats.changedVoxels;triangles=next.indices.length/3;}
  }
  console.log(JSON.stringify({name,cells:seed.clay.length,triangles,samples,initialChecked:initial,avgChanged:Math.round(changed/samples),avgChecked:Math.round(visited/samples),oldP50:quantile(baseline,.5),oldP95:quantile(baseline,.95),newP50:quantile(incremental,.5),newP95:quantile(incremental,.95)}));
}
