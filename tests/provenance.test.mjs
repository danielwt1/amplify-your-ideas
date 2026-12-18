import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paintProvenance, surfaceProvenance, source, sourceColors } from '../src/provenance.ts';
import { mixPaint } from '../src/composition.ts';
import { assemble } from '../src/assembly.ts';
import { artisticFusion } from '../src/artistic-fusion.ts';
import { makeClayBase, encodePieces } from '../src/sculpture.ts';
import { stlOf } from '../src/mesh.ts';

test('paint map classifies exclusive, shared, generated and empty coverage without mutating art', () => {
  const a = new Uint8ClampedArray([20, 30, 40, 255, 10, 20, 30, 0, 0, 0, 0, 128, 0,0,0,0, 0,0,0,0]);
  const b = new Uint8ClampedArray([0, 0, 0, 0, 20, 30, 40, 255, 30, 50, 10, 128, 0,0,0,0, 0,0,0,0]);
  const art = mixPaint(a,b); art[15] = 20;
  const originals = [a.slice(),b.slice(),art.slice()];
  const map = paintProvenance(a,b,art);
  assert.deepEqual([...map], [ ...sourceColors[1],255,...sourceColors[2],255,...sourceColors[3],art[11],...sourceColors[source.generated],20,0,0,0,0]);
  assert.deepEqual([a,b,art],originals);
});

function validate(f) {
  assert.equal(f.provenance.length,f.volume.cells.length);
  for (let i = 0; i < f.volume.cells.length; i++) {
    assert.equal(Boolean(f.provenance[i]), Boolean(f.volume.cells[i]));
    assert.ok([0,source.A,source.B,source.shared,source.generated].includes(f.provenance[i]));
  }
  const old = f.surface.positions.slice(), tags = f.provenance.slice();
  const colors = surfaceProvenance(f.surface,f.volume,f.provenance);
  assert.equal(colors.length,f.surface.positions.length);
  assert.ok(colors.every(c => Number.isFinite(c) && c >= 0 && c <= 255));
  assert.deepEqual(f.surface.positions,old);
  assert.deepEqual(f.provenance,tags);
}

test('manual union tracks overlap without altering export or source geometry', () => {
  const a = makeClayBase('cube',0), b = makeClayBase('sphere',0);
  const parts = [{piece:a,offset:-.3,participant:'A'},{piece:b,offset:.3,participant:'B'}];
  const encoded = encodePieces([a,b]);
  const f=assemble(parts,{trackProvenance:true}), normal=assemble(parts);
  validate(f);
  for (const tag of [source.A,source.B,source.shared]) assert.ok(f.provenance.includes(tag));
  assert.ok(!f.provenance.includes(source.generated));
  assert.deepEqual(stlOf(f.surface,80),stlOf(normal.surface,80));
  assert.equal(encodePieces([a,b]),encoded);
});

test('organic and hybrid maps follow the actual field and balance', () => {
  const a=makeClayBase('cylinder',0),b=makeClayBase('sphere',0);
  const org=artisticFusion([a],[b],'organic',.5,.85);
  validate(org);
  for (const tag of [source.A,source.B,source.shared,source.generated]) assert.ok(org.provenance.includes(tag));
  const x=artisticFusion([a],[b],'hybrid',.2),y=artisticFusion([a],[b],'hybrid',.8);
  validate(x); validate(y);
  assert.notDeepEqual(x.provenance,y.provenance);
});
