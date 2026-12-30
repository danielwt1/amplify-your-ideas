import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTemplate,templates} from '../src/sculpture-templates.ts';
import {decodePieces,encodePieces,clayVolume,pristineSize} from '../src/sculpture.ts';
import {countComponents,voxelIndex} from '../src/geometry.ts';
import {fusePlacedRound} from '../src/rooms/manual-sculpt-placement.ts';
import {newPiece} from '../src/sculpture.ts';
import {checkSurface} from '../src/mesh.ts';

test('all modeling bases are editable and serialize with the original schema',()=>{
  for(const kind of Object.keys(templates)){
    const pieces=makeTemplate(kind,0);
    assert.deepEqual(decodePieces(encodePieces(pieces)).map(p=>p.name),pieces.map(p=>p.name));
    if(pieces.length>1)assert.ok(pieces.every(p=>p.group===pieces[0].group));
    for(const p of pieces)assert.ok(p.clay?.some(n=>n===1));
    if(kind==='vase'||kind==='bowl'){
      const p=pieces[0],v=clayVolume(p.clay,p.grid),[w,h,d]=p.grid.dimensions;
      assert.equal(pristineSize(p),undefined);
      assert.equal(countComponents(v),1);
      assert.equal(v.cells[voxelIndex(v,Math.floor(w/2),Math.floor(h/2),Math.floor(d/2))],0);
    }
  }
});
test('shared pedestal physically joins separated original shapes, without altering original projects',()=>{
  const a={...newPiece('sphere',0),position:[0,.75,0]},b={...newPiece('cone',0),position:[0,.7,0]};
  const sources=[{slot:'A',pieces:[a]},{slot:'B',pieces:[b]}],positions=[{slot:'A',offset:[0,0,0]},{slot:'B',offset:[2,0,0]}];
  const original=JSON.stringify(sources);
  assert.throws(()=>fusePlacedRound(sources,positions),/Acerca/);
  const surface=fusePlacedRound(sources,positions,true);
  assert.ok(checkSurface(surface));
  assert.equal(JSON.stringify(sources),original);
});
