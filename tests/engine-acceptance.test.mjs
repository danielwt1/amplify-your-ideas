import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyClayBrush, clayFrom, clayVolume, makeClayBase, newPiece, pristineSize, encodePieces, decodePieces, workshopFileLimit } from '../src/sculpture.ts';
import { preservedClayData } from '../src/preserved-clay.ts';
import { claySurface } from '../src/clay-surface.ts';
import { tessellateCurved } from '../src/curved-tessellation.ts';
import { booleanPieces, clonePieces, selectionSurface } from '../src/sculpt-operations.ts';
import { checkSurface, stlOf } from '../src/mesh.ts';
import { inspectPrint } from '../src/print-check.ts';
import { countComponents, occupied } from '../src/geometry.ts';

const volume = p => clayVolume(p.clay, p.grid);
const sample = (p, point) => occupied(volume(p), ...point.map((v,i) => Math.floor((v-p.grid.origin[i])/p.grid.pitch)));
const brush = (options = {}) => ({tool:'carve',radius:.24,strength:1,falloff:0,normal:[1,0,0], ...options});
const surface = p => {
  const data = preservedClayData(p);
  return claySurface(volume(p),data?.signed,data?.refinement);
};
function assertClosed(p) {
  assert.equal(countComponents(volume(p)),1);
  assert.ok(checkSurface(surface(p)));
}
function unchangedOutside(p, before, outside) {
  assert.deepEqual(p.grid,before.grid);
  const { dimensions:[w,h,d],origin,pitch }=p.grid;
  let n=0;
  for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++){
    const point=[x,y,z].map((v,i)=>origin[i]+(v+.5)*pitch);
    if(outside(point)){
      const i=(y*d+z)*w+x;
      assert.equal(p.clay[i],before.clay[i]);
      n+=p.clay[i];
    }
  }
  assert.ok(n>0,'require an occupied distant region, not just empty space');
}
function remoteSphereError(p, s) {
  const {pitch,origin} = p.grid;
  let sum=0, count=0;
  for(let i=0;i<s.indices.length;i+=3){
    const point=origin.map((v,k)=>v+pitch*(s.positions[s.indices[i]*3+k]+s.positions[s.indices[i+1]*3+k]+s.positions[s.indices[i+2]*3+k])/3);
    if(point[0]>-.25)continue;
    sum+=Math.abs(Math.hypot(...point)-.75);
    count++;
  }
  assert.ok(count>100);
  return sum/count;
}
test('sphere first real edit preserves distant material and continuous silhouette with transformed pose',()=>{
  const p=makeClayBase('sphere',0,[1.5,1.5,1.5]);
  p.position=[2.1,1.6,-.8];p.rotation=[.21,-.44,.39];p.scale=[1.45,.85,1.1];
  const before=structuredClone(p), pose=({position,rotation,scale})=>({position,rotation,scale});
  assert.deepEqual(pristineSize(p),[1.5,1.5,1.5]);
  assert.equal(applyClayBrush(p,[3,3,3],brush()),false);
  assert.deepEqual(p,before);
  assert.ok(applyClayBrush(p,[.75,0,0],brush({radius:.16})));
  assert.equal(pristineSize(p),undefined);
  assert.deepEqual(pose(p),pose(before));
  unchangedOutside(p,before,([x])=>x<-.2);
  const baseline=claySurface(volume(p)),data=preservedClayData(p);
  const high=tessellateCurved(surface(p),data.project);
  assert.ok(checkSurface(high));
  assert.ok(remoteSphereError(p,high)<remoteSphereError(p,baseline)/10);
  const copy=clonePieces([p],[0,0,0])[0];
  assert.notEqual(copy.id,p.id);
  assert.notEqual(copy.clay,p.clay);
  const restored=decodePieces(encodePieces([copy]))[0];
  assert.deepEqual(pose(restored),pose(p));
  assert.deepEqual(restored.clay,p.clay);
  const transformed=selectionSurface([p]);
  const report=inspectPrint(transformed,65);
  assert.ok(report.ok,report.errors.join('; '));
  assert.equal(report.dimensionsMm[2],65);
  assert.deepEqual(stlOf(selectionSurface([restored]),65),stlOf(transformed,65));
});
test('reproducible narrow-neck vessel, cavity and engraving are local, closed and serializable',()=>{
  const p=makeClayBase('cylinder',0,[1.4,1.8,1.4]);
  const initial=structuredClone(p);
  // Cut a narrow ring using the same local brush at 32 angular samples.
  for(let i=0;i<32;i++){
    const a=2*Math.PI*i/32,normal=[Math.cos(a),0,Math.sin(a)];
    assert.ok(applyClayBrush(p,[.7*normal[0],.4,.7*normal[2]],brush({normal,depth:1.2})));
  }
  assert.ok(!sample(p,[.6,.4,0]));
  assert.ok(sample(p,[.3,.4,0]));
  assert.ok(sample(p,[.6,-.4,0]));
  assert.ok(sample(p,[.6,.8,0]));
  unchangedOutside(p,initial,([,y])=>y<-.2);
  assert.ok(applyClayBrush(p,[0,.9,0],brush({radius:.34,depth:1.8,normal:[0,1,0]})));
  assert.ok(!sample(p,[0,.6,0]));
  assert.ok(sample(p,[0,-.6,0]));
  assert.ok(applyClayBrush(p,[.7,-.2,0],brush({radius:.12,depth:.7})));
  assert.ok(!sample(p,[.68,-.2,0]));
  const beforeSmooth=structuredClone(p);
  assert.ok(applyClayBrush(p,[.7,-.2,0],brush({tool:'smooth',radius:.20})));
  unchangedOutside(p,beforeSmooth,([x])=>x<-.2);
  assert.ok(sample(p,[0,-.6,0]));
  assertClosed(p);
  const file=encodePieces([p]), restored=decodePieces(file)[0];
  assert.ok(Buffer.byteLength(file)<workshopFileLimit);
  assert.deepEqual(restored,p);
  assert.deepEqual(surface(restored),surface(p));
  const exported=selectionSurface([restored]);
  assert.ok(inspectPrint(exported,80).ok);
});
test('two-primitive boolean union survives continuous local edits, expansion, bounded invalid edit and export',()=>{
  const base=makeClayBase('cylinder',0,[1.4,1.4,1.4]);
  const ball=makeClayBase('sphere',1,[1,1,1]);
  ball.position=[.5,1.15,0];ball.rotation=[.1,.4,.2];ball.scale=[1.15,1,.85];
  const original=encodePieces([base,ball]);
  const p=booleanPieces([base,ball],'union');
  assertClosed(p);
  assert.equal(encodePieces([base,ball]),original);
  const initial=structuredClone(p);
  // Deposit beyond the current positive-X edge while preserving an occupied negative-X half.
  const grid=p.grid;
  let edge=-Infinity;
  const v=volume(p);
  for(let x=0;x<v.width;x++)for(let y=0;y<v.height;y++)for(let z=0;z<v.depth;z++)
    if(occupied(v,x,y,z))edge=Math.max(edge,grid.origin[0]+(x+.5)*grid.pitch);
  assert.ok(applyClayBrush(p,[edge+.3,0,0],brush({tool:'add',radius:.85,normal:[1,0,0]})));
  assert.ok(p.grid.dimensions.every(n=>n<=128));
  assert.ok(p.grid.dimensions[0]>initial.grid.dimensions[0],'must expand the grid, not merely edit its padding');
  // Compare occupied coordinates via the grid origin after expansion.
  let remote=0;
  for(let i=0;i<initial.clay.length;i++){
    const [w,,d]=initial.grid.dimensions;
    const point=[i%w,Math.floor(i/(w*d)),Math.floor(i/w)%d].map((v,k)=>initial.grid.origin[k]+(v+.5)*initial.grid.pitch);
    if(point[0]>=-.2)continue;
    assert.equal(sample(p,point),Boolean(initial.clay[i]));
    remote+=initial.clay[i];
  }
  assert.ok(remote>0);
  const saved=encodePieces([p]);
  assert.throws(()=>applyClayBrush(p,[40,0,0],brush({tool:'add'})),/límite/);
  assert.equal(encodePieces([p]),saved);
  assertClosed(p);
  const restored=decodePieces(saved)[0];
  assert.deepEqual(surface(restored),surface(p));
  const exported=selectionSurface([restored]);
  assert.ok(inspectPrint(exported,70).ok);
  assert.deepEqual(stlOf(selectionSurface([p]),70),stlOf(exported,70));
});
test('v1 legacy occupancy remains readable and malformed payloads fail before editing',()=>{
  const legacy=newPiece('sphere',0);legacy.clay=clayFrom('sphere');
  legacy.position=[2,1,0];legacy.rotation=[.2,.3,0];legacy.scale=[1.2,.9,1.1];
  const saved=encodePieces([legacy]);
  const [p]=decodePieces(saved);
  assert.deepEqual(p,legacy);
  assert.ok(applyClayBrush(p,[.75,0,0],brush({radius:.22})));
  assert.equal(p.grid.pitch,.05);
  assert.deepEqual(p.position,legacy.position);
  assert.deepEqual(p.rotation,legacy.rotation);
  assert.deepEqual(p.scale,legacy.scale);
  const payload=JSON.parse(encodePieces([p]));
  assert.throws(()=>decodePieces(JSON.stringify({...payload,version:2})),/compatible/);
  assert.throws(()=>decodePieces(JSON.stringify({...payload,pieces:[payload.pieces[0],payload.pieces[0]]})),/válida/);
  const bad=structuredClone(payload);bad.pieces[0].grid.dimensions=[129,20,20];
  assert.throws(()=>decodePieces(JSON.stringify(bad)),/inválida/);
  assert.throws(()=>decodePieces(' '.repeat(workshopFileLimit+1)),/grande/);
  assertClosed(p);
});
