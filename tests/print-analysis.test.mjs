import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceOf} from '../src/mesh.ts';
import {analyzePrint} from '../src/print-analysis.ts';
const near=(a,b,eps=.01)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
test('uniform box: true mass center, support polygon and minimum sampled chord in mm',()=>{
  const s=surfaceOf({width:2,height:4,depth:3,cells:new Uint8Array(24).fill(1)});
  const r=analyzePrint(s,80);
  near(r.supportAreaMm2,2400);near(r.massProjectionMm[0],20);near(r.massProjectionMm[1],30);near(r.supportMarginMm,20);
  near(r.minSampleMm,40);assert.equal(r.sampledSpans,147);assert.equal(r.ambiguousRays,0);
});
test('thin slab is flagged and sampled in real STL units',()=>{
  const s=surfaceOf({width:1,height:4,depth:3,cells:new Uint8Array(12).fill(1)});
  s.positions=s.positions.map((x,i)=>i%3===0?x*.02:x);
  const r=analyzePrint(s,80);
  near(r.minSampleMm,.4);assert.ok(r.warnings.some(w=>w.includes('0,8 mm')));
});
test('cantilever changes center of mass beyond small support',()=>{
  const s=surfaceOf({width:5,height:2,depth:1,cells:Uint8Array.of(1,0,0,0,0,1,1,1,1,1)});
  const r=analyzePrint(s,20);assert.ok(r.supportMarginMm<0,r.supportMarginMm);assert.ok(r.warnings.some(w=>w.includes('estabilidad')));
});
