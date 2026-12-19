import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeClayBase,deformClayByHand,encodePieces,decodePieces,clayVolume,pristineSize} from '../src/sculpture.ts';
import {claySurface} from '../src/clay-surface.ts';
import {checkSurface} from '../src/mesh.ts';
import {occupied} from '../src/geometry.ts';
import {handWarp} from '../src/hand-deformation.ts';
const gesture={anchor:[.64,.35,0],normal:[1,0,0],tangent:[0,0,1],delta:[0,.4,.25],horizontal:.65,vertical:-.65,radius:.8,strength:.9,falloff:.5};
const count=p=>p.clay.reduce((sum,n)=>sum+n,0);
const sample=(p,point)=>occupied(clayVolume(p.clay,p.grid),...point.map((v,i)=>Math.floor((v-p.grid.origin[i])/p.grid.pitch)));
test('all six hand gestures change real, exportable geometry while preserving pose and distant material',()=>{
  const original=makeClayBase('cylinder',0);original.position=[1,2,3];original.rotation=[.1,.2,.3];original.scale=[1,1.2,.9];
  const baseline=encodePieces([original]),n=count(original),signatures=new Set();
  for(const mode of ['grab','press','stretch','bend','squeeze','twist']){
    const [p]=decodePieces(baseline);
    const old=p.clay,copy=old.slice();
    assert.ok(deformClayByHand(p,{...gesture,mode}),mode);
    assert.deepEqual(old,copy,mode);
    assert.deepEqual(p.position,original.position);
    assert.deepEqual(p.rotation,original.rotation);
    assert.deepEqual(p.scale,original.scale);
    assert.equal(sample(p,[-.5,-.4,0]),sample(original,[-.5,-.4,0]));
    assert.ok(Math.abs(count(p)-n)/n<.12,mode);
    assert.ok(checkSurface(claySurface(clayVolume(p.clay,p.grid))),mode);
    assert.equal(pristineSize(p),undefined);
    const saved=encodePieces([p]);assert.equal(encodePieces(decodePieces(saved)),saved);signatures.add(saved);
  }
  assert.equal(signatures.size,6);
  assert.equal(encodePieces([original]),baseline);
});
test('zero displacement and invalid settings cannot turn a pristine cylinder into clay',()=>{
  const p=makeClayBase('cylinder',0),before=encodePieces([p]);
  for(const mode of ['grab','press','stretch','bend','squeeze','twist']){
    assert.equal(deformClayByHand(p,{...gesture,mode,delta:[0,0,0],horizontal:0,vertical:0}),false);
    assert.equal(encodePieces([p]),before);
  }
  assert.throws(()=>deformClayByHand(p,{...gesture,mode:'grab',radius:Infinity}));
  assert.equal(encodePieces([p]),before);
});
test('grab uses continuous bounded inverse mapping and identity outside the influence',()=>{
  const g={...gesture,mode:'grab'};
  const warp=handWarp(g);const p=[5,5,5];assert.deepEqual(warp.inverse(p),p);
  const anchorTarget=g.anchor.map((n,i)=>n+g.delta[i]*g.strength);
  const q=warp.inverse(anchorTarget);
  assert.ok(Math.hypot(...q.map((n,i)=>n-g.anchor[i]))<.03);
});
test('symmetry and repeated snapshots yield deterministic geometry',()=>{
  const a=makeClayBase('cylinder',0),b=decodePieces(encodePieces([a]))[0];
  for(const p of [a,b])assert.ok(deformClayByHand(p,{...gesture,mode:'press'},'x'));
  assert.deepEqual(a.clay,b.clay);
  const v=clayVolume(a.clay,a.grid);
  for(let y=0;y<v.height;y++)for(let z=0;z<v.depth;z++)for(let x=0;x<v.width;x++){
    const px=a.grid.origin[0]+(x+.5)*a.grid.pitch;
    const mirror=Math.round((-px-a.grid.origin[0])/a.grid.pitch-.5);
    assert.equal(occupied(v,x,y,z),occupied(v,mirror,y,z));
  }
});

test('hand surface reference survives persistence and uses continuous sub-cell geometry',async()=>{
  const {preservedClayData}=await import('../src/preserved-clay.ts');
  const {decodeSurfaceField}=await import('../src/surface-reference.ts');
  const original=makeClayBase('cylinder',0);
  assert.ok(deformClayByHand(original,{...gesture,mode:'grab'}));
  const [restored]=decodePieces(encodePieces([original]));
  assert.ok(restored.surfaceReference);assert.equal(restored.baseSize,undefined);
  const band=decodeSurfaceField(restored.surfaceReference.encoded,restored.clay.length);
  assert.ok(band.every((distance,i)=>(distance<0)===Boolean(restored.clay[i])));
  assert.ok(band.some(distance=>Math.abs(distance)<1000));
  const field=preservedClayData(restored);
  const mesh=claySurface(clayVolume(restored.clay,restored.grid),field.signed,field.refinement);
  assert.ok(checkSurface(mesh));
  assert.deepEqual(mesh,claySurface(clayVolume(original.clay,original.grid),preservedClayData(original).signed));
});
