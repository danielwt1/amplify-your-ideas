import {logicalPaintSize} from './paint-resolution.ts';
export const paintSize=logicalPaintSize;
const maxRasterSize=1024;
export type Rect={x:number;y:number;width:number;height:number};
export type PaintPoint={x:number;y:number};
export type WarpCorners=[PaintPoint,PaintPoint,PaintPoint,PaintPoint];
export type Placement={x:number;y:number;scale:number;angle:number;stretch?:number;shear?:number;flipX?:boolean;flipY?:boolean;warp?:WarpCorners};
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
export function corners(rect:Rect,p:Placement):WarpCorners {
  if(p.warp)return p.warp;
  const [a,b,c,d,x,y]=placementMatrix(p);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>({x:x+(a*u*rect.width+c*v*rect.height)/2,y:y+(b*u*rect.width+d*v*rect.height)/2})) as WarpCorners;
}
export function fitPlacement(rect:Rect,p:Placement):Placement {
  if(p.warp)return p;
  const angle=Math.max(-180,Math.min(180,p.angle)),q={...p,angle,scale:1};
  const [a,b,c,d]=placementMatrix(q);
  const w=Math.abs(a)*rect.width+Math.abs(c)*rect.height,h=Math.abs(b)*rect.width+Math.abs(d)*rect.height;
  const scale=Math.min(Math.max(.25,p.scale),2,paintSize/w,paintSize/h);
  return {...p,angle,scale,x:Math.min(paintSize-w*scale/2,Math.max(w*scale/2,p.x)),y:Math.min(paintSize-h*scale/2,Math.max(h*scale/2,p.y))};
}
export function contains(rect:Rect,p:Placement,point:{x:number;y:number}):boolean {
  if(p.warp)return Boolean(inverseWarp(p.warp,point));
  const [a,b,c,d,x,y]=placementMatrix(p),det=a*d-b*c,dx=point.x-x,dy=point.y-y;
  return Math.abs((d*dx-c*dy)/det)<=rect.width/2 && Math.abs((-b*dx+a*dy)/det)<=rect.height/2;
}
function base64(bytes:Uint8Array|Uint8ClampedArray) {
  let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);
}
export function encodeBlock(width:number,height:number,pixels:Uint8ClampedArray):PixelBlock {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>maxRasterSize||height>maxRasterSize||pixels.length!==width*height*4)throw Error('Bloque de pintura inválido.');
  const runs=new Uint8Array(pixels.length);let offset=0;
  for(let i=0;i<pixels.length;) {
    let count=1;
    while(count<65535 && i+count*4<pixels.length && [0,1,2,3].every(c=>pixels[i+c]===pixels[i+count*4+c]))count++;
    if(offset+6>=pixels.length)return {width,height,encoding:'raw',data:base64(pixels)};
    runs.set([count>>8,count&255,pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]],offset);offset+=6;i+=count*4;
  }
  return {width,height,encoding:'runs',data:base64(runs.subarray(0,offset))};
}
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
export function decodeBlock(block:PixelBlock):Uint8ClampedArray {
  if(!block||!integer(block.width,1,maxRasterSize)||!integer(block.height,1,maxRasterSize)||typeof block.data!=='string'||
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
  if(p.warp!==undefined&&!validWarp(p.warp))return false;
  const fit=fitPlacement(r,p);
  if(Math.abs(fit.x-p.x)>.0001||Math.abs(fit.y-p.y)>.0001||Math.abs(fit.scale-p.scale)>.0001)return false;
  if(e.mode==='paste') {
    if(!e.pixels||![1,2].some(density=>e.pixels!.width===r.width*density&&e.pixels!.height===r.height*density))return false;
    try {decodeBlock(e.pixels);}catch{return false;}
  } else if(e.pixels!==undefined)return false;
  return true;
}

const cross=(a:PaintPoint,b:PaintPoint,c:PaintPoint)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
export function validWarp(value:unknown):value is WarpCorners {
  if(!Array.isArray(value)||value.length!==4||value.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>paintSize||p.y<0||p.y>paintSize))return false;
  const signs=value.map((p,i)=>cross(p,value[(i+1)%4],value[(i+2)%4]));
  return signs.every(n=>n>=1)||signs.every(n=>n<=-1);
}
/** Bilinear coordinate map. Independent corners deform a surface without an
 * affine transform; the convexity check keeps the Jacobian consistently signed. */
export function mapWarp(q:WarpCorners,u:number,v:number):PaintPoint {
  const a=(1-u)*(1-v),b=u*(1-v),c=u*v,d=(1-u)*v;
  return {x:a*q[0].x+b*q[1].x+c*q[2].x+d*q[3].x,y:a*q[0].y+b*q[1].y+c*q[2].y+d*q[3].y};
}
export function mapRegionPoint(rect:Rect,p:Placement,point:PaintPoint):PaintPoint {
  if(p.warp)return mapWarp(p.warp,point.x/rect.width,point.y/rect.height);
  const [a,b,c,d,x,y]=placementMatrix(p);
  return {x:x+a*(point.x-rect.width/2)+c*(point.y-rect.height/2),y:y+b*(point.x-rect.width/2)+d*(point.y-rect.height/2)};
}
/** Invert the map with a bounded Newton solve; outside points are transparent.
 * Convexity and a consistently signed Jacobian avoid folded regions. */
export function inverseWarp(q:WarpCorners,p:PaintPoint):{u:number;v:number}|undefined {
  const a=q[0],bx=q[1].x-a.x,by=q[1].y-a.y,cx=q[3].x-a.x,cy=q[3].y-a.y;
  const dx=q[2].x-q[1].x-q[3].x+a.x,dy=q[2].y-q[1].y-q[3].y+a.y;
  const px=p.x-a.x,py=p.y-a.y;
  const positive=cross(q[0],q[1],q[2])>0;
  for(let i=0;i<4;i++){const side=cross(q[i],q[(i+1)%4],p);if(positive?side< -1e-7:side>1e-7)return;}
  // A center seed is stable for either winding, even for a very tapered quad.
  let u=.5,v=.5;
  for(let i=0;i<20;i++){
    const ex=bx*u+cx*v+dx*u*v-px,ey=by*u+cy*v+dy*u*v-py;
    if(Math.max(Math.abs(ex),Math.abs(ey))<1e-6)return u>=-1e-6&&u<=1+1e-6&&v>=-1e-6&&v<=1+1e-6?{u:Math.max(0,Math.min(1,u)),v:Math.max(0,Math.min(1,v))}:undefined;
    const ux=bx+dx*v,uy=by+dy*v,vx=cx+dx*u,vy=cy+dy*u,det=ux*vy-uy*vx;
    if(Math.abs(det)<1e-10)return;
    const du=(ex*vy-ey*vx)/det,dv=(ux*ey-uy*ex)/det;
    u=Math.max(0,Math.min(1,u-du));v=Math.max(0,Math.min(1,v-dv));
  }
}
/** Inverse-map a small bounded tile; interpolate premultiplied alpha to avoid
 * dark fringes or leaking RGB from transparent pixels. Transparent source
 * pixels never overwrite the layer behind the result. */
export function rasterizeWarp(pixels:Uint8ClampedArray,width:number,height:number,q:WarpCorners,density=1):Rect&{pixels:Uint8ClampedArray} {
  if(!validWarp(q)||![1,2].includes(density)||!integer(width,1,maxRasterSize)||!integer(height,1,maxRasterSize)||pixels.length!==width*height*4)throw Error('Deformación de pintura inválida.');
  const x=Math.floor(Math.min(...q.map(p=>p.x))*density),y=Math.floor(Math.min(...q.map(p=>p.y))*density);
  const r={x,y,width:Math.ceil(Math.max(...q.map(p=>p.x))*density)-x,height:Math.ceil(Math.max(...q.map(p=>p.y))*density)-y};
  const output=new Uint8ClampedArray(r.width*r.height*4);
  for(let y=0;y<r.height;y++)for(let x=0;x<r.width;x++){
    const at=inverseWarp(q,{x:(r.x+x+.5)/density,y:(r.y+y+.5)/density});if(!at)continue;
    const sx=Math.max(0,Math.min(width-1,at.u*width-.5)),sy=Math.max(0,Math.min(height-1,at.v*height-.5));
    const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(width-1,x0+1),y1=Math.min(height-1,y0+1),tx=sx-x0,ty=sy-y0;
    const indexes=[(y0*width+x0)*4,(y0*width+x1)*4,(y1*width+x0)*4,(y1*width+x1)*4],weights=[(1-tx)*(1-ty),tx*(1-ty),(1-tx)*ty,tx*ty];
    let alpha=0,red=0,green=0,blue=0;
    for(let i=0;i<4;i++){const index=indexes[i],weight=weights[i]*pixels[index+3];alpha+=weight;red+=weight*pixels[index];green+=weight*pixels[index+1];blue+=weight*pixels[index+2];}
    if(alpha>0){const target=(y*r.width+x)*4;output[target]=red/alpha;output[target+1]=green/alpha;output[target+2]=blue/alpha;output[target+3]=alpha;}
  }
  return {...r,pixels:output};
}
