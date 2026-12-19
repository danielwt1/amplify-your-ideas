import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,joinRoom,leaveLobby,startRound,saveDraft,confirmDraft,publishResult,roomView,RoomError} from '../src/rooms/room.ts';
const art=(key)=>({key,digest:'a'.repeat(64)});
const error=(code)=>e=>e instanceof RoomError && e.code===code;
function filled(capacity,mode='painting') {
  let room=createRoom('room','p1','Ana',mode,capacity);
  for(let i=2;i<=capacity;i++) room=joinRoom(room,'p'+i,'Artist '+i);
  return room;
}
test('validates room, capacity and invite slots; stable rejoin and released slot',()=>{
  assert.throws(()=>createRoom('room','p1','Ana','painting',5),error('invalid'));
  let room=filled(3);
  assert.deepEqual(room.players.map(p=>p.slot),['A','B','C']);
  assert.equal(joinRoom(room,'p2','Other name'),room);
  assert.throws(()=>joinRoom(room,'p4','Four'),error('full'));
  room=leaveLobby(room,'p2');
  room=joinRoom(room,'p4','Four');
  assert.equal(room.players.at(-1).slot,'B');
  assert.throws(()=>leaveLobby(room,'p1'),error('forbidden'));
});
test('only host can start and exact capacity is required',()=>{
  const room=createRoom('room','p1','Ana','sculpture',2);
  assert.throws(()=>startRound(room,'p1'),error('not_ready'));
  const full=joinRoom(room,'p2','Bee');
  assert.throws(()=>startRound(full,'p2'),error('forbidden'));
  assert.equal(startRound(full,'p1').phase,'creating');
});
test('room views enforce membership and hide private draft refs throughout creation',()=>{
  let room=startRound(filled(2),'p1');
  room=saveDraft(room,'p1',1,0,'req1',art('a/private'));
  assert.equal(roomView(room,'p1').ownDraft.artifact.key,'a/private');
  assert.equal(roomView(room,'p2').ownDraft,undefined);
  assert.ok(!JSON.stringify(roomView(room,'p2')).includes('a/private'));
  assert.throws(()=>roomView(room,'intruder'),error('forbidden'));
  assert.throws(()=>saveDraft(room,'intruder',1,0,'bad',art('x')),error('forbidden'));
});
test('optimistic draft version, replay, stale requests and reconnection',()=>{
  let room=startRound(filled(2),'p1');
  const before=room;
  room=saveDraft(room,'p1',1,0,'request',art('a1'));
  assert.equal(before.players[0].draft,undefined);
  assert.equal(room.revision,before.revision+1);
  assert.equal(saveDraft(room,'p1',1,0,'request',art('a1')),room);
  assert.throws(()=>saveDraft(room,'p1',1,0,'request',art('different')),error('conflict'));
  assert.throws(()=>saveDraft(room,'p1',1,0,'another',art('a2')),error('conflict'));
  room=saveDraft(room,'p1',1,1,'later',art('a2'));
  assert.equal(joinRoom(room,'p1','Anna'),room);
  assert.equal(roomView(room,'p1').ownDraft.version,2);
  assert.throws(()=>confirmDraft(room,'p1',1,1),error('conflict'));
  assert.throws(()=>joinRoom(room,'new','New'),error('phase'));
});
for(const capacity of [2,3,4]) for(const mode of ['painting','sculpture']) {
  test(`${mode}: ${capacity} participants freeze exact versions and reveal identical result`,()=>{
    let room=startRound(filled(capacity,mode),'p1');
    for(let i=capacity;i>=1;i--) {
      room=saveDraft(room,'p'+i,1,0,'req'+i,art('draft/'+i));
      room=confirmDraft(room,'p'+i,1,1);
      if(i>1) {
        assert.equal(room.phase,'creating');
        assert.throws(()=>publishResult(room,1,art('wrong')),error('phase'));
      }
    }
    assert.equal(room.phase,'composing');
    assert.equal(room.sealed.length,capacity);
    assert.deepEqual(room.sealed.map(p=>p.slot),['A','B','C','D'].slice(0,capacity));
    assert.equal(roomView(room,'p1').revealed,undefined);
    assert.equal(confirmDraft(room,'p1',1,1),room);
    assert.throws(()=>saveDraft(room,'p1',1,1,'changed',art('new')),error('phase'));
    room=publishResult(room,1,art('result/1'));
    assert.equal(room.phase,'revealed');
    for(let i=1;i<=capacity;i++) assert.deepEqual(roomView(room,'p'+i).revealed,roomView(room,'p1').revealed);
    assert.equal(publishResult(room,1,art('result/1')),room);
    assert.throws(()=>publishResult(room,1,art('result/different')),error('conflict'));
    const next=startRound(room,'p1');
    assert.equal(next.round,2);
    assert.ok(next.players.every(p=>!p.ready&&!p.draft));
    assert.equal(next.completed[0].result.key,'result/1');
    assert.throws(()=>saveDraft(next,'p1',1,0,'old',art('x')),error('conflict'));
    assert.throws(()=>publishResult(next,1,art('old')),error('conflict'));
  });
}
test('malformed inputs and mutation of input/output objects cannot change aggregate',()=>{
  let room=startRound(filled(2),'p1');
  assert.throws(()=>saveDraft(room,'p1',1,0,'bad',{key:'../private',digest:'bad'}),error('invalid'));
  assert.throws(()=>saveDraft(room,'p1',1,-1,'bad',art('x')),error('invalid'));
  const input=art('one');
  room=saveDraft(room,'p1',1,0,'req',input);
  input.key='changed';
  const view=roomView(room,'p1');view.ownDraft.artifact.key='changed';
  assert.equal(room.players[0].draft.artifact.key,'one');
});

test('conditional writes preserve concurrent drafts and only one last-ready seal',async()=>{
  const {mutateRoom}=await import('../src/rooms/repository.ts');
  let state=startRound(filled(4),'p1');
  let conflicts=0;
  const repo={
    async read(){return structuredClone(state)},
    async compareAndSwap(id,version,next){
      if(state.id!==id||state.revision!==version){conflicts++;return false;}
      state=structuredClone(next);return true;
    }
  };
  await Promise.all([1,2,3,4].map(i=>mutateRoom(repo,'room',r=>saveDraft(r,'p'+i,1,0,'req'+i,art('draft/'+i)))));
  assert.equal(state.players.filter(p=>p.draft).length,4);
  assert.ok(conflicts>0);
  await Promise.all([1,2,3,4].map(i=>mutateRoom(repo,'room',r=>confirmDraft(r,'p'+i,1,1))));
  assert.equal(state.phase,'composing');
  assert.equal(state.sealed.length,4);
  const revision=state.revision;
  await Promise.all([1,2].map(()=>mutateRoom(repo,'room',r=>publishResult(r,1,art('result/1')))));
  assert.equal(state.revision,revision+1);
  assert.equal(state.completed.length,1);
  assert.equal(state.phase,'revealed');
});

test('simultaneous admissions cannot oversubscribe a room',async()=>{
  const {mutateRoom}=await import('../src/rooms/repository.ts');
  let state=createRoom('room','p1','Ana','painting',2);
  const repo={async read(){return structuredClone(state)},async compareAndSwap(id,rev,next){
    if(state.revision!==rev)return false;state=structuredClone(next);return true;
  }};
  const outcomes=await Promise.allSettled(['p2','p3','p4'].map(id=>mutateRoom(repo,'room',r=>joinRoom(r,id,id))));
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  assert.equal(state.players.length,2);
  assert.ok(outcomes.filter(o=>o.status==='rejected').every(o=>o.reason.code==='full'));
});
