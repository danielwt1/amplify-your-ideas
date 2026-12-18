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

test('bucket tolerance controls contiguous color regions and partial fill preserves alpha', () => {
  const pixels = Uint8ClampedArray.from([100,100,100,255, 114,114,114,255, 200,200,200,255]);
  assert.equal(fillRegion(pixels,3,1,0,0,'#ff0000',10,.5),true);
  assert.deepEqual([...pixels.slice(0,4)],[178,50,50,255]);
  assert.deepEqual([...pixels.slice(4,8)],[114,114,114,255]);
  const empty=new Uint8ClampedArray(4);
  assert.equal(fillRegion(empty,1,1,0,0,'#0080ff',0,.25),true);
  assert.deepEqual([...empty],[0,128,255,64]);
});
