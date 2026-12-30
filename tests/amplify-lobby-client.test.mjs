import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLobbyClient,LobbyError} from '../src/rooms/amplify-lobby.ts';
import {parseInvitation} from '../src/match-config.ts';

const id='3c6e9d95-ab20-4c72-a380-36f0ecc347c1';
const token='AB'.repeat(16);
const room={id,mode:'painting',capacity:2,phase:'lobby',revision:0,round:0,me:'A',
  isHost:true,players:[{slot:'A',name:'Artista',ready:false,hasDraft:false}],previousRounds:[]};
test('SDK transport uses RPC parameters only, does not send client actor IDs',async()=>{
  const calls=[];
  const client=createLobbyClient(async(name,args)=>{
    calls.push({name,args});
    return {data:name.endsWith('create_room')?{room,inviteCode:token}:name.endsWith('rotate_invite')?token:room,error:null};
  });
  assert.deepEqual(await client.create('Artista','painting',2),{room,inviteCode:token});
  assert.deepEqual(await client.join(token.toLowerCase(),'Amigo'),room);
  await client.get(id); await client.rotate(id);await client.leave(id);await client.start(id);
  assert.deepEqual(calls.map(x=>x.name),['create_room','join_room','get_room','rotate_invite','leave_lobby','start_round'].map(x=>'shadowverse_'+x));
  assert.deepEqual(calls[0].args,{p_name:'Artista',p_mode:'painting',p_capacity:2});
  assert.deepEqual(calls[1].args,{p_code:token,p_name:'Amigo'});
  assert.ok(calls.slice(2).every(c=>JSON.stringify(c.args)===JSON.stringify({p_room:id})));
});
test('secure token can be linked; invalid/legacy tokens never call real lobby',async()=>{
  const origin='https://shadowverse.example';
  assert.equal(parseInvitation(origin+'/#unirse?codigo='+token.toLowerCase(),origin),token);
  let number=0;
  const client=createLobbyClient(async()=>{number++;return {data:room,error:null};});
  await assert.rejects(client.join('ABC123','Artist'),{code:'invalid_invite'});
  assert.equal(number,0);
});
test('server errors and malformed projections never become valid rooms',async()=>{
  const denied=createLobbyClient(async()=>({data:null,error:{message:'room_inaccessible',code:'42501'}}));
  await assert.rejects(denied.get(id),e=>e instanceof LobbyError&&e.code==='42501');
  const broken=createLobbyClient(async()=>({data:{...room,players:[]},error:null}));
  await assert.rejects(broken.get(id),{code:'invalid_response'});
  const extra=createLobbyClient(async()=>({data:{...room,hostId:'secret'},error:null}));
  assert.deepEqual(await extra.get(id),room);
});

test('legacy sculpt submission preserves the sealed project without claiming public consent',async()=>{
  const calls=[];
  const client=createLobbyClient(async(name,args)=>{
    calls.push({name,args});
    return name.endsWith('sculpt_submit_public')?{data:null,error:{code:'PGRST202',message:'Could not find the function'}}:{data:room,error:null};
  });
  await client.submitSculpture(id,1,'project','secret',true);
  assert.deepEqual(calls.map(c=>c.name),['shadowverse_sculpt_submit_public','shadowverse_sculpt_submit']);
  assert.deepEqual(calls[1].args,{p_room:id,p_secret:'secret',p_round:1,p_project:'project'});
});
