import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePaintingDraft } from '../src/painting-draft.ts';

test('restores editable brush strokes and composition options', () => {
  const draft = { version: 1, canvases: [[{
    color: '#f09c75', width: 12, eraser: true, points: [{ x: 18, y: 25 }, { x: 36, y: 61 }],
  }], []], mixed: true, smooth: true };
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)), draft);
  draft.canvases[0][0].points = [];
  assert.throws(() => decodePaintingDraft(JSON.stringify(draft)), /inválido/);
});

test('validates expressive brushes, pressure and persistent tool preferences', () => {
  const stroke = { color:'#123456', width:30, eraser:false, style:'soft', opacity:.5, smoothing:.4, tolerance:12,
    points:[{x:10,y:20,pressure:.2},{x:20,y:30,pressure:.9}] };
  const draft = { version:1, canvases:[[stroke],[]], mixed:false, smooth:false,
    preferences:{style:'soft',opacity:.5,smoothing:.4,tolerance:12,width:30,color:'#123456',recent:['#123456']} };
  assert.deepEqual(decodePaintingDraft(JSON.stringify(draft)),draft);
  for (const [key,value] of [['style','sparkle'],['opacity',2],['smoothing',1],['tolerance',-1]]) {
    const invalid=structuredClone(draft); invalid.canvases[0][0][key]=value;
    assert.throws(()=>decodePaintingDraft(JSON.stringify(invalid)),/inválido/);
  }
  stroke.points[0].pressure = 4;
  assert.throws(()=>decodePaintingDraft(JSON.stringify(draft)),/inválido/);
});
