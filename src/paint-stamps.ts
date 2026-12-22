import {decodeBlock,fitPlacement,originalPlacement,type PaintPoint,type PixelBlock,type RegionEdit} from './paint-region.ts';

export const stampLimit=6,stampSizeLimit=128;
export type CustomStamp={id:string;name:string;block:PixelBlock};
export function decodeStamps(raw:string):CustomStamp[]{
  if(raw.length>600_000)throw Error('Paleta de sellos demasiado grande.');
  const data:unknown=JSON.parse(raw);
  if(!Array.isArray(data)||data.length>stampLimit)throw Error('Paleta de sellos inválida.');
  const ids=new Set<string>();
  for(const v of data){
    if(!v||typeof v.id!=='string'||!v.id||v.id.length>64||ids.has(v.id)||typeof v.name!=='string'||!v.name||v.name.length>40||!v.block||v.block.width>stampSizeLimit||v.block.height>stampSizeLimit)throw Error('Sello inválido.');
    if(!decodeBlock(v.block).some((n,i)=>i%4===3&&n))throw Error('Sello vacío.');
    ids.add(v.id);
  }
  return data;
}
/** A stamp persists as the established self-contained region paste operation,
 * so deleting the original stamp palette won't modify existing artwork. */
export function stampEdit(stamp:CustomStamp,point:PaintPoint,scale=1):RegionEdit {
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||!Number.isFinite(scale)||scale<=0||scale>2)throw Error('Posición o tamaño de sello inválido.');
  const {width,height}=stamp.block;
  const source={x:0,y:0,width,height};
  return {tool:'region',source,placement:fitPlacement(source,{...originalPlacement(source),x:point.x,y:point.y,scale}),mode:'paste',pixels:stamp.block};
}
