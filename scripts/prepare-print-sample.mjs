// Generate a reproducible A/B sculpture with the same fusion and STL
// functions as the workshop. No dependency on browser or a printer.
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {makeClayBase,encodePieces} from '../src/sculpture.ts';
import {artisticFusion} from '../src/artistic-fusion.ts';
import {inspectPrint} from '../src/print-check.ts';
import {stlOf} from '../src/mesh.ts';
const out=resolve(process.argv[2]??'print-sample');
mkdirSync(out,{recursive:true});
const a=makeClayBase('cylinder',0,[2,.45,2]);
const b=makeClayBase('cone',0,[1.5,1.5,1.5]);
const fused=artisticFusion([a],[b],'organic',.5,.65);
const report=inspectPrint(fused.surface,65);
if(!report.ok)throw Error(report.errors.join('; '));
const stl=Buffer.from(stlOf(fused.surface,65));
const details={...report,mode:'organic',heightMm:65,retainedSamples:{A:(fused.contributionA+fused.shared)/fused.sourceCounts[0],B:(fused.contributionB+fused.shared)/fused.sourceCounts[1]},generatedSamples:fused.added,pitch:fused.pitch,refinedEdges:fused.refinedEdges,rootResidual:fused.rootResidual,sha256:createHash('sha256').update(stl).digest('hex')};
writeFileSync(resolve(out,'shadowverse-print-sample.stl'),stl);
writeFileSync(resolve(out,'shadowverse-print-report.json'),JSON.stringify(details,null,2)+'\n');
writeFileSync(resolve(out,'sculptor-a.json'),encodePieces([a]));writeFileSync(resolve(out,'sculptor-b.json'),encodePieces([b]));
console.log(JSON.stringify(details,null,2));
