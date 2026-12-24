import {test} from 'node:test';
import assert from 'node:assert/strict';
import {museumPlan,museumPosition,museumPageSize} from '../src/gallery/museum-layout.ts';
import {museumMesh} from '../src/gallery/museum-mesh.ts';
import {encodeSurface} from '../src/gallery/artifacts.ts';
test('museum room is bounded, walkable and keeps a central path with mixed artwork',()=>{
  const plan=museumPlan(Array.from({length:19},(_,i)=>i%2?'painting':'sculpture'));
  assert.equal(plan.slots.length,museumPageSize);
  assert.equal(new Set(plan.slots.map(s=>s.x+':'+s.z)).size,12);
  assert.ok(plan.length>25);
  for(let z=1;z>-plan.length;z-=.5)assert.ok(museumPosition(plan,0,z));
  for(const s of plan.slots.filter(s=>s.kind==='sculpture'))assert.equal(museumPosition(plan,s.x,s.z),undefined);
  assert.deepEqual(museumPosition(plan,50,-100),{x:3.75,z:-plan.length+1.4});
  assert.equal(museumPlan([]).slots.length,0);
});
test('museum mesh keeps exact indices, uniform proportions and base on pedestal',()=>{
  const original={positions:[1,2,3,3,2,3,1,6,3,1,2,4],indices:[0,2,1,0,1,3,1,2,3,2,0,3]};
  const p=museumMesh(encodeSurface(original));
  assert.deepEqual([...p.indices],original.indices);
  const v=[...p.positions];const x=v.filter((_,i)=>i%3===0),y=v.filter((_,i)=>i%3===1),z=v.filter((_,i)=>i%3===2);
  const span=a=>Math.max(...a)-Math.min(...a);
  assert.ok(Math.abs(Math.min(...y))<1e-6);
  assert.ok(Math.abs(span(y)-1.28)<1e-6);
  assert.ok(Math.abs(span(y)/span(x)-2)<1e-6);
  assert.ok(Math.abs(span(y)/span(z)-4)<1e-6);
  assert.throws(()=>museumMesh('invalid'));
});
