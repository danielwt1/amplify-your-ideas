import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composePaint} from '../src/paint-composition-job.ts';
import {mixPaint,reframePaint,softenPaintEdges} from '../src/composition.ts';

test('background composition matches the original synchronous operators',()=>{
  const width=20,height=20,a=new Uint8ClampedArray(width*height*4),b=a.slice();
  a.set([30,80,160,255],4*23);b.set([230,140,20,200],4*321);
  for(const creative of [false,true])for(const smooth of [false,true])for(const blend of ['average','multiply','screen']){
    const job={a,b,width,height,creative,smooth,blend,balance:.3};
    const beforeA=a.slice(),beforeB=b.slice();
    const aa=creative?reframePaint(a,width,height):a,bb=creative?reframePaint(b,width,height):b;
    const expected=mixPaint(aa,bb,.3,blend);
    const actual=composePaint(job);
    assert.deepEqual(actual.pixels,smooth?softenPaintEdges(expected,width,height):expected);
    assert.deepEqual(actual.sourceA,aa);assert.deepEqual(actual.sourceB,bb);
    assert.deepEqual(a,beforeA);assert.deepEqual(b,beforeB);
  }
});
