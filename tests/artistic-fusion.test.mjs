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
  assert.equal(x.removed,0); assert.equal(y.removed,0);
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

test('thin cylinder and two stacked cones retain recognizable geometry at all balances', () => {
  const a=makeClayBase('cylinder',0,[2.1,.28,1.3]);
  const b=makeClayBase('cone',0,[1,1.1,1]), c=makeClayBase('cone',0,[1.3,1.2,1.3]);
  b.position=[0,1.1,0]; c.position=[0,0,0];
  const original=encodePieces([a,b,c]);
  for(const balance of [.2,.5,.8]) {
    const f=artisticFusion([a],[b,c],'hybrid',balance,.65);
    assert.equal(f.components,1); assert.equal(f.removed,0);
    assert.equal(f.placement.axis,1); assert.ok(f.placement.shift[1]>0);
    assert.ok(f.contributionA/f.sourceCounts[0]>.7 && f.contributionB/f.sourceCounts[1]>.7);
    assert.ok(f.added>0 && f.added<.2*(f.sourceCounts[0]+f.sourceCounts[1]));
    assert.ok(checkSurface(f.surface));
    // Each author spans its own height; both cones remain above the cylinder.
    const ys=[[],[]];
    for(let i=0;i<f.provenance.length;i++) for(let j=0;j<2;j++)
      if(f.provenance[i] & (1<<j)) ys[j].push(Math.floor(i/(f.volume.width*f.volume.depth)));
    assert.ok(Math.max(...ys[1])-Math.min(...ys[1]) > 2*(Math.max(...ys[0])-Math.min(...ys[0])));
    assert.ok(Math.max(...ys[1])>Math.max(...ys[0]));
  }
  const low=artisticFusion([a],[b,c],'hybrid',.5,.2), high=artisticFusion([a],[b,c],'hybrid',.5,1);
  assert.equal(low.removed,0); assert.equal(high.removed,0);
  assert.ok(high.added>low.added);
  assert.equal(encodePieces([a,b,c]),original);
});


test('asymmetric flat assembly and stacked cones retry lateral contact without losing material', () => {
  const a=makeClayBase('cylinder',0,[2.5,.26,.95]),disc=makeClayBase('sphere',0,[1.2,.25,.7]);
  const b=makeClayBase('cone',0,[1.1,1.15,1.1]),c=makeClayBase('cone',0,[1.3,1.2,1.3]);
  a.rotation=[0,.2,0];disc.position=[2.15,0,.1];b.position=[0,1.1,0];c.position=[0,0,0];
  const original=encodePieces([a,disc,b,c]);
  const f=artisticFusion([a,disc],[b,c],'hybrid');
  assert.equal(f.components,1);assert.equal(f.removed,0);assert.ok(checkSurface(f.surface));
  assert.ok(f.placement.shift.filter(x=>x!==0).length>1,'lateral placement needed');
  assert.equal(encodePieces([a,disc,b,c]),original);
  disc.position=[4.5,0,.1];
  assert.throws(()=>artisticFusion([a,disc],[b,c],'hybrid'),/puente demasiado largo/);
});

test('integrated fusion requires real overlap, budgets the seam and never inserts a pedestal or bridge',()=>{
  const a=makeClayBase('sphere',0),b=makeClayBase('cube',0);
  const before=encodePieces([a,b]);
  const f=artisticFusion([a],[b],'integrated',.5,.95);
  assert.equal(f.components,1);assert.equal(f.connectors,0);assert.equal(f.removed,0);
  assert.ok(f.shared/Math.min(...f.sourceCounts)>=.06);
  assert.ok(f.shared/Math.min(...f.sourceCounts)<=.65);
  assert.ok(f.contributionA>.35*f.sourceCounts[0]&&f.contributionB>.35*f.sourceCounts[1]);
  assert.ok(f.seamWidth>0);
  assert.ok(f.added/(f.contributionA+f.contributionB+f.shared)<.01);
  assert.ok(checkSurface(f.surface));assert.equal(encodePieces([a,b]),before);
});
