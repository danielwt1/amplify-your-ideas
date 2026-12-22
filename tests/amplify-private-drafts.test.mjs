import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {PGlite} from '@electric-sql/pglite';
import {createLobbyClient} from '../src/rooms/amplify-lobby.ts';
import {encodePieces,makeClayBase} from '../src/sculpture.ts';
import {decideDraft,digestDraft,readDraftMeta,writeDraftMeta} from '../src/rooms/private-draft-sync.ts';

const actors=['a','b','c','d'].map(c=>c.repeat(64));
function chunk(name,bytes) {
  const type=Buffer.from(name);
  const data=Buffer.concat([type,bytes]);
  let crc=0xffffffff;
  for(const byte of data){
    crc^=byte;
    for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  const prefix=Buffer.alloc(4),suffix=Buffer.alloc(4);
  prefix.writeUInt32BE(bytes.length);suffix.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([prefix,data,suffix]);
}
// Real decodable 512px RGB PNGs with distinct payloads by artist and round.
function image(round,slot){
  const header=Buffer.alloc(13);
  header.writeUInt32BE(512);header.writeUInt32BE(512,4);header[8]=8;header[9]=2;
  const row=Buffer.alloc(512*3+1);
  for(let x=1;x<row.length;x+=3){row[x]=round*19;row[x+1]=slot*61;row[x+2]=80}
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.concat(Array(512).fill(row)))),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const png=image(1,0);
const paint=(own,edit)=>JSON.stringify({layers:{active:'layer',layers:[{id:'layer',name:own+' '+edit,visible:true,locked:false,opacity:1,strokes:[]}]}});
const sculpt=(_,edit)=>encodePieces([makeClayBase(edit%2?'sphere':'cube',0)]);
let db;
before(async()=>{
  db=new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth."user"(id text primary key);
    insert into auth."user" values ('host'),('stranger');
    create function auth.uid() returns text language sql stable
      as $$ select nullif(current_setting('test.actor',true),'') $$;`);
  const migrations=new URL('../migrations/',import.meta.url);
  for(const file of (await readdir(migrations)).filter(n=>n.endsWith('.sql')).sort())
    await db.exec(await readFile(new URL(file,migrations),'utf8'));
});
after(async()=>await db?.close());
async function call(actor,name,args=[],role=actor?'authenticated':'anon'){
  return db.transaction(async tx=>{
    await tx.query("select set_config('test.actor',$1,true)",[actor??'']);
    await tx.exec('set local role '+role);
    const {rows}=await tx.query('select public.shadowverse_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args);
    return rows[0].result;
  });
}
async function create(mode,capacity){
  const id=randomUUID();
  const {inviteCode}=await call(null,'guest_create',[id,actors[0],'A',mode,capacity,'private']);
  await call(null,(mode==='painting'?'paint':'sculpt')+'_enable',[id,actors[0]]);
  for(let i=1;i<capacity;i++)await call(null,'guest_join',[null,inviteCode,actors[i],String.fromCharCode(65+i)]);
  return id;
}
const get=(id,i=0,round=1)=>call(null,'draft_get',[id,actors[i],round]);
const put=(id,i,version,payload,round=1)=>call(null,'draft_put',[id,actors[i],round,version,payload]);

for(const mode of ['painting','sculpture'])for(const count of [2,4]){
  test(mode+' '+count+' members: private versioned drafts, reload, conflicts, final seal and fresh round',async()=>{
    const id=await create(mode,count);const sample=mode==='painting'?paint:sculpt;
    const kind=mode==='painting'?'paint':'sculpt';
    const initial=await call(null,'guest_get',[id,actors[0]]);
    assert.ok(initial.players.every(p=>!p.hasDraft&&!p.ready));
    assert.deepEqual(await get(id),{version:0,payload:null});
    const drafts=[];
    for(let i=0;i<count;i++){
      const payload=sample('secret artist '+i,1);
      drafts.push(payload);
      const expected={version:1,payload};
      assert.deepEqual(await put(id,i,0,payload),{version:1});
      assert.deepEqual(await put(id,i,0,payload),{version:1}); // lost response
      assert.deepEqual(await get(id,i),expected);
      if(i+1<count)assert.deepEqual(await get(id,i+1),{version:0,payload:null});
    }
    let projection=await call(null,'guest_get',[id,actors[1]]);
    assert.ok(projection.players.every(p=>p.hasDraft&&!p.ready));
    assert.equal(projection.revision,initial.revision+count);
    assert.ok(!JSON.stringify(projection).includes('secret artist'));
    assert.ok(!JSON.stringify(projection).includes('"payload"'));
    await assert.rejects(call('stranger','draft_get',[id,null,1]),/room_inaccessible/);
    await assert.rejects(call('stranger','draft_put',[id,null,1,0,drafts[0]]),/room_inaccessible/);
    await assert.rejects(call(null,'draft_get',[id,'x'.repeat(64),1]),/room_inaccessible|invalid_guest/);
    const edited=sample('secret artist 0',2);
    assert.deepEqual(await put(id,0,1,edited),{version:2});
    assert.deepEqual(await put(id,0,1,edited),{version:2}); // lost ACK
    await assert.rejects(put(id,0,1,sample('other tab',3)),/draft_conflict/);
    assert.deepEqual(await get(id,0),{version:2,payload:edited});
    assert.deepEqual(await get(id,1),{version:1,payload:drafts[1]});
    projection=await call(null,'guest_get',[id,actors[0]]);
    assert.equal(projection.revision,initial.revision+count); // no edit-frequency disclosure
    await assert.rejects(put(id,0,2,'{}'),/invalid_draft/);
    await assert.rejects(put(id,0,2,'{'),/invalid_draft/);
    await assert.rejects(put(id,0,2,'x'.repeat(2_000_001)),/invalid_draft/);
    await assert.rejects(get(id,0,2),/round_mismatch/);
    for(let i=0;i<count;i++){
      const sealed=await call(null,kind+'_submit',[id,actors[i],1,mode==='painting'?png:drafts[i]]);
      assert.equal(sealed.players[i].ready,true);
      await assert.rejects(get(id,i),/draft_locked/);
      await assert.rejects(put(id,i,1,drafts[i]),/draft_locked/);
    }
    const {rows}=await db.query('select * from shadowverse_private.drafts where room_id=$1',[id]);
    assert.equal(rows.length,0);
    const next=await call(null,'next_round',[id,actors[0],1]);
    assert.ok(next.players.every(p=>!p.hasDraft&&!p.ready));
    assert.deepEqual(await get(id,0,2),{version:0,payload:null});
    await assert.rejects(put(id,0,2,edited),/round_mismatch/);
  });
}
test('authenticated host cannot read guest draft; no browser role can read private table',async()=>{
  const {room,inviteCode}=await call('host','create_room',['Host','painting',2]);
  await call('host','paint_enable',[room.id,null]);
  await call(null,'guest_join',[null,inviteCode,actors[1],'Guest']);
  const guest=paint('Guest',1);
  await put(room.id,1,0,guest);
  assert.deepEqual(await call('host','draft_get',[room.id,null,1]),{version:0,payload:null});
  const host=paint('Host',1);
  await call('host','draft_put',[room.id,null,1,0,host]);
  assert.equal((await get(room.id,1)).payload,guest);
  for(const role of ['anon','authenticated'])await assert.rejects(db.transaction(async tx=>{
    await tx.exec('set local role '+role);
    await tx.query('select payload from shadowverse_private.drafts');
  }),/permission denied/);
});

test('draft reconciliation preserves pending edits across reconnect, and requires explicit resolution when both devices change',async()=>{
  const first=await digestDraft('first'),second=await digestDraft('second'),third=await digestDraft('third');
  const confirmed={version:1,hash:first};
  const remote={version:2,hash:second};
  assert.equal(decideDraft(null,remote,{}),'restore'); // clean device
  assert.equal(decideDraft(first,remote,{confirmed}),'restore'); // no pending changes
  assert.equal(decideDraft(first,confirmed,{}),'confirmed');
  assert.equal(decideDraft(third,confirmed,{confirmed}),'upload'); // offline edit
  assert.equal(decideDraft(third,remote,{confirmed}),'conflict'); // two different edits
  assert.equal(decideDraft(third,remote,{confirmed,attempt:{hash:second,expected:1}}),'upload'); // lost ACK, newer local edit
  assert.equal(decideDraft(third,{version:0,hash:null},{}),'upload'); // local-only legacy draft
  const storage=new Map();
  const adapter={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  writeDraftMeta(adapter,'room:1:A',{confirmed,attempt:{hash:second,expected:1}});
  assert.deepEqual(readDraftMeta(adapter,'room:1:A'),{confirmed,attempt:{hash:second,expected:1}});
  assert.deepEqual(readDraftMeta(adapter,'room:2:A'),{});
  adapter.setItem('room:1:B:sync-v1','{"confirmed":{"version":-1,"hash":"wrong"}}');
  assert.deepEqual(readDraftMeta(adapter,'room:1:B'),{});
});
test('draft adapter supplies round/expected version, rejects oversized writes and malformed response',async()=>{
  const id=randomUUID(),calls=[],payload=paint('My draft',1);
  const api=createLobbyClient(async(name,args)=>{calls.push({name,args});return{error:null,data:name.endsWith('_get')?{version:1,payload}:{version:2}}});
  assert.deepEqual(await api.draftGet(id,2,actors[0]),{version:1,payload});
  assert.equal(await api.draftPut(id,2,1,payload,actors[0]),2);
  assert.deepEqual(calls,[{name:'shadowverse_draft_get',args:{p_room:id,p_secret:actors[0],p_round:2}},
    {name:'shadowverse_draft_put',args:{p_room:id,p_secret:actors[0],p_round:2,p_expected:1,p_payload:payload}}]);
  await assert.rejects(api.draftPut(id,1,0,'é'.repeat(1_000_001)),{code:'invalid_draft'});
  const bad=createLobbyClient(async()=>({error:null,data:{version:1,payload:null}}));
  await assert.rejects(bad.draftGet(id,1),{code:'invalid_response'});
});
