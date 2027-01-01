import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountSculptureRound} from '../src/rooms/online-sculpt.ts';

const surface={positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,2,0,3]};
const room={id:'room',round:1,revision:1,me:'A',isHost:true,phase:'revealed',mode:'sculpture',players:[{slot:'A',name:'A',ready:true},{slot:'B',name:'B',ready:true}]};
const originals=room.players.map(x=>({slot:x.slot,name:x.name,project:'{}',pieces:[]}));
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
async function until(predicate){for(let i=0;i<200;i++){if(predicate())return;await tick();}assert.fail('Timed out waiting for reveal');}

function fixture(t,result){
  const original={document:globalThis.document,window:globalThis.window,Worker:globalThis.Worker};
  const downloads=[],artifacts=[];let rasterPaints=0;
  class Element {
    children=[];hidden=false;disabled=false;attributes={};dataset={};style={};textContent='';parent=undefined;
    append(...items){for(const item of items){item.parent=this;this.children.push(item);}}
    after(...items){if(this.parent){const at=this.parent.children.indexOf(this);this.parent.children.splice(at+1,0,...items);for(const item of items)item.parent=this.parent;}}
    replaceChildren(...items){this.children=[];this.append(...items);}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
    querySelectorAll(){return [];}
    setAttribute(k,v){this.attributes[k]=v;}
    addEventListener(){} removeEventListener(){}
    click(){if(this.download)downloads.push(this.download);this.onclick?.();}
    getContext(kind){if(kind!=='2d')return null;return {fillRect(){rasterPaints++},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){}};}
  }
  const parent=new Element(),nodes=new Map();
  const node=id=>{if(!nodes.has(id)){const el=new Element();parent.append(el);nodes.set(id,el);}return nodes.get(id);};
  globalThis.document={getElementById:node,createElement:()=>new Element(),createElementNS:()=>new Element()};
  globalThis.window={setTimeout};
  globalThis.Worker=class{postMessage(){queueMicrotask(()=>this.onmessage({data:{result}}));}terminate(){}};
  t.after(()=>{globalThis.document=original.document;globalThis.window=original.window;globalThis.Worker=original.Worker;});
  const get=id=>node('game-online-sculpt-'+id);
  const render=mountSculptureRound(async()=>originals.map(({slot,name,project})=>({slot,name,project})),(_r,artifact)=>artifacts.push(artifact),{get:async()=>({version:0,positions:null}),put:async()=>({version:1,positions:null})});
  const raster=()=>parent.children.find(x=>x.className==='sculpt-reveal-raster');
  return {render,get,raster,artifacts,downloads,paintCount:()=>rasterPaints};
}
test('online reveal shows the exact validated mesh without WebGL, retains STL and clears stale preview on next round',async t=>{
  const f=fixture(t,{originals,surface,method:'integrated'});
  f.render(room,true);f.get('mix').onclick();
  await until(()=>!f.raster().hidden);
  assert.equal(f.get('viewer').hidden,true);
  assert.equal(f.get('camera').hidden,true);
  assert.match(f.get('status').textContent,/Vista alternativa/);
  assert.equal(f.get('export').hidden,false);
  assert.equal(f.paintCount(),1);
  assert.equal(f.artifacts.at(-1).surface,surface);
  const controls=f.raster().children[0].children[1];
  controls.children[0].onclick();
  assert.equal(f.paintCount(),2);
  f.get('export').onclick();assert.deepEqual(f.downloads,['shadowverse-ronda-escultura-65mm.stl']);
  // Switching to an original never silently shows the collective surface.
  f.get('views').children.find(b=>b.textContent==='A · A').onclick();
  await until(()=>f.raster().hidden&&f.get('viewer').hidden);
  assert.equal(f.get('export').hidden,true);
  assert.equal(f.get('original').hidden,false);
  f.get('original').onclick();assert.equal(f.downloads.at(-1),'shadowverse-aporte-A.json');
  f.get('views').children.find(b=>b.textContent==='Obra conjunta').onclick();
  await until(()=>!f.raster().hidden);
  const oldRotate=f.raster().children[0].children[1].children[0],paints=f.paintCount();
  f.render({...room,round:2,phase:'creating'},true);
  assert.equal(f.raster().hidden,true);assert.equal(f.get('export').hidden,true);
  oldRotate.onclick();assert.equal(f.paintCount(),paints);
  assert.equal(f.artifacts.at(-1),undefined);
});

test('invalid fusion does not create a substitute joint preview or a publishable surface',async t=>{
  const f=fixture(t,{originals,error:'No se consiguió una unión válida'});
  f.render(room,true);f.get('mix').onclick();
  await until(()=>f.get('title').textContent==='Revelación'&&f.get('viewer').hidden);
  assert.equal(f.raster().hidden,true);assert.equal(f.get('export').hidden,true);
  assert.equal(f.paintCount(),0);assert.equal(f.artifacts.at(-1),undefined);
  assert.match(f.get('status').textContent,/No se consiguió una unión válida/);
  assert.ok(!f.get('views').children.some(b=>b.textContent==='Obra conjunta'));
});
