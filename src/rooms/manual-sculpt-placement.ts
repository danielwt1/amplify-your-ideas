import { groupField } from '../source-field.ts';
import { claySurface, type EdgeRefinement } from '../clay-surface.ts';
import { countComponents, type Volume } from '../geometry.ts';
import { checkSurface, type Surface } from '../mesh.ts';
import { inspectPrint } from '../print-check.ts';

import { placedRoundPieces, type PlacementSource, type RoundPlacement } from './manual-placement-pose.ts';

/** Place sealed groups, never individual pieces. Offsets translate the original
 * world poses; no normalization, resizing or geometry mutation occurs. */
export function defaultRoundPlacement(originals: readonly PlacementSource[]): RoundPlacement[] {
  let right = 0;
  return originals.map(({slot,pieces}, i) => {
    const {size,center} = groupField(pieces);
    const x = i ? right + size[0]/2 - Math.min(.15,size[0]*.15) : 0;
    right = x + size[0]/2;
    return {slot,offset:[x-center[0],size[1]/2-center[1],-center[2]]};
  });
}

/** Direct N-way hard union of the original continuous fields. No pairwise
 * intermediate remesh, no connector, no movement invented by the engine. */
export function fusePlacedRound(originals: readonly PlacementSource[], placements: readonly RoundPlacement[], pedestal=false): Surface {
  const sources = placedRoundPieces(originals,placements).map(({slot,pieces})=>({slot,...groupField(pieces)}));
  if (sources.length<2||sources.length>4) throw new Error('Se necesitan de dos a cuatro aportes.');
  const min=[0,1,2].map(axis=>Math.min(...sources.map(s=>s.center[axis]-s.size[axis]/2)));
  const max=[0,1,2].map(axis=>Math.max(...sources.map(s=>s.center[axis]+s.size[axis]/2)));
  // A deliberately visible, low pedestal is a deterministic alternative to a
  // destructive organic bridge. Original groups remain independent inputs.
  const floor=min[1], top=floor+.19, baseBottom=floor-.22;
  if(pedestal){min[0]-=.12;max[0]+=.12;min[2]-=.12;max[2]+=.12;min[1]=baseBottom;}
  const base=(x:number,y:number,z:number)=>pedestal?Math.max(min[0]-x,x-max[0],baseBottom-y,y-top,min[2]-z,z-max[2]):Infinity;
  const span=max.map((n,i)=>n-min[i]);
  // A large gap must not silently destroy the resolution of every source.
  const pitch=Math.max(.025,Math.max(...span)/(pedestal?88:112));
  if(pitch>.09)throw new Error('Los aportes están demasiado separados para preservar el detalle. Acércalos.');
  const dims=span.map(n=>Math.ceil(n/pitch)+6);
  const origin=min.map(n=>n-3*pitch);
  const [width,height,depth]=dims;
  const volume:Volume={width,height,depth,cells:new Uint8Array(width*height*depth)};
  const signed=new Float32Array(volume.cells.length);
  const masks=new Uint8Array(volume.cells.length);
  const counts=new Uint32Array(sources.length), exclusive=new Uint32Array(sources.length);
  const sample=(x:number,y:number,z:number)=>{
    const px=origin[0]+(x+.5)*pitch,py=origin[1]+(y+.5)*pitch,pz=origin[2]+(z+.5)*pitch;
    let d=base(px,py,pz);
    for(const source of sources)d=Math.min(d,source.sample(px,py,pz));
    return d;
  };
  let i=0;
  for(let y=0;y<height;y++)for(let z=0;z<depth;z++)for(let x=0;x<width;x++,i++){
    let mask=0;
    const px=origin[0]+(x+.5)*pitch,py=origin[1]+(y+.5)*pitch,pz=origin[2]+(z+.5)*pitch;
    const baseField=base(px,py,pz);let d=baseField;
    for(let j=0;j<sources.length;j++){
      const field=sources[j].sample(px,py,pz);
      d=Math.min(d,field);
      if(field<0){mask|=1<<j;counts[j]++;}
    }
    signed[i]=d;masks[i]=mask;volume.cells[i]=Number(d<0);
    if(baseField>=0&&mask&&!(mask&(mask-1)))exclusive[Math.log2(mask)]++;
  }
  const missing=sources.filter((_,j)=>!counts[j]||exclusive[j]<.05*counts[j]);
  if(missing.length)throw new Error('Aporte demasiado oculto o fino: '+missing.map(s=>s.slot).join(', ')+'. Ajusta su posición.');
  if(countComponents(volume)!==1){
    // Identify groups isolated from the others on the same occupancy lattice.
    const joined=new Uint8Array(sources.length);
    const link=(a:number,b:number)=>{
      for(let j=0;j<sources.length;j++)if(a&(1<<j))joined[j]|=b&~(1<<j);
      for(let j=0;j<sources.length;j++)if(b&(1<<j))joined[j]|=a&~(1<<j);
    };
    for(let y=0;y<height;y++)for(let z=0;z<depth;z++)for(let x=0;x<width;x++){
      const k=(y*depth+z)*width+x,m=masks[k];if(!m)continue;
      link(m,m);if(x+1<width)link(m,masks[k+1]);if(z+1<depth)link(m,masks[k+width]);if(y+1<height)link(m,masks[k+width*depth]);
    }
    let reachable=1;
    for(let k=0;k<sources.length;k++)for(let j=0;j<sources.length;j++)if(reachable&(1<<j))reachable|=joined[j];
    const separate=sources.filter((_,j)=>!(reachable&(1<<j))).map(s=>s.slot);
    throw new Error(separate.length?'Acerca los aportes '+separate.join(', ')+' al grupo de '+sources[0].slot+'.':'Hay fragmentos separados dentro de los aportes. Ajusta el encaje o revisa los originales.');
  }
  const refinement:EdgeRefinement={key:'manual-round',root(ax,ay,az,bx,by,bz,t){
    if([ax,bx].some(n=>n<0||n>=width)||[ay,by].some(n=>n<0||n>=height)||[az,bz].some(n=>n<0||n>=depth))return t;
    const inside=sample(ax,ay,az)<0;
    if(inside===(sample(bx,by,bz)<0))return t;
    let lo=0,hi=1;
    for(let k=0;k<12;k++){const m=(lo+hi)/2;if((sample(ax+(bx-ax)*m,ay+(by-ay)*m,az+(bz-az)*m)<0)===inside)lo=m;else hi=m;}
    return Math.max(.005,Math.min(.995,(lo+hi)/2));
  }};
  let lattice=claySurface(volume,signed,refinement);
  if(!checkSurface(lattice))lattice=claySurface(volume,signed);
  const surface={indices:lattice.indices,positions:lattice.positions.map((v,j)=>v*pitch+origin[j%3])};
  if(!checkSurface(surface)||!inspectPrint(surface,65).ok)throw new Error('La unión manual no genera una superficie cerrada imprimible. Ajusta los apoyos.');
  return surface;
}
