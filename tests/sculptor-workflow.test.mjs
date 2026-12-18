import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyClayBrush, clayVolume, decodePieces, encodePieces, makeClayBase } from '../src/sculpture.ts';
import { booleanPieces, clonePieces, splitPiece } from '../src/sculpt-operations.ts';
import { assemble } from '../src/assembly.ts';
import { countComponents } from '../src/geometry.ts';
import { checkSurface, stlOf } from '../src/mesh.ts';

test('model, reuse, separate and combine editable clay without changing the source', () => {
  const base = makeClayBase('cylinder', 0, [1.4, 1.8, 1.4]);
  const before = encodePieces([base]);
  const brush = { tool: 'add', radius: .28, strength: 1, falloff: .5, normal: [1, 0, 0], symmetry: 'none' };
  assert.equal(applyClayBrush(base, [.65, .2, 0], brush), true);
  assert.notEqual(encodePieces([base]), before);

  const saved = encodePieces([base]);
  const [copy] = clonePieces([base], [0, 0, 0]);
  assert.notEqual(copy.id, base.id);
  assert.deepEqual(copy.clay, base.clay);
  assert.notEqual(copy.clay, base.clay);
  assert.equal(applyClayBrush(copy, [-.65, 0, 0], {...brush, normal: [-1,0,0]}), true);
  assert.equal(encodePieces([base]), saved);
  assert.notDeepEqual(copy.clay, base.clay);
  const [restored] = decodePieces(encodePieces([copy]));
  assert.deepEqual(restored, copy);

  const pieces = splitPiece(copy, 'y', .5, 'both');
  assert.equal(pieces.length, 2);
  assert.ok(pieces.every(piece => piece.clay?.includes(1)));
  const rejoined = booleanPieces(pieces, 'union');
  assert.equal(countComponents(clayVolume(rejoined.clay, rejoined.grid)), 1);
  const assembled = assemble([{piece: rejoined, offset: 0}]);
  assert.equal(checkSurface(assembled.surface), true);
  assert.ok(new DataView(stlOf(assembled.surface, 80)).getUint32(80,true) > 0);
  assert.equal(encodePieces([base]), saved);
});
