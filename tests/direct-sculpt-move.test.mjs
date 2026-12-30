import {test} from 'node:test';
import assert from 'node:assert/strict';
import {constrainedMove} from '../src/direct-sculpt-move.ts';
test('single and grouped translation use the same offset and preserve axes',()=>{
  assert.deepEqual(constrainedMove([[0,0,0],[1,2,3]],[.8,-.4,2],false),[.8,-.4,2]);
  assert.deepEqual(constrainedMove([[29,0,0],[28,-29,0]],[8,-7,2],false),[1,-1,2]);
});
test('optional precision snapping applies to delta rather than initial pose',()=>{
  assert.deepEqual(constrainedMove([[.13,.2,.7]],[.36,-.38,.12],true),[.25,-.5,0]);
});
