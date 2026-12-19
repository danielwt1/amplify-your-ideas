import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lightDirection,decodePresentation} from '../src/light-studio.ts';
test('light direction has unit length and elevations and azimuth act independently',()=>{
 for(const [a,e] of [[0,15],[90,45],[225,35],[360,85]]){
  const v=lightDirection(a,e);assert.ok(Math.abs(Math.hypot(...v)-1)<1e-12);
  assert.ok(Math.abs(v[1]-Math.sin(e*Math.PI/180))<1e-12);
 }
 assert.ok(lightDirection(90,45)[0]>0.7);assert.ok(lightDirection(270,45)[0]<-.7);
});
test('lighting persistence rejects malformed settings',()=>{
 const s={lights:[{enabled:true,azimuth:35,elevation:45,intensity:3},{enabled:false,azimuth:225,elevation:35,intensity:2}],material:'neutral',receiver:'floor',view:'orbit'};
 assert.deepEqual(decodePresentation(JSON.stringify(s)),s);
 assert.throws(()=>decodePresentation(JSON.stringify({...s,lights:[{...s.lights[0],elevation:0},s.lights[1]]})));
 assert.throws(()=>decodePresentation(JSON.stringify({...s,receiver:'other'})));
});
