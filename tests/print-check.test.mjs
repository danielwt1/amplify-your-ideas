import assert from 'node:assert/strict';
import {test} from 'node:test';
import {surfaceOf,stlOf} from '../src/mesh.ts';
import {inspectPrint} from '../src/print-check.ts';
test('preflight uses the actual STL axis and size, with positive volume',()=>{
  const s=surfaceOf({width:2,height:4,depth:3,cells:new Uint8Array(24).fill(1)});
  const r=inspectPrint(s,80);
  assert.ok(r.ok);assert.deepEqual(r.dimensionsMm,[40,60,80]);
  assert.equal(r.volumeMm3,40*60*80);
  assert.equal(r.overhangRatio,0);
  assert.equal(r.triangles,new DataView(stlOf(s,80)).getUint32(80,true));
});
test('open meshes, inverted winding and nonfinite or float32-degenerate geometry cannot pass',()=>{
  const cube=surfaceOf({width:1,height:1,depth:1,cells:Uint8Array.of(1)});
  assert.equal(inspectPrint({positions:cube.positions,indices:cube.indices.slice(3)},80).ok,false);
  const inverted=cube.indices.slice();for(let i=0;i<inverted.length;i+=3)[inverted[i+1],inverted[i+2]]=[inverted[i+2],inverted[i+1]];
  assert.equal(inspectPrint({positions:cube.positions,indices:inverted},80).ok,false);
  const bad=cube.positions.slice();bad[0]=NaN;
  assert.equal(inspectPrint({positions:bad,indices:cube.indices},80).ok,false);
  const thin=cube.positions.map((n,i)=>i%3===0?n*1e-16:n);
  assert.equal(inspectPrint({positions:thin,indices:cube.indices},80).ok,false);
});
test('overhang warning excludes bed-facing floor and detects raised underside',()=>{
  const v={width:3,height:3,depth:1,cells:Uint8Array.of(0,1,0,0,1,0,1,1,1)};
  const r=inspectPrint(surfaceOf(v),80);
  assert.ok(r.ok);assert.ok(r.overhangRatio>0);assert.ok(r.warnings.some(w=>w.includes('soportes')));
});
