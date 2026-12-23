import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rasterScale,rasterCacheLimit} from '../src/paint-resolution.ts';
import {encodeBlock,decodeBlock,validRegionEdit,rasterizeWarp} from '../src/paint-region.ts';
import {decodePaintingDraft,decodeOnlinePaintingDraft} from '../src/painting-draft.ts';
import {fillRegion} from '../src/paint-fill.ts';
import {diffusePaint} from '../src/paint-pigment.ts';
import {newLayer} from '../src/paint-layers.ts';

test('native pixel blocks preserve sub-logical detail, including raw and runs at 1024',()=>{
  const uniform=new Uint8ClampedArray(1024**2*4).fill(77);
  const detail=Uint8ClampedArray.from({length:1024**2*4},(_,i)=>i%251);
  for(const pixels of [uniform,detail]){
    const block=encodeBlock(1024,1024,pixels);
    assert.deepEqual(decodeBlock(block),pixels);
    assert.equal(validRegionEdit({tool:'region',source:{x:0,y:0,width:512,height:512},mode:'paste',placement:{x:256,y:256,scale:1,angle:0},pixels:block}),true);
    assert.throws(()=>decodeBlock({...block,width:2048}));
  }
  assert.throws(()=>encodeBlock(1024,1024,new Uint8ClampedArray(8)));
});
test('2x native warp preserves independent subpixels and 512-coordinate geometry',()=>{
  const q=[{x:7,y:9},{x:9,y:9},{x:9,y:11},{x:7,y:11}];
  const pixels=Uint8ClampedArray.from({length:64},(_,i)=>i%4===3?255:Math.floor(i/4)*13);
  const r=rasterizeWarp(pixels,4,4,q,2);
  assert.deepEqual([r.x,r.y,r.width,r.height],[14,18,4,4]);
  assert.deepEqual(r.pixels,pixels);
  assert.throws(()=>rasterizeWarp(pixels,4,4,q,3));
});
test('versioned resolution and native history round-trip, online stays at 512',()=>{
  const base={version:1,canvases:[[],[]],mixed:false,smooth:false};
  assert.deepEqual(decodePaintingDraft(JSON.stringify(base)),base);
  const layer=newLayer('A');
  const state={active:layer.id,layers:[{...layer,strokes:[{tool:'region',source:{x:0,y:0,width:2,height:2},placement:{x:1,y:1,scale:1,angle:0},mode:'paste',pixels:encodeBlock(4,4,new Uint8ClampedArray(64))}]}]};
  const draft={...base,version:2,resolution:1024,layerProjects:[state,state]};
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)),draft);
  assert.throws(()=>decodePaintingDraft(JSON.stringify({...draft,resolution:2048})));
  assert.throws(()=>decodeOnlinePaintingDraft(JSON.stringify(draft)));
  assert.throws(()=>decodeOnlinePaintingDraft(JSON.stringify({layers:state})));
  assert.equal(rasterScale(1024),2);
  assert.equal(rasterCacheLimit(1024,false),2);assert.equal(rasterCacheLimit(1024,true),1);
});
test('native fill and diffusion operate between adjacent physical pixels, not an upscaled 512 proxy',()=>{
  const size=1024,pixels=new Uint8ClampedArray(size*size*4);
  // A single physical-pixel barrier separates the left and right sides.
  for(let y=0;y<size;y++)pixels.set([0,0,0,255],(y*size+511)*4);
  assert.equal(fillRegion(pixels,size,size,510,0,'#ff0000',0),true);
  assert.deepEqual(Array.from(pixels.slice(510*4,513*4)),[255,0,0,255,0,0,0,255,0,0,0,0]);
  diffusePaint(pixels,size,size,512,512,8,1);
  assert.ok(pixels[(512*size+512)*4+3]>0);
});
