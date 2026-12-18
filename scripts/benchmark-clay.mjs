import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
import { applyClayBrush, clayFrom, clayVolume, encodePieces, joinedPiece, makeClayBase, newPiece } from '../src/sculpture.ts';
import { claySurface } from '../src/clay-surface.ts';
import { assemble } from '../src/assembly.ts';

const legacy = newPiece('cylinder', 0);
legacy.clay = clayFrom('cylinder');
const detail = makeClayBase('cylinder', 0, [1.28, 1.4, 1.28]);
const sphere = makeClayBase('sphere', 1);
const combined = assemble([detail, sphere].map(piece => ({ piece, offset: 0 })));
const union = joinedPiece(combined.volume, combined.origin, combined.pitch);
const surface = piece => claySurface(clayVolume(piece.clay, piece.grid));
const percentile = (values, q) => values.toSorted((a, b) => a - b)[Math.ceil(values.length*q)-1];
console.log(JSON.stringify({ node: process.version, cpu: cpus()[0]?.model }));
for (const [name, piece] of [['legacy', legacy], ['detail', detail], ['union', union]]) {
  for(let i=0;i<20;i++) surface(piece);
  const timings = [];
  let triangles = 0;
  for (let i=0;i<50;i++) {
    const start = performance.now();
    triangles = surface(piece).indices.length/3;
    timings.push(performance.now()-start);
  }
  console.log(JSON.stringify({ name, grid: piece.grid?.dimensions ?? [28,28,28], cells: piece.clay.byteLength, serializedBytes: Buffer.byteLength(encodePieces([piece])), triangles, meshP50: percentile(timings,.5), meshP95: percentile(timings,.95) }));
}
for (const [name, piece] of [['detail', detail], ['union', union]]) {
  const timings = [], start = performance.now();
  const initialHeap = process.memoryUsage();
  let edits = 0;
  while (performance.now()-start < 10000) {
    const tick = performance.now();
    const tool = edits % 2 ? 'carve' : 'add';
    const theta = (Math.floor(edits/2)%40)*Math.PI/20;
    const center = [.64*Math.cos(theta), .12, .64*Math.sin(theta)];
    applyClayBrush(piece, center, { tool, radius: .22, strength: .7, falloff: .5, normal: [Math.cos(theta),0,Math.sin(theta)] });
    surface(piece);
    timings.push(performance.now()-tick);
    edits++;
  }
  const elapsed = performance.now()-start;
  const finalHeap = process.memoryUsage();
  console.log(JSON.stringify({ name, elapsed, edits, p50: percentile(timings,.5), p95: percentile(timings,.95), updatesPerSecond: edits*1000/elapsed, rssStart: initialHeap.rss, rssEnd: finalHeap.rss, heapStart: initialHeap.heapUsed, heapEnd: finalHeap.heapUsed }));
}
