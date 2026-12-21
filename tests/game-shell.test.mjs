import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gameRoute} from '../src/game-shell.ts';
test('menu is default and unknown hashes recover safely',()=>{
  for(const hash of ['', '#menu', '#missing'])assert.deepEqual(gameRoute(hash),{page:'home'});
});
test('routes preserve independent workspaces and menu screens',()=>{
  assert.deepEqual(gameRoute('#taller/pintura'),{page:'studio',mode:'paint'});
  assert.deepEqual(gameRoute('#taller/escultura'),{page:'studio',mode:'sculpt'});
  assert.deepEqual(gameRoute('#modalidades'),{page:'modes'});
  assert.deepEqual(gameRoute('#ajustes'),{page:'preferences'});
});
