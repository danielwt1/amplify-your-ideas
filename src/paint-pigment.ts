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

/** Soften both color boundaries and silhouettes. Average premultiplied
 * samples in a sliding window so transparent texels cannot add dark halos. */
export function diffusePaint(data:Uint8ClampedArray,width:number,height:number,x:number,y:number,radius:number,strength:number) {
  if(radius<=0||strength<=0)return;
  const reach=Math.max(1,Math.round(radius*.2));
  const horizontal=new Float64Array(data.length);
  for(let row=0;row<height;row++){
    let r=0,g=0,b=0,a=0;
    for(let col=-reach;col<width;col++){
      if(col+reach<width){
        const i=4*(row*width+col+reach),alpha=data[i+3];
        r+=data[i]*alpha;g+=data[i+1]*alpha;b+=data[i+2]*alpha;a+=alpha;
      }
      if(col>reach){
        const i=4*(row*width+col-reach-1),alpha=data[i+3];
        r-=data[i]*alpha;g-=data[i+1]*alpha;b-=data[i+2]*alpha;a-=alpha;
      }
      if(col<0)continue;
      const i=4*(row*width+col);
      horizontal[i]=r;horizontal[i+1]=g;horizontal[i+2]=b;horizontal[i+3]=a;
    }
  }
  for(let col=0;col<width;col++){
    let r=0,g=0,b=0,a=0;
    const span=Math.min(width-1,col+reach)-Math.max(0,col-reach)+1;
    for(let row=-reach;row<height;row++){
      if(row+reach<height){
        const i=4*((row+reach)*width+col);
        r+=horizontal[i];g+=horizontal[i+1];b+=horizontal[i+2];a+=horizontal[i+3];
      }
      if(row>reach){
        const i=4*((row-reach-1)*width+col);
        r-=horizontal[i];g-=horizontal[i+1];b-=horizontal[i+2];a-=horizontal[i+3];
      }
      if(row<0||!a)continue;
      const d2=((col+.5-x)**2+(row+.5-y)**2)/(radius*radius);
      if(d2>=1)continue;
      const n=span*(Math.min(height-1,row+reach)-Math.max(0,row-reach)+1);
      const i=4*(row*width+col),t=Math.min(1,strength)*(1-d2)**2;
      const original=data[i+3]*(1-t),amount=t/n,alpha=original+a*amount;
      data[i]=(data[i]*original+r*amount)/alpha;
      data[i+1]=(data[i+1]*original+g*amount)/alpha;
      data[i+2]=(data[i+2]*original+b*amount)/alpha;
      data[i+3]=alpha;
    }
  }
}
