export const paintSize=512;
export type Rect={x:number;y:number;width:number;height:number};
export type Placement={x:number;y:number;scale:number;angle:number};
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
export function fitPlacement(rect:Rect,p:Placement):Placement {
  const angle=Math.max(-180,Math.min(180,p.angle));
  const rad=angle*Math.PI/180;
  const w=Math.abs(Math.cos(rad))*rect.width+Math.abs(Math.sin(rad))*rect.height;
  const h=Math.abs(Math.sin(rad))*rect.width+Math.abs(Math.cos(rad))*rect.height;
  const scale=Math.min(Math.max(.25,p.scale),2,paintSize/w,paintSize/h);
  return {angle,scale,x:Math.min(paintSize-w*scale/2,Math.max(w*scale/2,p.x)),
    y:Math.min(paintSize-h*scale/2,Math.max(h*scale/2,p.y))};
}
export function contains(rect:Rect,p:Placement,point:{x:number;y:number}):boolean {
  const angle=-p.angle*Math.PI/180,dx=point.x-p.x,dy=point.y-p.y;
  return Math.abs(Math.cos(angle)*dx-Math.sin(angle)*dy)<=rect.width*p.scale/2 &&
    Math.abs(Math.sin(angle)*dx+Math.cos(angle)*dy)<=rect.height*p.scale/2;
}
export function corners(rect:Rect,p:Placement) {
  const rad=p.angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x:p.x+(x*rect.width*c-y*rect.height*s)*p.scale/2,y:p.y+(x*rect.width*s+y*rect.height*c)*p.scale/2}));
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
  if(e.mask!==undefined&&(!Array.isArray(e.mask)||e.mask.length<3||e.mask.length>4096||e.mask.some(v=>!v||!Number.isFinite(v.x)||!Number.isFinite(v.y)||v.x<0||v.y<0||v.x>r.width||v.y>r.height)))return false;
  const fit=fitPlacement(r,p);
  if(Math.abs(fit.x-p.x)>.0001||Math.abs(fit.y-p.y)>.0001||Math.abs(fit.scale-p.scale)>.0001)return false;
  if(e.mode==='paste') {
    if(!e.pixels||e.pixels.width!==r.width||e.pixels.height!==r.height)return false;
    try {decodeBlock(e.pixels);}catch{return false;}
  } else if(e.pixels!==undefined)return false;
  return true;
}
