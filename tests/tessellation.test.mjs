import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,applyClayBrush,clayVolume} from '../src/sculpture.ts';
import {preservedClayData} from '../src/preserved-clay.ts';
import {claySurface} from '../src/clay-surface.ts';
import {tessellateCurved} from '../src/curved-tessellation.ts';
import {inspectPrint} from '../src/print-check.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';
function error(p,m){const [sx,sy,sz]=p.baseSize,{origin,pitch}=p.grid;let total=0,n=0;
  for(let i=0;i<m.indices.length;i+=3){
    const v=[0,0,0];for(let j=0;j<3;j++)for(let k=0;k<3;k++)v[k]+=m.positions[m.indices[i+j]*3+k]/3;
    const [x,y,z]=v.map((n,i)=>origin[i]+pitch*n);
    if(x>-.2||Math.abs(y)>sy*.28)continue;
    const target=p.shape==='cone'?(1-y/(sy/2))/2:1;
    total+=Math.abs(Math.hypot(x/(sx/2),z/(sz/2))-target)*sx/2;n++;
  }return total/n;
}
test('settled curved tessellation reduces actual face-centroid error by 99% for cone and cylinder',()=>{
  for(const shape of ['cone','cylinder']){
    const p=makeClayBase(shape,0,[1.6,2,1.6]);
    assert.ok(applyClayBrush(p,shape==='cone'?[.4,0,0]:[.8,0,0],{tool:'carve',radius:.18,strength:1,falloff:0,normal:[1,0,0]}));
    const data=preservedClayData(p),v=clayVolume(p.clay,p.grid);
    const baseline=claySurface(v),refined=claySurface(v,data.signed,data.refinement),high=tessellateCurved(refined,data.project);
    assert.ok(checkSurface(high));
    assert.ok(inspectPrint(high,80).ok,JSON.stringify(inspectPrint(high,80).errors));
    assert.deepEqual(high.positions.slice(0,refined.positions.length),refined.positions);
    assert.ok(high.indices.length/3<=300_000);
    const before=error(p,baseline),after=error(p,high);
    console.log(shape,'centroid error',before,after,'triangles',refined.indices.length/3,high.indices.length/3);
    assert.ok(after<before/100);
    const stl=new DataView(stlOf(high,80));
    for(let i=84;i<stl.byteLength;i+=50)for(let j=0;j<12;j++)assert.ok(Number.isFinite(stl.getFloat32(i+4*j,true)));
    assert.deepEqual(tessellateCurved(refined,data.project),high);
  }
});
test('triangle budget is respected and flat shapes need no extra facets',()=>{
  const p=makeClayBase('sphere',0),d=preservedClayData(p);
  const s=claySurface(clayVolume(p.clay,p.grid),d.signed,d.refinement),budget=s.indices.length/3+100;
  const t=tessellateCurved(s,d.project,{maxTriangles:budget});
  assert.ok(t.indices.length/3<=budget);assert.ok(checkSurface(t));
  const c=makeClayBase('cube',0),cd=preservedClayData(c),m=claySurface(clayVolume(c.clay,c.grid),cd.signed,cd.refinement);
  assert.equal(tessellateCurved(m,cd.project),m);
});
