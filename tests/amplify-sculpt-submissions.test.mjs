import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { encodePieces, makeClayBase } from '../src/sculpture.ts';
import { createLobbyClient, sculptureSubmissionLimit } from '../src/rooms/amplify-lobby.ts';
import { encodeSurfaceField } from '../src/surface-reference.ts';

let db;
const creds = ['a','b','c','d'].map(c=>c.repeat(64));
const actorNames = ['host','second','third','fourth'];
before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth."user"(id text primary key);
    insert into auth."user" values ('host'),('second'),('third'),('fourth'),('stranger');
    create function auth.uid() returns text language sql stable
      as $$ select nullif(current_setting('test.actor',true),'') $$;
  `);
  const migrations = new URL('../migrations/',import.meta.url);
  for(const name of (await readdir(migrations)).filter(name=>name.endsWith('.sql')).sort())
    await db.exec(await readFile(new URL(name,migrations),'utf8'));
});
after(async () => await db?.close());

async function call(actor,name,args=[],role=actor?'authenticated':'anon') {
  return db.transaction(async tx=>{
    await tx.query("select set_config('test.actor',$1,true)",[actor??'']);
    await tx.exec('set local role '+role);
    const {rows}=await tx.query('select public.shadowverse_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args);
    return rows[0].result;
  });
}
const create = async (capacity,mode='sculpture')=>{
  const id=randomUUID();
  const {room,inviteCode}=await call(null,'guest_create',[id,creds[0],'Anfitrión',mode,capacity,'private']);
  return {room,inviteCode,id};
};
const submit=(id,index,project,round=1)=>call(null,'sculpt_submit',[id,creds[index],round,project]);
const result=(id,index,round=1)=>call(null,'sculpt_result',[id,creds[index],round]);
const join=(code,index)=>call(null,'guest_join',[null,code,creds[index],actorNames[index]]);
const sample=(shape='sphere')=>encodePieces([makeClayBase(shape,0)]);
const projectOf = piece => JSON.stringify({version:1,pieces:[piece]});
const jsonPiece = shape=>JSON.parse(sample(shape)).pieces[0];
const png='iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAYAAAD0eNT6AAAAAElFTkSuQmCC'; // 512x512 header plus IEND

test('2/3/4 guest rooms seal exact projects and reveal only to members once everyone submits', async()=>{
  for(const capacity of [2,3,4]){
    const {id,inviteCode}=await create(capacity);
    await call(null,'sculpt_enable',[id,creds[0]]);
    for(let i=1;i<capacity;i++) await join(inviteCode,i);
    const projects=['sphere','cube','cone','torus'].slice(0,capacity).map(sample);
    await assert.rejects(result(id,0),/sculpture_hidden/);
    await assert.rejects(result(id,0,2),/round_mismatch/);
    await assert.rejects(submit(id,0,projects[0],2),/round_mismatch/);
    for(let i=0;i<capacity;i++){
      const view=await submit(id,i,projects[i]);
      assert.equal(view.phase,i===capacity-1?'revealed':'creating');
      assert.equal(view.players.filter(p=>p.ready).length,i+1);
      assert.equal(view.players.filter(p=>p.hasDraft).length,i+1);
      assert.equal(JSON.stringify(view).includes('project'),false);
      assert.equal(JSON.stringify(view).includes('digest'),false);
      assert.deepEqual(await submit(id,i,projects[i]),view);
      await assert.rejects(submit(id,i,sample('cylinder')),/sculpture_locked/);
      if(i!==capacity-1) await assert.rejects(result(id,0),/sculpture_hidden/);
    }
    const revealed=await result(id,0);
    assert.deepEqual(revealed.map(p=>p.project),projects);
    assert.deepEqual(revealed.map(p=>p.slot),['A','B','C','D'].slice(0,capacity));
    for(let i=0;i<capacity;i++) await assert.deepEqual(await result(id,i),revealed);
    await assert.rejects(call('stranger','sculpt_result',[id,null,1]),/room_inaccessible/);
    const {rows}=await db.query("select project, encode(digest,'hex') as digest from shadowverse_private.sculpt_submissions where room_id=$1",[id]);
    assert.equal(rows.length,capacity);
    for(const row of rows) assert.equal(row.digest,createHash('sha256').update(row.project).digest('hex'));
  }
});
test('sculpture auth/guest boundaries, early start and no paint-mode crossover',async()=>{
  const {room,inviteCode}=await call('host','create_room',['Artist','sculpture',4]);
  await call('host','sculpt_enable',[room.id,null]);
  await join(inviteCode,1);
  await call('host','start_online',[room.id,null]);
  assert.equal((await call('host','get_room',[room.id])).capacity,2);
  const project=sample();
  await assert.rejects(call('stranger','sculpt_submit',[room.id,null,1,project]),/room_inaccessible/);
  await assert.rejects(call(null,'sculpt_submit',[room.id,creds[2],1,project]),/room_inaccessible/);
  await assert.rejects(call(null,'sculpt_result',[room.id,null,1]),/authentication_required/);
  await assert.rejects(call('host','paint_submit',[room.id,null,png]),/room_inaccessible/);
  await assert.rejects(call(null,'guest_join',[null,inviteCode,creds[2],'Late']),/room_started/);
  await call('host','sculpt_submit',[room.id,null,1,project]);
  await submit(room.id,1,sample('cube'));
  assert.equal((await call('host','sculpt_result',[room.id,null,1])).length,2);
  const paint=await create(2,'painting');
  await call(null,'paint_enable',[paint.id,creds[0]]);
  await join(paint.inviteCode,1);
  await assert.rejects(submit(paint.id,0,project),/room_inaccessible/);
  await assert.rejects(result(paint.id,0),/room_inaccessible/);
  for(const role of ['anon','authenticated']){
    await assert.rejects(db.transaction(async tx=>{
      await tx.exec('set local role '+role);
      await tx.query('select project from shadowverse_private.sculpt_submissions');
    }),/permission denied/);
  }
});
test('malformed, empty or oversized geometry never seals a contribution',async()=>{
  const {id,inviteCode}=await create(2);
  await call(null,'sculpt_enable',[id,creds[0]]);
  await join(inviteCode,1);
  const piece=jsonPiece('sphere');
  const malformed=['{','[]','{"version":1,"pieces":[]}',
    JSON.stringify({version:2,pieces:[piece]}),JSON.stringify({version:1,pieces:Array(25).fill(piece)}),
    JSON.stringify({version:1,pieces:[piece,piece]}),projectOf({...piece,id:''}),projectOf({...piece,shape:'other'}),
    projectOf({...piece,scale:[1,0,1]}),projectOf({...piece,position:[1,0,41]}),projectOf({...piece,rotation:['x',0,0]}),
    projectOf({...piece,grid:{...piece.grid,dimensions:[129,2,2]}}),projectOf({...piece,grid:{...piece.grid,pitch:0}}),
    projectOf({...piece,clay:'a'}),projectOf({...piece,clay:'A'.repeat(piece.clay.length-piece.clay.split('=').length+1)+'='.repeat(piece.clay.split('=').length-1)}),
    projectOf({...piece,grid:{dimensions:[1,1,1],origin:[0,0,0],pitch:.05},clay:'gA=='}), // only a padding bit
    projectOf({...piece,surfaceReference:{}}),projectOf({...piece,grid:null}),
    projectOf({...piece,id:'🌟'.repeat(41)}),projectOf({...piece,name:'🌟'.repeat(41)}),
    projectOf({...piece,group:'🌟'.repeat(41)}), projectOf({...piece,name:'\u2003\ufeff\t'}),
    JSON.stringify({version:1,pieces:[{...piece,name:'é'.repeat(1_000_001)}]})];
  for(const [i,bad] of malformed.entries()){
    await assert.rejects(submit(id,0,bad),/invalid_sculpture/, 'malformed '+i);
    assert.equal((await call(null,'guest_get',[id,creds[0]])).players[0].ready,false);
  }
  const edited={...piece};
  delete edited.baseSize;
  const invalidRle={...edited,surfaceReference:{grid:edited.grid,encoded:'AAAAAA=='}};
  await assert.rejects(submit(id,0,projectOf(invalidRle)),/invalid_sculpture/);
  // An actual valid compressed reference follows the existing grid and has
  // one negative sample. This isolates the encoded-band parser.
  const cells=edited.grid.dimensions.reduce((a,b)=>a*b,1);
  const band=new Int16Array(cells).fill(8192);band[3]=-4096;
  const project=projectOf({...edited,name:'🌟'.repeat(40),surfaceReference:{grid:edited.grid,encoded:encodeSurfaceField(band)}});
  const view=await submit(id,0,project);
  assert.equal(view.players[0].ready,true);
});
test('sculpture RPC adapter includes round and rejects out-of-order result projections',async()=>{
  const calls=[];
  const id=randomUUID(); const project=sample();
  const room={id,mode:'sculpture',capacity:2,phase:'revealed',revision:3,round:1,me:'A',
    isHost:true,players:[{slot:'A',name:'Artista',ready:true,hasDraft:true},{slot:'B',name:'Invitado',ready:true,hasDraft:true}],
    previousRounds:[],sculptOnline:true};
  const contributions=room.players.map(({slot,name})=>({slot,name,project}));
  const client=createLobbyClient(async(name,args)=>{calls.push({name,args});return {data:name.endsWith('_result')?contributions:room,error:null}});
  assert.deepEqual(await client.submitSculpture(id,1,project,creds[0]),room);
  assert.deepEqual(await client.sculptureResult(id,1),contributions);
  assert.deepEqual(calls,[{name:'shadowverse_sculpt_submit',args:{p_room:id,p_secret:creds[0],p_round:1,p_project:project}},
    {name:'shadowverse_sculpt_result',args:{p_room:id,p_secret:null,p_round:1}}]);
  await assert.rejects(client.submitSculpture(id,1,'é'.repeat(sculptureSubmissionLimit)),{code:'invalid_sculpture'});
  await assert.rejects(client.submitSculpture(id,0,project),{code:'invalid_sculpture'});
  const broken=createLobbyClient(async()=>({data:[contributions[0],contributions[0]],error:null}));
  await assert.rejects(broken.sculptureResult(id,1),{code:'invalid_response'});
});

test('shared placement for 2–4 artists is versioned, private to room, and immutable in history', async()=>{
  for(const capacity of [2,3,4]){
    const {id,inviteCode}=await create(capacity);
    await call(null,'sculpt_enable',[id,creds[0]]);
    for(let i=1;i<capacity;i++)await join(inviteCode,i);
    const get=(i,r=1)=>call(null,'placement_get',[id,creds[i],r]);
    const put=(i,v,p,r=1)=>call(null,'placement_put',[id,creds[i],r,v,p===null?null:JSON.stringify(p)]);
    const offsets=Array.from({length:capacity},(_,i)=>({slot:'ABCD'[i],offset:[i*1.1,0,0]}));
    await assert.rejects(get(0),/sculpture_hidden/);
    await assert.rejects(put(0,0,offsets),/round_mismatch/);
    const projects=Array.from({length:capacity},()=>sample('sphere'));
    for(let i=0;i<capacity;i++)await submit(id,i,projects[i]);
    const rev=(await call(null,'guest_get',[id,creds[0]])).revision;
    assert.deepEqual(await get(1),{version:0,positions:null});
    await assert.rejects(put(1,0,offsets),/host_required/);
    await assert.rejects(call('stranger','placement_get',[id,null,1]),/room_inaccessible/);
    await assert.rejects(put(0,0,offsets.slice(1)),/invalid_placement/);
    await assert.rejects(put(0,0,[...offsets].reverse()),/invalid_placement/);
    await assert.rejects(put(0,0,offsets.map((p,i)=>i? p:{...p,offset:[41,0,0]})),/invalid_placement/);
    const saved={version:1,positions:offsets};
    assert.deepEqual(await put(0,0,offsets),saved);
    assert.deepEqual(await put(0,0,offsets),saved); // retry after lost ACK
    assert.equal((await call(null,'guest_get',[id,creds[1]])).revision,rev+1);
    for(let i=0;i<capacity;i++)assert.deepEqual(await get(i),saved);
    const changed=offsets.map(p=>({...p,offset:[p.offset[0],.1,0]}));
    await assert.rejects(put(0,0,changed),/placement_conflict/);
    assert.deepEqual(await put(0,1,null),{version:2,positions:null});
    const last={version:3,positions:changed};
    assert.deepEqual(await put(0,2,changed),last);
    assert.deepEqual((await result(id,1)).map(p=>p.project),projects);
    await call(null,'next_round',[id,creds[0],1]);
    await assert.rejects(put(0,3,offsets),/round_mismatch/);
    assert.deepEqual(await get(1,1),last);
    await assert.rejects(get(0,2),/sculpture_hidden/);
  }
});

test('shared placement client validates bounded coordinates and sorted slots',async()=>{
  const id=randomUUID(), positions=[{slot:'A',offset:[0,0,0]},{slot:'B',offset:[1,0,0]}];
  let calls=[];
  const client=createLobbyClient(async(name,args)=>{calls.push({name,args});return {data:{version:1,positions},error:null}});
  assert.deepEqual(await client.placementGet(id,1,creds[0]),{version:1,positions});
  assert.deepEqual(await client.placementPut(id,1,0,positions,creds[0]),{version:1,positions});
  assert.deepEqual(calls[1].args,{p_room:id,p_secret:creds[0],p_round:1,p_expected:0,p_positions:positions});
  await assert.rejects(client.placementPut(id,1,0,[...positions].reverse()),/Respuesta/);
  await assert.rejects(client.placementPut(id,1,0,[positions[0],{slot:'B',offset:[Infinity,0,0]}]),/Respuesta/);
  const broken=createLobbyClient(async()=>({data:{version:0,positions},error:null}));
  await assert.rejects(broken.placementGet(id,1),/Respuesta/);
});
