import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {TriangleSelection} from '../src/triangle-selection.ts';
import {buildRegionBVH,raycastRegionBVH} from '../src/region-bvh.ts';
import {perspectiveSegmentParameter} from '../src/region-interaction.ts';
import {runRegionJob} from '../src/region-edit-plan.ts';
import {makeClayBase,encodePieces,extrudeRegionFaces,selectRegionFaces,regionFaceKey} from '../src/sculpture.ts';
test('worker packed topology preserves all patch queries and deterministic quads',()=>{
  const g=new THREE.SphereGeometry(1,32,24),a=new TriangleSelection(g.attributes.position.array,g.index.array),b=new TriangleSelection(g.attributes.position.array,g.index.array);
  b.install(a.prepare());assert.equal(b.ready,true);
  for(const f of [0,13,55,100,345,800]){
    assert.deepEqual(b.vertexPatch(f,1),a.vertexPatch(f,1));assert.deepEqual(b.edgePatch(f,0),a.edgePatch(f,0));
    assert.deepEqual(b.patchCount(f,32),a.patchCount(f,32));assert.deepEqual(b.quadPatch(f),a.quadPatch(f));
    assert.deepEqual(b.planarPatch(f),a.planarPatch(f));
  }
});
test('BVH picks same visible face and world contact as Three on a transformed mesh',()=>{
  const g=new THREE.SphereGeometry(1,60,40),idx=Uint32Array.from(g.index.array),bvh=buildRegionBVH(g.attributes.position.array,idx),mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());
  mesh.position.set(1,-.5,-2);mesh.scale.set(1.2,.7,.8);mesh.rotation.set(.3,.8,-.25);mesh.updateMatrixWorld(true);
  for(let i=0;i<70;i++){
    const origin=new THREE.Vector3(3*Math.cos(i*.23),1.7,5),target=new THREE.Vector3(1+Math.sin(i*.67)*1.7,-.5+Math.cos(i*.44),-2);
    const ray=new THREE.Raycaster(origin,target.sub(origin).normalize());
    const baseline=ray.intersectObject(mesh,false)[0],result=raycastRegionBVH(bvh,mesh,ray.ray);
    assert.equal(Boolean(result),Boolean(baseline));if(result){assert.equal(result.faceIndex,baseline.faceIndex);assert.ok(result.point.distanceTo(baseline.point)<1e-6);}
  }
});
test('perspective interpolation maps the projected midpoint toward the nearer endpoint',()=>{
  assert.equal(perspectiveSegmentParameter(.5,1,3),.25);assert.equal(perspectiveSegmentParameter(.3,2,2),.3);
});
test('region worker candidate is derived from unchanged baseline and matches direct commit',()=>{
  const p=makeClayBase('cube',0,[1,1,1]),before=encodePieces([p]),map=runRegionJob({kind:'map',piece:p,local:{point:[.5,0,0],normal:[1,0,0],width:5}});
  assert.equal(map.kind,'map');assert.equal(map.faces.length,25);
  const planned=runRegionJob({kind:'plan',piece:p,faces:map.faces,operation:'extrude',amount:2,axis:0,smooth:true,anchor:'center',preview:true});
  assert.equal(encodePieces([p]),before);assert.equal(planned.changed,true);assert.ok(planned.preview.indices.length);
  const direct={...p};assert.ok(extrudeRegionFaces(direct,map.faces,2));assert.deepEqual(planned.clay,direct.clay);assert.deepEqual(planned.grid,direct.grid);
});
