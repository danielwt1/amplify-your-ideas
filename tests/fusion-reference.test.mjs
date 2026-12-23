import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,applyClayBrush,clayVolume,joinedPiece,encodePieces,decodePieces} from '../src/sculpture.ts';
import {preservedClayData} from '../src/preserved-clay.ts';
import {claySurface} from '../src/clay-surface.ts';
import {quantizeSurfaceField,unpackSurfaceField,encodeSurfaceField,decodeSurfaceField,encodeEdgeRoots,decodeEdgeRoots} from '../src/surface-reference.ts';
import {primitiveDistance} from '../src/primitive-field.ts';
import {checkSurface,stlOf} from '../src/mesh.ts';
function fixture(){
  const pitch=.05,volume={width:44,height:48,depth:44,cells:new Uint8Array(44*48*44)},origin=[-1.1,-1.2,-1.1],signed=new Float32Array(volume.cells.length);
  let i=0;
  for(let y=0;y<volume.height;y++)for(let z=0;z<volume.depth;z++)for(let x=0;x<volume.width;x++,i++){
    const [px,py,pz]=[x,y,z].map((n,k)=>origin[k]+(n+.5)*pitch);
    const a=primitiveDistance('cylinder',[1.6,1.6,1.6],px,py+.25,pz);
    const b=primitiveDistance('cone',[1.3,1.5,1.3],px,py-.25,pz);
    const k=.08,h=Math.max(k-Math.abs(a-b),0);
    signed[i]=Math.min(a,b)-h*h/(4*k);volume.cells[i]=Number(signed[i]<0);
  }
  const band=quantizeSurfaceField(volume,signed,pitch),ref=encodeSurfaceField(band);
  return {pitch,volume,origin,band,ref};
}
const meshOf=p=>{
  const d=preservedClayData(p),s=claySurface(clayVolume(p.clay,p.grid),d.signed,d.refinement);
  return {indices:s.indices,positions:s.positions.map((n,i)=>n*p.grid.pitch+p.grid.origin[i%3]+p.position[i%3])};
};
function triangles(s,filter=()=>true){
  const result=[];
  for(let i=0;i<s.indices.length;i+=3){
    const pts=s.indices.slice(i,i+3).map(n=>s.positions.slice(n*3,n*3+3));
    if(!pts.every(filter))continue;
    let p=pts.map(v=>v.map(n=>Math.round(n*1e8)).join(','));
    const k=p.indexOf([...p].sort()[0]);result.push([p[k],p[(k+1)%3],p[(k+2)%3]].join('|'));
  }return result.sort();
}
test('narrow band codec round-trips and rejects malformed references',()=>{
  const {band,ref}=fixture();
  assert.deepEqual(decodeSurfaceField(ref,band.length),band);
  assert.ok(ref.length<band.length*2);
  assert.throws(()=>decodeSurfaceField(ref,band.length-1),/inválida/);
  assert.throws(()=>decodeSurfaceField('AAAA',band.length),/inválida/);
});
test('fusion reference keeps its original surface after first stroke, reload and growth',()=>{
  const {pitch,volume,origin,band,ref}=fixture();
  const p=joinedPiece(volume,origin,pitch,ref);
  const original=claySurface(volume,unpackSurfaceField(band));
  const world={indices:original.indices,positions:original.positions.map((n,i)=>n*pitch+origin[i%3])};
  assert.equal(JSON.stringify(triangles(meshOf(p)))===JSON.stringify(triangles(world)),true,"opening");
  const far=xyz=>xyz[0]<-.2137;
  const remote=triangles(world,far);
  assert.ok(remote.length>100);
  assert.ok(applyClayBrush(p,[.8,-.25,0],{tool:'carve',radius:.2,strength:1,falloff:0,normal:[1,0,0]}));
  const edited=meshOf(p);assert.ok(checkSurface(edited));assert.notDeepEqual(triangles(edited),triangles(world));
  assert.equal(JSON.stringify(triangles(edited,far))===JSON.stringify(remote),true,"remote after carve");
  const restored=decodePieces(encodePieces([p]))[0];assert.deepEqual(meshOf(restored),edited);
  assert.deepEqual(stlOf(meshOf(restored),80),stlOf(edited,80));
  const previous=p.grid.dimensions[0];
  assert.ok(applyClayBrush(p,[1,-.25,0],{tool:'add',radius:1,strength:1,falloff:0,normal:[1,0,0]}));
  assert.ok(p.grid.dimensions[0]>previous);
  assert.equal(JSON.stringify(triangles(meshOf(p),far))===JSON.stringify(remote),true,"remote after growth");
});
test('provenance survives a local edit and reload, new material is generated',async()=>{
  const {encodeReferenceTags,decodeReferenceTags,editedReferenceTags}=await import('../src/surface-reference.ts');
  const {pitch,volume,origin,ref}=fixture();
  const original=Uint8Array.from(volume.cells,(n,i)=>n?(i%volume.width<volume.width/2?1:2):0);
  const encodedTags=encodeReferenceTags(original);
  assert.deepEqual(decodeReferenceTags(encodedTags,original.length),original);
  const p=joinedPiece(volume,origin,pitch,ref,encodedTags);
  assert.ok(applyClayBrush(p,[.8,-.25,0],{tool:'add',radius:.3,strength:1,falloff:0,normal:[1,0,0]}));
  const tags=editedReferenceTags(p);
  assert.ok(tags.includes(1)&&tags.includes(2)&&tags.includes(128));
  assert.ok(tags.every((n,i)=>Boolean(n)===Boolean(p.clay[i])));
  assert.deepEqual(editedReferenceTags(decodePieces(encodePieces([p]))[0]),tags);
  assert.throws(()=>decodeReferenceTags(encodedTags,1),/inválido/);
});

test('edge-root cache revalidates the count and does not accept an out-of-grid key',()=>{
  const encoded=encodeEdgeRoots(new Map([[54,32000]]));
  assert.equal(decodeEdgeRoots(encoded,3).get(54),32000);
  assert.throws(()=>decodeEdgeRoots(encoded,2),/inválidas/);
  assert.equal(decodeEdgeRoots(encoded,3).get(54),32000);
});

test('cached aligned union reference is isolated across edits, copies and returns',()=>{
  const {pitch,volume,origin,ref}=fixture();
  const a=joinedPiece(volume,origin,pitch,ref);
  const b=decodePieces(encodePieces([a]))[0];
  const expected=preservedClayData(b).signed.slice();
  const exposed=preservedClayData(a).signed;
  exposed.fill(0); // the working field must not alias the immutable template
  assert.deepEqual(preservedClayData(b).signed,expected);
  assert.ok(applyClayBrush(a,[.8,-.25,0],{tool:'carve',radius:.2,strength:1,falloff:0,normal:[1,0,0]}));
  assert.notDeepEqual(preservedClayData(a).signed,expected);
  assert.deepEqual(preservedClayData(b).signed,expected);
});
