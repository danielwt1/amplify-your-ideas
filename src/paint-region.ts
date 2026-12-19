export const paintSize=512;
export type Rect={x:number;y:number;width:number;height:number};
export type Placement={x:number;y:number;scale:number;angle:number;stretch?:number;shear?:number;flipX?:boolean;flipY?:boolean};
export type PixelBlock={width:number;height:number;encoding:'raw'|'runs';data:string};
export type RegionEdit={tool:'region';source:Rect;placement:Placement;mode:'move'|'duplicate'|'paste';pixels?:PixelBlock;mask?:{x:number;y:number}[]};

export function regionBetween(a:{x:number;y:number},b:{x:number;y:number}):Rect {
  const x=Math.max(0,Math.min(paintSize,Math.floor(Math.min(a.x,b.x))));
  const y=Math.max(0,Math.min(paintSize,Math.floor(Math.min(a.y,b.y))));
  const right=Math.max(x,Math.min(paintSize,Math.ceil(Math.max(a.x,b.x))));
  const bottom=Math.max(y,Math.min(paintSize,Math.ceil(Math.max(a.y,b.y))));
  return {x,y,width:right-x,height:bottom-y};
}
export function originalPlacement(rect:Rect):Placement {
  return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,scale:1,angle:0};
}
/** Affine transform shared by preview, hit testing and replay. */
export function placementMatrix(p:Placement):[number,number,number,number,number,number] {
  const r=p.angle*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  const x=p.scale*(p.stretch??1)*(p.flipX?-1:1),y=p.scale*(p.flipY?-1:1),k=p.shear??0;
  return [c*x,s*x,(c*k-s)*y,(s*k+c)*y,p.x,p.y];
}
export function corners(rect:Rect,p:Placement) {
  const [a,b,c,d,x,y]=placementMatrix(p);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>({x:x+(a*u*rect.width+c*v*rect.height)/2,y:y+(b*u*rect.width+d*v*rect.height)/2}));
}
export function fitPlacement(rect:Rect,p:Placement):Placement {
  const angle=Math.max(-180,Math.min(180,p.angle)),q={...p,angle,scale:1};
  const [a,b,c,d]=placementMatrix(q);
  const w=Math.abs(a)*rect.width+Math.abs(c)*rect.height,h=Math.abs(b)*rect.width+Math.abs(d)*rect.height;
  const scale=Math.min(Math.max(.25,p.scale),2,paintSize/w,paintSize/h);
  return {...p,angle,scale,x:Math.min(paintSize-w*scale/2,Math.max(w*scale/2,p.x)),y:Math.min(paintSize-h*scale/2,Math.max(h*scale/2,p.y))};
}
export function contains(rect:Rect,p:Placement,point:{x:number;y:number}):boolean {
  const [a,b,c,d,x,y]=placementMatrix(p),det=a*d-b*c,dx=point.x-x,dy=point.y-y;
  return Math.abs((d*dx-c*dy)/det)<=rect.width/2 && Math.abs((-b*dx+a*dy)/det)<=rect.height/2;
}
function base64(bytes:Uint8Array|Uint8ClampedArray) {
  let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);
}
export function encodeBlock(width:number,height:number,pixels:Uint8ClampedArray):PixelBlock {
  const runs:number[]=[];
  for(let i=0;i<pixels.length;) {
    let count=1;
    while(count<65535 && i+count*4<pixels.length && [0,1,2,3].every(c=>pixels[i+c]===pixels[i+count*4+c]))count++;
    runs.push(count>>8,count&255,pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);i+=count*4;
    if(runs.length>=pixels.length)return {width,height,encoding:'raw',data:base64(pixels)};
  }
  return {width,height,encoding:'runs',data:base64(Uint8Array.from(runs))};
}
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
export function decodeBlock(block:PixelBlock):Uint8ClampedArray {
  if(!block||!integer(block.width,1,paintSize)||!integer(block.height,1,paintSize)||typeof block.data!=='string'||
    block.data.length>Math.ceil(block.width*block.height*4/3)*4)throw new Error('Bloque de pintura inválido.');
  const bytes=Uint8Array.from(atob(block.data),c=>c.charCodeAt(0)),result=new Uint8ClampedArray(block.width*block.height*4);
  if(block.encoding==='raw') {if(bytes.length!==result.length)throw new Error('Bloque de pintura inválido.');result.set(bytes);return result;}
  if(block.encoding!=='runs'||bytes.length%6)throw new Error('Bloque de pintura inválido.');
  let offset=0;
  for(let i=0;i<bytes.length;i+=6) {
    const n=bytes[i]*256+bytes[i+1];
    if(!n||offset+n*4>result.length)throw new Error('Bloque de pintura inválido.');
    for(let j=0;j<n;j++,offset+=4)result.set(bytes.subarray(i+2,i+6),offset);
  }
  if(offset!==result.length)throw new Error('Bloque de pintura inválido.');
  return result;
}
export function validRegionEdit(value:unknown):value is RegionEdit {
  if(!value||typeof value!=='object')return false;
  const e=value as RegionEdit,r=e.source,p=e.placement;
  if(e.tool!=='region'||!['move','duplicate','paste'].includes(e.mode)||!r||!p||
    !integer(r.x,0,511)||!integer(r.y,0,511)||!integer(r.width,1,512-r.x)||!integer(r.height,1,512-r.y)||
    ![p.x,p.y,p.angle,p.scale].every(Number.isFinite)||p.scale<=0||p.scale>2||p.x<0||p.x>512||p.y<0||p.y>512||Math.abs(p.angle)>180)return false;
  if((p.stretch!==undefined&&(!Number.isFinite(p.stretch)||p.stretch<.5||p.stretch>2))||
    (p.shear!==undefined&&(!Number.isFinite(p.shear)||Math.abs(p.shear)>.75))||
    (p.flipX!==undefined&&typeof p.flipX!=='boolean')||(p.flipY!==undefined&&typeof p.flipY!=='boolean'))return false;
  if(e.mask!==undefined&&(!Array.isArray(e.mask)||e.mask.length<3||e.mask.length>4096||e.mask.some(v=>!v||!Number.isFinite(v.x)||!Number.isFinite(v.y)||v.x<0||v.y<0||v.x>r.width||v.y>r.height)))return false;
  const fit=fitPlacement(r,p);
  if(Math.abs(fit.x-p.x)>.0001||Math.abs(fit.y-p.y)>.0001||Math.abs(fit.scale-p.scale)>.0001)return false;
  if(e.mode==='paste') {
    if(!e.pixels||e.pixels.width!==r.width||e.pixels.height!==r.height)return false;
    try {decodeBlock(e.pixels);}catch{return false;}
  } else if(e.pixels!==undefined)return false;
  return true;
}
