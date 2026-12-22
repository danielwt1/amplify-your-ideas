import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {PGlite} from '@electric-sql/pglite';
import {createLobbyClient} from '../src/rooms/amplify-lobby.ts';
import {encodePieces,makeClayBase} from '../src/sculpture.ts';

let db,legacy,legacyResult;
const credentials=['a','b','c','d'].map(c=>c.repeat(64));
const names=['Artist A','Artist B','Artist C','Artist D'];
const migrations=new URL('../migrations/',import.meta.url);
const historyMigration='20261222020000_shadowverse_round_history.sql';
async function call(actor,name,args=[],role=actor?'authenticated':'anon'){
  return db.transaction(async tx=>{
    await tx.query("select set_config('test.actor',$1,true)",[actor??'']);
    await tx.exec('set local role '+role);
    const {rows}=await tx.query('select public.shadowverse_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args);
    return rows[0].result;
  });
}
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
async function create(capacity,mode){
  const id=randomUUID();
  const {inviteCode}=await call(null,'guest_create',[id,credentials[0],names[0],mode,capacity,'private']);
  const kind=mode==='painting'?'paint':'sculpt';
  await call(null,kind+'_enable',[id,credentials[0]]);
  for(let i=1;i<capacity;i++)await call(null,'guest_join',[null,inviteCode,credentials[i],names[i]]);
  return {id,inviteCode,kind};
}
const get=(id,slot=0)=>call(null,'guest_get',[id,credentials[slot]]);
const next=(id,round,slot=0)=>call(null,'next_round',[id,credentials[slot],round]);
const submit=(id,kind,round,slot,payload)=>call(null,kind+'_submit',[id,credentials[slot],round,payload]);
const result=(id,kind,round,slot=0)=>call(null,kind+'_result',[id,credentials[slot],round]);
before(async()=>{
  db=new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth."user"(id text primary key);
    insert into auth."user" values ('host'),('stranger');
    create function auth.uid() returns text language sql stable
      as $$ select nullif(current_setting('test.actor',true),'') $$;`);
  for(const file of (await readdir(migrations)).filter(n=>n.endsWith('.sql')&&n<historyMigration).sort())
    await db.exec(await readFile(new URL(file,migrations),'utf8'));
  // A revealed painting created by the previous application version.
  legacy=await create(2,'painting');
  for(let i=0;i<2;i++)await call(null,'paint_submit',[legacy.id,credentials[i],image(1,i)]);
  legacyResult=await call(null,'paint_result',[legacy.id,credentials[0]]);
  await db.exec(await readFile(new URL(historyMigration,migrations),'utf8'));
});
after(async()=>await db?.close());

test('migration keeps previously sealed painting bytes and old client cannot submit into a second round',async()=>{
  assert.deepEqual(await result(legacy.id,'paint',1),legacyResult);
  assert.equal((await next(legacy.id,1)).round,2);
  assert.deepEqual(await call(null,'paint_result',[legacy.id,credentials[1]]),legacyResult);
  await assert.rejects(call(null,'paint_submit',[legacy.id,credentials[0],image(2,0)]),/round_mismatch/);
  assert.deepEqual((await get(legacy.id)).previousRounds,[1]);
});
for(const mode of ['painting','sculpture'])for(const capacity of [2,3,4]){
  test(mode+' '+capacity+' artists: reveal, reset, preserve immutable rounds and deny outsiders',async()=>{
    const {id,kind}=await create(capacity,mode);
    const payload=(round,slot)=>mode==='painting'?image(round,slot):
      encodePieces([makeClayBase(['sphere','cube','cone','torus'][(slot+round-1)%4],0)]);
    await assert.rejects(next(id,1),/round_not_revealed/);
    await assert.rejects(next(id,1,1),/room_inaccessible/);
    const roster=(await get(id)).players.map(({slot,name})=>({slot,name}));
    let previous;
    for(let round=1;round<=2;round++){
      const originals=Array.from({length:capacity},(_,i)=>payload(round,i));
      let latest=await get(id);
      assert.equal(latest.round,round);
      assert.deepEqual(latest.previousRounds,round===1?[]:[1]);
      assert.ok(latest.players.every(p=>!p.ready&&!p.hasDraft));
      await assert.rejects(result(id,kind,round),/hidden/);
      if(previous)assert.deepEqual(await result(id,kind,1,capacity-1),previous);
      for(let i=0;i<capacity;i++){
        latest=await submit(id,kind,round,i,originals[i]);
        assert.equal(latest.phase,i===capacity-1?'revealed':'creating');
        assert.deepEqual(await submit(id,kind,round,i,originals[i]),latest);
      }
      const exposed=await result(id,kind,round);
      assert.deepEqual(exposed.map(({slot,name})=>({slot,name})),roster);
      assert.deepEqual(exposed.map(c=>c[mode==='painting'?'png':'project']),originals);
      for(let i=1;i<capacity;i++)assert.deepEqual(await result(id,kind,round,i),exposed);
      await assert.rejects(call('stranger',kind+'_result',[id,null,round]),/room_inaccessible/);
      await assert.rejects(next(id,round,1),/room_inaccessible/);
      if(round===1)previous=exposed;
      const advanced=await next(id,round);
      assert.equal(advanced.round,round+1);
      assert.equal(advanced.phase,'creating');
      assert.equal(advanced.revision,latest.revision+1);
      assert.deepEqual(advanced.previousRounds,round===1?[1]:[1,2]);
      assert.deepEqual(advanced.players.map(({slot,name})=>({slot,name})),roster);
      assert.ok(advanced.players.every(p=>!p.ready&&!p.hasDraft));
      assert.deepEqual(await next(id,round),advanced);
      await assert.rejects(submit(id,kind,round,0,originals[0]),/round_mismatch/);
      assert.deepEqual(await result(id,kind,1,capacity-1),previous);
    }
    await assert.rejects(next(id,1),/round_mismatch/);
    await assert.rejects(result(id,kind,4),/round_mismatch/);
  });
}

test('authenticated host with guest can continue sealed roster until ten rounds, then history remains available',async()=>{
  const {room,inviteCode}=await call('host','create_room',['Host','painting',4]);
  await call('host','paint_enable',[room.id,null]);
  await call(null,'guest_join',[null,inviteCode,credentials[1],names[1]]);
  await call('host','start_online',[room.id,null]);
  await assert.rejects(call(null,'guest_join',[null,inviteCode,credentials[2],names[2]]),/room_started/);
  const start=async round=>call('host','next_round',[room.id,null,round]);
  for(let round=1;round<=10;round++){
    await call('host','paint_submit',[room.id,null,round,image(round,0)]);
    await submit(room.id,'paint',round,1,image(round,1));
    if(round<10)assert.equal((await start(round)).round,round+1);
  }
  await assert.rejects(start(10),/round_limit/);
  const view=await call('host','get_room',[room.id]);
  assert.equal(view.capacity,2);
  assert.equal(view.round,10);
  assert.deepEqual(view.previousRounds,[1,2,3,4,5,6,7,8,9]);
  assert.equal((await result(room.id,'paint',1,1))[0].png,image(1,0));
  assert.equal((await result(room.id,'paint',10,1))[0].png,image(10,0));
});

test('client forwards explicit round and rejects incomplete history and reversed contributions',async()=>{
  const id=randomUUID();
  const a={slot:'A',name:'A',ready:false,hasDraft:false};
  const b={slot:'B',name:'B',ready:false,hasDraft:false};
  const room={id,mode:'painting',capacity:2,phase:'creating',round:2,revision:5,isHost:true,me:'A',players:[a,b],previousRounds:[1],paintOnline:true};
  const arts=[{slot:'A',name:'A',png:image(1,0)},{slot:'B',name:'B',png:image(1,1)}];
  const calls=[];
  const client=createLobbyClient(async(name,args)=>{calls.push({name,args});return{data:name.endsWith('_result')?arts:room,error:null}});
  assert.deepEqual(await client.nextRound(id,1,credentials[0]),room);
  assert.deepEqual(await client.submitPainting(id,arts[0].png,credentials[0],2),room);
  assert.deepEqual(await client.paintingResult(id,credentials[0],1),arts);
  assert.deepEqual(calls.map(c=>[c.name,c.args.p_round]),[['shadowverse_next_round',1],['shadowverse_paint_submit',2],['shadowverse_paint_result',1]]);
  const incomplete=createLobbyClient(async()=>({data:{...room,previousRounds:[]},error:null}));
  await assert.rejects(incomplete.get(id),{code:'invalid_response'});
  const reversed=createLobbyClient(async()=>({data:arts.slice().reverse(),error:null}));
  await assert.rejects(reversed.paintingResult(id,credentials[0],1),{code:'invalid_response'});
});
