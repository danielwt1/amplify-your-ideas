import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountPublicationControls} from '../src/gallery/publication-controls.ts';

function chunk(tag,body){const b=Buffer.alloc(body.length+12);b.writeUInt32BE(body.length);b.write(tag,4);body.copy(b,8);return b;}
function png(side){const h=Buffer.alloc(13);h.writeUInt32BE(side);h.writeUInt32BE(side,4);h[8]=8;h[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',Buffer.of(1)),chunk('IEND',Buffer.alloc(0))]).toString('base64');}
const art={id:'11111111-1111-1111-1111-111111111111',title:'Obra',mode:'painting',thumbnail:png(128),artifact:png(512),publishedAt:null,authors:[{slot:'A',name:'A'},{slot:'B',name:'B'}],state:'pending',round:1,digest:'a'.repeat(64),required:2,approved:1,myApproval:false};
const room={id:'room',round:1,phase:'revealed',mode:'painting',isHost:false};
const tick=()=>new Promise(r=>setImmediate(r));
test('a superseded polling thumbnail error cannot disable approval of a newer exact preview of the same digest',async t=>{
  const old={document:globalThis.document,window:globalThis.window,location:globalThis.location};
  const root=new Element(),requests=[],decodes=[];let poll;
  function Element(){this.children=[];this.style={};this.hidden=false;this.textContent='';this.attributes={};}
  Element.prototype.append=function(...xs){this.children.push(...xs)};
  Element.prototype.replaceChildren=function(...xs){this.children=xs};
  Element.prototype.setAttribute=function(k,v){this.attributes[k]=v};
  Element.prototype.remove=function(){this.removed=true;};
  Element.prototype.decode=function(){return new Promise((resolve,reject)=>decodes.push({node:this,resolve:()=>{this.naturalWidth=this.naturalHeight=this.alt==='Miniatura pública de la propuesta'?128:512;resolve();},reject}));};
  globalThis.document={createElement:()=>new Element(),getElementById:()=>root,hidden:false};
  globalThis.window={setInterval(fn){poll=fn;},addEventListener(){}};
  globalThis.location={hash:'#sala'};
  t.after(()=>{Object.assign(globalThis,old);});
  const rpc=()=>new Promise(resolve=>requests.push(resolve));
  const render=mountPublicationControls(rpc,()=>undefined);render(room);
  requests.shift()({data:null,error:null});await tick();
  const panel=root.children[0],refresh=panel.children.find(x=>x.textContent==='Actualizar estado'),consent=panel.children.find(x=>x.textContent==='Dar mi consentimiento'),alert=panel.children.find(x=>x.attributes.role==='alert');
  const waiting=poll();requests.shift()({data:art,error:null});await tick();assert.equal(decodes.length,1);
  refresh.onclick();requests.shift()({data:art,error:null});await tick();assert.equal(decodes.length,2);
  decodes[1].resolve();await tick();assert.equal(decodes.length,3);decodes[2].resolve();await tick();
  assert.equal(consent.disabled,false);assert.equal(alert.hidden,true);
  decodes[0].reject(Error('obsolete thumbnail decode'));await waiting;await tick();
  assert.equal(consent.disabled,false);assert.equal(alert.hidden,true);
});
