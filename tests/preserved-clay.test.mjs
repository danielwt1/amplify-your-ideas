import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,applyClayBrush,clayVolume,encodePieces,decodePieces,joinedPiece} from '../src/sculpture.ts';
import {preservedClayField} from '../src/preserved-clay.ts';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';

const volume=p=>clayVolume(p.clay,p.grid);
const signedSurface=p=>claySurface(volume(p),preservedClayField(p));
const brush={tool:'carve',radius:.18,strength:1,falloff:0,normal:[1,0,0]};
function radialError(mesh,p,kind){
  const {origin,pitch}=p.grid,[sx,sy,sz]=p.baseSize;
  const e=[];
  for(let i=0;i<mesh.positions.length;i+=3){
    const x=origin[0]+pitch*mesh.positions[i],y=origin[1]+pitch*mesh.positions[i+1],z=origin[2]+pitch*mesh.positions[i+2];
    if(x>-.2||Math.abs(y)>sy*.28)continue;
    const radial=Math.hypot(x/(sx/2),z/(sz/2));
    const expected=kind==='cone'?(1-y/(sy/2))/2:1;
    e.push(Math.abs(radial-expected)*sx/2);
  }
  assert.ok(e.length>100);
  return e.reduce((s,v)=>s+v,0)/e.length;
}
const triangles=s=>{
  const point=i=>s.positions.slice(i*3,i*3+3).map(n=>Math.round(n*1e8)).join(',');
  const result=[];
  for(let i=0;i<s.indices.length;i+=3){
    const p=s.indices.slice(i,i+3).map(point);
    const k=p.indexOf([...p].sort()[0]);
    result.push([p[k],p[(k+1)%3],p[(k+2)%3]].join('|'));
  }
  return result.sort();
};
test('carving a cone or cylinder preserves its untouched analytic side and edited occupancy',()=>{
  for(const shape of ['cone','cylinder']){
    const p=makeClayBase(shape,0,[1.6,2,1.6]);
    const point=shape==='cone'?[.4,0,0]:[.8,0,0];
    assert.ok(applyClayBrush(p,point,brush));
    const signed=preservedClayField(p),actual=signedSurface(p),old=claySurface(volume(p));
    for(let i=0;i<signed.length;i++)assert.equal(signed[i]<0,Boolean(p.clay[i]));
    assert.ok(checkSurface(actual));
    const before=radialError(old,p,shape),after=radialError(actual,p,shape);
    assert.ok(after<before/3,`${shape}: ${before} vs ${after}`);
    console.log(shape,'mean radial error',before,after);
    const restored=signedSurface(decodePieces(encodePieces([p]))[0]);
    assert.deepEqual(restored,actual);
    const stl=stlOf(actual,80),data=new DataView(stl);
    for(let i=0;i<actual.indices.length/3;i++)for(let j=0;j<12;j++)assert.ok(Number.isFinite(data.getFloat32(84+i*50+j*4,true)));
    assert.deepEqual(stlOf(restored,80),stl);
  }
});
test('signed patches match full extraction after local edits and grid growth',()=>{
  const p=makeClayBase('cone',0,[3,4,3]),cache=new ClaySurfaceCache();
  for(const [tool,point,radius] of [['carve',[.75,0,0],.18],['add',[.72,0,0],.16],['carve',[.9,-.4,0],.18],['add',[1.45,-1.9,0],.8]]){
    assert.ok(applyClayBrush(p,point,{...brush,tool,radius}));
    const signed=preservedClayField(p),actual=cache.patchSurface(volume(p),signed);
    assert.deepEqual(triangles(actual),triangles(claySurface(volume(p),signed)));
    assert.ok(checkSurface(actual));
    assert.equal(cache.patchStats.fallback,false);
  }
  cache.surface(volume(p));
  assert.deepEqual(triangles(cache.patchSurface(volume(p),preservedClayField(p))),triangles(signedSurface(p)));
});
test('all parametric types, large edit, and unparameterized pieces keep valid signs',()=>{
  for(const shape of ['sphere','cube','cone','cylinder','torus']){
    const p=makeClayBase(shape,0);
    assert.ok(applyClayBrush(p,[.25,0,0],{...brush,radius:.5}));
    const field=preservedClayField(p);
    assert.ok(field.every((value,i)=>Number.isFinite(value)&&(value<0)===Boolean(p.clay[i])));
    assert.ok(checkSurface(signedSurface(p)),shape);
  }
  const plain=joinedPiece({width:1,height:1,depth:1,cells:Uint8Array.of(1)},[0,0,0],.05);
  assert.equal(preservedClayField(plain),undefined);
});
test('a legacy cropped fragment cannot accidentally regain its pre-cut primitive',()=>{
  const p=makeClayBase('cylinder',0),grid=p.grid;
  p.grid={...grid,dimensions:[10,10,10],origin:[-.25,-.25,-.25]};
  p.clay=new Uint8Array(1000).fill(1);
  assert.equal(preservedClayField(p),undefined);
});
