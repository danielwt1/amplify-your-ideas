import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {makeClayBase,applyClayBrush,clayVolume,encodePieces,decodePieces} from '../src/sculpture.ts';
import {checkSurface} from '../src/mesh.ts';

const v=p=>clayVolume(p.clay,p.grid);
const triangles=s=>{
  const point=i=>s.positions.slice(i*3,i*3+3).map(n=>Math.round(n*1e8)).join(',');
  const result=[];
  for(let i=0;i<s.indices.length;i+=3){
    const p=s.indices.slice(i,i+3).map(point);
    const k=p.indexOf([...p].sort()[0]);
    result.push([p[k],p[(k+1)%3],p[(k+2)%3]].join('|'));
  }
  return result.sort();
};
const verify=(cache,volume)=>{
  const actual=cache.patchSurface(volume),expected=claySurface(volume);
  assert.deepEqual(triangles(actual),triangles(expected));
  if(checkSurface(expected))assert.ok(checkSurface(actual));
  return actual;
};
test('local patches preserve the closed surface across block boundaries and varied brushes',()=>{
  const p=makeClayBase('cylinder',0,[2.4,2.4,2.4]),c=new ClaySurfaceCache();
  verify(c,v(p));const initial=c.patchStats.rebuiltPatches;
  for(const [tool,point] of [['carve',[1.2,.1,0]],['add',[1.2,.25,0]],['smooth',[1.2,.3,0]],['pull',[1.2,.35,0]],['pinch',[1.2,.4,0]],['flatten',[1.2,.45,0]]]){
    applyClayBrush(p,point,{tool,radius:.18,strength:.9,falloff:.4,normal:[1,0,0]});
    verify(c,v(p));
    assert.ok(c.patchStats.rebuiltPatches<initial);
    assert.equal(c.patchStats.fallback,false);
  }
  verify(c,v(p));assert.equal(c.patchStats.rebuiltPatches,0);
});
test('patches invalidate after grid growth, undo, legacy extraction, and reset',()=>{
  const p=makeClayBase('cone',0),c=new ClaySurfaceCache(),original=encodePieces([p]);
  verify(c,v(p));applyClayBrush(p,[.6,-.6,0],{tool:'add',radius:1,strength:1,falloff:0});
  verify(c,v(p));const restored=decodePieces(original)[0];verify(c,v(restored));
  c.surface(v(p));verify(c,v(restored));c.reset();verify(c,v(restored));
  const empty={width:1,height:1,depth:1,cells:Uint8Array.of(0)};
  verify(c,empty);empty.cells[0]=1;verify(c,empty);empty.cells[0]=0;verify(c,empty);
});
test('asymmetric occupancy spanning patch boundary supports mutable buffers and removes stale blocks',()=>{
  const volume={width:35,height:9,depth:7,cells:new Uint8Array(35*9*7)},c=new ClaySurfaceCache();
  const set=(x,y,z,value)=>volume.cells[(y*7+z)*35+x]=value;
  for(let x=2;x<33;x++)for(let y=1;y<8;y++)for(let z=1;z<6;z++)set(x,y,z,1);
  verify(c,volume);
  for(let x=14;x<19;x++)for(let y=2;y<7;y++)set(x,y,1,0);
  verify(c,volume);volume.cells.fill(0);verify(c,volume);assert.equal(c.patchStats.retainedPatches,0);
});
test('large edited cylinder preserves remote triangles and welds the actual accelerated path',()=>{
  const p=makeClayBase('cylinder',0,[3,4,3]),c=new ClaySurfaceCache();
  const before=c.patchSurface(v(p));
  const far=mesh=>{
    const indices=[];
    for(let i=0;i<mesh.indices.length;i+=3){
      const t=mesh.indices.slice(i,i+3);
      if(t.every(index=>mesh.positions[index*3]<p.grid.dimensions[0]/2-8))indices.push(...t);
    }
    return triangles({positions:mesh.positions,indices});
  };
  const original=far(before);
  assert.ok(original.length>500);
  assert.ok(applyClayBrush(p,[1.5,.15,0],{tool:'carve',radius:.16,strength:.85,falloff:.4,normal:[1,0,0]}));
  const edited=verify(c,v(p));
  assert.equal(c.patchStats.fallback,false);
  assert.deepEqual(far(edited),original);
});
