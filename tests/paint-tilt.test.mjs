import {test} from 'node:test';
import assert from 'node:assert/strict';
import {penTilt,interpolateTilt,tiltFootprint} from '../src/paint-tilt.ts';
import {mirrored} from '../src/paint-color.ts';
import {decodePaintingDraft} from '../src/painting-draft.ts';
test('tilt is captured only with pen, interpolated and reflected with brush symmetry',()=>{
  assert.deepEqual(penTilt({pointerType:'mouse',tiltX:60,tiltY:20}),{});
  assert.deepEqual(penTilt({pointerType:'pen',tiltX:Infinity,tiltY:20}),{});
  const p=penTilt({pointerType:'pen',tiltX:60,tiltY:20});
  assert.deepEqual(interpolateTilt({},p,.5),{tiltX:30,tiltY:10});
  assert.equal(tiltFootprint({}).stretch,1);assert.ok(tiltFootprint(p).stretch>1.5);
  assert.deepEqual(mirrored({x:100,y:100,...p},'horizontal')[1],{x:412,y:100,tiltX:-60,tiltY:20});
  assert.deepEqual(mirrored({x:100,y:100,...p},'radial')[1],{x:412,y:100,tiltX:-20,tiltY:60});
});
test('tilt survives draft reload and rejects partial or out of range data',()=>{
  const stroke={color:'#123456',width:30,eraser:false,style:'pencil',points:[{x:1,y:3,pressure:.3,tiltX:50,tiltY:-15}]};
  const draft={version:1,canvases:[[stroke],[]],mixed:false,smooth:false};
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)),draft);
  for(const tilt of [{tiltX:91,tiltY:0},{tiltX:20,tiltY:undefined}]){
    Object.assign(stroke.points[0],tilt); assert.throws(()=>decodePaintingDraft(JSON.stringify(draft)),/inválido/);
  }
});
