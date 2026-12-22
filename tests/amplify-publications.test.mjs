import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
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
async function room(mode='painting',capacity=2){
  const id=randomUUID(); const {inviteCode}=await call('guest_create',[id,secrets[0],'Anfitrión',mode,capacity,'private']);
  const kind=mode==='painting'?'paint':'sculpt';
  await call(kind+'_enable',[id,secrets[0]]);
  for(let i=1;i<capacity;i++)await call('guest_join',[null,inviteCode,secrets[i],'Artista '+i]);
  return {id,mode,capacity};
}
async function seal({id,mode,capacity}){
  for(let i=0;i<capacity;i++)await call(mode==='painting'?'paint_submit':'sculpt_submit',[id,secrets[i],1,mode==='painting'?painting:encodePieces([makeClayBase('sphere',0)])]);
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
