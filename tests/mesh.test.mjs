import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSurface, stlOf, surfaceOf } from '../src/mesh.ts';

test('removes interior faces and exports the chosen height on the STL build axis', () => {
  const surface = surfaceOf({ width: 2, height: 1, depth: 1, cells: Uint8Array.of(1, 1) });
  assert.equal(surface.indices.length / 3, 20);
  assert.equal(checkSurface(surface), true);
  const stl = new DataView(stlOf(surface, 37));
  const count = stl.getUint32(80, true);
  assert.equal(count, 20);
  let theHighestVertex = 0;
  for (let face = 0; face < count; face++) {
    for (let vertex = 0; vertex < 3; vertex++) {
      theHighestVertex = Math.max(theHighestVertex, stl.getFloat32(104 + face * 50 + vertex * 12, true));
    }
  }
  assert.equal(theHighestVertex, 37);
});

test('rejects sheets, edge pinches and vertex pinches', () => {
  assert.equal(checkSurface({ positions: [0,0,0,1,0,0,0,1,0], indices: [0,1,2] }), false);
  assert.equal(checkSurface(surfaceOf({ width: 2, height: 1, depth: 2, cells: Uint8Array.of(1, 0, 0, 1) })), false);
  assert.equal(checkSurface(surfaceOf({ width: 2, height: 2, depth: 2, cells: Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 1) })), false);
});
