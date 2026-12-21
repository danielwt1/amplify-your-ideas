import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rgbOf,hexOf,hslOf,hexFromHsl,mirrored} from '../src/paint-color.ts';
import {mixPaint} from '../src/composition.ts';
import {blendPigment} from '../src/paint-pigment.ts';
test('RGB and HSL round trip, invalid components rejected',()=>{
  for(const color of ['#123456','#ff0000','#00ff00','#0000ff','#ffffff','#000000']){
    assert.equal(hexOf(rgbOf(color)),color);assert.equal(hexFromHsl(hslOf(color)),color);
  }
  assert.throws(()=>hexOf([256,0,0]));assert.throws(()=>hexFromHsl([0,101,0]));
});
test('symmetry avoids duplicate center stamps',()=>{
  assert.deepEqual(mirrored({x:100,y:150},'horizontal'),[{x:100,y:150},{x:412,y:150}]);
  assert.equal(mirrored({x:256,y:256},'radial').length,1);
  assert.equal(mirrored({x:100,y:150},'radial').length,4);
});
test('weighted mix preserves single-source pixels and overlap differs by mode',()=>{
  const a=Uint8ClampedArray.of(100,0,0,255,255,0,0,255),b=Uint8ClampedArray.of(0,200,0,255,0,0,0,0);
  assert.deepEqual([...mixPaint(a,b,.75)],[25,150,0,255,255,0,0,255]);
  assert.equal(mixPaint(a,b,.5,'multiply')[0],0);
  assert.equal(mixPaint(a,b,.5,'screen')[0],100);
});
test('pigment blends inside brush without modifying alpha or remote pixels',()=>{
  const data=new Uint8ClampedArray(9*9*4);
  for(let y=0;y<9;y++)for(let x=0;x<9;x++)data.set(x<4?[255,0,0,255]:[0,0,255,255],(y*9+x)*4);
  const before=data.slice();blendPigment(data,9,9,4.5,4.5,3,1,'blend');
  assert.notDeepEqual(data,before);
  assert.deepEqual(data.slice(0,4),before.slice(0,4));
  assert.ok(data.every((p,i)=>i%4!==3||p===before[i]));
});

import {diffusePaint} from '../src/paint-pigment.ts';
test('diffusion softens opacity at a painted edge without dark or transparent color bleed',()=>{
  const data=new Uint8ClampedArray(21*21*4);
  for(let i=0;i<441;i++)data.set(i%21<10?[230,60,20,255]:[0,0,255,0],i*4);
  const before=data.slice();
  diffusePaint(data,21,21,10,10.5,8,1);
  for(const x of [9,10]){
    const i=(210+x)*4;
    assert.deepEqual([...data.slice(i,i+3)],[230,60,20]);
    assert.ok(data[i+3]>0&&data[i+3]<255);
  }
  assert.deepEqual(data.slice(0,84),before.slice(0,84));
});
test('diffusion of a uniform layer is stable at the canvas boundary',()=>{
  const data=Uint8ClampedArray.from({length:8*8*4},(_,i)=>[14,23,50,173][i%4]);
  const before=data.slice();
  diffusePaint(data,8,8,0,0,12,.75);
  assert.deepEqual(data,before);
});
