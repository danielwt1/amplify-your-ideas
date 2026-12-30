import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicationClient} from '../src/gallery/publication-client.ts';
import {frameProgress,recordingType,videoDuration,videoFps,acceptableVideoCadence,recordArtworkVideo} from '../src/gallery/artwork-video.ts';
const id='11111111-1111-1111-1111-111111111111';
const art={id,title:'Obra',mode:'painting',thumbnail:'x',publishedAt:'2026-12-22T00:00:00Z',authors:[{slot:'A',name:'A'},{slot:'B',name:'B'}],story:'Recuerdo'};
const status={week:'2026-12-21',votes:2,voted:true,canVote:true,signedIn:true};
test('client sends story, vote intent and weekly selection and validates projections',async()=>{
  const calls=[];
  const api=publicationClient(async(name,args)=>{calls.push({name,args});return {error:null,data:name.endsWith('propose_presentation')?{...art,presentation:args.p_presentation,round:1,digest:'a'.repeat(64),state:'pending',approved:0,required:2,myApproval:false}:name.endsWith('exhibition')?{week:status.week,items:[{...art,votes:2}]}:status};});
  assert.equal((await api.propose({roomId:id},1,'Obra',{artifact:'abc',thumbnail:'x'},'Recuerdo','dramatic')).story,'Recuerdo');
  assert.equal(calls[0].args.p_story,'Recuerdo');assert.equal(calls[0].args.p_presentation,'dramatic');
  assert.deepEqual(await api.vote(id,false),status);assert.equal(calls[1].args.p_vote,false);
  assert.equal((await api.exhibition(true)).items[0].votes,2);assert.equal(calls[2].args.p_previous,true);
  for(const bad of [{...status,votes:-1},{...status,week:'mal'},{...status,signedIn:'yes'}]){
    const malformed=publicationClient(async()=>({error:null,data:bad}));
    await assert.rejects(malformed.voteStatus(id),/inválida/);
  }
  const malformed=publicationClient(async()=>({error:null,data:{...art,story:'x'.repeat(501)}}));
  await assert.rejects(malformed.get(id),/inválida/);
});
test('video format selected by actual capability, bounded duration and abort before browser APIs',async()=>{
  assert.equal(recordingType(type=>type==='video/mp4'),'video/mp4');
  assert.equal(recordingType(()=>false),undefined);
  assert.equal(frameProgress(-1),0);assert.equal(frameProgress(videoDuration/2),.5);assert.equal(frameProgress(videoDuration+500),1);
  const controller=new AbortController();controller.abort();
  await assert.rejects(recordArtworkVideo(art,controller.signal,()=>{}),{name:'AbortError'});
});

test('rejects throttled video capture instead of declaring a ten-frame clip successful',()=>{
  const regular=Array.from({length:videoFps*6+1},(_,i)=>i*1000/videoFps);
  assert.ok(acceptableVideoCadence(regular));
  assert.ok(!acceptableVideoCadence([0,63,112,161,212,1228,2245,3261,4278,5294,6000]));
  assert.ok(!acceptableVideoCadence(regular.filter(t=>t<2000||t>2400)));
  assert.ok(!acceptableVideoCadence(regular.slice(0,-1)));
  assert.ok(!acceptableVideoCadence([0,...regular]));
  assert.ok(!acceptableVideoCadence([]));
});

test('publication diagnostics identify timeout and missing migration and retain non-sensitive RPC code',async()=>{
  for(const [error,pattern] of [[{message:'canceling statement due to statement timeout',code:'57014'},/tardó demasiado/],[{message:'Could not find the function in the schema cache',code:'PGRST202'},/versión del servidor/],[{message:'unknown',code:'XX000'},/XX000/]]){
    const api=publicationClient(async()=>({data:null,error}));
    await assert.rejects(api.publishSculpture({roomId:id},1,'Obra',{artifact:'mesh',thumbnail:'png'}),pattern);
  }
});

test('legacy museum: missing RPC falls back to exact proposal and host consent; other authors remain pending',async()=>{
  const calls=[],proposal={...art,mode:'sculpture',round:1,digest:'a'.repeat(64),state:'pending',approved:0,required:2,myApproval:false};
  const api=publicationClient(async(name,args)=>{
    calls.push({name,args});
    if(name.endsWith('publish_sculpture')||name.endsWith('complete'))return {data:null,error:{code:'PGRST202',message:'Could not find the function'}};
    return {error:null,data:name.endsWith('consent')?{...proposal,approved:1,myApproval:true}:proposal};
  });
  const identity={roomId:id,secret:'secret'};
  const p=await api.publishSculpture(identity,1,'Obra',{artifact:'mesh',thumbnail:'png'},'Recuerdo','gallery');
  assert.equal(p.state,'pending');assert.equal(p.approved,1);
  assert.deepEqual(calls.map(c=>c.name),['publish_sculpture','propose_presentation','consent'].map(n=>'shadowverse_publication_'+n));
  assert.deepEqual(calls[0].args,calls[1].args);
  assert.equal(calls[2].args.p_digest,p.digest);
  await api.complete(identity,p);assert.equal(calls.at(-1).name,'shadowverse_publication_consent');
  let attempts=0;
  const denied=publicationClient(async()=>{attempts++;return {data:null,error:{code:'42501',message:'publication_inaccessible'}};});
  await assert.rejects(denied.publishSculpture(identity,1,'Obra',{artifact:'mesh',thumbnail:'png'}),/acceso/);assert.equal(attempts,1);
});
