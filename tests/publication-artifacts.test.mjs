import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeSurface,decodeSurface,sanitizePng} from '../src/gallery/artifacts.ts';
import {publicationClient} from '../src/gallery/publication-client.ts';
const tetra={positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,2,0,3]};
test('public mesh handles exact coordinates and topology, rejects malformed, open or non-finite mesh',()=>{
  const b64=encodeSurface(tetra);
  assert.deepEqual(decodeSurface(b64),tetra);
  assert.throws(()=>encodeSurface({...tetra,indices:tetra.indices.slice(0,-3)}));
  assert.throws(()=>encodeSurface({...tetra,positions:tetra.positions.map((x,i)=>i===0?Infinity:x)}));
  const data=Buffer.from(b64,'base64');data.writeUInt32LE(100,60);
  assert.throws(()=>decodeSurface(data.toString('base64')));
  data.writeUInt32LE(0,60);data.writeUInt32LE(200001,8);
  assert.throws(()=>decodeSurface(data.toString('base64')));
});
function chunk(tag,body){const b=Buffer.alloc(body.length+12);b.writeUInt32BE(body.length);b.write(tag,4);body.copy(b,8);return b;}
test('PNG sanitizer retains only raster chunks, verifies exact dimensions and rejects trailing bytes',()=>{
  const header=Buffer.alloc(13);header.writeUInt32BE(128);header.writeUInt32BE(128,4);header[8]=8;header[9]=6;
  const pieces=[Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',Buffer.of(1)),chunk('IEND',Buffer.alloc(0))];
  const png=Buffer.concat(pieces).toString('base64');
  const dirty=Buffer.concat([pieces[0],pieces[1],chunk('tEXt',Buffer.from('private metadata')),pieces[2],pieces[3]]).toString('base64');
  assert.equal(sanitizePng(dirty,128,100000,true),png);
  assert.throws(()=>sanitizePng(dirty,128,100000));
  assert.throws(()=>sanitizePng(png,512,100000));
  assert.throws(()=>sanitizePng(Buffer.concat([...pieces,Buffer.of(1)]).toString('base64'),128,100000));
});
test('client sends exact approved digest and preserves explicit anonymous/null results',async()=>{
 const data={id:'1a112233-4455-6677-8899-aabbccddeeff',title:'test',mode:'sculpture',thumbnail:'abc',publishedAt:null,authors:[{slot:'A',name:'A'},{slot:'B',name:'B'}],state:'pending',round:1,digest:'a'.repeat(64),required:2,approved:0,myApproval:false};
 const calls=[];const api=publicationClient(async (name,args)=>{calls.push({name,args});return {data:name.endsWith('_consent')?data:null,error:null};});
 const p=await api.consent({roomId:'room',secret:'secret'},data);
 assert.equal(p.digest,data.digest);assert.equal(calls[0].args.p_digest,data.digest);
 assert.equal(await api.get(data.id),null);
 assert.equal('p_secret' in calls[1].args,false);
});
