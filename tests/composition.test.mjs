import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mixPaint, reliefVolume } from '../src/composition.ts';
import { countComponents, occupied } from '../src/geometry.ts';

test('combines both colors at the same pixel and keeps isolated colors', () => {
  const a = new Uint8ClampedArray([255,0,0,255, 0,0,0,0, 240,100,60,120]);
  const b = new Uint8ClampedArray([0,0,255,255, 20,40,50,255, 0,0,0,0]);
  assert.deepEqual([...mixPaint(a,b)], [128,0,128,255, 20,40,50,255, 240,100,60,120]);
  assert.equal(a[0], 255);
  assert.deepEqual(mixPaint(b,a), mixPaint(a,b));
});

test('raises painted pixels on a single connected relief base', () => {
  const pixels = new Uint8ClampedArray([0,0,0,255, 0,0,0,0]);
  const relief = reliefVolume(pixels, 2, 1);
  assert.equal(countComponents(relief), 1);
  assert.equal(occupied(relief, 0, 12, 0), true);
  assert.equal(occupied(relief, 1, 2, 0), false);
});

test('softening preserves premultiplied color across a transparent edge', async () => {
  const { softenPaintEdges } = await import('../src/composition.ts');
  const pixels = new Uint8ClampedArray(4 * 5 * 5);
  pixels.set([198, 61, 23, 255], 4 * 12);
  const smoothed = softenPaintEdges(pixels, 5, 5);
  assert.deepEqual([...smoothed.slice(44, 48)], [198, 61, 23, 16]);
  assert.deepEqual([...smoothed.slice(48, 52)], [198, 61, 23, 191]);
  assert.equal(pixels[51], 255);
});
