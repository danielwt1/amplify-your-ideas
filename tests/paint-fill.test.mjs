import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colorAt, fillRegion } from '../src/paint-fill.ts';

test('bucket fills only the four-connected region and samples its color', () => {
  const pixels = new Uint8ClampedArray(4 * 9);
  for (const cell of [1, 4, 7]) pixels.set([50, 50, 50, 255], cell * 4);
  assert.equal(fillRegion(pixels, 3, 3, 0, 1, '#da4321'), true);
  assert.equal(colorAt(pixels, 3, 0, 2), '#da4321');
  assert.equal(colorAt(pixels, 3, 1, 1), '#323232');
  assert.equal(colorAt(pixels, 3, 2, 0), null);
  assert.equal(fillRegion(pixels, 3, 3, 0, 1, '#da4321'), false);
});
