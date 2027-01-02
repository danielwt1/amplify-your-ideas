import assert from 'node:assert/strict';
import {test} from 'node:test';
import {museumMoveKey} from '../src/gallery/museum-controls.ts';
test('museum movement accepts only WASD and does not capture arrow keys',()=>{
  for(const key of ['w','a','s','d','W','A','S','D'])assert.equal(museumMoveKey(key),key.toLowerCase());
  for(const key of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','Escape','Tab'])assert.equal(museumMoveKey(key),undefined);
});
