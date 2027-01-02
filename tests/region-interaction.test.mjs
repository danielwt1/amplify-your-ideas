import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localDirection,projectedRegionSteps,regionHandleLayout,regionActionLabels,regionValue,regionStep} from '../src/region-interaction.ts';

test('auto identifies signed local axis, including opposite-facing selections',()=>{
  assert.deepEqual(localDirection([[0,0,-1]],-1),{axis:2,sign:-1});
  assert.deepEqual(localDirection([[0,-1,0],[0,1,0]],-1),{axis:1,sign:-1});
  assert.deepEqual(localDirection([[0,0,-1]],0),{axis:0,sign:1});
});
test('drag follows projected axis rather than always using vertical screen movement',()=>{
  assert.equal(projectedRegionSteps('move',[36,0],[1,0]),2);
  assert.equal(projectedRegionSteps('move',[36,0],[-1,0]),-2);
  assert.equal(projectedRegionSteps('move',[0,-36],[0,-1]),2);
  assert.equal(projectedRegionSteps('move',[36,0],[0,-1]),0);
  assert.equal(projectedRegionSteps('extrude',[0,1000],[0,1]),20);
  assert.equal(projectedRegionSteps('rotate',[1000,0],[1,0]),4);
  assert.equal(projectedRegionSteps('move',[2,1],[1,0]),0);
});
test('desktop gizmo matches projected positive direction and keeps separate handles',()=>{
  const right=regionHandleLayout([500,300],[620,300],1000,600);
  assert.deepEqual(right.direction,[1,0]);
  assert.ok(right.positive[0]>500&&right.negative[0]<500&&!right.fallback);
  const left=regionHandleLayout([500,300],[370,300],1000,600);
  assert.deepEqual(left.direction,[-1,0]);
  assert.ok(left.positive[0]<left.negative[0]);
  const diagonal=regionHandleLayout([500,300],[550,250],1000,600);
  assert.ok(diagonal.positive[0]>500&&diagonal.positive[1]<300);
});
test('mobile depth-aligned and edge cases keep both 48px targets inside viewport',()=>{
  for(const [anchor,target] of [[[195,210],[196,210]],[[5,5],[5,-50]],[[389,410],[430,420]],[[195,210],[195,210]]]){
    const h=regionHandleLayout(anchor,target,390,440);
    assert.ok(h.fallback);
    for(const [x,y] of [h.positive,h.negative])assert.ok(x>=24&&x<=366&&y>=24&&y<=416);
    assert.ok(Math.hypot(h.positive[0]-h.negative[0],h.positive[1]-h.negative[1])>=48);
    assert.deepEqual(h.direction,[1,0]);
  }
});
test('operation labels explain relative directions and physical step values',()=>{
  assert.equal(regionActionLabels('extrude',{axis:2,sign:-1}).minus,'Hundir');
  assert.equal(regionActionLabels('move',{axis:2,sign:-1}).plus,'Mover −Z');
  assert.equal(regionActionLabels('stretch',{axis:1,sign:1}).minus,'Comprimir Y');
  assert.equal(regionValue('scale',-4,.05),'-32%');
  assert.equal(regionValue('rotate',2,.05),'16°');
  assert.equal(regionValue('extrude',-3,.05),'-0.15 u');
  assert.equal(regionStep('move',20),4);assert.equal(regionStep('extrude',20),20);
});
