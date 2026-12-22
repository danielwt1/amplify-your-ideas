import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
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

const guestSecret = randomBytes(32).toString('hex');
const wrongSecret = randomBytes(32).toString('hex');
const privateRoom = await host.lobby.create('Host', 'painting', 2);
assert.ok(!(await anonymous.lobby.listAsVisitor()).some(entry => entry.id === privateRoom.room.id));
await assert.rejects(anonymous.lobby.joinAsGuest({ id: privateRoom.room.id }, guestSecret, 'Visitor'), { code: '42501' });
const joinedGuest = await anonymous.lobby.joinAsGuest({ code: privateRoom.inviteCode }, guestSecret, 'Visitor');
assert.equal(joinedGuest.me, 'B');
assert.equal(joinedGuest.isHost, false);
assert.equal((await anonymous.lobby.joinAsGuest({ code: privateRoom.inviteCode }, guestSecret, 'Changed')).revision, joinedGuest.revision);
await host.lobby.rotate(privateRoom.room.id);
assert.equal((await anonymous.lobby.getAsGuest(privateRoom.room.id, guestSecret)).me, 'B');
await assert.rejects(anonymous.lobby.getAsGuest(privateRoom.room.id, wrongSecret), { code: '42501' });
await assert.rejects(anonymous.lobby.leaveAsGuest(privateRoom.room.id, wrongSecret), { code: '42501' });
await anonymous.lobby.leaveAsGuest(privateRoom.room.id, guestSecret);
await assert.rejects(anonymous.lobby.getAsGuest(privateRoom.room.id, guestSecret), { code: '42501' });

const spontaneous = await host.lobby.createPublic('Host', 'sculpture', 2);
assert.ok((await anonymous.lobby.listAsVisitor()).some(entry => entry.id === spontaneous.id));
const arrivals = await Promise.allSettled([
  anonymous.lobby.joinAsGuest({ id: spontaneous.id }, guestSecret, 'Visitor'),
  restored.lobby.joinPublic(spontaneous.id, 'Account'),
]);
assert.equal(arrivals.filter(({ status }) => status === 'fulfilled').length, 1);
assert.equal(arrivals.find(({ status }) => status === 'rejected').reason.message, 'room_full');
assert.ok(!(await anonymous.lobby.listAsVisitor()).some(entry => entry.id === spontaneous.id));
console.log('Guest lobby verified: no Auth account, private link required, credentials isolated and mixed entry is atomic.');

const guestHostId = randomUUID();
const guestHostSecret = randomBytes(32).toString('hex');
const hosting = await anonymous.lobby.createAsGuest(guestHostId, guestHostSecret, 'Guest host', 'painting', 2, 'private');
assert.equal(hosting.room.isHost, true);
assert.equal(hosting.room.me, 'A');
assert.equal(hosting.room.id, guestHostId);
assert.ok(!(await anonymous.lobby.listAsVisitor()).some(entry => entry.id === guestHostId));
const retried = await anonymous.lobby.createAsGuest(guestHostId, guestHostSecret, 'Guest host', 'painting', 2, 'private');
assert.equal(retried.room.id, guestHostId);
assert.equal(retried.room.players.length, 1);
await assert.rejects(anonymous.lobby.createAsGuest(guestHostId, wrongSecret, 'Stranger', 'painting', 2, 'private'), {code: '42501'});
await assert.rejects(anonymous.lobby.rotateAsGuest(guestHostId, wrongSecret), {code: '42501'});
await assert.rejects(anonymous.lobby.leaveAsGuest(guestHostId, guestHostSecret), {code: '42501'});
const invitation = await anonymous.lobby.rotateAsGuest(guestHostId, guestHostSecret);
assert.ok(invitation !== retried.inviteCode);
await assert.rejects(anonymous.lobby.joinAsGuest({ code: retried.inviteCode }, guestSecret, 'Guest'), {code: '42501'});
assert.equal((await anonymous.lobby.joinAsGuest({ code: invitation }, guestSecret, 'Guest')).me, 'B');
await assert.rejects(anonymous.lobby.rotateAsGuest(guestHostId, guestSecret), {code: '42501'});
assert.equal((await anonymous.lobby.getAsGuest(guestHostId, guestHostSecret)).players.length, 2);

const publicHosted = await anonymous.lobby.createAsGuest(randomUUID(), guestHostSecret, 'Guest host', 'sculpture', 3, 'public');
assert.equal(publicHosted.inviteCode, undefined);
assert.ok((await anonymous.lobby.listAsVisitor()).some(entry => entry.id === publicHosted.room.id));
assert.equal((await anonymous.lobby.joinAsGuest({ id: publicHosted.room.id }, guestSecret, 'Guest')).me, 'B');
for (let i = 0; i < 8; i++) {
  await anonymous.lobby.createAsGuest(randomUUID(), guestHostSecret, 'Guest host', 'painting', 2, 'private');
}
await assert.rejects(anonymous.lobby.createAsGuest(randomUUID(), guestHostSecret, 'Guest host', 'painting', 2, 'private'), {message: 'room_creation_limit'});
console.log('Guest hosting verified: both room types, host recovery, rotation, idempotent creation and quota.');

const blindSecret = randomBytes(32).toString('hex');
const blindRoom = await anonymous.lobby.createAsGuest(randomUUID(), blindSecret, 'Blind host', 'painting', 3, 'private');
await assert.rejects(anonymous.lobby.enablePainting(blindRoom.room.id, wrongSecret), {code: '42501'});
assert.equal((await anonymous.lobby.enablePainting(blindRoom.room.id, blindSecret)).paintOnline, true);
const joiningPainter = randomBytes(32).toString('hex');
const waiting = await anonymous.lobby.joinAsGuest({ code: blindRoom.inviteCode }, joiningPainter, 'Painter B');
assert.equal(waiting.phase, 'lobby');
await assert.rejects(anonymous.lobby.paintingResult(blindRoom.room.id, joiningPainter), {message: 'paint_hidden'});
const finalPainter = randomBytes(32).toString('hex');
const started = await anonymous.lobby.joinAsGuest({ code: blindRoom.inviteCode }, finalPainter, 'Painter C');
assert.equal(started.phase, 'creating');
assert.equal(started.round, 1);
await assert.rejects(anonymous.lobby.paintingResult(blindRoom.room.id, wrongSecret), {code: '42501'});
await assert.rejects(anonymous.lobby.paintingResult(blindRoom.room.id, finalPainter), {message: 'paint_hidden'});
await assert.rejects(anonymous.lobby.submitPainting(blindRoom.room.id, 'wrong', wrongSecret), {code: '42501'});
await assert.rejects(anonymous.lobby.submitPainting(blindRoom.room.id, 'wrong', finalPainter), {message: 'invalid_paint'});
console.log('Blind painting verified: automatic start at capacity and no preview access before revelation.');

const earlySecret = randomBytes(32).toString('hex');
const earlyRoom = await anonymous.lobby.createAsGuest(randomUUID(), earlySecret, 'Sculpt host', 'sculpture', 4, 'private');
assert.equal((await anonymous.lobby.enableSculpture(earlyRoom.room.id, earlySecret)).sculptOnline, true);
await assert.rejects(anonymous.lobby.startOnline(earlyRoom.room.id, earlySecret), { message: 'room_not_ready' });
const secondSculptor = randomBytes(32).toString('hex');
const thirdSculptor = randomBytes(32).toString('hex');
await anonymous.lobby.joinAsGuest({code: earlyRoom.inviteCode}, secondSculptor, 'Sculptor B');
await anonymous.lobby.joinAsGuest({code: earlyRoom.inviteCode}, thirdSculptor, 'Sculptor C');
await assert.rejects(anonymous.lobby.startOnline(earlyRoom.room.id, secondSculptor), { code: '42501' });
const earlyStart = await anonymous.lobby.startOnline(earlyRoom.room.id, earlySecret);
assert.equal(earlyStart.capacity, 3);
assert.equal(earlyStart.phase, 'creating');
assert.equal((await anonymous.lobby.startOnline(earlyRoom.room.id, earlySecret)).revision, earlyStart.revision);
await assert.rejects(anonymous.lobby.joinAsGuest({code: earlyRoom.inviteCode}, wrongSecret, 'Late sculptor'), { message: 'room_started' });
assert.equal((await anonymous.lobby.getAsGuest(earlyRoom.room.id, thirdSculptor)).phase, 'creating');
console.log('Online sculpture verified: early start is host-only, closes admissions and supports recovery.');
