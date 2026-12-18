import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mixPaint } from '../src/composition.ts';
import { paintingRelief } from '../src/relief-mesh.ts';
import { checkSurface } from '../src/mesh.ts';

test('combines both colors at the same pixel and keeps isolated colors', () => {
  const a = new Uint8ClampedArray([255,0,0,255, 0,0,0,0, 240,100,60,120]);
  const b = new Uint8ClampedArray([0,0,255,255, 20,40,50,255, 0,0,0,0]);
  assert.deepEqual([...mixPaint(a,b)], [128,0,128,255, 20,40,50,255, 240,100,60,120]);
  assert.equal(a[0], 255);
  assert.deepEqual(mixPaint(b,a), mixPaint(a,b));
});

test('builds a closed relief with continuous heights and original painted color', () => {
  const pixels = Uint8ClampedArray.of(0,0,0,255, 0,0,0,128, 0,0,0,0, 208,112,44,255);
  const surface = paintingRelief(pixels, 2, 2);
  assert.ok(checkSurface(surface));
  assert.ok(surface.positions[1] > surface.positions[4] && surface.positions[4] > surface.positions[7]);
  assert.deepEqual(surface.colors.slice(9,12), [208,112,44]);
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

test('creative painting reframes disjoint artwork and mixes actual pixels without altering originals', async () => {
  const {creativePaint} = await import('../src/composition.ts');
  const w=20,h=20,a=new Uint8ClampedArray(w*h*4),b=new Uint8ClampedArray(w*h*4);
  for(let y=1;y<5;y++) for(let x=1;x<5;x++) a.set([255,0,0,255],(y*w+x)*4);
  for(let y=15;y<19;y++) for(let x=15;x<19;x++) b.set([0,0,255,255],(y*w+x)*4);
  const oldA=a.slice(),oldB=b.slice();
  const native=mixPaint(a,b),result=creativePaint(a,b,w,h);
  const i=(10*w+10)*4;
  assert.equal(native[i+3],0);
  assert.deepEqual([...result.slice(i,i+4)],[128,0,128,255]);
  assert.deepEqual(a,oldA);assert.deepEqual(b,oldB);
});
