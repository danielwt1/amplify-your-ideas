import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SculptObjectState} from '../src/sculpt-object-state.ts';
import {encodePieces} from '../src/sculpture.ts';
const piece=(id,group)=>({id,shape:'cube',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],...(group?{group}:{})});
test('visibility and locking are group-atomic, and never change the export',()=>{
  const pieces=[piece('a','g'),piece('b','g'),piece('c')],state=new SculptObjectState();
  const original=encodePieces(pieces);
  state.toggle(pieces,'a','hidden');
  assert.deepEqual([...state.editableIds(pieces)],['c']);
  assert.equal(state.has('b','hidden'),true);
  state.toggle(pieces,'b','locked');state.clear('hidden');
  assert.equal(state.has('a','hidden'),false);
  assert.equal(state.has('a','locked'),true);
  assert.deepEqual([...state.editableIds(pieces)],['c']);
  state.toggle(pieces,'a','locked');
  assert.deepEqual([...state.editableIds(pieces)],['a','b','c']);
  assert.equal(encodePieces(pieces),original);
});
test('restoring or changing a group cannot make its protected member editable',()=>{
  const a=piece('a'),b=piece('b'),state=new SculptObjectState();
  state.toggle([a,b],'a','locked');
  assert.deepEqual([...state.editableIds([a,b])],['b']);
  a.group=b.group='newgroup';
  assert.deepEqual([...state.editableIds([a,b])],[]);
  state.prune([b]);assert.deepEqual([...state.editableIds([b])],['b']);
  assert.equal(state.has('a','locked'),false);
});
test('editor state is participant/session local and missing IDs are ignored',()=>{
  const a=piece('a'),left=new SculptObjectState(),right=new SculptObjectState();
  left.toggle([a],'missing','hidden');assert.equal(left.has('missing','hidden'),false);
  left.toggle([a],'a','hidden');assert.equal(right.editable('a'),true);
});
import {alignObjectCenters} from '../src/sculpt-object-state.ts';
test('align centers as groups without changing internal offsets or the input',()=>{
  const a=piece('a','g'),b=piece('b','g'),c=piece('c');
  a.position[0]=2;b.position[0]=4;c.position[0]=-5;
  assert.deepEqual(alignObjectCenters([a,b,c],'a',0),[{id:'a',coordinate:2},{id:'b',coordinate:4},{id:'c',coordinate:3}]);
  assert.equal(c.position[0],-5);
  assert.deepEqual(alignObjectCenters([a,b],'a',0),[]);
});
test('alignment rejects out-of-bounds positions instead of shearing groups',()=>{
  const a=piece('a','g'),b=piece('b','g'),c=piece('c');
  a.position[0]=-30;b.position[0]=30;c.position[0]=30;
  assert.deepEqual(alignObjectCenters([a,b,c],'c',0),[]);
});

test('proportional resize preserves group center, relative offsets and proportions',async()=>{
  const {proportionalScalePlan}=await import('../src/sculpt-object-state.ts');
  const a={id:'a',position:[0,1,0],scale:[1,2,1]},b={id:'b',position:[2,1,0],scale:[1,1,1]};
  const plan=proportionalScalePlan([a,b],2);
  assert.deepEqual(plan,[{id:'a',position:[-1,1,0],scale:[2,4,2]},{id:'b',position:[3,1,0],scale:[2,2,2]}]);
  assert.deepEqual(a.position,[0,1,0]);
  assert.deepEqual(proportionalScalePlan([a,b],10),[]);
});
