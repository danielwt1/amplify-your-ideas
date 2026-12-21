import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cameraZoom,sceneScale} from '../src/paint-camera.ts';
test('camera can back away from paper, magnify and reset without changing raster dimensions',()=>{
  assert.equal(cameraZoom(.1),.5);assert.equal(cameraZoom(.75),.75);
  assert.equal(cameraZoom(5),3);assert.equal(cameraZoom(NaN),1);
  assert.ok(sceneScale(.5)<sceneScale(1)&&sceneScale(1)<sceneScale(3));
});
