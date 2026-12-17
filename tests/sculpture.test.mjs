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
  const { exportAssembly } = await import('../src/assembly.ts');
  const a = newPiece('cube', 0);
  const b = newPiece('sphere', 0);
  const parts = [{ piece: a, offset: -.3 }, { piece: b, offset: .3 }];
  const stl = new DataView(exportAssembly(parts, 80));
  assert.ok(stl.getUint32(80, true) > 0);
  assert.throws(() => exportAssembly([{ piece: a, offset: -2 }, { piece: b, offset: 2 }], 80), /solo cuerpo/);
});
