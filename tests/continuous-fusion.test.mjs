import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,pristineSize,applyClayBrush,encodePieces,decodePieces,joinedPiece} from '../src/sculpture.ts';
import {fieldSource,primitiveDistance} from '../src/source-field.ts';
import {artisticFusion} from '../src/artistic-fusion.ts';
import {claySurface} from '../src/clay-surface.ts';
import {preservedClayData} from '../src/preserved-clay.ts';
import {inspectPrint} from '../src/print-check.ts';
import {clayVolume} from '../src/sculpture.ts';
import {editedReferenceTags,referenceOffset} from '../src/surface-reference.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';

test('old pristine primitives recover analytic shape; edited material never gets replaced',()=>{
  const p=makeClayBase('cone',0,[1.2,1.4,1.2]);
  delete p.baseSize;
  assert.ok(pristineSize(p)); assert.ok(fieldSource(p).analytic);
  const original=encodePieces([p]);
  const i=p.clay.findIndex(n=>n===1);
  p.clay[i]=0;
  assert.equal(pristineSize(p),undefined);
  assert.equal(fieldSource(p).analytic,false);
  assert.notEqual(encodePieces([p]),original);
  assert.equal(pristineSize(decodePieces(encodePieces([p]))[0]),undefined);
});

test('continuous extraction reduces cone surface error relative to the binary mesher',()=>{
  const size=[1.2,1.4,1.2], pitch=.05, dims=[30,34,30];
  const v={width:dims[0],height:dims[1],depth:dims[2],cells:new Uint8Array(dims.reduce((a,b)=>a*b,1))};
  const signed=new Float32Array(v.cells.length);
  let i=0;
  for(let y=0;y<v.height;y++) for(let z=0;z<v.depth;z++) for(let x=0;x<v.width;x++) {
    const d=primitiveDistance('cone',size,(x+.5-v.width/2)*pitch,(y+.5-v.height/2)*pitch,(z+.5-v.depth/2)*pitch);
    signed[i]=d;v.cells[i++]=Number(d<0);
  }
  const rough=claySurface(v),fine=claySurface(v,signed);
  const error=s=>{let sum=0,n=0;for(let i=0;i<s.positions.length;i+=3){
    const x=(s.positions[i]-v.width/2)*pitch,y=(s.positions[i+1]-v.height/2)*pitch,z=(s.positions[i+2]-v.depth/2)*pitch;
    if(Math.abs(y)>.58)continue;
    sum+=Math.abs(primitiveDistance('cone',size,x,y,z));n++;
  }return sum/n;};
  assert.ok(checkSurface(fine));
  assert.ok(error(fine)<error(rough)*.35, JSON.stringify({fine:error(fine),rough:error(rough)}));
});

test('flattened cylinder and two cones: narrow seam, exact primitive detection and fine-grid reload',()=>{
  const a=makeClayBase('cylinder',0,[2.1,1.4,1.3]);a.scale=[1,.2,1];
  const b=makeClayBase('cone',0,[1,1.1,1]),c=makeClayBase('cone',0,[1.3,1.2,1.3]);
  b.position=[0,1.1,0];c.position=[0,0,0];
  const original=encodePieces([a,b,c]);
  const f=artisticFusion([a],[b,c],'hybrid',.5,.65);
  assert.equal(f.analyticCount,3);assert.equal(f.removed,0);
  assert.ok(f.added/(f.contributionA+f.contributionB+f.shared)<.02);
  assert.ok(f.seamWidth/4<.04);
  assert.equal(f.components,1);assert.ok(checkSurface(f.surface));
  const stl=new DataView(stlOf(f.surface,80));
  for(let offset=84;offset<stl.byteLength;offset+=50) for(let j=0;j<12;j++) assert.ok(Number.isFinite(stl.getFloat32(offset+4*j,true)));
  const editable=joinedPiece(f.volume,f.origin,f.pitch,f.reference,f.referenceTags,f.referenceRoots);
  const restored=decodePieces(encodePieces([editable]))[0];
  const data=preservedClayData(restored);const mesh=claySurface(clayVolume(restored.clay,restored.grid),data.signed,data.refinement);
  assert.ok(f.refinedEdges>100);
  assert.ok(f.rootResidual.after<f.rootResidual.before*.2,JSON.stringify(f.rootResidual));
  console.log("fusion root error",f.rootResidual,"edges",f.refinedEdges);
  const shift=referenceOffset(restored.surfaceReference.grid,restored.grid);
  assert.deepEqual(mesh.indices,f.surface.indices);
  assert.equal(mesh.positions.length,f.surface.positions.length);
  assert.ok(mesh.positions.every((n,i)=>Math.abs(n-shift[i%3]-f.surface.positions[i])<1e-9));
  const tags=editedReferenceTags(restored),{width,depth}=clayVolume(restored.clay,restored.grid);
  for(let y=0;y<f.volume.height;y++)for(let z=0;z<f.volume.depth;z++){
    const i=(y*f.volume.depth+z)*f.volume.width,j=((y+shift[1])*depth+z+shift[2])*width+shift[0];
    assert.deepEqual(tags.subarray(j,j+f.volume.width),f.provenance.subarray(i,i+f.volume.width));
  }
  assert.ok(inspectPrint(mesh,80).ok);
  // A real local cut must not invalidate roots on the opposite side.
  const remote=m=>{const result=[];for(let i=0;i<m.positions.length;i+=3)if(m.positions[i]<restored.grid.dimensions[0]*.4)result.push(m.positions.slice(i,i+3).map(n=>Math.round(n*1e8)).join(','));return result.sort().join('|');};
  const originalRemote=remote(mesh);
  const right=mesh.positions.reduce((a,n,i)=>i%3===0&&n>mesh.positions[a]?i:a,0);
  const hit=mesh.positions.slice(right,right+3).map((n,i)=>restored.grid.origin[i]+restored.grid.pitch*n);
  assert.ok(applyClayBrush(restored,hit,{tool:'carve',radius:.2,strength:1,falloff:0,normal:[1,0,0]}));
  const changed=preservedClayData(restored),cut=claySurface(clayVolume(restored.clay,restored.grid),changed.signed,changed.refinement);
  assert.equal(remote(cut),originalRemote);
  const reloaded=decodePieces(encodePieces([restored]))[0],rd=preservedClayData(reloaded);
  const reloadedMesh=claySurface(clayVolume(reloaded.clay,reloaded.grid),rd.signed,rd.refinement);
  assert.equal(JSON.stringify(cut)===JSON.stringify(reloadedMesh),true);
  assert.deepEqual(decodePieces(encodePieces([editable]))[0].clay,editable.clay);
  assert.equal(encodePieces([a,b,c]),original);
});

