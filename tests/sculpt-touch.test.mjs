import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstTouchOrbits,secondTouchAction,SculptTouchSession} from '../src/sculpt-touch.ts';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

test('one contact on clay edits, outside or in navigation orbits, placement retains tap',()=>{
  assert.equal(firstTouchOrbits({editing:true,placing:false,onSurface:true}),false);
  assert.equal(firstTouchOrbits({editing:true,placing:false,onSurface:false}),true);
  assert.equal(firstTouchOrbits({editing:false,placing:false,onSurface:true}),true);
  assert.equal(firstTouchOrbits({editing:false,placing:true,onSurface:false}),false);
});
test('two contacts navigate by default; clay is explicit, valid same surface and never after camera promotion',()=>{
  assert.equal(secondTouchAction(false,true,false),'camera');
  assert.equal(secondTouchAction(true,false,false),'camera');
  assert.equal(secondTouchAction(true,true,false),'clay');
  assert.equal(secondTouchAction(true,true,true),'camera');
});
test('camera session cannot resume editing with remaining finger; cancel/blur reset without stranding pointer',()=>{
  const s=new SculptTouchSession();
  assert.equal(s.start(101),1);assert.equal(s.start(102),2);s.promote();
  s.end(102);assert.equal(s.camera,true);assert.deepEqual(s.ids(),[101]);
  s.start(103);assert.equal(secondTouchAction(true,true,s.camera),'camera');
  s.end(101);s.end(103);assert.equal(s.camera,false);
  s.start(201);s.promote();s.clear();assert.equal(s.size,0);assert.equal(s.camera,false);
});

// Exercise the real Three.js controls with a minimal DOM stand-in. This does
// not require GPU or pretend to reproduce mobile browser event propagation.
class Surface {
  style={};clientWidth=390;clientHeight=490;listeners=new Map();captures=new Set();
  constructor(doc){this.ownerDocument=doc??this;}
  addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
  removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
  setPointerCapture(id){this.captures.add(id);}
  releasePointerCapture(id){this.captures.delete(id);}
  getRootNode(){return this.ownerDocument;}
  getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight};}
  emit(type,id,x,y){for(const f of this.listeners.get(type)??[])f({pointerType:'touch',pointerId:id,pageX:x,pageY:y,clientX:x,clientY:y,button:0,preventDefault(){}});}
}
function fixture(camera){
 const doc=new Surface(),surface=new Surface(doc);camera.position.set(0,0,6);const orbit=new OrbitControls(camera,surface);
 orbit.minDistance=.5;orbit.maxDistance=45;orbit.minZoom=.1;orbit.maxZoom=50;orbit.touches.ONE=null;orbit.touches.TWO=THREE.TOUCH.DOLLY_ROTATE;
 return {doc,surface,orbit,camera};
}
test('real OrbitControls changes rotation and pinch zoom after first touch reserved for clay',()=>{
 for(const camera of [new THREE.PerspectiveCamera(42,390/490,.02,100),new THREE.OrthographicCamera(-2,2,2,-2,.02,100)]){
   const {doc,surface,orbit}=fixture(camera);
   const initial=camera.position.clone();surface.emit('pointerdown',1,130,200);
   doc.emit('pointermove',1,140,205);assert.ok(initial.distanceTo(camera.position)<1e-10);
   surface.emit('pointerdown',2,230,205);
   doc.emit('pointermove',1,175,220);doc.emit('pointermove',2,265,220);
   assert.ok(camera.position.clone().normalize().distanceTo(initial.clone().normalize())>.05,'two-finger drag must orbit');
   const distance=camera.position.distanceTo(orbit.target),zoom=camera.zoom;
   doc.emit('pointermove',1,155,220);doc.emit('pointermove',2,285,220);
   assert.ok(camera.isOrthographicCamera?camera.zoom>zoom:camera.position.distanceTo(orbit.target)<distance,'pinch outward must zoom in');
   orbit.touches.ONE=THREE.TOUCH.ROTATE;doc.emit('pointerup',2,285,220);
   const after=camera.position.clone();doc.emit('pointermove',1,180,245);
   assert.ok(after.distanceTo(camera.position)>.05,'remaining finger must continue navigating');
   doc.emit('pointerup',1,180,245);orbit.dispose();
 }
});
