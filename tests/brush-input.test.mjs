import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BrushInputBuffer} from '../src/brush-input.ts';
import {clayContact} from '../src/clay-contact.ts';
import {makeClayBase,applyClayBrush,encodePieces} from '../src/sculpture.ts';

const c=(clientX,clientY,pressure=1)=>({clientX,clientY,pressure});
test('coalesced mouse bursts retain endpoints, corners and chronological order with a frame bound',()=>{
  const buffer=new BrushInputBuffer(6);
  const input=[];
  for(let i=0;i<100;i++)input.push(c(i,0));
  for(let i=1;i<100;i++)input.push(c(99,i));
  for(let i=1;i<100;i++)input.push(c(99-i,99));
  input.forEach(p=>buffer.push(p));
  const output=buffer.drain();
  assert.ok(output.length<=6);
  assert.deepEqual(output[0],input[0]);
  assert.deepEqual(output.at(-1),input.at(-1));
  assert.ok(output.some(p=>p.clientX===99&&p.clientY===0));
  assert.ok(output.some(p=>p.clientX===99&&p.clientY===99));
  assert.deepEqual(output.map(p=>input.indexOf(p)),output.map(p=>input.indexOf(p)).sort((a,b)=>a-b));
  assert.deepEqual(buffer.drain(),[]);
  for(let i=0;i<100;i++)buffer.push(c(i,0));
  const line=buffer.drain();
  assert.ok(Math.max(...line.slice(1).map((p,i)=>p.clientX-line[i].clientX))<50);
  buffer.push(c(1,1,.2));buffer.push(c(1,1,.9));
  assert.deepEqual(buffer.drain(),[c(1,1,.9)]);
  buffer.push(c(1,2));buffer.clear();assert.deepEqual(buffer.drain(),[]);
});

test('contact uses newly deposited material across repeated clicks without waiting for a mesh',()=>{
  const piece=makeClayBase('cylinder',0);
  const ray=()=>clayContact(piece.clay,piece.grid,[0,0,3],[0,0,-1]);
  const initial=ray();
  assert.ok(initial&&initial.normal[2]>.9);
  assert.ok(Math.abs(initial.point[2]-.64)<.06);
  let previous=initial.point[2];
  for(let i=0;i<3;i++){
    const hit=ray();
    assert.ok(applyClayBrush(piece,hit.point,{tool:'add',radius:.22,strength:.8,falloff:.4,normal:hit.normal}));
    const added=ray();assert.ok(added.point[2]>previous+.04);
    previous=added.point[2];
  }
  const saved=encodePieces([piece]);
  assert.ok(applyClayBrush(piece,ray().point,{tool:'carve',radius:.24,strength:.8,falloff:.4,normal:ray().normal}));
  assert.ok(ray().point[2]<previous-.04);
  assert.notEqual(encodePieces([piece]),saved);
  assert.equal(clayContact(piece.clay,piece.grid,[3,3,3],[0,0,-1]),undefined);
  assert.equal(clayContact(piece.clay,piece.grid,[0,0,0],[0,0,1]),undefined);
});

test('contact returns a front hit on oblique local rays and does not mutate source',()=>{
  const p=makeClayBase('sphere',0),before=encodePieces([p]);
  const dir=[-Math.SQRT1_2,0,-Math.SQRT1_2];
  const hit=clayContact(p.clay,p.grid,[3,0,3],dir);
  assert.ok(hit&&Math.abs(Math.hypot(...hit.point)-.75)<.06);
  assert.ok(hit.normal[0]>.45&&hit.normal[2]>.45);
  assert.equal(encodePieces([p]),before);
});
