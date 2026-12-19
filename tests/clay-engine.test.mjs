import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyClayBrush, brushFootprintRadius, clayFrom, clayVolume, decodePieces, encodePieces, makeClayBase, newPiece } from '../src/sculpture.ts';
import { claySurface } from '../src/clay-surface.ts';
import { checkSurface } from '../src/mesh.ts';
import { occupied } from '../src/geometry.ts';

const brush = (tool, options = {}) => ({ tool, radius: .3, strength: 1, falloff: .5, ...options });
const solidCells = piece => piece.clay.reduce((sum, cell) => sum + cell, 0);
const sample = (piece, point) => {
  const grid = piece.grid;
  const cell = point.map((value, axis) => Math.floor((value - grid.origin[axis]) / grid.pitch));
  return occupied(clayVolume(piece.clay, grid), ...cell);
};
function extent(piece) {
  const { width, height, depth, cells } = clayVolume(piece.clay, piece.grid);
  const min = [width, height, depth], max = [0, 0, 0];
  for (let y = 0; y < height; y++) for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++) {
    if (cells[(y * depth + z) * width + x]) [x,y,z].forEach((value, axis) => {
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value + 1);
    });
  }
  return max.map((value, axis) => (value - min[axis]) * piece.grid.pitch);
}

test('parametric high-detail clay keeps scale and pose within one cell and exports a closed surface', () => {
  const size = [1.2, 2, .9];
  const piece = makeClayBase('cylinder', 0, size);
  assert.equal(piece.grid.pitch, .05);
  assert.equal(piece.position[1], 1);
  assert.ok(extent(piece).every((value, axis) => Math.abs(value - size[axis]) <= piece.grid.pitch + 1e-8));
  assert.ok(checkSurface(claySurface(clayVolume(piece.clay, piece.grid))));
  assert.deepEqual(decodePieces(encodePieces([piece])), [piece]);
});

test('legacy occupancy upgrades without mutating its buffer and preserves position, rotation and scale', () => {
  const piece = newPiece('cube', 0);
  piece.clay = clayFrom('cube');
  const old = piece.clay;
  const original = old.slice();
  piece.position = [2, 3, 1];
  piece.rotation = [.2, .3, 1];
  piece.scale = [2, 1.2, .8];
  assert.equal(applyClayBrush(piece, [.68, 0, 0], brush('carve', { normal: [1,0,0] })), true);
  assert.deepEqual(old, original);
  assert.equal(piece.grid.pitch, .05);
  assert.deepEqual(piece.position, [2,3,1]);
  assert.deepEqual(piece.rotation, [.2,.3,1]);
  assert.deepEqual(piece.scale, [2,1.2,.8]);
  assert.deepEqual(decodePieces(encodePieces([piece])), [piece]);
});

test('growing beyond the initial grid preserves existing cells and no-op or rejected edits preserve input', () => {
  const piece = makeClayBase('sphere', 0);
  const initial = piece.grid.dimensions.slice();
  const base = solidCells(piece);
  const oldBuffer = piece.clay, oldGrid = piece.grid;
  assert.ok(applyClayBrush(piece, [.75,0,0], brush('add', { radius: .8, normal: [1,0,0] })));
  assert.ok(piece.grid.dimensions[0] > initial[0]);
  assert.ok(solidCells(piece) > base);
  assert.ok(sample(piece, [0,0,0]));
  assert.equal(oldGrid.dimensions[0], initial[0]);
  assert.equal(oldBuffer.reduce((sum, v) => sum + v, 0), base);
  const before = encodePieces([piece]);
  assert.equal(applyClayBrush(piece, [15,15,15], brush('carve')), false);
  assert.equal(encodePieces([piece]), before);
  assert.throws(() => applyClayBrush(piece, [20,0,0], brush('add')), /límite/);
  assert.equal(encodePieces([piece]), before);
  const small = makeClayBase('sphere',0,[.1,.1,.1]);
  assert.throws(() => applyClayBrush(small, [0,0,0], brush('carve')), /toda la pieza/);
  assert.deepEqual(decodePieces(encodePieces([small])), [small]);
});

test('symmetry applies reflected material in local coordinates without editing the other piece', () => {
  const piece = makeClayBase('sphere', 0);
  const other = makeClayBase('sphere', 1);
  const untouched = encodePieces([other]);
  piece.rotation = [0,.8,0]; piece.position = [3,2,1];
  assert.ok(applyClayBrush(piece, [.7,0,0], brush('add', { radius: .32, symmetry: 'x', normal: [1,0,0] })));
  assert.ok(sample(piece, [.9,0,0]));
  assert.ok(sample(piece, [-.9,0,0]));
  assert.equal(encodePieces([other]), untouched);
  assert.deepEqual(piece.position, [3,2,1]);
  const once = makeClayBase('sphere',0), mirrored = makeClayBase('sphere',0);
  applyClayBrush(once, [0,.7,0], brush('add', { normal:[0,1,0] }));
  applyClayBrush(mirrored, [0,.7,0], brush('add', { normal:[0,1,0], symmetry:'x' }));
  assert.deepEqual(once.clay, mirrored.clay);
});

test('pull, pinch, smooth and flatten are distinct changes and preserve material outside the brush', () => {
  const seed = makeClayBase('sphere',0);
  applyClayBrush(seed, [.75,0,0], brush('add',{ radius:.25,strength:.9,normal:[1,0,0] }));
  const source = encodePieces([seed]);
  const signatures = new Set();
  for (const tool of ['pull','pinch','smooth','flatten']) {
    const [piece] = decodePieces(source);
    const before = piece.clay.slice();
    assert.ok(applyClayBrush(piece,[.92,.01,.01],brush(tool,{ radius:.5,falloff:.25,normal:[1,0,0],direction:[0,1,0] })),tool);
    assert.ok(sample(piece,[-.6,0,0]),tool);
    assert.ok(!sample(piece,[-.9,0,0]),tool);
    assert.ok(checkSurface(claySurface(clayVolume(piece.clay,piece.grid))),tool);
    assert.notDeepEqual(piece.clay,before,tool);
    signatures.add(encodePieces([piece]));
  }
  assert.equal(signatures.size,4);
});

test('component names and groups survive native roundtrip; reject unbounded metadata', () => {
  const piece = makeClayBase('cube',0);
  piece.name = 'Jarrón de prueba'; piece.group = 'grupo-jarrones';
  assert.deepEqual(decodePieces(encodePieces([piece])),[piece]);
  assert.throws(() => decodePieces(encodePieces([{...piece,name:'x'.repeat(81)}])),/válida/);
  assert.throws(() => decodePieces(encodePieces([{...piece,group:' '} ])),/válida/);
});

test('bounded large bases remain serializable and use an explicit coarser pitch', () => {
  const piece = makeClayBase('cone',0,[4,8,3]);
  assert.ok(piece.grid.pitch > .05);
  assert.ok(piece.grid.dimensions.every(n => n <= 128));
  assert.deepEqual(decodePieces(encodePieces([piece])),[piece]);
});

// Optional reproducible 10-second CPU-only benchmark. Browser FPS depends on
// raycasting, GPU and device; this measures domain mutation plus extraction.
if (process.env.CLAY_BENCHMARK === '1') test('benchmark clay feedback for a ten-second stroke', async () => {
  const { assemble } = await import('../src/assembly.ts');
  const { joinedPiece } = await import('../src/sculpture.ts');
  const { performance } = await import('node:perf_hooks');
  const legacy = newPiece('cylinder',0);
  legacy.clay = clayFrom('cylinder');
  const fine = makeClayBase('cylinder',0);
  const { volume, origin, pitch } = assemble([makeClayBase('sphere',0),makeClayBase('sphere',1)].map(piece => ({piece,offset:0})));
  const joined = joinedPiece(volume,origin,pitch);
  for (const [label, samplePiece] of [['legacy',legacy],['fine',fine],['joined',joined]]) {
    const times = [], start = performance.now();
    let cells = 0, triangles = 0, bytes = 0, index = 0;
    let maxHeap = process.memoryUsage().heapUsed;
    while (performance.now()-start < 10_000) {
      // Alternate deposits and removal on a narrow zone to simulate a gesture
      // with bounded material; reset periodically to avoid accumulated drift.
      const piece = index % 12 === 0 ? structuredClone(samplePiece) : current;
      current = piece;
      const begin = performance.now();
      const angle = index * .07;
      applyClayBrush(piece,[.62 * Math.cos(angle),.12,.62*Math.sin(angle)],
        brush(index % 2 ? 'add':'carve',{radius:.25,strength:.7,normal:[Math.cos(angle),0,Math.sin(angle)]}));
      const model = claySurface(clayVolume(piece.clay,piece.grid));
      if(index>5) times.push(performance.now()-begin);
      cells = piece.clay.length; triangles = model.indices.length / 3;
      maxHeap = Math.max(maxHeap, process.memoryUsage().heapUsed);
      index++;
    }
    bytes = encodePieces([current]).length;
    times.sort((a,b) => a-b);
    console.log(JSON.stringify({label,samples:times.length,p50:+times[Math.floor(times.length*.5)].toFixed(2),p95:+times[Math.floor(times.length*.95)].toFixed(2),cells,triangles,bytes,peakHeap:Math.round(maxHeap/1024/1024)}));
  }
  var current;
});

test('brush footprint reflects actual add/carve cap at lower intensity', () => {
  const full = brushFootprintRadius('add', .4, 1, .5);
  assert.ok(full < .4 && full > .35);
  assert.ok(brushFootprintRadius('carve', .4, .1, .5) < full / 2);
  assert.equal(brushFootprintRadius('add', .4, 0, .5), 0);
  assert.equal(brushFootprintRadius('smooth', .4, .1, .5), .4);
});

test('depth controls penetration without increasing tangent footprint; default remains identical',()=>{
  const seed=makeClayBase('cube',0,[1.4,1.4,1.4]);
  const origin=encodePieces([seed]);
  const [shallow]=decodePieces(origin),[deep]=decodePieces(origin),[legacy]=decodePieces(origin),[defaultDepth]=decodePieces(origin);
  const center=[.7,0,0], options=brush('carve',{radius:.35,normal:[1,0,0],falloff:0});
  assert.ok(applyClayBrush(shallow,center,{...options,depth:.3}));
  assert.ok(applyClayBrush(deep,center,{...options,depth:1.75}));
  assert.ok(sample(shallow,[.5,0,0]));
  assert.ok(!sample(deep,[.5,0,0]));
  assert.ok(sample(deep,[-.5,0,0]));
  assert.ok(sample(shallow,[.65,.48,0])&&sample(deep,[.65,.48,0]));
  assert.ok(checkSurface(claySurface(clayVolume(shallow.clay,shallow.grid))));
  assert.ok(checkSurface(claySurface(clayVolume(deep.clay,deep.grid))));
  assert.ok(applyClayBrush(legacy,center,options));
  assert.ok(applyClayBrush(defaultDepth,center,{...options,depth:1}));
  assert.deepEqual(legacy,defaultDepth);
  assert.throws(()=>applyClayBrush(deep,center,{...options,depth:0}),/válidos/);
  assert.deepEqual(decodePieces(encodePieces([deep])),[deep]);
});

test('reference base cache never restores or mutates edited geometry',async()=>{
  const {pristineSize}=await import('../src/sculpture.ts');
  const p=makeClayBase('cone',0,[1.2,2,1.2]);
  const saved=encodePieces([p]);
  assert.deepEqual(pristineSize(p),[1.2,2,1.2]);
  assert.ok(applyClayBrush(p,[.3,0,0],brush('carve',{radius:.2,normal:[1,0,0],depth:.7})));
  assert.equal(pristineSize(p),undefined);
  assert.equal(pristineSize(p),undefined);
  assert.deepEqual(pristineSize(decodePieces(saved)[0]),[1.2,2,1.2]);
});

test('deep normal brush hollows a cylindrical vessel without piercing its floor; shallow detail stays local',async()=>{
  const {stlOf}=await import('../src/mesh.ts');
  const piece=makeClayBase('cylinder',0,[1.4,1.4,1.4]);
  assert.ok(applyClayBrush(piece,[0,.7,0],brush('carve',{radius:.47,depth:1.8,falloff:0,normal:[0,1,0]})));
  assert.ok(!sample(piece,[0,.2,0]));
  assert.ok(sample(piece,[0,-.48,0]));
  assert.ok(sample(piece,[.58,.2,0]));
  assert.ok(checkSurface(claySurface(clayVolume(piece.clay,piece.grid))));
  const beforeDetail=encodePieces([piece]);
  assert.ok(applyClayBrush(piece,[.7,0,0],brush('carve',{radius:.18,depth:.35,falloff:0,normal:[1,0,0]})));
  assert.ok(!sample(piece,[0,.2,0]));
  assert.ok(sample(piece,[0,-.48,0]));
  assert.ok(sample(piece,[-.58,.2,0]));
  assert.notEqual(encodePieces([piece]),beforeDetail);
  const restored=decodePieces(encodePieces([piece]))[0];
  const surface=claySurface(clayVolume(piece.clay,piece.grid));
  assert.ok(checkSurface(surface));
  assert.deepEqual(stlOf(surface,80),stlOf(claySurface(clayVolume(restored.clay,restored.grid)),80));
});

test('straight drill makes a through-hole without growing the field or removing remote material',()=>{
  const p=makeClayBase('cylinder',0,[1.6,2,1.6]),before=encodePieces([p]),grid=structuredClone(p.grid);
  const opts={tool:'drill',radius:.18,strength:1,falloff:0,normal:[0,1,0]};
  assert.equal(applyClayBrush(p,[0,1,0],opts),true);
  assert.deepEqual(p.grid,grid);
  for(const y of [-.9,-.5,0,.5,.9])assert.equal(sample(p,[0,y,0]),false);
  for(const y of [-.9,0,.9])assert.equal(sample(p,[.4,y,0]),true);
  assert.ok(checkSurface(claySurface(clayVolume(p.clay,p.grid))));
  const saved=encodePieces([p]);assert.deepEqual(decodePieces(saved)[0],p);
  assert.equal(applyClayBrush(p,[0,1,0],opts),false);
  assert.notEqual(saved,before);
  assert.equal(brushFootprintRadius('drill',.18,1,0),.18);
});
test('drill supports mirrored bores and rejects missing normals without changing the piece',()=>{
  const p=makeClayBase('cube',0,[2,2,2]),before=encodePieces([p]);
  assert.throws(()=>applyClayBrush(p,[.4,1,0],{tool:'drill',radius:.18,strength:1,falloff:0}),/superficie/);
  assert.equal(encodePieces([p]),before);
  assert.equal(applyClayBrush(p,[.4,1,0],{tool:'drill',radius:.18,strength:1,falloff:0,normal:[0,1,0],symmetry:'x'}),true);
  for(const y of [-.9,0,.9]){
    assert.equal(sample(p,[.4,y,0]),false);assert.equal(sample(p,[-.4,y,0]),false);
    assert.equal(sample(p,[0,y,0]),true);
  }
});
