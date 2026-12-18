import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brushClay, clayFrom, decodePieces, encodePieces, newPiece } from '../src/sculpture.ts';

test('round-trips the editable shape, pose and clay', () => {
  const piece = newPiece('sphere', 0);
  piece.position = [1, 2, -1];
  piece.clay = clayFrom('sphere');
  assert.deepEqual(decodePieces(encodePieces([piece])), [piece]);
});

test('adds and removes material from just the clay passed to the brush', () => {
  const a = clayFrom('cube');
  const b = clayFrom('cube');
  assert.equal(brushClay(a, [.65, 0, 0], .4, true), true);
  assert.notDeepEqual(a, b);
  assert.equal(brushClay(a, [.65, 0, 0], .4, false), true);
  assert.deepEqual(b, clayFrom('cube'));
});

test('rejects invalid or duplicate pieces', () => {
  const piece = newPiece('cone', 0);
  assert.throws(() => decodePieces(encodePieces([piece, piece])), /válida/);
  assert.throws(() => decodePieces(encodePieces([{ ...piece, scale: [-1, 1, 1] }])), /válida/);
});

test('exports two overlapping pieces and rejects a disconnected arrangement', async () => {
  const { assemble } = await import('../src/assembly.ts');
  const { stlOf, checkSurface } = await import('../src/mesh.ts');
  const a = newPiece('cube', 0);
  const b = newPiece('sphere', 0);
  const parts = [{ piece: a, offset: -.3 }, { piece: b, offset: .3 }];
  const { surface } = assemble(parts);
  assert.equal(checkSurface(surface), true);
  const stl = new DataView(stlOf(surface, 80));
  assert.ok(stl.getUint32(80, true) > 0);
  assert.throws(() => assemble([{ piece: a, offset: -2 }, { piece: b, offset: 2 }]), /solo cuerpo/);
});

test('a joined volume keeps its pose, supports brush edits and survives export and reload', async () => {
  const { assemble } = await import('../src/assembly.ts');
  const { joinedPiece, clayVolume } = await import('../src/sculpture.ts');
  const first = newPiece('sphere', 0), second = newPiece('sphere', 1);
  const { volume, origin, pitch } = assemble([first, second].map(piece => ({ piece, offset: 0 })));
  const piece = joinedPiece(volume, origin, pitch);
  assert.equal(clayVolume(piece.clay, piece.grid).cells.reduce((sum, cell) => sum + cell, 0),
    volume.cells.reduce((sum, cell) => sum + cell, 0));
  const before = piece.clay.slice();
  assert.equal(brushClay(piece.clay, [0, 0, .65], .25, true, piece.grid), true);
  assert.notDeepEqual(piece.clay, before);
  assert.deepEqual(decodePieces(encodePieces([piece])), [piece]);
  assert.ok(assemble([{ piece, offset: 0 }]).surface.indices.length);
});

test('a torus seed preserves an actual hole and its editable dimensions', async () => {
  const { makeClayBase, pristineSize, applyClayBrush } = await import('../src/sculpture.ts');
  const { primitiveDistance } = await import('../src/source-field.ts');
  const size = [2,.8,2];
  const ring = makeClayBase('torus', 0, size);
  assert.deepEqual(pristineSize(ring), size);
  assert.ok(primitiveDistance('torus', size, 0, 0, 0) > 0);
  assert.ok(primitiveDistance('torus', size, .68, 0, 0) < 0);
  assert.ok(primitiveDistance('torus', size, 1.1, 0, 0) > 0);
  assert.deepEqual(decodePieces(encodePieces([ring])), [ring]);
  assert.equal(applyClayBrush(ring, [.68,.4,0], {tool:'carve',radius:.3,strength:1,falloff:.5}), true);
  assert.equal(pristineSize(ring), undefined);
  assert.deepEqual(decodePieces(encodePieces([ring])), [ring]);
});
