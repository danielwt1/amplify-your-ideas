import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artisticFusion, squaredDistances } from '../src/artistic-fusion.ts';
import { countComponents } from '../src/geometry.ts';
import { checkSurface, stlOf } from '../src/mesh.ts';
import { encodePieces, makeClayBase, joinedPiece, clayVolume } from '../src/sculpture.ts';
import { claySurface } from '../src/clay-surface.ts';

test('separable Euclidean distances match brute force on a non-cubic volume', () => {
  const v={width:5,height:4,depth:3,cells:new Uint8Array(60)};
  v.cells[2]=1;v.cells[47]=1;
  const location=i=>[i%5,Math.floor(i/15),Math.floor(i/5)%3];
  for(const seed of [0,1]) {
    const distances=squaredDistances(v,seed);
    const sources=[...v.cells.keys()].filter(i=>v.cells[i]===seed);
    for(let i=0;i<v.cells.length;i++) {
      const p=location(i);
      const expected=Math.min(...sources.map(j=>location(j).reduce((sum,x,k)=>sum+(x-p[k])**2,0)));
      assert.equal(distances[i],expected);
    }
  }
});

test('hybrid is a new closed body, balance changes its geometry and sources stay intact', () => {
  const a=makeClayBase('sphere',0,[1.5,1.5,1.5]),b=makeClayBase('cube',0,[1.2,1.8,1.3]);
  b.position=[10,3,-4];b.rotation=[.2,.4,.1];
  const original=encodePieces([a,b]);
  const x=artisticFusion([a],[b],'hybrid',.2),y=artisticFusion([a],[b],'hybrid',.8);
  assert.equal(x.components,1);assert.equal(y.components,1);
  assert.ok(x.removed>0&&y.removed>0);
  assert.notDeepEqual(x.volume.cells,y.volume.cells);
  for(const f of [x,y]) {
    assert.ok(checkSurface(f.surface));
    assert.ok(stlOf(f.surface,80).byteLength>84);
    const editable=joinedPiece(f.volume,f.origin,f.pitch);
    assert.equal(countComponents(clayVolume(editable.clay,editable.grid)),1);
    assert.ok(checkSurface(claySurface(clayVolume(editable.clay,editable.grid))));
  }
  assert.equal(encodePieces([a,b]),original);
  assert.deepEqual(artisticFusion([a],[b],'hybrid',.2).volume.cells,x.volume.cells);
});

test('organic fusion aligns distant contributions and creates real material', () => {
  const a=makeClayBase('cylinder',0),b=makeClayBase('sphere',0);
  a.position=[-6,3,2];b.position=[7,0,0];
  const original=encodePieces([a,b]);
  const f=artisticFusion([a],[b],'organic',.5,.85);
  assert.equal(countComponents(f.volume),1);
  assert.ok(f.added>100);
  assert.equal(f.removed,0);
  assert.ok(f.contributionA>0&&f.contributionB>0);
  assert.ok(checkSurface(f.surface));
  assert.equal(encodePieces([a,b]),original);
});

test('fusion rejects empty inputs or invalid controls instead of returning a fake composition', () => {
  const a=makeClayBase('sphere',0);
  assert.throws(()=>artisticFusion([a],[],'hybrid'),/aportar/);
  assert.throws(()=>artisticFusion([a],[a],'hybrid',NaN),/inválidos/);
});
