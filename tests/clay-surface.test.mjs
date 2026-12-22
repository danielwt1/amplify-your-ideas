import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claySurface } from '../src/clay-surface.ts';
import { checkSurface } from '../src/mesh.ts';
import { brushClay, clayFrom, clayVolume } from '../src/sculpture.ts';

test('a cylinder keeps a coherent smooth surface before and after carving', () => {
  const clay = clayFrom('cylinder');
  const before = claySurface(clayVolume(clay));
  assert.ok(checkSurface(before));
  assert.ok(before.positions.some(value => Math.abs(value - Math.round(value)) > .05));
  assert.equal(brushClay(clay, [.58, .1, .15], .25, false), true);
  const carved = claySurface(clayVolume(clay));
  assert.ok(checkSurface(carved));
  assert.notDeepEqual(carved.positions, before.positions);
});

test('negative space and isolated cells have a closed, outward surface', () => {
  const surface = claySurface({ width: 1, height: 1, depth: 1, cells: Uint8Array.of(1) });
  assert.ok(checkSurface(surface));
  const { positions, indices } = surface;
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(v => positions.slice(v * 3, v * 3 + 3));
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  assert.ok(volume > 0);
  assert.deepEqual(claySurface({ width: 1, height: 1, depth: 1, cells: Uint8Array.of(0) }), { positions: [], indices: [] });
});

test('surface relaxation preserves mesh connectivity and limits displacement to half a voxel', async () => {
  const {relaxClaySurface}=await import('../src/clay-surface.ts');
  const original=claySurface(clayVolume(clayFrom('sphere')));
  const relaxed=relaxClaySurface(original);
  assert.deepEqual(relaxed.indices,original.indices);
  assert.ok(checkSurface(relaxed));
  assert.notDeepEqual(relaxed.positions,original.positions);
  for(let i=0;i<original.positions.length;i+=3)
    assert.ok(Math.hypot(...relaxed.positions.slice(i,i+3).map((p,j)=>p-original.positions[i+j]))<=.4500001);
});

// Fingerprint recorded from the complete extractor before compact edge keys.
// Quantize coordinates at 1e-8 to avoid dependence on insignificant differences
// in Math.hypot across runtimes. Face order and vertex identity must not change.
test('compact edge keys retain the baseline binary and signed triangulations', async () => {
  const {createHash}=await import('node:crypto');
  let rng=902093;
  const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
  const hash=createHash('sha256');
  for(let trial=0;trial<30;trial++){
    const width=2+trial%5,height=3+trial%4,depth=2+trial%7;
    const cells=Uint8Array.from({length:width*height*depth},()=>Number(random()>.46));
    const signed=Float32Array.from(cells,b=>(b?-1:1)*(.1+random()));
    for(const field of [undefined,signed]){
      const {positions,indices}=claySurface({width,height,depth,cells},field);
      hash.update(JSON.stringify([positions.map(v=>Math.round(v*1e8)),indices]));
    }
  }
  assert.equal(hash.digest('hex'),'c06238b8e8c23e849944be1ae6a1159d2102601f64e1149c4e985073a2000bd9');
});
