/** Blur only paint inside a circular brush, in premultiplied color space.
 * Keep alpha coverage unchanged: this is pigment blending, not erasing. */
export function blendPigment(data:Uint8ClampedArray,width:number,height:number,x:number,y:number,radius:number,strength:number,mode:'smudge'|'blend'){
 const x0=Math.max(0,Math.floor(x-radius)),y0=Math.max(0,Math.floor(y-radius)),x1=Math.min(width,Math.ceil(x+radius)),y1=Math.min(height,Math.ceil(y+radius));
 if(x1<=x0||y1<=y0||radius<=0)return;
 const old=data.slice(),step=Math.max(1,Math.floor(radius*(mode==='blend'?.45:.14)));
 for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){
   const d=Math.hypot(xx+.5-x,yy+.5-y)/radius;if(d>=1)continue;
   const i=(yy*width+xx)*4;if(!old[i+3])continue;
   let weight=0,r=0,g=0,b=0;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
     const px=Math.max(0,Math.min(width-1,xx+dx*step)),py=Math.max(0,Math.min(height-1,yy+dy*step)),j=(py*width+px)*4,a=old[j+3];
     weight+=a;r+=old[j]*a;g+=old[j+1]*a;b+=old[j+2]*a;
   }
   if(!weight)continue;const t=Math.max(0,Math.min(1,strength*(1-d)));
   for(const [c,v] of [r,g,b].entries())data[i+c]=old[i+c]*(1-t)+v/weight*t;
 }
}
