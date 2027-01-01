import test from 'node:test';
import assert from 'node:assert/strict';
import { composeSculptureRound, decodeOnlineSculpture } from '../src/rooms/sculpt-round-composition.ts';
import { newPiece, encodePieces } from '../src/sculpture.ts';
import { stlOf, checkSurface } from '../src/mesh.ts';

const sources = ['sphere','cube','cylinder','cone'].map((shape,i) => ({
  slot: 'ABCD'[i], name: 'Autor '+i, project: encodePieces([{ ...newPiece(shape,0), id: 'piece-'+i }]),
}));
for (const n of [2,3,4]) test('Escultura online: composición determinista y STL de '+n+' aportes', () => {
  const contributions = sources.slice(0,n);
  const expected = contributions.map(c=>c.slot);
  const original = JSON.stringify(contributions);
  const result = composeSculptureRound(contributions, expected);
  assert.ok(result.surface, result.error);
  assert.equal(result.method,"integrated");
  assert.equal(result.materialStages.length,n-1);
  assert.ok(result.materialStages.reduce((sum,stage)=>sum+stage.ratio,0)<.01);
  assert.ok(result.materialStages.every(stage=>stage.ratio<=.009/(n-1)));
  assert.ok(checkSurface(result.surface));
  assert.equal(result.originals.length,n);
  const ordered = composeSculptureRound([...contributions].reverse(), [...expected].reverse());
  assert.deepEqual(result.surface,ordered.surface);
  assert.deepEqual(new Uint8Array(stlOf(result.surface,65)),new Uint8Array(stlOf(ordered.surface,65)));
  assert.equal(JSON.stringify(contributions),original);
});
test('escultura online no omite aportes inválidos ni mezcla respuestas incompletas',()=>{
  assert.throws(()=>composeSculptureRound([sources[0], sources[0]],['A','B']));
  assert.throws(()=>composeSculptureRound([sources[0]],['A','B']));
  const result = composeSculptureRound([sources[0],{...sources[1],project:'{}'}],['A','B']);
  assert.equal(result.originals.length,1);
  assert.equal(result.originals[0].project,sources[0].project);
  assert.equal(result.surface,undefined);
  assert.ok(result.error);
});
test('escultura online comprueba bytes y presupuesto de expansión antes de leer arcilla',()=>{
  assert.throws(()=>decodeOnlineSculpture('é'.repeat(1_000_001)), /límite online/);
  const pieces=Array.from({length:2},()=>({grid:{dimensions:[128,128,128]}}));
  assert.throws(()=>decodeOnlineSculpture(JSON.stringify({version:1,pieces})),/presupuesto/);
});

test('encaje manual directo 2–4: conserva las poses, produce una única malla y es determinista',()=>{
  for(const n of [2,3,4]){
    const contributions=sources.slice(0,n).map((c,i)=>({...c,project:encodePieces([{...newPiece('sphere',0),id:'manual-'+i}])}));
    const slots=contributions.map(c=>c.slot);
    const input=JSON.stringify(contributions);
    const placements=slots.map((slot,i)=>({slot,offset:[i*1.15,0,0]}));
    const result=composeSculptureRound(contributions,slots,placements);
    assert.ok(result.surface,result.error);
    assert.ok(checkSurface(result.surface));
    assert.equal(result.originals.length,n);
    const reversed=composeSculptureRound([...contributions].reverse(),[...slots].reverse(),[...placements].reverse());
    assert.deepEqual(result.surface,reversed.surface);
    assert.equal(JSON.stringify(contributions),input);
    const xs=result.surface.positions.filter((_,i)=>i%3===0);
    assert.ok(Math.abs(Math.min(...xs)+.75)<.04);
    assert.ok(Math.abs(Math.max(...xs)-((n-1)*1.15+.75))<.04);
  }
});

test('encaje manual no inventa puentes ni oculta aportes; originales disponibles',()=>{
  const inputs=sources.slice(0,2),slots=['A','B'];
  const disconnected=composeSculptureRound(inputs,slots,[{slot:'A',offset:[0,0,0]},{slot:'B',offset:[4,0,0]}]);
  assert.equal(disconnected.surface,undefined);
  assert.match(disconnected.error,/Acerca.*B/);
  assert.equal(disconnected.originals.length,2);
  const buried=composeSculptureRound([inputs[0],{...inputs[0],slot:'B'}],slots,[{slot:'A',offset:[0,0,0]},{slot:'B',offset:[0,0,0]}]);
  assert.equal(buried.surface,undefined);
  assert.match(buried.error,/oculto/);
  const invalid=composeSculptureRound(inputs,slots,[{slot:'A',offset:[0,0,0]},{slot:'B',offset:[Infinity,0,0]}]);
  assert.equal(invalid.surface,undefined);
  assert.match(invalid.error,/límites/);
});

test('automatic composition integrates a cube/sphere group with a torus/sphere group',()=>{
  const cube=newPiece('cube',0),sphere=newPiece('sphere',0),torus=newPiece('torus',0),other=newPiece('sphere',0);
  sphere.position=[0,-.5,0];other.position=[0,-.5,0];
  const inputs=[{slot:'A',name:'A',project:encodePieces([cube,sphere])},{slot:'B',name:'B',project:encodePieces([torus,other])}];
  const result=composeSculptureRound(inputs,['A','B']);
  assert.ok(result.surface,result.error);assert.equal(result.method,'integrated');assert.ok(checkSurface(result.surface));
  assert.deepEqual(result.originals.map(x=>x.project),inputs.map(x=>x.project));
});
