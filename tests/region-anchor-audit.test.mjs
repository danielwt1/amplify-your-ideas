import assert from 'node:assert/strict';
import {test} from 'node:test';
import {TriangleSelection} from '../src/triangle-selection.ts';
import {regionAffine,mergeRegionSelection} from '../src/region-interaction.ts';
import {regionPivot,regionExtrusionPlan,makeClayBase,selectRegionFaces,extrudeRegionFaces,clayVolume,encodePieces} from '../src/sculpture.ts';
import {countComponents} from '../src/geometry.ts';
const near=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-9));
test('a planar quad selects the same pair from either triangle; excludes the crease',()=>{
  const t=new TriangleSelection([0,0,0,1,0,0,1,1,0,0,1,0,1,0,1],[0,1,2,0,2,3,1,4,2]);
  assert.deepEqual(t.quadPatch(0),[0,1]);assert.deepEqual(t.quadPatch(1),[0,1]);assert.deepEqual(t.quadPatch(2),[2]);
  assert.deepEqual(t.planarPatch(0).faces.sort(),[0,1]);
  assert.equal(t.planarPatch(0,1).truncated,true);
  assert.deepEqual(t.vertexPatch(0,0),[0,1]);assert.deepEqual(t.edgePatch(0,2),[0,1]);assert.equal(t.patchCount(0,2).length,2);assert.equal(t.patchCount(0,128).length,3);
});
test('multi selection counts unique faces, toggles units, rejects oversized patches',()=>{
  assert.deepEqual(mergeRegionSelection([0,1],[1,2],true,3),[0,1,2]);
  assert.deepEqual(mergeRegionSelection([0,1],[0,1],true),[]);
  assert.equal(mergeRegionSelection([0,1],[1,2],true,2),undefined);
});
test('anchor snaps to selected surface or bounds; all affine transforms share the fixed point',()=>{
  const faces=[{center:[0,0,0],axis:1,sign:1,pitch:.1},{center:[.2,0,0],axis:1,sign:1,pitch:.1}];
  near(regionPivot(faces),[.1,0,0]);near(regionPivot(faces,'min',0),[-.05,0,0]);near(regionPivot(faces,'max',0),[.25,0,0]);near(regionPivot(faces,'point',0,[.19,.06,0]),[.2,.05,0]);
  for(const kind of ['stretch','scale','rotate'])for(const axis of [0,1,2]){
    const pivot=regionPivot(faces,'point',axis,[.19,.06,0]),f=regionAffine(kind,axis,3,.1,pivot);
    near(f(pivot),pivot);near(f(f([.4,.3,.7]),true),[.4,.3,.7]);
  }
  near(regionAffine('rotate',1,1,.1,[0,0,0])([1,0,0]),[Math.cos(8*Math.PI/180),0,-Math.sin(8*Math.PI/180)]);
  const left=regionPivot(faces,'min',0);near(regionAffine('stretch',0,1,.1,left)(left),left);
});
test('deep recess preserves backing and applies exactly the previewed number of cells',()=>{
  const piece=makeClayBase('cube',0,[1,.4,1]),faces=selectRegionFaces(piece,[0,.2,0],[0,1,0],3);
  assert.ok(faces.length>0);
  const count=()=>piece.clay.reduce((a,b)=>a+b,0),before=count();
  const plan=regionExtrusionPlan(piece,faces,-20);
  assert.ok(plan.clipped&&plan.cells.length>0&&plan.paths.every(p=>p.depth<20));
  const state=encodePieces([piece]);assert.equal(encodePieces([piece]),state);
  assert.ok(extrudeRegionFaces(piece,faces,-20));assert.equal(count(),before-plan.cells.length);
  assert.equal(countComponents(clayVolume(piece.clay,piece.grid)),1);
});
