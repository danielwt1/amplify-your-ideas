// Reproduce the *online* reveal, public artifact and STL without touching AWS.
// Usage: node scripts/prepare-release-sample.mjs <output-directory>
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {makeClayBase,encodePieces} from '../src/sculpture.ts';
import {composeSculptureRound} from '../src/rooms/sculpt-round-composition.ts';
import {integratedMaterialBudget} from '../src/fusion-seam-budget.ts';
import {encodeSurface,decodeSurface} from '../src/gallery/artifacts.ts';
import {inspectPrint} from '../src/print-check.ts';
import {stlOf} from '../src/mesh.ts';

const out=resolve(process.argv[2]??'release-sample');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const a=makeClayBase('cylinder',0,[2,.45,2]),b=makeClayBase('cone',0,[1.5,1.5,1.5]);
a.id='release-sample-a';b.id='release-sample-b';
const contributions=[{slot:'A',name:'Artista A',project:encodePieces([a])},{slot:'B',name:'Artista B',project:encodePieces([b])}];
const result=composeSculptureRound(contributions,['A','B']);
assert.ok(result.surface,result.error);assert.equal(result.method,'integrated');
assert.equal(result.originals.length,2);
assert.ok(result.materialStages?.length===1);
assert.ok(result.materialStages[0].ratio<=integratedMaterialBudget);
assert.deepEqual(result.originals.map(x=>x.project),contributions.map(x=>x.project));
const preflight=inspectPrint(result.surface,65);assert.ok(preflight.ok,preflight.errors.join('; '));
const stl=Buffer.from(stlOf(result.surface,65));
const reverse=composeSculptureRound([...contributions].reverse(),['B','A']);
assert.ok(reverse.surface,reverse.error);
assert.equal(hash(Buffer.from(stlOf(reverse.surface,65))),hash(stl),'arrival order changed STL');
const artifact=encodeSurface(result.surface);const decoded=decodeSurface(artifact);
assert.deepEqual(decoded.indices,result.surface.indices);
assert.deepEqual(decoded.positions,result.surface.positions.map(Math.fround));
const report={method:result.method,heightMm:65,materialStages:result.materialStages,preflight,
  stlSha256:hash(stl),publicArtifactSha256:hash(artifact),arrivalOrderDeterministic:true,
  physicalPrintVerified:false,notes:'Sampled volume metric, not physical mass. Check supports, wall thickness, intersections and adhesion in a printer-specific slicer.'};
mkdirSync(out,{recursive:true});
writeFileSync(resolve(out,'release-sculpture.stl'),stl);
writeFileSync(resolve(out,'sculptor-a.json'),contributions[0].project);
writeFileSync(resolve(out,'sculptor-b.json'),contributions[1].project);
writeFileSync(resolve(out,'public-mesh.txt'),artifact);
writeFileSync(resolve(out,'release-sculpture-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
