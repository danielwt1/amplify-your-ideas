import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyClayBrush, clayVolume, decodePieces, encodePieces, makeClayBase } from '../src/sculpture.ts';
import { booleanPieces, clonePieces, splitPiece, selectionSurface } from '../src/sculpt-operations.ts';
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


test('single edited parametric selection exports the preserved surface and crop clears provenance', async () => {
  const { preservedClayData } = await import('../src/preserved-clay.ts');
  const { claySurface } = await import('../src/clay-surface.ts');
  const { fieldSource } = await import('../src/source-field.ts');
  const piece=makeClayBase('cylinder',0,[1.6,2,1.6]);
  assert.ok(applyClayBrush(piece,[.8,0,0],{tool:'carve',radius:.2,strength:1,falloff:0,normal:[1,0,0]}));
  const data=preservedClayData(piece);
  const {tessellateCurved}=await import('../src/curved-tessellation.ts');
  const local=tessellateCurved(claySurface(clayVolume(piece.clay,piece.grid),data.signed,data.refinement),data.project);
  const exported=selectionSurface([piece]);
  assert.deepEqual(exported.indices,local.indices);
  assert.ok(checkSurface(exported));
  for(let i=0;i<local.positions.length;i++)assert.ok(Math.abs(exported.positions[i]-(local.positions[i]*piece.grid.pitch+piece.grid.origin[i%3]+piece.position[i%3]))<1e-9);
  const field=fieldSource(piece);
  assert.ok(Math.abs(field.sample(-.8,piece.position[1],0))<.002);
  assert.ok(field.sample(.75,piece.position[1],0)>0);
  assert.ok(splitPiece(piece,'y',.5,'both').every(p=>p.baseSize===undefined));
});
