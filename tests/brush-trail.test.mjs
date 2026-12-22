import assert from 'node:assert/strict';
import test from 'node:test';
import {BrushTrail,strokePressure} from '../src/brush-trail.ts';
import {applyClayBrush,makeClayBase,encodePieces,decodePieces} from '../src/sculpture.ts';

const contact=(x,y=0,pressure=1,normal=[0,0,1])=>({point:[x,y,.7],normal,pressure});
function stamps(points,radius=.24){
  const trail=new BrushTrail(radius);
  return [...points.flatMap(point=>trail.push(point)),...trail.settle()];
}
function compareStamps(actual,expected){
  assert.equal(actual.length,expected.length);
  actual.forEach((stamp,i)=>{
    for(const key of ['point','normal','direction'])stamp[key].forEach((v,axis)=>assert.ok(Math.abs(v-expected[i][key][axis])<1e-7));
    assert.ok(Math.abs(stamp.pressure-expected[i].pressure)<1e-7);
  });
}

test('same contact polyline and pressure profile give equal stamps regardless of event rate',()=>{
  const vertices=[contact(-.4,0,.2),contact(.2,0,.8),contact(.2,.5,.6)];
  const dense=vertices.flatMap((a,i)=>{
    if(i===vertices.length-1)return [a];
    const b=vertices[i+1];
    return Array.from({length:53},(_,j)=>contact(a.point[0]+(b.point[0]-a.point[0])*j/53,
      a.point[1]+(b.point[1]-a.point[1])*j/53,a.pressure+(b.pressure-a.pressure)*j/53));
  });
  const slow=stamps(dense),fast=stamps(vertices);
  compareStamps(slow,fast);
  // Compare the actual editable field for an accumulative brush as well.
  const base=makeClayBase('cube',0,[1.4,1.4,1.4]);
  const a=decodePieces(encodePieces([base]))[0],b=decodePieces(encodePieces([base]))[0];
  for(const [piece,samples] of [[a,slow],[b,fast]])for(const sample of samples)
    applyClayBrush(piece,sample.point,{tool:'pull',radius:.24,strength:.8*sample.pressure,falloff:.5,normal:sample.normal,direction:sample.direction});
  assert.deepEqual(a.clay,b.clay);
  assert.deepEqual(a.grid,b.grid);
});

test('sub-step events carry distance rather than depositing at each event, endpoint settles once',()=>{
  const trail=new BrushTrail(.25);
  assert.equal(trail.push(contact(0)).length,1);
  assert.equal(trail.push(contact(.01)).length,0);
  assert.equal(trail.push(contact(.02)).length,0);
  assert.equal(trail.push(contact(.04)).length,0);
  assert.equal(trail.settle().length,1);
  assert.equal(trail.settle().length,0);
});

test('missed contact, excessive span and opposing normals cannot join through the object',()=>{
  const trail=new BrushTrail(.15);
  trail.push(contact(0));
  trail.break();
  assert.deepEqual(trail.push(contact(1)).map(s=>s.point),[[1,0,.7]]);
  assert.equal(trail.push(contact(4)).length,1);
  assert.equal(trail.push(contact(4.2,0,1,[0,0,-1])).length,1);
});

test('pen release and invalid pressure keep the previous force; other pointers use toolbar strength',()=>{
  assert.equal(strokePressure('pen',.35),.35);
  assert.equal(strokePressure('pen',0,.35),.35);
  assert.equal(strokePressure('pen',NaN,.35),.35);
  assert.equal(strokePressure('pen',1.2),1);
  assert.equal(strokePressure('mouse',.5),1);
  assert.equal(strokePressure('touch',.4),1);
});

test('stationary pressure changes interpolation without adding material',()=>{
  const trail=new BrushTrail(.25);
  trail.push(contact(0,0,.2));
  trail.updatePressure(.8);
  const samples=trail.push(contact(.08,0,.9));
  assert.equal(samples.length,1);
  assert.ok(Math.abs(samples[0].pressure-.9)<1e-8);
  assert.equal(trail.settle().length,0);
});
