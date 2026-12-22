import assert from 'node:assert/strict';
import test from 'node:test';
import {Euler,Matrix4,Quaternion,Vector3} from 'three';
import {brushCursorMatrix} from '../src/brush-trail.ts';
import {applyClayBrush,decodePieces,encodePieces,makeClayBase,newPiece,pieceLimit} from '../src/sculpture.ts';
import {booleanPieces,prepareComponentCopies,splitPiece,selectionSurface} from '../src/sculpt-operations.ts';
import {decodeOnlineSculpture} from '../src/rooms/sculpt-round-composition.ts';
import {WorkshopHistory} from '../src/workshop-history.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';

const state=(pieces,selected)=>({encoded:encodePieces(pieces),selected});
const pose=piece=>new Matrix4().compose(new Vector3(...piece.position),
  new Quaternion().setFromEuler(new Euler(...piece.rotation)),new Vector3(...piece.scale));
const brush=(tool,normal)=>({tool,normal,radius:.35,strength:.95,falloff:.35});

test('group copy is a single undoable transaction with independent buffers and local/online admission checks',()=>{
  const a=makeClayBase('cylinder',0,[1.4,1.8,1.4]);
  a.group='vessel';a.name='Cuerpo';a.rotation=[.2,.4,.1];a.scale=[1.4,.9,.8];
  const b=newPiece('torus',1);
  b.group=a.group;b.name='Asa';
  const project=[a,b];
  const prior=state(project,[a.id,b.id]);
  const history=new WorkshopHistory(prior);
  const copies=prepareComponentCopies(project,project,false,decodeOnlineSculpture);
  assert.equal(encodePieces(project),prior.encoded);
  assert.ok(copies[0].group&&copies[0].group===copies[1].group&&copies[0].group!==a.group);
  const delta=copies[0].position.map((n,i)=>n-a.position[i]);
  assert.ok(Math.hypot(...delta)>.25);
  for(const [i,source] of project.entries()){
    const copy=copies[i];
    assert.notEqual(copy.id,source.id);
    assert.equal(copy.name,source.name);
    assert.deepEqual(copy.scale,source.scale);
    assert.deepEqual(copy.rotation,source.rotation);
    copy.position.forEach((n,axis)=>assert.ok(Math.abs(n-source.position[axis]-delta[axis])<1e-8));
  }
  assert.deepEqual(copies[0].clay,a.clay);assert.notEqual(copies[0].clay,a.clay);
  const samePose=prepareComponentCopies(project,project,true);
  assert.deepEqual(samePose.map(p=>p.position),project.map(p=>p.position));
  project.push(...copies);
  const after=state(project,copies.map(p=>p.id));
  assert.ok(history.record(after));
  assert.deepEqual(history.undo(),prior);assert.deepEqual(history.redo(),after);
  const beforeReject=encodePieces(project);
  assert.throws(()=>prepareComponentCopies(project,[a],false,()=>{throw new Error('presupuesto online');}),/presupuesto online/);
  assert.throws(()=>prepareComponentCopies(Array(pieceLimit).fill(a),[a],true),/24 piezas/);
  assert.equal(encodePieces(project),beforeReject);
  const oversized=Array.from({length:3},()=>{const p=structuredClone(a);p.id=crypto.randomUUID();p.grid={dimensions:[128,128,128],origin:[-1,-1,-1],pitch:.025};p.clay=new Uint8Array(128**3).fill(1);return p;});
  assert.throws(()=>prepareComponentCopies([],oversized,true,decodeOnlineSculpture),/presupuesto online|límite online/);
  assert.equal(encodePieces(project),beforeReject);
});

test('three editable vessel copies can be smoothed, cut, or joined with a handle independently and persist valid geometry',()=>{
  const original=makeClayBase('cylinder',0,[1.4,1.8,1.4]);
  assert.ok(applyClayBrush(original,[.7,.2,0],brush('add',[1,0,0])));
  const saved=encodePieces([original]);
  const project=[original];
  const copies=[];
  for(let i=0;i<3;i++){const [copy]=prepareComponentCopies(project,[original]);copies.push(copy);project.push(copy);}
  assert.equal(new Set(project.map(p=>p.id)).size,4);
  assert.ok(applyClayBrush(copies[0],[.7,.2,0],{...brush('smooth',[1,0,0]),radius:.45,strength:1,falloff:0}));
  const parts=splitPiece(copies[1],'y',.5,'both');
  assert.equal(parts.length,2);
  const handle=makeClayBase('torus',0,[1,.6,1.4]);handle.position=[copies[2].position[0]+.64,copies[2].position[1],copies[2].position[2]];
  handle.rotation=[0,0,Math.PI/2];
  const joined=booleanPieces([copies[2],handle],'union');
  for(const model of [copies[0],...parts,joined]){
    const surface=selectionSurface([model]);assert.ok(checkSurface(surface));
    const stl=stlOf(surface,80);assert.ok(stl.byteLength>84);
    const restored=decodePieces(encodePieces([model]))[0];
    assert.deepEqual(stlOf(selectionSurface([restored]),80),stl);
  }
  assert.equal(encodePieces([original]),saved);
});

test('brush footprint follows transformed local radius and orientation; symmetric gesture is one reversible edit',()=>{
  const model=makeClayBase('cylinder',0,[1.4,1.8,1.4]);
  model.position=[3,2,-1];model.rotation=[.5,.7,-.3];model.scale=[1.7,.65,1.15];
  const m=pose(model),inv=m.clone().invert();
  const p=new Vector3(.7,0,0),n=new Vector3(1,0,0);
  const radius=.3;
  const matrix=brushCursorMatrix(p,n,radius,m);
  for(let i=0;i<32;i++){
    const t=i*Math.PI*2/32;
    const local=new Vector3(Math.cos(t),Math.sin(t),0).applyMatrix4(matrix).applyMatrix4(inv);
    const delta=local.sub(p);
    assert.ok(Math.abs(delta.dot(n)-.006)<1e-8);
    assert.ok(Math.abs(delta.addScaledVector(n,-.006).length()-radius)<1e-8);
  }
  const before=state([model],[model.id]),history=new WorkshopHistory(before);
  assert.ok(applyClayBrush(model,p.toArray(),{...brush('add',n.toArray()),symmetry:'x'}));
  const mirrored=state([model],[model.id]);assert.ok(history.record(mirrored));
  const untransformed=decodePieces(before.encoded)[0];
  untransformed.position=[0,0,0];untransformed.rotation=[0,0,0];untransformed.scale=[1,1,1];
  applyClayBrush(untransformed,p.toArray(),{...brush('add',n.toArray()),symmetry:'x'});
  assert.deepEqual(model.clay,untransformed.clay);
  assert.deepEqual(model.grid,untransformed.grid);
  assert.ok(applyClayBrush(model,[.495,.4,.495],brush('add',[Math.SQRT1_2,0,Math.SQRT1_2])));
  assert.ok(history.record(state([model],[model.id])));
  assert.equal(history.undo().encoded,mirrored.encoded);
  assert.equal(history.undo().encoded,before.encoded);
  assert.equal(history.redo().encoded,mirrored.encoded);
  assert.deepEqual(decodePieces(history.current.encoded)[0].position,[3,2,-1]);
});
