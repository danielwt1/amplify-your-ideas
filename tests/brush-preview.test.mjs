import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {buildBrushPreview} from '../src/brush-preview.ts';
import {claySurface} from '../src/clay-surface.ts';
import {handPreview} from '../src/hand-preview.ts';
import {preservedClayData} from '../src/preserved-clay.ts';
import {makeClayBase,applyClayBrush,clayVolume,encodePieces} from '../src/sculpture.ts';

test('add and carve remesh in a real worker, with identical positions/indices/normals and untouched authoritative clay',async()=>{
  // Browser worker entrypoint with a minimal Node transport adapter.
  const entry=new URL('../src/brush-preview-worker.ts',import.meta.url).href;
  const bootstrap=`import {parentPort} from 'node:worker_threads';
    globalThis.self={addEventListener:(_,listener)=>parentPort.on('message',data=>listener({data})),
      postMessage:(data,options)=>parentPort.postMessage(data,options.transfer)};
    await import(${JSON.stringify(entry)});`;
  const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(bootstrap)));
  try{
    const piece=makeClayBase('cylinder',0);
    let revision=0;
    const request=async()=>{
      const before=encodePieces([piece]);
      const result=once(worker,'message');
      worker.postMessage({revision:++revision,piece});
      const [data]=await result;
      assert.equal(data.revision,revision);
      assert.equal(data.error,undefined);
      assert.equal(encodePieces([piece]),before);
      return data.preview;
    };
    assert.equal(await request(),undefined); // analytic primitive
    for(const [tool,y] of [['carve',.12],['add',-.2],['carve',.3]]){
      assert.ok(applyClayBrush(piece,[.64,y,0],{tool,radius:.28,strength:.9,falloff:.4,normal:[1,0,0]}));
      const field=preservedClayData(piece);
      const canonical=handPreview(claySurface(clayVolume(piece.clay,piece.grid),field?.signed,field?.refinement),piece.grid.pitch,piece.grid.origin);
      const actual=await request();
      assert.deepEqual(actual,canonical);
      assert.deepEqual(actual,buildBrushPreview(piece));
    }
  }finally{await worker.terminate();}
});
