import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sculptViewportHeight} from '../src/sculpt-viewport-layout.ts';

test('viewport fits the measured header and dock, including a taller online header',()=>{
  assert.equal(sculptViewportHeight(844,96,110),630);
  assert.equal(sculptViewportHeight(844,152,110),574);
  assert.equal(sculptViewportHeight(800,80,134),578);
});
test('landscape stays editable even when a scroll is required, and rounds down fractional pixels',()=>{
  assert.equal(sculptViewportHeight(390,130,108),160);
  assert.equal(sculptViewportHeight(844,93.4,110.2),632);
  assert.equal(sculptViewportHeight(844,-4,110),726);
});
