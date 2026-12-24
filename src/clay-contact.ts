import type {ClayGrid,XYZ} from './sculpture.ts';

/** Fast local contact against current material while the render mesh is stale.
 * Sample trilinear occupancy, refine the first front crossing to subcell
 * precision and estimate the outward gradient. No geometry is generated here. */
export function clayContact(cells:Uint8Array,grid:ClayGrid,origin:XYZ,direction:XYZ):{point:XYZ;normal:XYZ}|undefined{
  const [w,h,d]=grid.dimensions,p=grid.pitch;
  let enter=0,exit=Infinity;
  for(let i=0;i<3;i++){
    const lo=grid.origin[i]-p*.5,hi=grid.origin[i]+grid.dimensions[i]*p+p*.5;
    if(Math.abs(direction[i])<1e-10){if(origin[i]<lo||origin[i]>hi)return;continue;}
    const a=(lo-origin[i])/direction[i],b=(hi-origin[i])/direction[i];
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
  }
  if(enter>exit||!Number.isFinite(exit))return;
  function density(x:number,y:number,z:number){
    x=(x-grid.origin[0])/p-.5;y=(y-grid.origin[1])/p-.5;z=(z-grid.origin[2])/p-.5;
    const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fx=x-ix,fy=y-iy,fz=z-iz;
    let value=0;
    for(let j=0;j<2;j++)for(let k=0;k<2;k++)for(let i=0;i<2;i++){
      const a=ix+i,b=iy+j,c=iz+k;
      if(a>=0&&a<w&&b>=0&&b<h&&c>=0&&c<d&&cells[(b*d+c)*w+a])value+=(i?fx:1-fx)*(j?fy:1-fy)*(k?fz:1-fz);
    }
    return value;
  }
  const sample=(t:number)=>density(origin[0]+direction[0]*t,origin[1]+direction[1]*t,origin[2]+direction[2]*t);
  // Front faces only: a ray starting inside material must not paint its back.
  let previous=enter,prior=sample(enter);
  if(prior>=.5)return;
  const step=p*.3;
  for(let t=Math.min(exit,enter+step);t>previous;t=Math.min(exit,t+step)){
    const value=sample(t);
    if(prior<.5&&value>=.5){
      let a=previous,b=t;
      for(let i=0;i<8;i++){const m=(a+b)*.5;if(sample(m)>=.5)b=m;else a=m;}
      const q=(a+b)*.5,point=origin.map((n,i)=>n+direction[i]*q) as XYZ;
      const [x,y,z]=point,e=p*.5;
      const gradient:XYZ=[density(x-e,y,z)-density(x+e,y,z),density(x,y-e,z)-density(x,y+e,z),density(x,y,z-e)-density(x,y,z+e)];
      const length=Math.hypot(...gradient);
      return {point,normal:length>1e-8?gradient.map(n=>n/length) as XYZ:direction.map(n=>-n) as XYZ};
    }
    previous=t;prior=value;if(t===exit)break;
  }
}
