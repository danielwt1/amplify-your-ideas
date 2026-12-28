import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_MATCH,normalizeMatch,parseInvitation,inviteCode} from '../src/match-config.ts';
import {gameRoute} from '../src/game-shell.ts';
test('room setup is separate from identity and validates all configuration choices',()=>{
 assert.deepEqual(normalizeMatch(null),DEFAULT_MATCH);
 assert.deepEqual(normalizeMatch({mode:'sculpt',capacity:4,privacy:'public',blind:false,roomId:'fake'}),{mode:'sculpt',capacity:4,privacy:'public',blind:false});
 assert.deepEqual(normalizeMatch({mode:'bad',capacity:5,privacy:'bad',blind:'false'}),DEFAULT_MATCH);
 assert.equal(normalizeMatch({capacity:3}).capacity,3);
 assert.deepEqual(normalizeMatch({mode:'paint',capacity:3,privacy:'public',blind:false}),{mode:'sculpt',capacity:3,privacy:'public',blind:false});
});
test('invitation parsing validates code or same-origin join URL without navigating',()=>{
 const origin='https://shadowverse.example';
 assert.equal(inviteCode(' ab12cd '),'AB12CD');
 assert.equal(parseInvitation('ab12cd',origin),'AB12CD');
 assert.equal(parseInvitation(origin+'/#unirse?codigo=ab12cd',origin),'AB12CD');
 for(const v of ['abc','A B1234','javascript:alert(1)','https://other.example/#unirse?codigo=AB12CD',origin+'/#taller/pintura?codigo=AB12CD',origin+'/#unirse?codigo=ABCDEF&codigo=ABC123'])
  assert.equal(parseInvitation(v,origin),undefined,v);
});
test('match routes and direct invitations do not enter the editor',()=>{
 assert.deepEqual(gameRoute('#nueva-partida'),{page:'match'});
 assert.deepEqual(gameRoute('#sala'),{page:'lobby'});
 assert.deepEqual(gameRoute('#unirse'),{page:'join'});
 assert.deepEqual(gameRoute('#unirse?codigo=abc123'),{page:'join',code:'ABC123'});
 assert.deepEqual(gameRoute('#unirse?codigo=123'),{page:'join',invalidInvite:true});
});
