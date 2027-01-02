import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { assemble } from '../src/assembly.ts';
import { claySurface } from '../src/clay-surface.ts';
import { checkSurface, stlOf } from '../src/mesh.ts';
import { clayFrom, clayVolume, decodePieces, encodePieces, newPiece, standardGrid } from '../src/sculpture.ts';
import { booleanPieces, booleanResult, clonePieces, cutPlane, cutPosition, selectionSurface, splitPiece, partitionPiece, sectionFractions } from '../src/sculpt-operations.ts';

const count = (cells) => cells.reduce((sum, cell) => sum + cell, 0);

function centers(piece) {
  const pose = new Matrix4().compose(new Vector3(...piece.position),
    new Quaternion().setFromEuler(new Euler(...piece.rotation)), new Vector3(...piece.scale));
  const grid = piece.grid ?? standardGrid;
  const volume = clayVolume(piece.clay ?? clayFrom(piece.shape), grid);
  const points = [];
  for (let y = 0; y < volume.height; y++) {
    for (let z = 0; z < volume.depth; z++) {
      for (let x = 0; x < volume.width; x++) {
        if (!volume.cells[(y * volume.depth + z) * volume.width + x]) continue;
        const position = [x, y, z].map((n, i) => grid.origin[i] + (n + .5) * grid.pitch);
        points.push(new Vector3(...position).applyMatrix4(pose).toArray().map(n => n.toFixed(6)).join(','));
      }
    }
  }
  return points.sort();
}

test('cutting a transformed editable cylinder conserves every voxel in world coordinates', () => {
  const original = newPiece('cylinder', 0);
  original.clay = clayFrom(original.shape);
  original.position = [2, .9, -3];
  original.rotation = [.2, .9, -.4];
  original.scale = [1.8, .7, 1.3];
  const before = centers(original);
  const parts = splitPiece(original, 'y', .5, 'both');
  assert.equal(parts.length, 2);
  assert.ok(Math.abs(cutPosition(original, 'y', .5)) < 1e-9);
  assert.equal(parts.reduce((sum, part) => sum + count(part.clay), 0), count(original.clay));
  assert.deepEqual(parts.flatMap(centers).sort(), before);
  assert.deepEqual(centers(original), before);
  assert.notEqual(parts[0].id, parts[1].id);
  assert.notEqual(parts[0].id, original.id);
  for (const part of parts) {
    assert.deepEqual(part.rotation, original.rotation);
    assert.deepEqual(part.scale, original.scale);
    const mesh = claySurface(clayVolume(part.clay, part.grid));
    assert.equal(checkSurface(mesh), true);
    assert.ok(stlOf(mesh, 80).byteLength > 84);
  }
  const kept = splitPiece(original, 'y', .5, 'negative');
  assert.equal(kept.length, 1);
  assert.deepEqual(centers(kept[0]), centers(parts[0]));
  assert.throws(() => splitPiece(original, 'y', 0, 'both'), /plano no divide/);
  assert.throws(() => splitPiece(original, 'y', 1, 'positive'), /plano no divide/);
});

test('cut fragments can be selected independently and preserve their model data on reload', () => {
  const original = newPiece('sphere', 0);
  const fragments = splitPiece(original, 'x', .5, 'both');
  const expected = fragments.flatMap(centers).sort();
  const actual = decodePieces(encodePieces(fragments));
  assert.deepEqual(actual.flatMap(centers).sort(), expected);
  const before = actual[1].clay.slice();
  actual[0].clay.fill(0);
  assert.deepEqual(actual[1].clay, before);
});

test('cloning an assembly copies each piece deeply and remaps group identity', () => {
  const a = Object.assign(newPiece('cylinder', 0), { name: 'Cuerpo', group: 'group-a', clay: clayFrom('cylinder'), grid: structuredClone(standardGrid) });
  const b = Object.assign(newPiece('sphere', 1), { name: 'Asa', group: 'group-a' });
  const clones = clonePieces([a, b], [2, -1, .5]);
  assert.notEqual(clones[0].id, a.id);
  assert.notEqual(clones[1].id, b.id);
  assert.equal(clones[0].name, 'Cuerpo');
  assert.equal(clones[1].name, 'Asa');
  assert.equal(clones[0].group, clones[1].group);
  assert.notEqual(clones[0].group, a.group);
  assert.ok(Math.abs((clones[1].position[0] - clones[0].position[0]) - (b.position[0] - a.position[0])) < 1e-9);
  assert.deepEqual(clones[0].position, [a.position[0] + 2, a.position[1] - 1, a.position[2] + .5]);
  clones[0].clay.fill(0);
  clones[0].grid.origin[0] = 9;
  clones[0].scale[0] = 2;
  assert.ok(count(a.clay) > 0);
  assert.notEqual(a.grid.origin[0], 9);
  assert.equal(a.scale[0], 1);
});

test('boolean operations preview and confirmation use the same editable volume', () => {
  const target = newPiece('cube', 0), cutter = newPiece('cylinder', 0);
  cutter.scale = [.6, 1.7, .6];
  const difference = booleanResult([target, cutter], 'difference');
  const intersection = booleanResult([target, cutter], 'intersection');
  assert.equal(difference.components, 1);
  assert.equal(intersection.components, 1);
  assert.ok(checkSurface(difference.surface));
  assert.ok(checkSurface(intersection.surface));
  const result = booleanPieces([target, cutter], 'difference');
  assert.equal(count(result.clay), count(difference.volume.cells));
  assert.equal(checkSurface(claySurface(clayVolume(result.clay, result.grid))), true);
  assert.equal(target.clay, undefined);
  assert.equal(cutter.clay, undefined);
  const identical = clonePieces([target], [0, 0, 0])[0];
  assert.throws(() => booleanResult([target, identical], 'difference'), /no deja arcilla/);
});

test('disconnected union can be previewed and corrected while export validation remains strict', () => {
  const a = newPiece('sphere', 0), b = newPiece('cube', 0);
  b.position[0] = 4;
  const parts = [a, b].map(piece => ({ piece, offset: 0 }));
  assert.equal(assemble(parts, { allowDisconnected: true }).components, 2);
  assert.equal(booleanResult([a, b], 'union').components, 2);
  assert.throws(() => assemble(parts), /solo cuerpo/);
  assert.throws(() => booleanPieces([a, b], 'union'), /solo cuerpo/);
  assert.throws(() => booleanResult([a, b], 'intersection'), /no se intersectan/);
  const target = assemble([{ piece: a, offset: 0 }]);
  const untouched = booleanResult([a, b], 'difference');
  assert.deepEqual(untouched.origin, target.origin);
  assert.equal(untouched.pitch, target.pitch);
  assert.deepEqual(untouched.volume.cells, target.volume.cells);
  b.position[0] = .5;
  assert.equal(booleanResult([a, b], 'union').components, 1);
  assert.ok(booleanPieces([a, b], 'union').clay);
});

test('group copies are placed beside the whole assembly, preserving relative positions', async () => {
  const { groupCopyOffset, clonePieces } = await import('../src/sculpt-operations.ts');
  const { makeClayBase } = await import('../src/sculpture.ts');
  const a=makeClayBase('sphere',0,[2,2,2]), b=makeClayBase('cube',1,[1,1,1]);
  a.position=[-2,1,0]; b.position=[2,1,0]; a.group=b.group='group';
  const offset=groupCopyOffset([a,b],[a,b]);
  assert.ok(offset[0]>=5.5 && offset[1]===0 && offset[2]===0);
  const copies=clonePieces([a,b],offset);
  assert.equal(copies[1].position[0]-copies[0].position[0],4);
  assert.notEqual(copies[0].group,a.group);
});


test('oblique local planes partition a transformed piece without losing material or pose',()=>{
  const original=newPiece('cylinder',0);
  original.clay=clayFrom(original.shape);
  original.position=[2,.9,-3];original.rotation=[.2,.9,-.4];original.scale=[1.8,.7,1.3];
  const before=centers(original);
  for(const axis of ['xy','xz','yz']){
    const plane=cutPlane(original,axis,.5);
    assert.ok(Math.abs(Math.hypot(...plane.normal)-1)<1e-12);
    assert.equal(plane.normal.filter(Boolean).length,2);
    const pieces=splitPiece(original,axis,.5,'both');
    assert.equal(pieces.length,2);
    assert.deepEqual(pieces.flatMap(centers).sort(),before);
    assert.ok(pieces.every(p=>checkSurface(claySurface(clayVolume(p.clay,p.grid)))));
    const kept=splitPiece(original,axis,.5,'negative');
    assert.deepEqual(kept.flatMap(centers).sort(),centers(pieces[0]));
    assert.throws(()=>splitPiece(original,axis,0,'both'),/plano no divide/);
    assert.throws(()=>splitPiece(original,axis,1,'both'),/plano no divide/);
  }
  assert.deepEqual(centers(original),before);
});
test('reject a one-cell sliver without mutating the input',()=>{
  const original=newPiece('cube',0);
  original.grid={dimensions:[3,1,1],origin:[-1.5,-.5,-.5],pitch:1};
  original.clay=new Uint8Array([1,1,1]);
  const before=original.clay.slice();
  assert.throws(()=>splitPiece(original,'x',.33,'both'),/una sola celda/);
  assert.deepEqual(original.clay,before);
});

test('transformed thin cut fragments export the same local mesh without world-grid resampling',()=>{
  const piece=newPiece('cylinder',0);
  piece.grid={dimensions:[20,24,20],origin:[-.5,-.6,-.5],pitch:.05};
  piece.clay=new Uint8Array(20*24*20);
  for(let y=0;y<24;y++)for(let z=0;z<20;z++)for(let x=0;x<20;x++){
    const r=Math.hypot(x-9.5,z-9.5);
    if(r<9&&(y<3||r>6.8))piece.clay[(y*20+z)*20+x]=1;
  }
  piece.rotation=[.2,.9,-.4];piece.scale=[1.8,.7,1.3];
  for(const part of splitPiece(piece,'xy',.5,'both')){
    const local=claySurface(clayVolume(part.clay,part.grid));
    const result=selectionSurface([part]);
    assert.deepEqual(result.indices,local.indices);
    assert.ok(checkSurface(result));
    assert.ok(stlOf(result,65).byteLength>84);
  }
});

test('sphere halves remain independent, and a completed boolean union can be cut and reloaded',()=>{
  const sphere=newPiece('sphere',0);
  const sphereParts=splitPiece(sphere,'y',.5,'both');
  assert.equal(sphereParts.length,2);
  const savedOther=encodePieces([sphereParts[1]]);
  sphereParts[0].position[0]+=.5;
  assert.equal(encodePieces([sphereParts[1]]),savedOther);
  for(const part of sphereParts)assert.ok(checkSurface(selectionSurface([part])));

  const cylinder=newPiece('cylinder',0);
  const second=newPiece('sphere',0);
  second.position=[cylinder.position[0],cylinder.position[1]+.25,cylinder.position[2]];
  const source=encodePieces([cylinder,second]);
  const union=booleanPieces([cylinder,second],'union');
  assert.equal(encodePieces([cylinder,second]),source);
  const parts=splitPiece(union,'y',.5,'both');
  assert.equal(parts.length,2);
  assert.equal(parts.reduce((sum,p)=>sum+count(p.clay),0),count(union.clay));
  const restored=decodePieces(encodePieces(parts));
  for(let i=0;i<restored.length;i++){
    const surface=selectionSurface([restored[i]]);
    assert.ok(checkSurface(surface));
    assert.deepEqual(stlOf(surface,65),stlOf(selectionSurface([parts[i]]),65));
  }
});

test('parallel sections share the original local bounds and conserve every transformed voxel',()=>{
  const original=newPiece('cylinder',0);
  original.clay=clayFrom(original.shape);
  original.position=[2,.9,-3];original.rotation=[.2,.9,-.4];original.scale=[1.8,.7,1.3];
  const before=centers(original);
  const parts=partitionPiece(original,'y',4);
  assert.equal(parts.length,4);
  assert.equal(new Set(parts.map(p=>p.id)).size,4);
  assert.deepEqual(parts.flatMap(centers).sort(),before);
  assert.deepEqual(centers(original),before);
  assert.deepEqual(sectionFractions(4),[.25,.5,.75]);
  for(const part of parts)assert.equal(checkSurface(claySurface(clayVolume(part.clay,part.grid))),true);
  assert.throws(()=>partitionPiece(original,'y',9),/entre 2 y 8/);
  assert.throws(()=>partitionPiece(original,'y',2.5),/entre 2 y 8/);
});
test('diagonal sections preserve all material and do not mutate their source',()=>{
  const original=newPiece('sphere',0);original.clay=clayFrom(original.shape);
  const before=centers(original);
  const parts=partitionPiece(original,'xy',3);
  assert.equal(parts.length,3);
  assert.deepEqual(parts.flatMap(centers).sort(),before);
  assert.deepEqual(centers(original),before);
});
