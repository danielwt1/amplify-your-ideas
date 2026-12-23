import type {Volume} from './geometry.ts';
import type {ClayGrid,Piece} from './sculpture.ts';

export type SurfaceReference={grid:ClayGrid;encoded:string;tags?:string;roots?:string};
const unit=4096,limit=2*unit;
const cache=new Map<string,Int16Array>();
const bytesToBase64=(bytes:Uint8Array)=>{
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw);
};

/** Store a narrow band in cell units. Interior/exterior distances beyond two
 * cells do not affect crossing edges. The sign always follows saved material. */
export function quantizeSurfaceField(volume:Volume,signed:Float32Array,pitch:number) {
  if(signed.length!==volume.cells.length||!Number.isFinite(pitch)||pitch<=0)throw Error('Campo de unión inválido.');
  return Int16Array.from(signed,(n,i)=>{
    if(!Number.isFinite(n))throw Error('Campo de unión inválido.');
    return (volume.cells[i]?-1:1)*Math.max(1,Math.min(limit,Math.round(Math.abs(n/pitch)*unit)));
  });
}
export const unpackSurfaceField=(values:Int16Array)=>Float32Array.from(values,n=>n/unit);

/** Run-length blocks plus literal blocks, little endian. Long uniform runs
 * compress the narrow band without lossy changes to its quantized values. */
export function encodeSurfaceField(values:Int16Array):string {
  const out=new Uint8Array(values.length*4+4),data=new DataView(out.buffer);
  let i=0,p=0;
  const run=(start:number)=>{
    let end=start+1;
    while(end<values.length&&end-start<32767&&values[end]===values[start])end++;
    return end-start;
  };
  while(i<values.length){
    const n=run(i);
    if(n>=3){data.setUint16(p,n|0x8000,true);data.setInt16(p+2,values[i],true);p+=4;i+=n;continue;}
    const start=i;
    i+=n;
    while(i<values.length&&i-start<32765){const next=run(i);if(next>=3)break;i+=next;}
    const count=i-start;
    data.setUint16(p,count,true);p+=2;
    for(let j=start;j<i;j++,p+=2)data.setInt16(p,values[j],true);
  }
  return bytesToBase64(out.subarray(0,p));
}
export function decodeSurfaceField(encoded:string,count:number):Int16Array {
  if(!Number.isInteger(count)||count<1||count>128**3||typeof encoded!=='string'||encoded.length>8_000_000)throw Error('Referencia de superficie inválida.');
  const prior=cache.get(encoded);
  if(prior&&prior.length===count)return prior;
  const raw=atob(encoded),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),data=new DataView(bytes.buffer);
  const result=new Int16Array(count);
  let p=0,i=0;
  while(p<bytes.length){
    if(p+2>bytes.length)throw Error('Referencia de superficie inválida.');
    const head=data.getUint16(p,true);p+=2;
    const n=head&0x7fff,repeat=Boolean(head&0x8000);
    if(!n||i+n>count||p+(repeat?2:n*2)>bytes.length)throw Error('Referencia de superficie inválida.');
    if(repeat){result.fill(data.getInt16(p,true),i,i+n);p+=2;i+=n;}
    else for(let end=i+n;i<end;i++,p+=2)result[i]=data.getInt16(p,true);
  }
  if(i!==count||!result.some(n=>n<0)||result.some(n=>!n||Math.abs(n)>limit))throw Error('Referencia de superficie inválida.');
  cache.set(encoded,result);if(cache.size>2)cache.delete(cache.keys().next().value!);
  return result;
}
export function referenceOffset(reference:ClayGrid,current:ClayGrid){
  if(Math.abs(reference.pitch-current.pitch)>1e-9)return undefined;
  const offset=reference.origin.map((n,i)=>(n-current.origin[i])/current.pitch);
  if(offset.some((n,i)=>n< -1e-7||Math.abs(n-Math.round(n))>1e-6||Math.round(n)+reference.dimensions[i]>current.dimensions[i]))return undefined;
  return offset.map(Math.round);
}


const tagValues=[0,1,2,3,128];
/** Three bits per sample, independent of the distances. Existing A/B tags
 * are preserved; generated material has its own code. */
export function encodeReferenceTags(tags:Uint8Array):string {
  const bytes=new Uint8Array(Math.ceil(tags.length*3/8));
  for(let i=0;i<tags.length;i++){
    const value=tagValues.indexOf(tags[i]);
    if(value<0)throw Error('Mapa de unión inválido.');
    const bit=i*3,index=bit>>3,shift=bit&7;
    bytes[index]|=value<<shift;
    if(shift>5)bytes[index+1]|=value>>(8-shift);
  }
  return bytesToBase64(bytes);
}
export function decodeReferenceTags(encoded:string,count:number):Uint8Array {
  if(typeof encoded!=='string'||!Number.isInteger(count)||count<1||count>128**3||
     encoded.length!==Math.ceil(Math.ceil(count*3/8)/3)*4)throw Error('Mapa de unión inválido.');
  const raw=atob(encoded);
  if(raw.length!==Math.ceil(count*3/8))throw Error('Mapa de unión inválido.');
  const tags=new Uint8Array(count);
  for(let i=0;i<count;i++){
    const bit=i*3,index=bit>>3,shift=bit&7;
    const n=((raw.charCodeAt(index)|(shift>5?raw.charCodeAt(index+1)<<8:0))>>shift)&7;
    if(n>=tagValues.length)throw Error('Mapa de unión inválido.');
    tags[i]=tagValues[n];
  }
  return tags;
}
/** The colors describe material inherited from the baseline, not authorship
 * of later gestures. New occupied samples are generated, removed cells empty. */
export function editedReferenceTags(piece:Piece):Uint8Array|undefined {
  const ref=piece.surfaceReference,grid=piece.grid,cells=piece.clay;
  if(!ref?.tags||!grid||!cells)return undefined;
  const offset=referenceOffset(ref.grid,grid);if(!offset)return undefined;
  const [w,h,d]=ref.grid.dimensions,[width,,depth]=grid.dimensions;
  const old=decodeReferenceTags(ref.tags,w*h*d);
  const tags=Uint8Array.from(cells,n=>n?128:0);
  for(let y=0;y<h;y++)for(let z=0;z<d;z++){
    const i=(y*d+z)*w,j=((y+offset[1])*depth+z+offset[2])*width+offset[0];
    for(let x=0;x<w;x++)if(cells[j+x]&&old[i+x])tags[j+x]=old[i+x];
  }
  return tags;
}

/** Sparse canonical edge roots, 4-byte lattice edge key + 2-byte fraction.
 * Fractions avoid exact endpoints; the same root is reused after padding. */
export function edgeRootKey(w:number,d:number,ax:number,ay:number,az:number,bx:number,by:number,bz:number){
  return ((ay*d+az)*w+ax)*27+(bx-ax+1)+3*(by-ay+1)+9*(bz-az+1);
}
export function encodeEdgeRoots(roots:Map<number,number>){
  const bytes=new Uint8Array(roots.size*6),view=new DataView(bytes.buffer);
  let i=0;for(const [key,fraction] of roots){view.setUint32(i,key,true);view.setUint16(i+4,fraction,true);i+=6;}
  return bytesToBase64(bytes);
}
const rootCache=new Map<string,{roots:Map<number,number>;count:number}>();
export function decodeEdgeRoots(encoded:string,count:number){
 if(!Number.isInteger(count)||count<1||count>128**3||typeof encoded!=='string'||encoded.length>6_000_000)throw Error('Raíces de unión inválidas.');
 const previous=rootCache.get(encoded);if(previous?.count===count)return previous.roots;
 const raw=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),view=new DataView(raw.buffer),roots=new Map<number,number>();
 if(raw.length%6||raw.length/6>count*7)throw Error('Raíces de unión inválidas.');
 for(let i=0;i<raw.length;i+=6){const k=view.getUint32(i,true),v=view.getUint16(i+4,true);if(k>=count*27||!v||v===65535||roots.has(k))throw Error('Raíces de unión inválidas.');roots.set(k,v);}
 rootCache.set(encoded,{roots,count});if(rootCache.size>2)rootCache.delete(rootCache.keys().next().value!);return roots;
}
