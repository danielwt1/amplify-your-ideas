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
