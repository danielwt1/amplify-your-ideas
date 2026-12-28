import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gameRoute} from '../src/game-shell.ts';
test('menu is default and unknown hashes recover safely',()=>{
  for(const hash of ['', '#menu', '#missing'])assert.deepEqual(gameRoute(hash),{page:'home'});
});
test('routes preserve independent workspaces and menu screens',()=>{
  assert.deepEqual(gameRoute('#taller/pintura'),{page:'studio',mode:'paint'});
  assert.deepEqual(gameRoute('#taller/escultura'),{page:'studio',mode:'sculpt'});
  assert.deepEqual(gameRoute('#modalidades'),{page:'studio',mode:'sculpt'});
  assert.deepEqual(gameRoute('#ajustes'),{page:'preferences'});
});

import {readFileSync} from 'node:fs';
import {sculptureRooms} from '../src/rooms/online-lobby.ts';
test('menu offers only sculpture, without a mode chooser; legacy painting editor markup remains',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/data-game-mode="paint"|name="match-mode"|id="game-modes"/);
  assert.match(html,/Taller libre de escultura/);
  assert.match(html,/Nueva partida de escultura/);
  assert.match(html,/id="canvas-a"/);
});
test('public discovery shows sculptures only, preserving public room occupancy and ids',()=>{
  const rooms=[{id:'p',mode:'painting',capacity:2,occupied:1},{id:'s',mode:'sculpture',capacity:4,occupied:2}];
  assert.deepEqual(sculptureRooms(rooms),[rooms[1]]);
  assert.equal(rooms.length,2);
});
