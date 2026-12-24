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

import {museumTheme,museumPalette,exhibitionRank} from '../src/gallery/museum-theme.ts';
test('museum theme defaults follow exhibition; ranking requires real vote data',()=>{
  assert.equal(museumTheme('auto','recent'),'light');
  assert.equal(museumTheme('auto','previous'),'honors');
  assert.equal(museumTheme('auto','mine'),'clay');
  assert.equal(museumTheme('shadow','current'),'shadow');
  assert.notEqual(museumPalette('light').wall,museumPalette('shadow').wall);
  assert.equal(exhibitionRank(undefined,0),'');
  assert.equal(exhibitionRank(7,1),'#2 · 7 votos');
});

import {museumPresence,museumVisitScope} from '../src/gallery/museum-presence.ts';
test('museum presence validates public room scope and response; leave carries matching scope',async()=>{
  const id='00000000-0000-0000-0000-000000000001',scope=museumVisitScope('recent',[id]);
  assert.equal(museumVisitScope('mine',[id]),undefined);assert.equal(museumVisitScope('recent',[]),undefined);
  const calls=[];let data=[{slot:'B',x:1,z:-2,yaw:1}];
  const visit=museumPresence(async(name,args)=>{calls.push({name,args});return {data,error:null};},{roomId:id,secret:'secret'},scope);
  assert.deepEqual(await visit({x:0,z:0,yaw:Math.PI*8}),data);
  assert.ok(Math.abs(calls[0].args.p_yaw)<1e-10);assert.equal(calls[0].args.p_scope,scope);
  data=[];await visit(null);assert.equal(calls[1].args.p_scope,scope);assert.equal(calls[1].args.p_x,null);
  data=[{slot:'B',x:999,z:0,yaw:0}];await assert.rejects(visit({x:0,z:0,yaw:0}),/Presencia inválida/);
});
