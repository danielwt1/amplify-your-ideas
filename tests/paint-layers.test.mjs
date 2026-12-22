import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LayerHistory, moveLayer, newLayer } from '../src/paint-layers.ts';
import { decodePaintingDraft } from '../src/painting-draft.ts';

test('layer history preserves sources and reversible order', () => {
  const a=newLayer('Fondo'),b=newLayer('Detalle');
  const start={active:b.id,layers:[a,b]};
  const h=new LayerHistory(start);
  h.record(moveLayer(start,b.id,-1));
  assert.deepEqual(h.current.layers,[b,a]);
  assert.deepEqual(start.layers,[a,b]);
  assert.equal(h.undo(),true); assert.equal(h.current,start);
  assert.equal(h.redo(),true); assert.deepEqual(h.current.layers,[b,a]);
  assert.equal(moveLayer(start,b.id,1),start);
});
test('layer draft accepts independent authors and rejects corrupt layer metadata', () => {
  const a=newLayer('Fondo'), b=newLayer('Detalle'), c=newLayer('Otro');
  const draft={version:1,canvases:[[],[]],mixed:false,smooth:false,
    layerProjects:[{active:b.id,layers:[a,b]},{active:c.id,layers:[c]}]};
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)),draft);
  for(const change of [p=>p.active='missing',p=>p.layers[1].id=p.layers[0].id,p=>p.layers[0].opacity=5]) {
    const bad=structuredClone(draft);change(bad.layerProjects[0]);
    assert.throws(()=>decodePaintingDraft(JSON.stringify(bad)),/inválido/);
  }
});

test('confirmed curve nodes are replaced immutably with style and subsequent operations intact',async()=>{
  const {replaceCurveNodes}=await import('../src/paint-layers.ts');
  const a=newLayer('Arte'), b=newLayer('Detalle');
  const p={tool:'pen',color:'#123456',width:5,eraser:false,opacity:.5,points:[{x:5,y:5},{x:15,y:25},{x:40,y:60},{x:80,y:90}]};
  const after={tool:'fill',color:'#abcdef',width:5,eraser:false,points:[{x:30,y:30}]};
  b.strokes=[p,after];
  const state={active:b.id,layers:[a,b]};
  const nodes=p.points.map((q,i)=>i===1?{x:100,y:100}:q);
  const next=replaceCurveNodes(state,b.id,0,p,nodes);
  assert.ok(next);
  assert.equal(next.layers[0],a);assert.equal(next.layers[1].strokes[1],after);
  assert.deepEqual(next.layers[1].strokes[0],{...p,points:nodes});assert.equal(p.points[1].x,15);
  assert.equal(replaceCurveNodes(next,b.id,0,p,nodes),undefined);
  assert.equal(replaceCurveNodes(state,b.id,0,p,p.points),undefined);
  assert.equal(replaceCurveNodes(state,b.id,0,p,[...nodes.slice(0,3),{x:900,y:1}]),undefined);
  const h=new LayerHistory(state);h.record(next);assert.ok(h.undo());assert.equal(h.current,state);assert.ok(h.redo());
  const draft={version:1,canvases:[[],[]],mixed:false,smooth:false,layerProjects:[h.current,{active:a.id,layers:[a]}]};
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)),draft);
});

test('blend merge plans include the required backdrop and never flatten locked or hidden layers',async()=>{
  const {mergeLayerPlan,sameVisiblePixels}=await import('../src/paint-layers.ts');
  const layers=[newLayer('Fondo'),newLayer('Sombra'),newLayer('Luz'),newLayer('Superior')];
  const state={active:layers[2].id,layers};
  assert.deepEqual(mergeLayerPlan(state),{start:1,end:2,dependent:false});
  layers[2].blend='multiply';
  assert.deepEqual(mergeLayerPlan(state),{start:0,end:2,dependent:true});
  layers[0].locked=true;assert.equal(mergeLayerPlan(state),undefined);
  layers[0].locked=false;layers[1].visible=false;assert.equal(mergeLayerPlan(state),undefined);
  assert.ok(sameVisiblePixels(Uint8ClampedArray.of(100,200,50,0,100,50,20,255),Uint8ClampedArray.of(0,0,0,0,101,50,20,255)));
  assert.equal(sameVisiblePixels(Uint8ClampedArray.of(100,50,20,255),Uint8ClampedArray.of(102,50,20,255)),false);
});
