import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {PGlite} from '@electric-sql/pglite';
import {encodePieces,makeClayBase} from '../src/sculpture.ts';
let db;
const secrets=['a','b','c'].map(c=>c.repeat(64));
before(async()=>{
  db=new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth."user"(id text primary key); insert into auth."user" values ('host'),('guest'),('stranger'); create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.actor',true),'') $$;`);
  const directory=new URL('../migrations/',import.meta.url);
  for(const name of (await readdir(directory)).filter(n=>n.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(name,directory),'utf8'));
});
after(async()=>await db?.close());
async function call(name,args=[],actor){return db.transaction(async tx=>{
  await tx.query("select set_config('test.actor',$1,true)",[actor??'']);
  await tx.exec('set local role '+(actor?'authenticated':'anon'));
  return (await tx.query('select public.shadowverse_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result;
});}
function crc32(bytes){let r=0xffffffff;for(const b of bytes){r^=b;for(let i=0;i<8;i++)r=(r>>>1)^((r&1)?0xedb88320:0);}return (r^0xffffffff)>>>0;}
function chunk(kind,value){const type=Buffer.from(kind),header=Buffer.alloc(4),crc=Buffer.alloc(4);header.writeUInt32BE(value.length);crc.writeUInt32BE(crc32(Buffer.concat([type,value])));return Buffer.concat([header,type,value,crc]);}
function png(side){const header=Buffer.alloc(13);header.writeUInt32BE(side);header.writeUInt32BE(side,4);header[8]=8;header[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc(side*(side*4+1)))),chunk('IEND',Buffer.alloc(0))]).toString('base64');}
const painting=png(512), thumbnail=png(128);
function mesh(){const positions=[0,0,0,1,0,0,0,1,0,0,0,1],indices=[0,2,1,0,1,3,1,2,3,2,0,3];const body=Buffer.alloc(12+4*(positions.length+indices.length));body.write('SV1M');body.writeUInt32LE(4,4);body.writeUInt32LE(4,8);positions.forEach((n,i)=>body.writeFloatLE(n,12+4*i));indices.forEach((n,i)=>body.writeUInt32LE(n,12+4*(positions.length+i)));return body.toString('base64');}
async function room(mode='painting',capacity=2,host=secrets[0]){
  const id=randomUUID(); const {inviteCode}=await call('guest_create',[id,host,'Anfitrión',mode,capacity,'private']);
  const kind=mode==='painting'?'paint':'sculpt';
  await call(kind+'_enable',[id,host]);
  for(let i=1;i<capacity;i++)await call('guest_join',[null,inviteCode,secrets[i],'Artista '+i]);
  return {id,mode,capacity,host};
}
async function seal({id,mode,capacity,host=secrets[0]}){
  for(let i=0;i<capacity;i++)await call(mode==='painting'?'paint_submit':'sculpt_submit',[id,i===0?host:secrets[i],1,mode==='painting'?painting:encodePieces([makeClayBase('sphere',0)])]);
}
const propose=({id,mode},secret=secrets[0],title='Obra',artifact=mode==='painting'?painting:mesh(),pic=thumbnail)=>call('publication_propose',[id,secret,1,title,artifact,pic]);
const approve=(id,secret,p,digest=p.digest)=>call('publication_consent',[id,secret,p.id,digest]);

test('host proposes immutable final PNG; all authors approve exact content before anonymous public access, then can withdraw',async()=>{
  const r=await room('painting',3);const {id}=r;
  await assert.rejects(propose(r),/publication_not_revealed/);
  await seal(r);
  await assert.rejects(propose(r,secrets[1]),/publication_inaccessible/);
  await assert.rejects(propose(r,undefined,'',painting),/invalid_publication_title/);
  const p=await propose(r);assert.equal(p.state,'pending');assert.equal(p.required,3);assert.equal(p.approved,0);assert.equal(p.artifact,painting);
  assert.deepEqual(await propose(r),p);await assert.rejects(propose(r,undefined,'Otra obra'),/publication_locked/);
  await assert.rejects(call('publication_status',[id,null,1],'stranger'),/publication_inaccessible/);
  await assert.rejects(approve(id,secrets[1],p,'0'.repeat(64)),/publication_locked/);
  assert.equal(await call('publication_get',[p.id]),null);
  assert.deepEqual(await call('publication_list',[null,12]),{items:[],next:null});
  assert.equal((await approve(id,secrets[0],p)).approved,1);
  assert.equal((await approve(id,secrets[0],p)).approved,1);
  assert.equal((await approve(id,secrets[1],p)).state,'pending');
  assert.equal((await approve(id,secrets[2],p)).state,'published');
  const publicArt=await call('publication_get',[p.id]);assert.equal(publicArt.artifact,painting);assert.deepEqual(Object.keys(publicArt).sort(),['artifact','authors','id','mode','publishedAt','thumbnail','title']);
  assert.deepEqual(publicArt.authors.map(a=>a.name),['Anfitrión','Artista 1','Artista 2']);
  const page=await call('publication_list',[null,12]);assert.equal(page.items[0].id,p.id);assert.equal('artifact' in page.items[0],false);
  assert.equal((await call('publication_withdraw',[id,secrets[1],p.id])).state,'withdrawn');
  assert.equal((await call('publication_withdraw',[id,secrets[1],p.id])).state,'withdrawn');
  assert.equal(await call('publication_get',[p.id]),null);assert.deepEqual(await call('publication_list',[null,12]),{items:[],next:null});
  await assert.rejects(approve(id,secrets[0],p),/publication_locked/);
});
test('anonymous pagination and sculpture sanitization; no direct tables or unauthorized publication mutation',async()=>{
  const a=await room('sculpture');await seal(a);
  const corrupt=Buffer.from(mesh(),'base64');corrupt.writeFloatLE(Infinity,12);
  await assert.rejects(propose(a,undefined,'Invalid',corrupt.toString('base64')),/invalid_publication_artifact/);
  corrupt.writeFloatLE(0,12);corrupt.writeUInt32LE(99,60);
  await assert.rejects(propose(a,undefined,'Invalid',corrupt.toString('base64')),/invalid_publication_artifact/);
  await assert.rejects(propose(a,undefined,'Invalid',JSON.stringify({private:'editable clay'})),/invalid_publication_artifact/);
  const p=await propose(a);await approve(a.id,secrets[0],p);await approve(a.id,secrets[1],p);
  await assert.rejects(call('publication_withdraw',[a.id,secrets[2],p.id]),/publication_inaccessible/);
  const b=await room('painting');await seal(b);const q=await propose(b);await approve(b.id,secrets[0],q);await approve(b.id,secrets[1],q);
  const page=await call('publication_list',[null,1]);assert.equal(page.items[0].id,q.id);assert.equal(page.next,q.id);
  await call('publication_withdraw',[b.id,secrets[1],q.id]);
  const next=await call('publication_list',[page.next,1]);assert.equal(next.items[0].id,p.id);assert.equal(next.next,null);
  assert.equal((await call('publication_get',[p.id])).artifact,mesh());
  await assert.rejects(call('publication_list',[null,13]),/invalid_publication_page/);
  for(const role of ['anon','authenticated'])await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query('select * from shadowverse_private.publications');}),/permission denied/);
});

test('story binds consent to exact immutable text; old RPC cannot bypass new digest',async()=>{
  const r=await room();await seal(r);
  const send=(story,secret=secrets[0])=>call('publication_propose_story',[r.id,secret,1,'Recuerdo',painting,thumbnail,story]);
  await assert.rejects(send('x'.repeat(501)),/invalid_publication_story/);
  await assert.rejects(send('Texto\ncontrol'),/invalid_publication_story/);
  await assert.rejects(send('No autorizado',secrets[1]),/publication_inaccessible/);
  const p=await send(' Una dedicatoria conjunta ');
  assert.equal(p.story,'Una dedicatoria conjunta');
  assert.deepEqual(await send('Una dedicatoria conjunta'),p);
  await assert.rejects(send('Texto modificado'),/publication_locked/);
  await assert.rejects(propose(r,undefined,'Recuerdo'),/publication_locked/);
  assert.equal(await call('publication_get',[p.id]),null);
  assert.equal((await call('publication_status',[r.id,secrets[1],1])).story,p.story);
  await approve(r.id,secrets[0],p);
  assert.equal((await approve(r.id,secrets[1],p)).state,'published');
  assert.equal((await call('publication_get',[p.id])).story,p.story);
  await call('publication_withdraw',[r.id,secrets[1],p.id]);
  assert.equal(await call('publication_get',[p.id]),null);
});

test('weekly exhibitions count idempotent authenticated votes, forbid own votes and exclude withdrawn work',async()=>{
  const {room:r,inviteCode}=await call('create_room',['Host','painting',2],'host');
  await call('paint_enable',[r.id,null],'host');
  await call('guest_join',[null,inviteCode,secrets[1],'Otro artista']);
  await call('paint_submit',[r.id,null,1,painting],'host');
  await call('paint_submit',[r.id,secrets[1],1,painting]);
  const p=await call('publication_propose_story',[r.id,null,1,'Exposición',painting,thumbnail,''],'host');
  assert.equal(await call('publication_vote_status',[p.id]),null);
  await assert.rejects(call('publication_vote',[p.id,true],'stranger'),/publication_inaccessible/);
  await call('publication_consent',[r.id,null,p.id,p.digest],'host');
  await approve(r.id,secrets[1],p);
  const anon=await call('publication_vote_status',[p.id]);
  assert.deepEqual(anon,{week:anon.week,votes:0,voted:false,canVote:false,signedIn:false});
  await assert.rejects(call('publication_vote',[p.id,true]),/permission denied/);
  await assert.rejects(call('publication_vote',[p.id,true],'host'),/vote_own_artwork/);
  assert.equal((await call('publication_vote_status',[p.id],'host')).canVote,false);
  const repeated=await Promise.all(Array.from({length:3},()=>call('publication_vote',[p.id,true],'stranger')));
  assert.ok(repeated.every(x=>x.votes===1&&x.voted&&x.canVote));
  assert.equal((await call('publication_vote',[p.id,true],'guest')).votes,2);
  assert.equal((await call('publication_vote_status',[p.id])).voted,false);
  const list=await call('publication_exhibition',[false]);assert.equal(list.items[0].id,p.id);assert.equal(list.items[0].votes,2);assert.equal('artifact' in list.items[0],false);
  assert.equal((await call('publication_exhibition',[true])).items.length,0);
  // An older week's vote remains immutable; current unvote does not remove it.
  await db.query("insert into shadowverse_private.publication_votes values($1,'stranger',(select shadowverse_private.exhibition_week())-7)",[p.id]);
  assert.equal((await call('publication_exhibition',[true])).items[0].votes,1);
  assert.equal((await call('publication_vote',[p.id,false],'stranger')).votes,1);
  assert.equal((await call('publication_vote',[p.id,false],'stranger')).votes,1);
  assert.equal((await call('publication_exhibition',[true])).items[0].votes,1);
  for(const role of ['anon','authenticated'])await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query('select * from shadowverse_private.publication_votes');}),/permission denied/);
  await call('publication_withdraw',[r.id,secrets[1],p.id]);
  assert.equal(await call('publication_vote_status',[p.id]),null);
  assert.equal((await call('publication_exhibition',[false])).items.some(a=>a.id===p.id),false);
  assert.equal((await call('publication_exhibition',[true])).items.some(a=>a.id===p.id),false);
  await assert.rejects(call('publication_vote',[p.id,true],'stranger'),/publication_inaccessible/);
});

test('presentation is sealed in the consent digest, legacy callers cannot alter it',async()=>{
  const r=await room();await seal(r);
  const send=(preset)=>call('publication_propose_presentation',[r.id,secrets[0],1,'Presentación',painting,thumbnail,'Historia',preset]);
  await assert.rejects(send('arbitrary'),/invalid_publication_presentation/);
  const p=await send('dramatic');assert.equal(p.presentation,'dramatic');assert.deepEqual(await send('dramatic'),p);
  await assert.rejects(send('gallery'),/publication_locked/);
  await assert.rejects(call('publication_propose_story',[r.id,secrets[0],1,'Presentación',painting,thumbnail,'Historia']),/publication_locked/);
  assert.equal((await call('publication_status',[r.id,secrets[1],1])).presentation,'dramatic');
  await approve(r.id,secrets[0],p);assert.equal(await call('publication_get',[p.id]),null);
  await approve(r.id,secrets[1],p);const a=await call('publication_get',[p.id]);assert.equal(a.presentation,'dramatic');assert.equal(a.artifact,painting);
  await call('publication_withdraw',[r.id,secrets[0],p.id]);assert.equal(await call('publication_get',[p.id]),null);
});

test('museum default page size traverses more than twelve works without duplicates, even after cursor withdrawal',async()=>{
  const created=[];
  try{
    for(let i=0;i<13;i++){
      const r=await room(i%2?'sculpture':'painting',2,randomBytes(32).toString('hex'));await seal(r);
      const p=await propose(r,r.host,'Pagination QA '+i);
      created.push({r,p});
      await approve(r.id,r.host,p);await approve(r.id,secrets[1],p);
    }
    const first=await call('publication_list',[null,12]);
    assert.equal(first.items.length,12);
    assert.equal(first.next,first.items.at(-1).id);
    const cursor=created.find(({p})=>p.id===first.next);
    assert.ok(cursor);
    await call('publication_withdraw',[cursor.r.id,secrets[1],cursor.p.id]);
    const second=await call('publication_list',[first.next,12]);
    assert.equal(second.next,null);
    const seen=[...first.items,...second.items].map(a=>a.id);
    assert.equal(new Set(seen).size,seen.length);
    assert.ok(created.every(({p})=>seen.includes(p.id)));
    assert.ok(second.items.every(a=>!('artifact' in a)));
    assert.equal(await call('publication_get',[cursor.p.id]),null);
  }finally{
    for(const {r,p} of created)await call('publication_withdraw',[r.id,secrets[1],p.id]);
  }
});

test('artist collection spans account rooms, never includes pending or withdrawn works or another artist',async()=>{
  const works=[];
  for(let i=0;i<2;i++){
    const {room:r,inviteCode}=await call('create_room',['Host','painting',2],'host');
    await call('paint_enable',[r.id,null],'host');
    await call('guest_join',[null,inviteCode,secrets[1],'Otro artista']);
    await call('paint_submit',[r.id,null,1,painting],'host');
    await call('paint_submit',[r.id,secrets[1],1,painting]);
    const p=await call('publication_propose',[r.id,null,1,'Colección '+i,painting,thumbnail],'host');
    assert.equal((await call('publication_collection',[null,12],'host')).items.some(a=>a.id===p.id),false);
    await call('publication_consent',[r.id,null,p.id,p.digest],'host');
    await approve(r.id,secrets[1],p);works.push({r,p});
  }
  const first=await call('publication_collection',[null,1],'host');
  assert.equal(first.signedIn,true);assert.equal(first.items[0].id,works[1].p.id);assert.equal(first.next,works[1].p.id);assert.equal('artifact' in first.items[0],false);
  const second=await call('publication_collection',[first.next,1],'host');
  assert.equal(second.items[0].id,works[0].p.id);
  assert.deepEqual(await call('publication_collection',[null,12],'stranger'),{signedIn:true,items:[],next:null});
  assert.deepEqual(await call('publication_collection',[null,12]),{signedIn:false,items:[],next:null});
  await assert.rejects(call('publication_collection',[first.next,1],'stranger'),/invalid_publication_page/);
  await call('publication_withdraw',[works[1].r.id,secrets[1],works[1].p.id]);
  assert.equal((await call('publication_collection',[null,12],'host')).items.some(a=>a.id===works[1].p.id),false);
});

test('museum visit is opt-in, scoped to actual room members and matching public layouts; exit and expiry remove peers',async()=>{
  const r=await room(),other=await room();
  const scope='recent:'+randomUUID(),different='current:'+randomUUID();
  const visit=(id,secret,s=scope,x=0,z=0,yaw=0)=>call('museum_visit',[id,secret,s,x,z,yaw]);
  assert.deepEqual(await visit(r.id,secrets[0]),[]);
  assert.deepEqual(await visit(r.id,secrets[1],scope,1,-2,1),[{slot:'A',x:0,z:0,yaw:0}]);
  assert.deepEqual(await visit(r.id,secrets[0]),[{slot:'B',x:1,z:-2,yaw:1}]);
  assert.deepEqual(await visit(other.id,secrets[0]),[]);
  assert.deepEqual(await visit(r.id,secrets[1],different),[]);
  assert.deepEqual(await visit(r.id,secrets[0]),[]);
  await assert.rejects(visit(r.id,secrets[2]),/museum_visit_inaccessible|invalid_guest/);
  await assert.rejects(visit(r.id,secrets[0],'mine:'+randomUUID()),/invalid_museum_visit/);
  await assert.rejects(visit(r.id,secrets[0],scope,999),/invalid_museum_visit/);
  await visit(r.id,secrets[1]);
  await call('museum_visit',[r.id,secrets[1],different,null,null,null]); // stale exit
  assert.equal((await visit(r.id,secrets[0])).length,1);
  await db.query("update shadowverse_private.museum_presence set seen_at=clock_timestamp()-interval '9 seconds' where room_id=$1",[r.id]);
  assert.deepEqual(await visit(r.id,secrets[0]),[]);
  await visit(r.id,secrets[1]);
  await call('museum_visit',[r.id,secrets[1],scope,null,null,null]);
  assert.deepEqual(await visit(r.id,secrets[0]),[]);
  for(const role of ['anon','authenticated'])await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query('select * from shadowverse_private.museum_presence');}),/permission denied/);
});

test('sculpture finalization publishes automatically only with round permission, otherwise waits for remaining authors',async()=>{
  const project=encodePieces([makeClayBase('sphere',0)]);
  for(const consent of [true,false]){
    const r=await room('sculpture',2);const {id}=r;
    await call('sculpt_submit_public',[id,secrets[0],1,project,true]);
    await call('sculpt_submit_public',[id,secrets[1],1,project,consent]);
    // Retrying a sealed delivery cannot silently replace the original choice.
    await call('sculpt_submit_public',[id,secrets[1],1,project,!consent]);
    await assert.rejects(call('publication_finalize',[id,secrets[1],1,mesh(),thumbnail]),/publication_inaccessible/);
    const p=await call('publication_finalize',[id,secrets[0],1,mesh(),thumbnail]);
    assert.equal(p.state,consent?'published':'pending');
    assert.equal(p.approved,consent?2:1);
    if(!consent){assert.equal(await call('publication_get',[p.id]),null);assert.equal((await approve(id,secrets[1],p)).state,'published');}
    assert.equal((await call('publication_get',[p.id])).title,'Escultura colectiva · Ronda 1');
    await call('publication_withdraw',[id,secrets[1],p.id]);
  }
});

test('one-button sculpture publication honors selected title and presentation; a dedication needs fresh author consent',async()=>{
  const project=encodePieces([makeClayBase('sphere',0)]);
  for(const story of ['', 'Una historia nueva']){
    const host=randomBytes(32).toString('hex'),r=await room('sculpture',2,host);const {id}=r;
    for(const secret of [host,secrets[1]])await call('sculpt_submit_public',[id,secret,1,project,true]);
    const args=[id,host,1,'Mi escultura',mesh(),thumbnail,story,'dramatic'];
    const p=await call('publication_publish_sculpture',args);
    assert.equal(p.title,'Mi escultura');assert.equal(p.presentation,'dramatic');
    assert.equal(p.state,story?'pending':'published');
    assert.equal(p.approved,story?1:2);
    assert.equal((await call('publication_publish_sculpture',args)).id,p.id);
    if(story)assert.equal((await approve(id,secrets[1],p)).state,'published');
    const recent=await call('publication_list',[null,12]);assert.ok(recent.items.some(a=>a.id===p.id));
    await call('publication_withdraw',[id,secrets[1],p.id]);
  }
});
test('host can complete a previous pending proposal with existing delivery permissions but cannot forge consent or change digest',async()=>{
  const host=randomBytes(32).toString('hex'),r=await room('sculpture',2,host),{id}=r,project=encodePieces([makeClayBase('sphere',0)]);
  for(const secret of [host,secrets[1]])await call('sculpt_submit_public',[id,secret,1,project,true]);
  const p=await call('publication_propose_presentation',[id,host,1,'Obra anterior',mesh(),thumbnail,'','gallery']);
  assert.equal(p.state,'pending');
  await assert.rejects(call('publication_complete',[id,secrets[1],p.id,p.digest]),/publication_inaccessible/);
  await assert.rejects(call('publication_complete',[id,host,p.id,'0'.repeat(64)]),/publication_locked/);
  assert.equal((await call('publication_complete',[id,host,p.id,p.digest])).state,'published');
  await call('publication_withdraw',[id,secrets[1],p.id]);
});
test('packed mesh checker handles maximum museum payload and catches late invalid coordinates and indices',async()=>{
  const v=100000,f=200000,b=Buffer.alloc(12+12*(v+f));b.write('SV1M');b.writeUInt32LE(v,4);b.writeUInt32LE(f,8);
  const verify=()=>db.query('select shadowverse_private.publication_check_mesh($1)',[b.toString('base64')]);
  const start=performance.now();await verify();console.log('Maximum museum mesh validation ms:',Math.round(performance.now()-start));
  b.writeFloatLE(Infinity,12+12*v-4);await assert.rejects(verify(),/invalid_publication_artifact/);b.writeFloatLE(0,12+12*v-4);
  b.writeUInt32LE(v,b.length-4);await assert.rejects(verify(),/invalid_publication_artifact/);
});

test('real fused sculpture mesh publishes to anonymous museum and can be decoded after reload',async()=>{
  const {fusePlacedRound}=await import('../src/rooms/manual-sculpt-placement.ts');
  const {encodeSurface,decodeSurface}=await import('../src/gallery/artifacts.ts');
  const host=randomBytes(32).toString('hex'),r=await room('sculpture',2,host),{id}=r;
  const a=makeClayBase('sphere',0),b=makeClayBase('cylinder',0);
  for(const [secret,piece] of [[host,a],[secrets[1],b]])await call('sculpt_submit_public',[id,secret,1,encodePieces([piece]),true]);
  const surface=fusePlacedRound([{slot:'A',pieces:[a]},{slot:'B',pieces:[b]}],[{slot:'A',offset:[0,0,0]},{slot:'B',offset:[1.05,0,0]}]);
  const artifact=encodeSurface(surface);
  const start=performance.now();
  const p=await call('publication_publish_sculpture',[id,host,1,'Malla fusionada',artifact,thumbnail,'','studio']);
  console.log('Fused sculpture publication ms:',Math.round(performance.now()-start),'artifact bytes:',artifact.length);
  assert.equal(p.state,'published');
  const publicArt=await call('publication_get',[p.id]);assert.equal(publicArt.artifact,artifact);
  assert.deepEqual(decodeSurface(publicArt.artifact).positions,surface.positions.map(Math.fround));
  assert.ok((await call('publication_list',[null,12])).items.some(a=>a.id===p.id));
  await call('publication_withdraw',[id,secrets[1],p.id]);
});

test('integrated online mesh publishes using only the pre-Dec-29 schema and both author consents',async()=>{
  const {publicationClient}=await import('../src/gallery/publication-client.ts');
  const {composeSculptureRound}=await import('../src/rooms/sculpt-round-composition.ts');
  const {encodeSurface,decodeSurface}=await import('../src/gallery/artifacts.ts');
  const newer=db;db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated; create schema auth; create table auth."user"(id text primary key); create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.actor',true),'') $$;`);
    const directory=new URL('../migrations/',import.meta.url);
    for(const name of (await readdir(directory)).filter(n=>n.endsWith('.sql')&&n<'20261229000000').sort())await db.exec(await readFile(new URL(name,directory),'utf8'));
    const r=await room('sculpture'),{id}=r;
    const contributions=['sphere','cube'].map((shape,i)=>({slot:'AB'[i],name:'Autor '+i,project:encodePieces([makeClayBase(shape,0)])}));
    for(let i=0;i<2;i++)await call('sculpt_submit',[id,secrets[i],1,contributions[i].project]);
    const result=composeSculptureRound(contributions,['A','B']);
    assert.ok(result.surface,result.error);assert.equal(result.method,'integrated');
    const artifact=encodeSurface(result.surface);
    const api=publicationClient(async(name,args)=>{
      try{return {data:await call(name.slice('shadowverse_'.length),Object.values(args)),error:null};}
      catch(error){return {data:null,error:{message:error.message,code:error.code}};}
    });
    const start=performance.now();
    const proposal=await api.publishSculpture({roomId:id,secret:secrets[0]},1,'Obra integrada',{artifact,thumbnail},'Historia','gallery');
    console.log('Legacy publication ms:',Math.round(performance.now()-start),'artifact bytes:',artifact.length);
    assert.equal(proposal.state,'pending');assert.equal(proposal.approved,1);
    assert.equal(await api.get(proposal.id),null);
    assert.equal((await api.consent({roomId:id,secret:secrets[1]},proposal)).state,'published');
    const publicArt=await api.get(proposal.id);
    assert.equal(publicArt.artifact,artifact);assert.deepEqual(decodeSurface(publicArt.artifact).positions,result.surface.positions.map(Math.fround));
    assert.ok((await api.list(null)).items.some(a=>a.id===proposal.id));
  }finally{await db.close();db=newer;}
});
