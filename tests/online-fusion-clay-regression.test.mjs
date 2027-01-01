import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeClayBase,deformClayByHand,encodePieces,decodePieces} from '../src/sculpture.ts';
import {makeTemplate} from '../src/sculpture-templates.ts';
import {fieldSource} from '../src/source-field.ts';
import {artisticFusion} from '../src/artistic-fusion.ts';
import {composeSculptureRound} from '../src/rooms/sculpt-round-composition.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';

const gesture={mode:'grab',anchor:[.5,0,0],normal:[1,0,0],tangent:[0,1,0],delta:[.25,.05,0],horizontal:.2,vertical:.1,radius:.6,strength:1,falloff:.5};
function deformedCylinder(size){
  const p=makeClayBase('cylinder',0,size);
  assert.ok(deformClayByHand(p,gesture));assert.ok(p.surfaceReference);
  return p;
}
test('clay reference padding is not treated as material adjacent to its surface',()=>{
  const p=deformedCylinder([1.3,1.5,1.3]);
  const before=encodePieces([p]);
  const field=fieldSource(decodePieces(before)[0]);
  // This empty corner was incorrectly reported as exactly 2 * grid pitch.
  // The stored narrow band is valid for rendering, not for a wide SDF union.
  const far=field.sample(1.1,p.position[1]+.7,.6);
  assert.ok(far>.35, 'far exterior incorrectly clipped: '+far);
  assert.ok(field.sample(0,p.position[1],0)<0);
  assert.equal(encodePieces([p]),before);
});
test('online reveal: human figure + edited clay versus handled cup does not invent rectangular masses',()=>{
  const edited=deformedCylinder([1.3,1.5,1.3]);edited.position=[-1,.8,0];
  const human=makeTemplate('human',0);
  const cup=deformedCylinder([1.5,1.3,1.5]);
  const handle=makeClayBase('torus',0,[.9,1.1,.5]);handle.position=[.7,.65,0];
  const inputs=[{slot:'A',name:'A',project:encodePieces([edited,...human])},{slot:'B',name:'B',project:encodePieces([cup,handle])}];
  const before=JSON.stringify(inputs);
  const a=decodePieces(inputs[0].project),b=decodePieces(inputs[1].project);
  const f=artisticFusion(a,b,'integrated',.5,.95);
  const ratio=f.added/f.sourceCounts.reduce((sum,n)=>sum+n,0);
  assert.ok(ratio<.01,'oversized invented transition: '+ratio);
  assert.ok(f.added/(f.contributionA+f.contributionB+f.shared)<.01);
  console.log('human and handled cup material ratio', {sum:ratio,union:f.added/(f.contributionA+f.contributionB+f.shared),added:f.added,sourceCounts:f.sourceCounts,seamWidth:f.seamWidth});
  assert.equal(f.removed,0);assert.equal(f.connectors,0);
  assert.equal(f.components,1);assert.ok(checkSurface(f.surface));
  const result=composeSculptureRound(inputs,['A','B']);
  assert.ok(result.surface,result.error);assert.equal(result.method,'integrated');
  assert.ok(result.materialStages[0].ratio<.01);
  assert.ok(checkSurface(result.surface));assert.ok(stlOf(result.surface,65).byteLength>84);
  assert.deepEqual(result.originals.map(x=>x.project),inputs.map(x=>x.project));
  assert.equal(JSON.stringify(inputs),before);
});
