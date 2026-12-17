import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countComponents } from '../src/geometry.ts';

test('counts cuboids sharing a face as a single component', () => {
  const volume = { width: 2, height: 1, depth: 1, cells: Uint8Array.of(1, 1) };
  assert.equal(countComponents(volume), 1);
});

test('counts cuboids touching at an edge as separate components', () => {
  const volume = { width: 2, height: 1, depth: 2, cells: Uint8Array.of(1, 0, 0, 1) };
  assert.equal(countComponents(volume), 2);
});
