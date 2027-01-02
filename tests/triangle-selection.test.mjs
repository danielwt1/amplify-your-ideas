import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TriangleSelection} from '../src/triangle-selection.ts';
import {makeClayBase,selectRegionFaces,transformRegionFaces,regionFacesFromTriangles,encodePieces,decodePieces,clayVolume} from '../src/sculpture.ts';
import {countComponents} from '../src/geometry.ts';
import {claySurface} from '../src/clay-surface.ts';
import {checkSurface} from '../src/mesh.ts';

test('picks exact triangle and its edge neighbors, welding render seams',()=>{
  const t=new TriangleSelection([0,0,0,1,0,0,0,1,0, 1,0,0,1,1,0,0,1,0, 0,0,1,1,0,1,0,1,1],[0,1,2,3,4,5,6,7,8]);
  assert.deepEqual(t.patch(0,0),[0]);
  assert.deepEqual(t.patch(0,4),[0,1]);
  assert.deepEqual(t.patch(2,4),[2]);
  assert.equal(t.samples(0,.2).length>3,true);
  assert.deepEqual(t.normal(0),[0,0,1]);
});
test('triangle samples map to local clay columns without mutating the piece',()=>{
  const p=makeClayBase('cube',0,[2,2,2]),before=encodePieces([p]);
  const t=new TriangleSelection([-.1,1,-.1,-.1,1,.1,.1,1,-.1],[0,1,2]);
  const faces=regionFacesFromTriangles(p,[{points:t.samples(0,p.grid.pitch),normal:t.normal(0)}]);
  assert.ok(faces.length>=3);assert.ok(faces.every(f=>f.axis===1&&f.sign===1));assert.equal(encodePieces([p]),before);
});
for(const kind of ['move','stretch','scale','rotate'])test(kind+' deforms a bounded surface region with undo/serialization compatible geometry',()=>{
  const p=makeClayBase('sphere',0,[2,2,2]),before=encodePieces([p]);
  const faces=selectRegionFaces(p,[0,1,0],[0,1,0],7);
  assert.ok(transformRegionFaces(p,faces,kind,kind==='move'?1:0,3,true));
  assert.notEqual(encodePieces([p]),before);
  assert.equal(countComponents(clayVolume(p.clay,p.grid)),1);
  assert.ok(checkSurface(claySurface(clayVolume(p.clay,p.grid))));
  assert.deepEqual(decodePieces(encodePieces([p]))[0].clay,p.clay);
  // Bottom half stays identical at physical coordinates.
  const original=decodePieces(before)[0],offset=original.grid.origin.map((n,i)=>Math.round((n-p.grid.origin[i])/p.grid.pitch));
  const [w,h,d]=original.grid.dimensions,[nw,,nd]=p.grid.dimensions;
  for(let y=0;y<Math.floor(h/2);y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++)assert.equal(p.clay[((y+offset[1])*nd+z+offset[2])*nw+x+offset[0]],original.clay[(y*d+z)*w+x]);
});
test('zero edit preserves identical state; smooth differs from precise',()=>{
  const a=makeClayBase('sphere',0,[2,2,2]),encoded=encodePieces([a]),b=decodePieces(encoded)[0];
  const f=selectRegionFaces(a,[0,1,0],[0,1,0],7);
  assert.equal(transformRegionFaces(a,f,'move',1,0,true),false);
  assert.equal(encodePieces([a]),encoded);
  assert.ok(transformRegionFaces(a,f,'move',1,3,true));
  assert.ok(transformRegionFaces(b,f,'move',1,3,false));
  assert.notDeepEqual(a.clay,b.clay);
});
