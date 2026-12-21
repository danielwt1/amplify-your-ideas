import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,applyClayBrush,clayVolume,encodePieces,decodePieces,joinedPiece} from '../src/sculpture.ts';
import {preservedClayField,preservedClayData} from '../src/preserved-clay.ts';
import {ClaySurfaceCache,claySurface} from '../src/clay-surface.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';

const volume=p=>clayVolume(p.clay,p.grid);
const signedSurface=p=>{const data=preservedClayData(p);return claySurface(volume(p),data.signed,data.refinement);};
const brush={tool:'carve',radius:.18,strength:1,falloff:0,normal:[1,0,0]};
function radialError(mesh,p,kind,centroids=false){
  const {origin,pitch}=p.grid,[sx,sy,sz]=p.baseSize;
  const e=[];
  const count=centroids?mesh.indices.length:mesh.positions.length;
  for(let i=0;i<count;i+=3){
    const coord=axis=>centroids?(mesh.positions[mesh.indices[i]*3+axis]+mesh.positions[mesh.indices[i+1]*3+axis]+mesh.positions[mesh.indices[i+2]*3+axis])/3:mesh.positions[i+axis];
    const x=origin[0]+pitch*coord(0),y=origin[1]+pitch*coord(1),z=origin[2]+pitch*coord(2);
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
    assert.ok(after<before/100,`${shape}: ${before} vs ${after}`);
    console.log(shape,'mean radial error (vertices)',before,after);
    const faceBefore=radialError(old,p,shape,true),faceAfter=radialError(actual,p,shape,true);
    assert.ok(faceAfter<faceBefore/10);
    console.log(shape,'mean radial error (triangle centroids)',faceBefore,faceAfter);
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
    const data=preservedClayData(p),actual=cache.patchSurface(volume(p),data.signed,data.refinement);
    assert.deepEqual(triangles(actual),triangles(claySurface(volume(p),data.signed,data.refinement)));
    assert.ok(checkSurface(actual));
    assert.equal(cache.patchStats.fallback,false);
  }
  cache.surface(volume(p));
  const data=preservedClayData(p);
  assert.deepEqual(triangles(cache.patchSurface(volume(p),data.signed,data.refinement)),triangles(signedSurface(p)));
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

test('refinement keeps the material outside the intended carving volume unchanged',()=>{
  const p=makeClayBase('cone',0,[1.6,2,1.6]),before=p.clay.slice(),center=[.4,0,0];
  assert.ok(applyClayBrush(p,center,brush));
  const data=preservedClayData(p);
  const [w,h,d]=p.grid.dimensions;
  let outside=0,changed=0;
  for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++){
    const i=(y*d+z)*w+x,xyz=[x,y,z].map((n,axis)=>p.grid.origin[axis]+(n+.5)*p.grid.pitch);
    if(Math.hypot(...xyz.map((n,axis)=>n-center[axis]))>brush.radius){
      outside++;assert.equal(p.clay[i],before[i]);assert.equal(data.signed[i]<0,Boolean(before[i]));
    }else if(before[i]!==p.clay[i])changed++;
  }
  assert.ok(outside>10000);assert.ok(changed>0);
});
test('analytic refinement produces finite STL facets on asymmetric primitives',()=>{
  for(const shape of ['cone','cylinder','sphere','torus','cube']){
    for(const size of [[1.15,1.65,.9],[2.1,1.2,1.3],[.7,2.7,.85]]){
      const p=makeClayBase(shape,0,size);
      applyClayBrush(p,[size[0]*.3,0,0],{...brush,radius:.24});
      const mesh=signedSurface(p);
      assert.ok(checkSurface(mesh),shape+size.join(','));
      const data=new DataView(stlOf(mesh,80));
      for(let i=0;i<mesh.indices.length/3;i++)for(let j=0;j<12;j++)
        assert.ok(Number.isFinite(data.getFloat32(84+i*50+j*4,true)));
    }
  }
});

test('refined surface respects a straight through-hole and keeps the untouched cylinder side',()=>{
  const p=makeClayBase('cylinder',0,[1.6,2,1.6]);
  assert.ok(applyClayBrush(p,[0,1,0],{tool:'drill',radius:.18,strength:1,falloff:0,normal:[0,1,0]}));
  const surface=signedSurface(p),baseline=claySurface(volume(p));
  assert.ok(checkSurface(surface));
  assert.ok(radialError(surface,p,'cylinder')<radialError(baseline,p,'cylinder')/100);
  const v=new DataView(stlOf(surface,80));
  for(let i=0;i<surface.indices.length/3;i++)for(let j=0;j<12;j++)assert.ok(Number.isFinite(v.getFloat32(84+i*50+j*4,true)));
});
