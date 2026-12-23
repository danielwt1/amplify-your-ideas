import {presentationStyle,type Presentation} from './presentation.ts';
import { checkSurface, type Surface } from '../mesh.ts';

const invalid=()=>new Error('La obra contiene datos inválidos o supera el tamaño permitido.');
const base64=(data:Uint8Array)=>{
  let value='';
  for(let i=0;i<data.length;i+=16384)value+=String.fromCharCode(...data.subarray(i,i+16384));
  return btoa(value);
};
function bytes(value:string,max:number) {
  if(!value||value.length>max||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw invalid();
  return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
}
function validateSurface(s:Surface) {
  const v=s.positions.length/3,f=s.indices.length/3;
  if(!Number.isInteger(v)||v<4||v>100000||!Number.isInteger(f)||f<4||f>200000 ||
    s.positions.some(n=>!Number.isFinite(n)||Math.abs(n)>=16384)||
    s.indices.some(n=>!Number.isInteger(n)||n<0||n>=v))throw invalid();
  for(let i=0;i<s.indices.length;i+=3){
    const [a,b,c]=s.indices.slice(i,i+3).map(x=>x*3);
    const [ux,uy,uz]=[0,1,2].map(k=>s.positions[b+k]-s.positions[a+k]);
    const [vx,vy,vz]=[0,1,2].map(k=>s.positions[c+k]-s.positions[a+k]);
    if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)===0)throw invalid();
  }
  if(!checkSurface(s))throw invalid();
}
export function encodeSurface(s:Surface) {
  const stored={positions:s.positions.map(Math.fround),indices:s.indices};
  validateSurface(stored);
  const data=new Uint8Array(12+stored.positions.length*4+stored.indices.length*4);
  data.set([83,86,49,77]);const view=new DataView(data.buffer);
  view.setUint32(4,stored.positions.length/3,true);view.setUint32(8,stored.indices.length/3,true);
  stored.positions.forEach((n,i)=>view.setFloat32(12+4*i,n,true));
  stored.indices.forEach((n,i)=>view.setUint32(12+4*(stored.positions.length+i),n,true));
  return base64(data);
}
export function decodeSurface(value:string):Surface {
  const data=bytes(value,5000000);
  if(data.length<12||data.slice(0,4).join(',')!=='83,86,49,77')throw invalid();
  const view=new DataView(data.buffer),v=view.getUint32(4,true),f=view.getUint32(8,true);
  if(v<4||v>100000||f<4||f>200000||data.length!==12+12*(v+f))throw invalid();
  const s={positions:Array.from({length:v*3},(_,i)=>view.getFloat32(12+i*4,true)),
    indices:Array.from({length:f*3},(_,i)=>view.getUint32(12+(v*3+i)*4,true))};
  validateSurface(s);return s;
}
/** Keep only raster-bearing chunks; metadata/trailing bytes never enter public payloads. */
export function sanitizePng(value:string,side:number,max:number,strip=false):string {
  const d=bytes(value,max),view=new DataView(d.buffer);
  if(d.length<45||d.slice(0,8).join(',')!=='137,80,78,71,13,10,26,10')throw invalid();
  const chunks=[d.slice(0,8)];let offset=8,found=false,ended=false;
  while(offset+12<=d.length){
    const len=view.getUint32(offset),end=offset+12+len,tag=String.fromCharCode(...d.slice(offset+4,offset+8));
    if(end>d.length)throw invalid();
    if(offset===8){
      if(tag!=='IHDR'||len!==13||view.getUint32(offset+8)!==side||view.getUint32(offset+12)!==side||
        d[offset+16]!==8||![2,6].includes(d[offset+17])||d[offset+18]||d[offset+19]||d[offset+20])throw invalid();
      chunks.push(d.slice(offset,end));
    }else if(tag==='IDAT'){found||=len>0;chunks.push(d.slice(offset,end));}
    else if(tag==='IEND'&&len===0&&found&&end===d.length){chunks.push(d.slice(offset,end));ended=true;break;}
    else if(!strip||!/[a-z]/.test(tag[0]))throw invalid();
    offset=end;
  }
  if(!ended)throw invalid();
  if(!strip)return value;
  const clean=new Uint8Array(chunks.reduce((sum,c)=>sum+c.length,0));let pos=0;
  for(const c of chunks){clean.set(c,pos);pos+=c.length;}
  return base64(clean);
}
export function pngUrl(value:string,side:number) {
  return 'data:image/png;base64,'+sanitizePng(value,side,side===128?100000:1500000);
}
const canvas=(side:number)=>{const c=document.createElement('canvas');c.width=c.height=side;return c;};
const png=(c:HTMLCanvasElement)=>sanitizePng(c.toDataURL('image/png').split(',')[1],c.width,c.width===128?100000:1500000,true);
export type PublicationDraftArtifact={kind:'painting';pixels:ImageData}|{kind:'sculpture';surface:Surface};
/** Deterministic raster preview of the exact mesh, with independent floating depth ordering. */
export function drawSurface(c:HTMLCanvasElement,s:Surface,yaw=.65,pitch=.28,preset:Presentation='studio') {
  const style=presentationStyle(preset);const rgb=[style.material>>16,(style.material>>8)&255,style.material&255];
  const ctx=c.getContext('2d')!;const projected:number[][]=[];
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  for(let i=0;i<s.positions.length;i+=3){
    const [x,y,z]=s.positions.slice(i,i+3),a=x*cy-z*sy,b=x*sy+z*cy;
    const u=a,v=-(y*cp-b*sp),w=y*sp+b*cp;projected.push([u,v,w]);
    minX=Math.min(minX,u);maxX=Math.max(maxX,u);minY=Math.min(minY,v);maxY=Math.max(maxY,v);
  }
  const scale=.82*Math.min(c.width/Math.max(maxX-minX,1e-6),c.height/Math.max(maxY-minY,1e-6));
  for(const p of projected){p[0]=(p[0]-(minX+maxX)/2)*scale+c.width/2;p[1]=(p[1]-(minY+maxY)/2)*scale+c.height/2;}
  const order=Array.from({length:s.indices.length/3},(_,i)=>i*3);
  const depth=(i:number)=>projected[s.indices[i]][2]+projected[s.indices[i+1]][2]+projected[s.indices[i+2]][2];
  order.sort((a,b)=>depth(a)-depth(b));ctx.fillStyle=style.background;ctx.fillRect(0,0,c.width,c.height);
  for(const i of order){
    const [a,b,d]=s.indices.slice(i,i+3).map(j=>projected[j]);
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=(b[2]-a[2])*scale,vx=d[0]-a[0],vy=d[1]-a[1],vz=(d[2]-a[2])*scale;
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const [lx,ly,lz]=preset==='studio'?[.25,.45,.86]:style.direction;
    const shade=style.shade+(1-style.shade)*Math.abs((nx*lx-ny*ly+nz*lz)/(Math.hypot(nx,ny,nz)*(preset==='studio'?1:Math.hypot(lx,ly,lz))));
    ctx.fillStyle=`rgb(${rgb.map(n=>Math.round(n*shade)).join(',')})`;
    ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(d[0],d[1]);ctx.closePath();ctx.fill();
  }
}
export function encodeArtifact(d:PublicationDraftArtifact,preset:Presentation='studio') {
  const small=canvas(128);
  if(d.kind==='painting'){
    if(d.pixels.width!==512||d.pixels.height!==512)throw invalid();
    const full=canvas(512);full.getContext('2d')!.putImageData(d.pixels,0,0);
    const ctx=small.getContext('2d')!;
    if(preset==='studio')ctx.drawImage(full,0,0,128,128);
    else {ctx.fillStyle=presentationStyle(preset).background;ctx.fillRect(0,0,128,128);ctx.drawImage(full,8,8,112,112);}
    return {artifact:png(full),thumbnail:png(small)};
  }
  const artifact=encodeSurface(d.surface);drawSurface(small,decodeSurface(artifact),.65,.28,preset);
  return {artifact,thumbnail:png(small)};
}
