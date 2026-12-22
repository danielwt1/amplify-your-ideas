import assert from 'node:assert/strict';
import test from 'node:test';
import { validWarp, mapWarp, inverseWarp, rasterizeWarp, validRegionEdit, contains, originalPlacement, encodeBlock, decodeBlock } from '../src/paint-region.ts';
import {decodeStamps,stampEdit,stampLimit} from '../src/paint-stamps.ts';
import {decodePaintingDraft} from '../src/painting-draft.ts';
import {LayerHistory,newLayer} from '../src/paint-layers.ts';

const q=[{x:12,y:10},{x:95,y:25},{x:79,y:104},{x:18,y:79}];
test('non-affine convex corners roundtrip in both windings and reject folded/degenerate/out-of-sheet shapes',()=>{
  const variants=[q,[q[1],q[0],q[3],q[2]],[{x:0,y:0},{x:512,y:0},{x:257,y:512},{x:255,y:512}]];
  for(const quad of variants){
    assert.ok(validWarp(quad));
    for(let v=0;v<=20;v++)for(let u=0;u<=20;u++){
      const point=mapWarp(quad,u/20,v/20),back=inverseWarp(quad,point);
      assert.ok(back,JSON.stringify({quad,u,v}));
      assert.ok(Math.abs(back.u-u/20)<1e-5&&Math.abs(back.v-v/20)<1e-5);
    }
  }
  assert.equal(validWarp([q[0],q[2],q[1],q[3]]),false);
  assert.equal(validWarp([q[0],q[0],q[2],q[3]]),false);
  assert.equal(validWarp([...q.slice(0,3),{x:-1,y:20}]),false);
  assert.equal(inverseWarp(q,{x:0,y:0}),undefined);
  const source={x:20,y:20,width:50,height:50},p={...originalPlacement(source),warp:q};
  assert.ok(contains(source,p,mapWarp(q,.5,.5)));
  assert.ok(validRegionEdit({tool:'region',source,placement:p,mode:'move'}));
  assert.equal(validRegionEdit({tool:'region',source,placement:{...p,warp:[q[0],q[2],q[1],q[3]]},mode:'move'}),false);
  // A non-affine quadrilateral does not preserve parallelogram diagonals.
  const midpoint=mapWarp(q,.5,.5),diagonal={x:(q[0].x+q[2].x)/2,y:(q[0].y+q[2].y)/2};
  assert.notDeepEqual(midpoint,diagonal);
});

test('warp preserves identity pixels, transparent holes, color at alpha edges and deterministic replay',()=>{
  const pixels=new Uint8ClampedArray([255,0,0,255,0,0,255,0,255,0,0,255,255,0,0,255]);
  const identity=[{x:10,y:10},{x:12,y:10},{x:12,y:12},{x:10,y:12}];
  const a=rasterizeWarp(pixels,2,2,identity);
  assert.deepEqual([a.x,a.y,a.width,a.height],[10,10,2,2]);
  // Color of entirely transparent pixels is not material.
  assert.deepEqual(a.pixels,new Uint8ClampedArray([255,0,0,255,0,0,0,0,255,0,0,255,255,0,0,255]));
  const b=rasterizeWarp(pixels,2,2,q);
  assert.deepEqual(rasterizeWarp(pixels,2,2,q),b);
  const alphas=[];
  for(let i=0;i<b.pixels.length;i+=4){
    const alpha=b.pixels[i+3];alphas.push(alpha);
    if(alpha){assert.equal(b.pixels[i],255);assert.equal(b.pixels[i+1],0);assert.equal(b.pixels[i+2],0);}
  }
  assert.ok(alphas.includes(0)&&alphas.includes(255)&&alphas.some(v=>v>0&&v<255));
});

test('warp persists through draft and history codecs while legacy affine operations still validate',()=>{
  const source={x:20,y:20,width:50,height:50},base={tool:'region',source,placement:originalPlacement(source),mode:'move'};
  const operation={...base,placement:{...base.placement,warp:q}};
  const layer=newLayer('A'),initial={active:layer.id,layers:[{...layer,strokes:[base]}]};
  const history=new LayerHistory(initial);
  history.record({active:layer.id,layers:[{...layer,strokes:[base,operation]}]});
  const state=history.current;history.undo();
  const draft={version:1,canvases:[[],[]],mixed:false,smooth:false,layerProjects:[initial,initial],histories:[history.archive(),{operations:[],past:[],future:[]}]};
  const saved=decodePaintingDraft(JSON.stringify(draft));
  const restored=new LayerHistory(saved.layerProjects[0]);restored.restoreArchive(saved.histories[0]);
  assert.ok(restored.redo());assert.deepEqual(restored.current,state);
  const malformed=structuredClone(draft);malformed.histories[0].operations[1].placement.warp=[q[0],q[0],q[2],q[3]];
  assert.throws(()=>decodePaintingDraft(JSON.stringify(malformed)),/inválido/);
});

test('custom stamps are bounded independent pixel blocks and existing marks survive palette deletion',()=>{
  const data=new Uint8ClampedArray([100,220,170,255,0,0,0,0,220,50,10,120,255,0,0,255]);
  const model={id:'a',name:'Sello 1',block:encodeBlock(2,2,data)};
  const palette=decodeStamps(JSON.stringify([model]));
  assert.deepEqual(palette,[model]);
  const edits=[stampEdit(model,{x:0,y:512},2),stampEdit(model,{x:200,y:250},1)];
  assert.ok(edits.every(validRegionEdit));assert.notDeepEqual(edits[0].placement,edits[1].placement);
  palette.pop();assert.equal(palette.length,0);
  for(const edit of edits)assert.deepEqual(decodeBlock(edit.pixels),data);
  const draft={version:1,canvases:[edits,[]],mixed:false,smooth:false};
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)).canvases[0],edits);
  assert.throws(()=>decodeStamps(JSON.stringify([model,model])),/inválido/);
  assert.throws(()=>decodeStamps(JSON.stringify(Array.from({length:stampLimit+1},(_,i)=>({...model,id:String(i)})))),/inválida/);
  assert.throws(()=>decodeStamps(JSON.stringify([{...model,block:{...model.block,width:129}}])),/inválido/);
  assert.throws(()=>decodeStamps(JSON.stringify([{...model,block:encodeBlock(2,2,new Uint8ClampedArray(16))}])),/vacío/);
});
