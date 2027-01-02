import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {TriangleSelection} from '../src/triangle-selection.ts';
import {makeClayBase,regionFacesFromTriangles,regionExtrusionPlan,extrudeRegionFaces,regionFaceKey,encodePieces,selectRegionFaces,transformRegionFaces,clayVolume} from '../src/sculpture.ts';
import {countComponents} from '../src/geometry.ts';
import {projectedCellContact} from '../src/region-raster.ts';
test('zero-area edge touch is not a selected column',()=>{
  assert.equal(projectedCellContact([[0,0],[1,0],[0,1]],1,0),undefined);
  assert.ok(projectedCellContact([[0,0],[1,0],[0,1]],0,0));
});
for(const size of [1,1.4,2,3,4])test('entire flat quad covers every column and is order-independent: '+size,()=>{
  const p=makeClayBase('cube',0,[size,size,size]),g=new THREE.BoxGeometry(size,size,size);
  const t=new TriangleSelection(g.attributes.position.array,g.index.array);
  const triangles=t.quadPatch(0).map(f=>({vertices:t.vertices(f),normal:t.normal(f)}));
  const before=encodePieces([p]),mapped=regionFacesFromTriangles(p,triangles),expected=Math.round(size/p.grid.pitch)**2;
  assert.equal(mapped.length,expected);
  assert.deepEqual(regionFacesFromTriangles(p,[...triangles].reverse()).map(regionFaceKey),mapped.map(regionFaceKey));
  assert.deepEqual(regionFacesFromTriangles(p,[...triangles,...triangles]).map(regionFaceKey),mapped.map(regionFaceKey));
  assert.equal(encodePieces([p]),before);
  assert.equal(regionExtrusionPlan(p,mapped,1).cells.length,expected);
  const initial=p.clay.reduce((n,v)=>n+v,0);assert.ok(extrudeRegionFaces(p,mapped,1));
  assert.equal(p.clay.reduce((n,v)=>n+v,0)-initial,expected);
  assert.equal(countComponents(clayVolume(p.clay,p.grid)),1);
});
test('projection does not bridge an empty column or choose a remote parallel face',()=>{
  const p=makeClayBase('cube',0,[1,1,1]),g=p.grid,[w,,d]=g.dimensions;
  // A central hole through the X axis, exactly one column.
  const a=Math.floor(g.dimensions[1]/2),b=Math.floor(d/2);
  for(let x=0;x<w;x++)p.clay[(a*d+b)*w+x]=0;
  const t=new TriangleSelection(new THREE.BoxGeometry(1,1,1).attributes.position.array,new THREE.BoxGeometry(1,1,1).index.array);
  const tri=t.quadPatch(0).map(f=>({vertices:t.vertices(f),normal:t.normal(f)}));
  assert.equal(regionFacesFromTriangles(p,tri).length,399);
  assert.equal(regionFacesFromTriangles(p,tri.map(t=>({...t,vertices:t.vertices.map(v=>[v[0]+2,v[1],v[2]])}))).length,0);
});
test('maximum-grid extrusion rejects preview and commit without mutating the piece',()=>{
 const p=makeClayBase('cube',0,[1,1,1]);p.grid={dimensions:[128,2,2],pitch:.05,origin:[-3.2,-.05,-.05]};p.clay=new Uint8Array(512).fill(1);delete p.baseSize;
 const f=selectRegionFaces(p,[3.2,0,0],[1,0,0],1),before=encodePieces([p]);assert.equal(f.length,1);
 assert.throws(()=>regionExtrusionPlan(p,f,1),/límite/);assert.throws(()=>extrudeRegionFaces(p,f,1),/límite/);assert.equal(encodePieces([p]),before);
});
test('reject a base thinner than its volumetric resolution',()=>assert.throws(()=>makeClayBase('sphere',0,[8,.1,.1]),/delgada/));

test('local area edits a small bounded patch on a large single-face cube',()=>{
  const p=makeClayBase('cube',0,[4,4,4]),before=encodePieces([p]),faces=selectRegionFaces(p,[2,0,0],[1,0,0],5);
  assert.equal(faces.length,25);assert.equal(encodePieces([p]),before);assert.equal(regionExtrusionPlan(p,faces,1).cells.length,25);
});
