import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountMuseum} from '../src/gallery/museum.ts';

// Minimal DOM stand-in: exercise actual controller and RPC parsing while
// explicitly leaving rendering and layout to the browser acceptance test.
class Element {
  children=[]; hidden=false; disabled=false; value='recent'; textContent='';
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
}
const id=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const artwork=n=>({id:id(n),title:'Obra '+n,mode:'painting',thumbnail:'',publishedAt:'2026-12-23T00:00:00Z',authors:[{slot:'A',name:'A'},{slot:'B',name:'B'}]});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(t){
  const nodes=new Map(),requests=[];
  const get=key=>{if(!nodes.has(key))nodes.set(key,new Element());return nodes.get(key);};
  const previous=globalThis.document,confirm=globalThis.confirm;
  globalThis.document={getElementById:get,createElement:()=>new Element()};
  globalThis.confirm=()=>true;
  t.after(()=>{globalThis.document=previous;globalThis.confirm=confirm;});
  const rpc=(name,args)=>new Promise(resolve=>requests.push({name,args,resolve}));
  const routes=[];const museum=mountMuseum(rpc,()=>({roomId:id(90)}),hash=>routes.push(hash));
  const respond=async(name,data,error=null)=>{
    const index=requests.findIndex(r=>r.name==='shadowverse_publication_'+name);
    assert.notEqual(index,-1,'pending '+name);
    const [r]=requests.splice(index,1);r.resolve({data,error});await tick();return r;
  };
  const titles=()=>get('museum-grid').children.map(c=>c.children[1].textContent);
  return {get,requests,museum,respond,titles,routes};
}
test('refresh supersedes pending pagination, rejects stale pages and allows retry',async t=>{
  const f=fixture(t);f.museum.render('museum');
  await f.respond('list',{items:[artwork(1)],next:id(1)});
  f.get('museum-more').onclick();
  assert.equal(f.requests[0].args.p_after,id(1));
  f.get('museum-refresh').onclick();
  assert.equal(f.requests[1].args.p_after,null);
  await f.respond('list',{items:[artwork(2)],next:null});
  assert.deepEqual(f.titles(),[]);
  assert.equal(f.get('museum-more').disabled,true);
  await f.respond('list',{items:[artwork(3)],next:null});
  assert.deepEqual(f.titles(),['Obra 3']);
  assert.equal(f.get('museum-more').hidden,true);
  f.get('museum-refresh').onclick();
  await f.respond('list',null,{message:'offline'});
  assert.match(f.get('museum-status').textContent,/No se pudo/);
  f.get('museum-refresh').onclick();
  await f.respond('list',{items:[artwork(4)],next:null});
  assert.deepEqual(f.titles(),['Obra 4']);
});
test('withdrawal refreshes even with an outstanding list; filter changes do not invalidate own publications',async t=>{
  const f=fixture(t);f.museum.render('museum');
  const pub={...artwork(1),round:1,digest:'a'.repeat(64),state:'published',approved:2,required:2,myApproval:true};
  f.get('museum-mine-button').onclick();
  f.get('museum-exhibition').value='current';f.get('museum-exhibition').onchange();
  await f.respond('mine',[pub]);
  const withdraw=f.get('museum-mine').children[0].children[1];
  const done=withdraw.onclick();
  await f.respond('withdraw',{...pub,state:'withdrawn'});await done;
  assert.equal(f.requests.filter(r=>r.name.endsWith('_exhibition')).length,2);
  await f.respond('list',{items:[artwork(1)],next:null});
  await f.respond('exhibition',{week:'2026-12-21',items:[{...artwork(1),votes:1}]});
  assert.deepEqual(f.titles(),[]);
  await f.respond('exhibition',{week:'2026-12-21',items:[]});
  await f.respond('mine',[{...pub,state:'withdrawn'}]);
  assert.deepEqual(f.titles(),[]);
  assert.equal(f.get('museum-mine').children[0].children.length,1);
  f.get('museum-refresh').onclick();f.museum.leave();
  await f.respond('exhibition',{week:'2026-12-21',items:[{...artwork(2),votes:1}]});
  assert.deepEqual(f.titles(),[]);
});

test('my publications tells pending authors what is missing and links directly to published works',async t=>{
  const f=fixture(t);f.museum.render('museum');
  const pub={...artwork(1),round:1,digest:'a'.repeat(64),state:'published',approved:2,required:2,myApproval:true};
  f.get('museum-mine-button').onclick();
  await f.respond('mine',[{...pub,id:id(2),state:'pending',approved:1,myApproval:false},pub]);
  const [pending,published]=f.get('museum-mine').children;
  assert.match(pending.children[0].textContent,/1\/2 aprobaciones/);
  assert.match(pending.children[0].textContent,/Falta tu aprobación/);
  pending.children.at(-1).onclick();published.children.at(-1).onclick();
  assert.deepEqual(f.routes,['#sala','#obra/'+id(1)]);
  await f.respond('list',{items:[artwork(1)],next:null});
  assert.deepEqual(f.titles(),['Obra 1']);
});
test('room pagination loads the next public page and returning to museum resets recent filter',async t=>{
  const f=fixture(t);f.museum.render('museum');
  await f.respond('list',{items:Array.from({length:12},(_,i)=>artwork(i+1)),next:id(12)});
  f.get('museum-room-next').onclick();
  assert.equal(f.requests[0].args.p_after,id(12));
  await f.respond('list',{items:[artwork(13)],next:null});
  assert.equal(f.get('museum-room-count').textContent,'Sala 2 de 2');
  f.get('museum-room-prev').onclick();
  assert.equal(f.get('museum-room-count').textContent,'Sala 1 de 2');
  f.get('museum-exhibition').value='current';f.museum.render('museum');
  assert.equal(f.get('museum-exhibition').value,'recent');
  await f.respond('list',{items:[],next:null});
});

test('guest collection displays only published room works, not pending or withdrawn',async t=>{
  const f=fixture(t);f.museum.render('museum');await f.respond('list',{items:[],next:null});
  f.get('museum-exhibition').value='mine';f.get('museum-exhibition').onchange();
  await f.respond('collection',{signedIn:false,items:[],next:null});
  const pub={...artwork(1),round:1,digest:'a'.repeat(64),state:'published',approved:2,required:2,myApproval:true};
  await f.respond('mine',[pub,{...pub,id:id(2),title:'Oculta',state:'pending'},{...pub,id:id(3),title:'Retirada',state:'withdrawn'}]);
  assert.deepEqual(f.titles(),['Obra 1']);
});
test('account collection paginates without querying private room proposals',async t=>{
  const f=fixture(t);f.museum.render('museum');await f.respond('list',{items:[],next:null});
  f.get('museum-exhibition').value='mine';f.get('museum-exhibition').onchange();
  await f.respond('collection',{signedIn:true,items:Array.from({length:12},(_,i)=>artwork(i+1)),next:id(12)});
  f.get('museum-room-next').onclick();
  assert.equal(f.requests[0].args.p_after,id(12));
  await f.respond('collection',{signedIn:true,items:[artwork(13)],next:null});
  assert.equal(f.get('museum-room-count').textContent,'Sala 2 de 2');
  assert.equal(f.titles().length,13);
});
