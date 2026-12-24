import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeClayBase,applyClayBrush,deformClayByHand,encodePieces} from '../src/sculpture.ts';
import {sculptGeometryStamp,sameSculptGeometry} from '../src/sculpt-geometry-stamp.ts';
import {mouseHandGesture,handWarp} from '../src/hand-deformation.ts';

test('settled mesh identity ignores pose, selection and copy metadata but invalidates genuine geometry edits',()=>{
  const p=makeClayBase('cylinder',0),key=sculptGeometryStamp(p);
  p.position=[2,1,3];p.rotation=[.2,.4,0];p.scale=[2,1,1];p.name='Jarrón';
  assert.ok(sameSculptGeometry(key,sculptGeometryStamp(p)));
  assert.ok(!sameSculptGeometry(key,sculptGeometryStamp({...p,shape:'cone'})));
  assert.ok(!sameSculptGeometry(key,sculptGeometryStamp({...p,baseSize:[1,2,1]})));
  assert.ok(!sameSculptGeometry(key,sculptGeometryStamp({...p,grid:{...p.grid,origin:[0,0,0]}})));
  assert.ok(applyClayBrush(p,[.69,.2,0],{tool:'add',radius:.35,strength:.9,falloff:.5,normal:[1,0,0]}));
  assert.ok(!sameSculptGeometry(key,sculptGeometryStamp(p)));
  assert.ok(!sameSculptGeometry(undefined,sculptGeometryStamp(p)));
});
const base={mode:'stretch',anchor:[.64,.35,0],normal:[1,0,0],tangent:[0,0,1],delta:[0,0,0],horizontal:0,vertical:0,radius:.65,strength:.8,falloff:.5};
test('mouse sensitivity amplifies local motion only and zero travel remains identity',()=>{
  const low=mouseHandGesture(base,[0,.2,0],0,.2/.65,'mouse',.5,.8);
  const high=mouseHandGesture(base,[0,.2,0],0,.2/.65,'mouse',2.5,.8);
  assert.equal(low.delta[1],.1);assert.equal(high.delta[1],.5);
  assert.ok(handWarp(high).maxShift>handWarp(low).maxShift);
  for(const device of ['pen','touch']){
    assert.deepEqual(mouseHandGesture(base,[0,.2,0],0,.2/.65,device,.5,.8),mouseHandGesture(base,[0,.2,0],0,.2/.65,device,2.5,.8));
  }
  const p=makeClayBase('cylinder',0),before=encodePieces([p]);
  const stop=mouseHandGesture(base,[0,0,0],0,0,'mouse',2.5,.8);
  assert.equal(deformClayByHand(p,stop),false);
  assert.equal(encodePieces([p]),before);
});

test('worker prepares final local coordinates with the same Float32 values as Three scale then translate',async()=>{
  const {handPreview}=await import('../src/hand-preview.ts');
  const {BufferGeometry,BufferAttribute}=await import('three');
  const surface={positions:[.13,1.4,-.7,3.2,1.1,.6,.3,5.8,1.7],indices:[0,1,2]};
  const pitch=.05,origin=[-.73,-1.2,-.27];
  const unscaled=handPreview(surface),actual=handPreview(surface,pitch,origin);
  const previous=new BufferGeometry();
  previous.setAttribute('position',new BufferAttribute(unscaled.positions,3));
  previous.setAttribute('normal',new BufferAttribute(unscaled.normals,3));
  previous.scale(pitch,pitch,pitch);previous.translate(...origin);
  assert.deepEqual(actual.positions,previous.getAttribute('position').array);
  assert.deepEqual(actual.indices,unscaled.indices);
  for(let i=0;i<actual.normals.length;i++)assert.ok(Math.abs(actual.normals[i]-previous.getAttribute('normal').array[i])<1e-6);
  previous.dispose();
});
