// CPU-only benchmark: synchronous extraction versus worker dispatch.
// This does not measure browser frame rate or GPU upload/render time.
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {buildBrushPreview} from '../src/brush-preview.ts';
import {ClaySurfaceCache} from '../src/clay-surface.ts';
import {makeClayBase,applyClayBrush} from '../src/sculpture.ts';

const entry=new URL('../src/brush-preview-worker.ts',import.meta.url).href;
const bootstrap=`import {parentPort} from 'node:worker_threads';
  globalThis.self={addEventListener:(_,listener)=>parentPort.on('message',data=>listener({data})),
    postMessage:(data,options)=>parentPort.postMessage(data,options.transfer)};
  await import(${JSON.stringify(entry)});`;
const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(bootstrap)));
const p95=a=>+a.sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1].toFixed(2);
let revision=0;
try{
  console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version,scope:'CPU only, no WebGL'}));
  for(const [name,size,r] of [['normal',[1.28,1.4,1.28],.64],['large',[3,4,3],1.5]]){
    const piece=makeClayBase('cylinder',0,size),cache=new ClaySurfaceCache();
    const synchronous=[],dispatch=[],workerRoundTrip=[],stamp=[];
    for(let i=0;i<30;i++){
      const a=i*Math.PI/16,normal=[Math.cos(a),0,Math.sin(a)];
      const started=performance.now();
      if(!applyClayBrush(piece,[r*normal[0],.15,r*normal[2]],{tool:i%2?'add':'carve',radius:.2,strength:.9,falloff:.4,normal}))continue;
      const stampMs=performance.now()-started;
      let t=performance.now();
      const expected=buildBrushPreview(piece,piece.clay.length>=400_000?cache:undefined),syncMs=performance.now()-t;
      const response=once(worker,'message');
      t=performance.now();
      worker.postMessage({revision:++revision,piece});
      const dispatched=performance.now()-t;
      const [result]=await response;
      const roundTrip=performance.now()-t;
      if(result.error||!result.preview||result.preview.indices.length!==expected.indices.length)throw Error(result.error??'preview mismatch');
      if(i>=5){synchronous.push(syncMs);dispatch.push(dispatched);workerRoundTrip.push(roundTrip);stamp.push(stampMs);}
    }
    console.log(JSON.stringify({name,cells:piece.clay.length,samples:stamp.length,synchronousExtractionP95Ms:p95(synchronous),workerDispatchP95Ms:p95(dispatch),workerRoundTripP95Ms:p95(workerRoundTrip),stampP95Ms:p95(stamp)}));
  }
}finally{await worker.terminate();}
