import test from 'node:test';
import assert from 'node:assert/strict';
import { failedLobbyConnection, participantLabel, lobbyConnectionMessage } from '../src/rooms/lobby-feedback.ts';

test('each room slot keeps its visible identity even with repeated names', () => {
  assert.deepEqual(['A','B','C','D'].map(slot => participantLabel(slot, 'Artista', slot === 'B')),
    ['A · Artista','B · Artista (tú)','C · Artista','D · Artista']);
  assert.equal(participantLabel('D'), 'D · Libre');
});

test('connection failure distinguishes offline, inaccessible and transient failures', () => {
  assert.equal(failedLobbyConnection(false), 'offline');
  assert.equal(failedLobbyConnection(true, '42501'), 'unavailable');
  assert.equal(failedLobbyConnection(true, '401'), 'unavailable');
  assert.equal(failedLobbyConnection(true, '403'), 'unavailable');
  assert.equal(failedLobbyConnection(true, 'PGRST301'), 'unavailable');
  assert.equal(failedLobbyConnection(true, 'PGRST303'), 'unavailable');
  assert.equal(failedLobbyConnection(true, undefined, 'room_inaccessible'), 'unavailable');
  assert.equal(failedLobbyConnection(true, 'request_failed'), 'retrying');
  assert.match(lobbyConnectionMessage('offline', true), /Sin conexión/);
  assert.match(lobbyConnectionMessage('connecting', false), /Recuperando plaza/);
});

test('footer never claims a room connection outside a verified active room', async () => {
  const {lobbyFooterLabel, lobbyStartPolicy} = await import('../src/rooms/lobby-feedback.ts');
  for (const state of ['connecting','connected','retrying','offline','unavailable']) {
    assert.equal(lobbyFooterLabel(false,state),'Taller local disponible');
    if (state !== 'connected') assert.notEqual(lobbyFooterLabel(true,state),'Sala online conectada');
  }
  assert.equal(lobbyFooterLabel(true,'connected'),'Sala online conectada');
  assert.match(lobbyStartPolicy,/automáticamente/);
  assert.match(lobbyStartPolicy,/al menos dos/);
});
