import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {applyClayBrush,makeClayBase,clayVolume,encodePieces,decodePieces} from '../src/sculpture.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';

const view=p=>clayVolume(p.clay,p.grid);
const brush=(tool, extra={})=>({tool,radius:.24,strength:.9,falloff:.4,normal:[1,0,0],...extra});
const assertSame=(cache,p)=>{
  const actual=cache.surface(view(p)),expected=claySurface(view(p));
  assert.deepEqual(actual,expected);
  assert.ok(checkSurface(actual));
  return actual;
};
test('incremental surface matches complete deterministic extraction and STL after mixed strokes',()=>{
  const p=makeClayBase('cylinder',0),cache=new ClaySurfaceCache();
  assertSame(cache,p);
  for(const [tool,point] of [['add',[.64,.2,0]],['carve',[.64,-.22,0]],['smooth',[.68,.2,0]],['pull',[.7,.2,0]],['pinch',[.7,.2,0]],['flatten',[.7,.2,0]]]){
    applyClayBrush(p,point,brush(tool));
    const mesh=assertSame(cache,p);
    assert.deepEqual(new Uint8Array(stlOf(mesh,80)),new Uint8Array(stlOf(claySurface(view(p)),80)));
    assert.ok(cache.stats.checkedCells <= cache.stats.changedVoxels*8);
  }
});
test('grid growth, undo/reload, same-size unrelated pieces and empty material invalidate correctly',()=>{
  const p=makeClayBase('sphere',0),cache=new ClaySurfaceCache(),original=encodePieces([p]);
  assertSame(cache,p);
  applyClayBrush(p,[.75,0,0],brush('add',{radius:.8,strength:1}));
  assertSame(cache,p);
  const restored=decodePieces(original)[0];
  assertSame(cache,restored);
  assertSame(cache,makeClayBase('cube',1));
  const empty={width:1,height:1,depth:1,cells:Uint8Array.of(0)};
  assert.deepEqual(cache.surface(empty),claySurface(empty));
  empty.cells[0]=1;
  assert.deepEqual(cache.surface(empty),claySurface(empty));
  empty.cells[0]=0;
  assert.deepEqual(cache.surface(empty),claySurface(empty));
  cache.reset(); assertSame(cache,restored);
});
test('local update visits far fewer cells than a larger volume; unchanged material leaves identical surface',()=>{
  const p=makeClayBase('sphere',0,[3,3,3]),cache=new ClaySurfaceCache();
  assertSame(cache,p);
  const initial=cache.stats.checkedCells;
  assert.ok(applyClayBrush(p,[1.49,0,0],brush('carve',{radius:.16,strength:1})));
  const edited=assertSame(cache,p);
  assert.ok(cache.stats.checkedCells<initial/50,`${cache.stats.checkedCells} vs ${initial}`);
  assert.deepEqual(cache.surface(view(p)),edited);
  assert.equal(cache.stats.changedVoxels,0);
  assert.equal(cache.stats.checkedCells,0);
});
test('random binary volumes touching grid edges agree including in-place mutation',()=>{
  const size=8,cells=new Uint8Array(size**3),volume={width:size,height:size,depth:size,cells};
  const cache=new ClaySurfaceCache();let seed=99;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed};
  for(let frame=0;frame<50;frame++){
    for(let j=0;j<12;j++)cells[random()%cells.length]^=1;
    assert.deepEqual(cache.surface(volume),claySurface(volume));
  }
});
