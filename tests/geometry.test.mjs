import assert from 'node:assert/strict';
import { test } from 'node:test';
import { occupied, reconstruct } from '../src/geometry.ts';

function mask(...rows) {
  return { width: rows[0].length, height: rows.length, cells: Uint8Array.from(rows.join(''), Number) };
}

test('reprojects asymmetric silhouettes without mirroring or inverting either axis', () => {
  const front = mask('100', '110', '010');
  const side = mask('01', '11', '10');
  const result = reconstruct(front, side);
  assert.deepEqual(result.front, front);
  assert.deepEqual(result.side, side);
  assert.equal(result.occupiedVoxels, 6);
  assert.equal(result.components, 1);
  assert.equal(result.frontIoU, 1);
  assert.equal(result.sideIoU, 1);
  assert.equal(occupied(result.volume, 0, 2, 1), true);
  assert.equal(occupied(result.volume, 0, 2, 0), false);
  assert.equal(occupied(result.volume, 1, 0, 0), true);
});

test('reports incompatible rows and scores both projections', () => {
  const result = reconstruct(mask('10', '10', '00'), mask('00', '01', '01'));
  assert.deepEqual(result.incompatibleRows, [0, 2]);
  assert.deepEqual(result.front, mask('00', '10', '00'));
  assert.deepEqual(result.side, mask('00', '01', '00'));
  assert.equal(result.frontIoU, 0.5);
  assert.equal(result.sideIoU, 0.5);
});

test('reports empty volume and undefined IoU for an empty target', () => {
  const result = reconstruct(mask('10', '00'), mask('00', '00'));
  assert.equal(result.occupiedVoxels, 0);
  assert.equal(result.components, 0);
  assert.equal(result.frontIoU, 0);
  assert.equal(result.sideIoU, null);
});

test('counts pieces touching at an edge as disconnected', () => {
  const result = reconstruct(mask('10', '01'), mask('10', '10'));
  assert.equal(result.occupiedVoxels, 2);
  assert.equal(result.components, 2);
});

test('rejects malformed masks and mismatched heights', () => {
  assert.throws(() => reconstruct(mask('1'), mask('1', '1')), /misma altura/);
  assert.throws(() => reconstruct(mask('2'), mask('1')), /binaria/);
});
