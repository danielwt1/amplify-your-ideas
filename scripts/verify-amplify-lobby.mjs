import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { connectAmplifyLobby } from '../src/rooms/amplify-lobby.ts';

const config = JSON.parse(await readFile(new URL('../amplify.local.json', import.meta.url), 'utf8'));
const endpoint = new URL(config.local.endpoint);
assert.ok(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname),
  'The test requires a local Amplify backend.');
const key = 'hpk_v1.local';
const run = randomUUID();

async function createSession(name) {
  const { auth, lobby } = await connectAmplifyLobby(endpoint.href, key);
  const email = `shadowverse-${name.toLowerCase()}-${run}@example.com`;
  const password = `${randomUUID()}Aa1!`;
  const signUp = await auth.signUp.email({ name, email, password });
  assert.ok(!signUp.error, `Sign-up failed (${signUp.error?.code ?? signUp.error?.status}).`);
  const signIn = await auth.signIn.email({ email, password });
  assert.ok(signIn.data?.session, `Sign-in failed (${signIn.error?.code ?? signIn.error?.status}).`);
  return { auth, lobby, email, password };
}

const anonymous = await connectAmplifyLobby(endpoint.href, key);
await assert.rejects(anonymous.lobby.listPublic(), { code: '42501' });
await assert.rejects(anonymous.lobby.create('Visitor', 'painting', 2), { code: '42501' });
const [host, guest, other] = await Promise.all(['Host', 'Guest', 'Other'].map(createSession));
const { room, inviteCode } = await host.lobby.create('Host', 'painting', 2);
assert.equal(room.me, 'A');
assert.ok(!(await other.lobby.listPublic()).some(entry => entry.id === room.id));
await assert.rejects(other.lobby.joinPublic(room.id, 'Other'), { code: '42501', message: 'room_inaccessible' });
await assert.rejects(other.lobby.get(room.id), { code: '42501', message: 'room_inaccessible' });
await assert.rejects(host.lobby.start(room.id), { message: 'room_not_ready' });

const contenders = [guest, other];
const attempts = await Promise.allSettled(contenders.map(({ lobby }, index) =>
  lobby.join(inviteCode, `Artist ${index + 1}`)));
assert.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1);
const winnerIndex = attempts.findIndex(({ status }) => status === 'fulfilled');
const winner = contenders[winnerIndex];
const loser = attempts[1 - winnerIndex];
assert.equal(loser.reason.message, 'room_full');
assert.equal(attempts[winnerIndex].value.me, 'B');
assert.equal((await host.lobby.get(room.id)).revision, 1);
await assert.rejects(winner.lobby.rotate(room.id), { message: 'room_inaccessible' });
await assert.rejects(winner.lobby.start(room.id), { message: 'room_inaccessible' });

const signedOut = await winner.auth.signOut();
assert.ok(!signedOut.error, 'Sign-out failed.');
await assert.rejects(winner.lobby.get(room.id), { code: '42501' });
const restored = await connectAmplifyLobby(endpoint.href, key);
const signedIn = await restored.auth.signIn.email({ email: winner.email, password: winner.password });
assert.ok(signedIn.data?.session, 'Reauthentication failed.');
assert.equal((await restored.lobby.get(room.id)).me, 'B');

const rotated = await host.lobby.rotate(room.id);
assert.ok(rotated !== inviteCode, 'Invite rotation returned the old code.');
await assert.rejects(restored.lobby.join(inviteCode, 'Artist'), { message: 'room_inaccessible' });
assert.equal((await restored.lobby.join(rotated, 'Artist')).revision, 1);
assert.equal((await host.lobby.start(room.id)).phase, 'creating');
assert.equal((await restored.lobby.get(room.id)).phase, 'creating');
const openRoom = await host.lobby.createPublic('Host', 'sculpture', 2);
const publicSummary = (await restored.lobby.listPublic()).find(entry => entry.id === openRoom.id);
assert.deepEqual(publicSummary, { id: openRoom.id, mode: 'sculpture', capacity: 2, occupied: 1 });
const publicAttempts = await Promise.allSettled([restored, contenders[1 - winnerIndex]].map(({ lobby }) =>
  lobby.joinPublic(openRoom.id, 'Artist')));
assert.equal(publicAttempts.filter(({ status }) => status === 'fulfilled').length, 1);
const publicLoser = publicAttempts.find(result => result.status === 'rejected');
assert.equal(publicLoser.reason.message, 'room_full');
assert.ok(!(await host.lobby.listPublic()).some(entry => entry.id === openRoom.id));
const publicWinner = [restored, contenders[1 - winnerIndex]][publicAttempts.findIndex(({ status }) => status === 'fulfilled')];
await publicWinner.lobby.leave(openRoom.id);
assert.ok((await host.lobby.listPublic()).some(entry => entry.id === openRoom.id && entry.occupied === 1));
console.log('Amplify local lobby verified: auth, private invitations, public discovery, concurrent joins and reconnection.');
