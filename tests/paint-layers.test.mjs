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
