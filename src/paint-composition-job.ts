import { reframePaint, mixPaint, softenPaintEdges } from './composition.ts';
export type CompositionJob = { a: Uint8ClampedArray; b: Uint8ClampedArray; width:number;height:number; creative:boolean; balance:number;blend:'average'|'multiply'|'screen';smooth:boolean };
export function composePaint(job:CompositionJob){
  const {width,height}=job;
  const sourceA=job.creative?reframePaint(job.a,width,height):job.a;
  const sourceB=job.creative?reframePaint(job.b,width,height):job.b;
  const mixed=mixPaint(sourceA,sourceB,job.balance,job.blend);
  return {sourceA,sourceB,pixels:job.smooth?softenPaintEdges(mixed,width,height):mixed};
}
