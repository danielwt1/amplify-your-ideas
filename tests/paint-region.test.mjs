import assert from 'node:assert/strict';
import {test} from 'node:test';
import {regionBetween,fitPlacement,corners,contains,encodeBlock,decodeBlock,validRegionEdit} from '../src/paint-region.ts';
import {LayerHistory,newLayer} from '../src/paint-layers.ts';
import {decodePaintingDraft} from '../src/painting-draft.ts';

test('selection bounds and rotated placement preserve the region inside the sheet',()=>{
 const rect=regionBetween({x:-3,y:60},{x:190.4,y:10});
 assert.deepEqual(rect,{x:0,y:10,width:191,height:50});
 const p=fitPlacement(rect,{x:600,y:-5,scale:2,angle:45});
 assert.ok(corners(rect,p).every(v=>v.x>=-1e-8&&v.y>=-1e-8&&v.x<=512+1e-8&&v.y<=512+1e-8));
 assert.equal(contains(rect,p,p),true);
 assert.equal(validRegionEdit({tool:'region',source:rect,placement:p,mode:'move'}),true);
 assert.equal(validRegionEdit({tool:'region',source:rect,placement:{...p,x:900},mode:'move'}),false);
});
test('pixel blocks preserve exact RGBA in raw and run encodings and reject malformed data',()=>{
 for(const bytes of [new Uint8ClampedArray(400),Uint8ClampedArray.from({length:400},(_,i)=>i%251)]) {
  const b=encodeBlock(10,10,bytes);
  assert.deepEqual(decodeBlock(b),bytes);
  assert.throws(()=>decodeBlock({...b,data:'AA=='}));
 }
});
test('layer history archive deduplicates operations and restores undo/redo after reload',()=>{
 const layer=newLayer('A'),state={active:layer.id,layers:[layer]};
 const h=new LayerHistory(state);
 const op={color:'#112233',width:10,eraser:false,points:[{x:25,y:25}]};
 h.record({active:layer.id,layers:[{...layer,strokes:[op]}]});
 h.record({active:layer.id,layers:[{...layer,name:'B',strokes:[op]}]});
 h.undo();
 const archive=h.archive();
 assert.equal(archive.operations.length,1);
 const draft={version:1,canvases:[[],[]],mixed:false,smooth:false,layerProjects:[h.current,state],histories:[archive,{operations:[],past:[],future:[]}]};
 const parsed=decodePaintingDraft(JSON.stringify(draft));
 const restored=new LayerHistory(parsed.layerProjects[0]);restored.restoreArchive(parsed.histories[0]);
 assert.equal(restored.redo(),true);assert.equal(restored.current.layers[0].name,'B');
 assert.equal(restored.undo(),true);assert.equal(restored.undo(),true);assert.deepEqual(restored.current,state);
 const bad=structuredClone(draft);bad.histories[0].future[0].layers[0].strokes=[999];
 assert.throws(()=>decodePaintingDraft(JSON.stringify(bad)),/inválido/);
});
test('affine stretch, shear and reflections fit within the paper and validate on restore',()=>{
 const rect={x:10,y:20,width:170,height:110};
 const p=fitPlacement(rect,{x:500,y:10,scale:2,angle:43,stretch:1.8,shear:.7,flipX:true,flipY:true});
 assert.ok(corners(rect,p).every(v=>v.x>=-1e-8&&v.y>=-1e-8&&v.x<=512+1e-8&&v.y<=512+1e-8));
 assert.ok(contains(rect,p,p));assert.equal(contains(rect,p,{x:-1000,y:0}),false);
 assert.ok(validRegionEdit({tool:'region',source:rect,placement:p,mode:'move'}));
 assert.equal(validRegionEdit({tool:'region',source:rect,placement:{...p,shear:10},mode:'move'}),false);
});
