import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recentBase} from '../src/sculpt-base-shortcuts.ts';
test('recent bases are bounded, deduplicated and allowlisted',()=>{
  const allowed=new Set(['a','b','c','d','e']);
  assert.deepEqual(recentBase(['b','c','a','d','e','other'],'a',allowed),['a','b','c','d']);
  assert.deepEqual(recentBase(['b','other'],'unknown',allowed),['b']);
});
