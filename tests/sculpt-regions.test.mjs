import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,selectRegionFaces,extrudeRegionFaces,regionFaceKey,encodePieces,decodePieces,clayVolume} from '../src/sculpture.ts';
import {claySurface} from '../src/clay-surface.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';
import {countComponents} from '../src/geometry.ts';
const count=p=>p.clay.reduce((sum,n)=>sum+n,0);

test('square surface selection is view-only; extrusion adds only selected columns',()=>{
  const p=makeClayBase('cube',0,[2,2,2]),before=encodePieces([p]),n=count(p);
  const faces=selectRegionFaces(p,[0,1,0],[0,1,0],3);
  assert.equal(faces.length,9);
  assert.equal(new Set(faces.map(regionFaceKey)).size,9);
  assert.equal(encodePieces([p]),before);
  assert.ok(extrudeRegionFaces(p,faces,3));
  assert.equal(count(p),n+27);
  assert.equal(countComponents(clayVolume(p.clay,p.grid)),1);
  const surface=claySurface(clayVolume(p.clay,p.grid));
  assert.ok(checkSurface(surface));
  const restored=decodePieces(encodePieces([p]))[0];
  assert.deepEqual(restored.clay,p.clay);
  assert.deepEqual(stlOf(claySurface(clayVolume(restored.clay,restored.grid)),80),stlOf(surface,80));
  const top=faces[4].center.map((n,i)=>n+(i===1?3.5*faces[4].pitch:0));
  const cap=selectRegionFaces(p,top,[0,1,0],3);
  assert.equal(cap.length,9);
  assert.ok(extrudeRegionFaces(p,cap,-3));
  assert.equal(count(p),n);
  assert.deepEqual(p.clay,decodePieces(before)[0].clay);
});

test('independent regions of a curved piece can be recessed without changing remote columns',()=>{
  const p=makeClayBase('sphere',0,[2,2,2]),n=count(p),before=p.clay.slice();
  const a=selectRegionFaces(p,[1,0,0],[1,0,0],3);
  const b=selectRegionFaces(p,[-1,0,0],[-1,0,0],3);
  assert.equal(a.length,9);assert.equal(b.length,9);
  assert.ok(extrudeRegionFaces(p,[...a,...b],-2));
  assert.equal(count(p),n-36);
  let changed=0;
  for(let i=0;i<before.length;i++)if(before[i]!==p.clay[i])changed++;
  assert.equal(changed,36);
  assert.ok(checkSurface(claySurface(clayVolume(p.clay,p.grid))));
  assert.throws(()=>extrudeRegionFaces(p,a,21),/profundidad/);
});
