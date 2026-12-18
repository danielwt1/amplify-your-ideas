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
