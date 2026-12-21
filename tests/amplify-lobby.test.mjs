import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import * as domain from '../src/rooms/room.ts';

let db;
before(async () => {
  db = new PGlite();
  // Model only Amplify's documented role/uid contract; not Better Auth itself.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth."user"(id text primary key);
    insert into auth."user" values ('host'),('guest'),('third'),('fourth'),('stranger');
    create function auth.uid() returns text language sql stable
      as $$ select nullif(current_setting('test.actor', true), '') $$;
  `);
  await db.exec(await readFile(new URL('../migrations/20261221060000_shadowverse_lobby.sql', import.meta.url), 'utf8'));
});
after(async () => { await db?.close(); });

async function call(actor, name, args = [], role = 'authenticated') {
  return db.transaction(async tx => {
    await tx.query("select set_config('test.actor', $1, true)", [actor ?? '']);
    await tx.exec('set local role ' + role);
    const params = args.map((_, i) => '$' + (i + 1)).join(',');
    const { rows } = await tx.query('select public.shadowverse_' + name + '(' + params + ') as result', args);
    return rows[0].result;
  });
}
const create = (capacity=2, mode='painting') => call('host','create_room',['Artist',mode,capacity]);

test('anonymous and unauthenticated actors cannot invoke lobby RPCs', async () => {
  await assert.rejects(call(null,'create_room',['Anon','painting',2],'anon'), /permission denied/);
  await assert.rejects(call(null,'create_room',['Anon','painting',2]), /authentication_required/);
  await assert.rejects(create(5),/invalid_room/);
  await assert.rejects(call('host','create_room',['\n','painting',2]),/invalid_name/);
});

test('lobby view matches TS domain; no raw identity or token hash', async () => {
  const { room, inviteCode } = await create();
  assert.match(inviteCode, /^[A-F0-9]{32}$/);
  const reference=domain.createRoom(room.id.replaceAll('-',''), 'host', 'Artist', 'painting', 2);
  assert.deepEqual({...room,id:reference.id},JSON.parse(JSON.stringify(domain.roomView(reference,'host'))));
  assert.equal(JSON.stringify(room).includes('invite'),false);
  assert.equal(JSON.stringify(room).includes('"hostId"'),false);
  assert.equal(JSON.stringify(room).includes('"actor_id"'),false);
  await assert.rejects(call('stranger','get_room',[room.id]),/room_inaccessible/);
  await assert.rejects(call('guest','join_room',['0'.repeat(32),'Guest']),/room_inaccessible/);
  await assert.rejects(db.transaction(async tx=>{
    await tx.exec('set local role authenticated');
    await tx.query('select * from shadowverse_private.rooms');
  }),/permission denied/);
});

test('two to four participants, idempotent join, host-only start, full room', async () => {
  for (const capacity of [2,3,4]) {
    const {room,inviteCode}=await create(capacity,capacity===3?'sculpture':'painting');
    let ref=domain.createRoom(room.id.replaceAll('-',''),'host','Artist',room.mode,capacity);
    await assert.rejects(call('host','start_round',[room.id]),/room_not_ready/);
    for (const [i,id] of ['guest','third','fourth'].slice(0,capacity-1).entries()) {
      const joined=await call(id,'join_room',[inviteCode,id]);
      ref=domain.joinRoom(ref,id,id);
      assert.deepEqual({...joined,id:ref.id},JSON.parse(JSON.stringify(domain.roomView(ref,id))));
      assert.equal(joined.me,'BCD'[i]);
      assert.deepEqual(await call(id,'join_room',[inviteCode,'New name']),joined);
    }
    await assert.rejects(call('stranger','join_room',[inviteCode,'Stranger']),/room_full/);
    await assert.rejects(call('guest','start_round',[room.id]),/room_inaccessible/);
    const started=await call('host','start_round',[room.id]);
    ref=domain.startRound(ref,'host');
    assert.deepEqual({...started,id:ref.id},JSON.parse(JSON.stringify(domain.roomView(ref,'host'))));
    assert.equal((await call('guest','get_room',[room.id])).phase,'creating');
    assert.equal((await call('guest','join_room',[inviteCode,'Guest'])).phase,'creating');
    await assert.rejects(call('stranger','join_room',[inviteCode,'Stranger']),/room_started/);
  }
});

test('leave frees slot; invitation rotation and expiry revoke new joins', async () => {
  const {room,inviteCode}=await create(3);
  await call('guest','join_room',[inviteCode,'Guest']);
  await assert.rejects(call('guest','rotate_invite',[room.id]),/room_inaccessible/);
  await assert.rejects(call('host','leave_lobby',[room.id]),/cannot_leave_lobby/);
  await call('guest','leave_lobby',[room.id]);
  await assert.rejects(call('guest','get_room',[room.id]),/room_inaccessible/);
  const token=await call('host','rotate_invite',[room.id]);
  assert.notEqual(token,inviteCode);
  await assert.rejects(call('third','join_room',[inviteCode,'Third']),/room_inaccessible/);
  const joined=await call('third','join_room',[token,'Third']);
  assert.equal(joined.me,'B');
  await db.query("update shadowverse_private.rooms set invite_expires = now() - interval '1 minute' where id = $1",[room.id]);
  await assert.rejects(call('fourth','join_room',[token,'Fourth']),/room_inaccessible/);
  assert.equal((await call('third','get_room',[room.id])).me,'B');
});

test('bounded room creation per account', async () => {
  for (let i=0;i<10;i++) await call('stranger','create_room',['Artist','painting',2]);
  await assert.rejects(call('stranger','create_room',['Artist','painting',2]),/room_creation_limit/);
});
