import type {Surface} from './mesh.ts';
import {inspectPrint} from './print-check.ts';

type P2=[number,number];
type P3=[number,number,number];
export type PrintAnalysis={supportAreaMm2:number;massProjectionMm:P2;supportMarginMm:number|null;minSampleMm:number|null;sampledSpans:number;ambiguousRays:number;warnings:string[]};
const cross=(a:P2,b:P2,c:P2)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function hull(points:P2[]):P2[]{
  const sorted=points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]).filter((p,i,all)=>!i||p[0]!==all[i-1][0]||p[1]!==all[i-1][1]);
  if(sorted.length<3)return sorted;
  const chain=(arr:P2[])=>{const out:P2[]=[];for(const p of arr){while(out.length>=2&&cross(out.at(-2)!,out.at(-1)!,p)<=0)out.pop();out.push(p);}return out;};
  return [...chain(sorted).slice(0,-1),...chain(sorted.slice().reverse()).slice(0,-1)];
}
/** Advisory only: sampled chord lengths along three axes, not guaranteed
 * minimum wall thickness; uniform-density center of mass and convex support
 * footprint, not an infill, adhesion, collision or slicing simulation. */
export function analyzePrint(surface:Surface,heightMm:number):PrintAnalysis{
  const base=inspectPrint(surface,heightMm);if(!base.ok)throw Error(base.errors.join(' '));
  const lo:P3=[Infinity,Infinity,Infinity],hi:P3=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<surface.positions.length;i++){const k=i%3;lo[k]=Math.min(lo[k],surface.positions[i]);hi[k]=Math.max(hi[k],surface.positions[i]);}
  const scale=heightMm/(hi[1]-lo[1]),points=new Float64Array(surface.positions.length);
  const contact:P2[]=[];
  for(let i=0;i<points.length;i+=3){
    points[i]=(surface.positions[i]-lo[0])*scale;points[i+1]=(hi[2]-surface.positions[i+2])*scale;points[i+2]=(surface.positions[i+1]-lo[1])*scale;
    if(points[i+2]<=.2)contact.push([points[i],points[i+1]]);
  }
  const bed=hull(contact);let area=0,volume6=0;const center:P3=[0,0,0];
  for(let i=0;i<bed.length;i++){const a=bed[i],b=bed[(i+1)%bed.length];area+=a[0]*b[1]-a[1]*b[0];}
  area=Math.abs(area)/2;
  const count=surface.indices.length/3,n=7,canSample=count<=250000,rays=Array.from({length:3},()=>Array.from({length:n*n},()=>[] as number[]));
  const dims=base.dimensionsMm;let hitCount=0,hitLimit=false;
  for(let i=0;i<surface.indices.length;i+=3){
    const a=surface.indices[i]*3,b=surface.indices[i+1]*3,c=surface.indices[i+2]*3;
    const det=points[a]*(points[b+1]*points[c+2]-points[b+2]*points[c+1])
        -points[a+1]*(points[b]*points[c+2]-points[b+2]*points[c])
        +points[a+2]*(points[b]*points[c+1]-points[b+1]*points[c]);
    volume6+=det;for(let k=0;k<3;k++)center[k]+=det*(points[a+k]+points[b+k]+points[c+k])/4;
    if(!canSample||hitLimit)continue;
    for(let axis=0;axis<3&&!hitLimit;axis++){
      const u=(axis+1)%3,v=(axis+2)%3;
      const x0=points[a+u],y0=points[a+v],bx=points[b+u]-x0,by=points[b+v]-y0,cx=points[c+u]-x0,cy=points[c+v]-y0;
      const denom=bx*cy-by*cx;if(Math.abs(denom)<1e-12)continue;
      const dx=dims[u]/n,dy=dims[v]/n;
      const i0=Math.max(0,Math.ceil(Math.min(x0,points[b+u],points[c+u])/dx-.5-1e-9)),i1=Math.min(n-1,Math.floor(Math.max(x0,points[b+u],points[c+u])/dx-.5+1e-9));
      const j0=Math.max(0,Math.ceil(Math.min(y0,points[b+v],points[c+v])/dy-.5-1e-9)),j1=Math.min(n-1,Math.floor(Math.max(y0,points[b+v],points[c+v])/dy-.5+1e-9));
      for(let j=j0;j<=j1&&!hitLimit;j++)for(let k=i0;k<=i1&&!hitLimit;k++){
        const x=(k+.5)*dx-x0,y=(j+.5)*dy-y0,s=(x*cy-y*cx)/denom,t=(bx*y-by*x)/denom;
        if(s>=-1e-9&&t>=-1e-9&&s+t<=1+1e-9){
          if(++hitCount>200000){hitLimit=true;break;}
          rays[axis][j*n+k].push(points[a+axis]+s*(points[b+axis]-points[a+axis])+t*(points[c+axis]-points[a+axis]));
        }
      }
    }
  }
  const mass:P2=[center[0]/volume6,center[1]/volume6];
  let margin:number|null=null;
  if(area>1e-6&&mass.every(Number.isFinite)){
    margin=Infinity;for(let i=0;i<bed.length;i++){const a=bed[i],b=bed[(i+1)%bed.length];margin=Math.min(margin,cross(a,b,mass)/Math.hypot(b[0]-a[0],b[1]-a[1]));}
  }
  let min=Infinity,spans=0,ambiguous=0;
  if(!hitLimit)for(const axis of rays)for(const ray of axis){
    if(!ray.length)continue;
    const hits=ray.sort((a,b)=>a-b).filter((n,i,all)=>!i||Math.abs(n-all[i-1])>1e-6);
    if(hits.length%2){ambiguous++;continue;}
    for(let i=0;i<hits.length;i+=2){const length=hits[i+1]-hits[i];if(length>1e-6){min=Math.min(min,length);spans++;}}
  }
  const warnings:string[]=[];
  if(margin===null||margin<.5)warnings.push('Apoyo escaso o proyección de masa cerca/fuera del polígono de apoyo; revisa orientación y estabilidad.');
  if(min<.8)warnings.push('Se detectó un tramo de material inferior a 0,8 mm; contrástalo con boquilla y paredes del laminador.');
  if(hitLimit)warnings.push('Muestreo de espesores omitido: límite de 200.000 intersecciones alcanzado.');
  if(!canSample)warnings.push('Muestreo de espesores omitido: más de 250.000 triángulos.');
  if(ambiguous)warnings.push('Se descartaron rayos ambiguos; la cobertura del muestreo es parcial.');
  if(!spans&&canSample&&!hitLimit)warnings.push('No se obtuvieron tramos válidos para estimar espesores.');
  return {supportAreaMm2:area,massProjectionMm:mass,supportMarginMm:margin,minSampleMm:spans?min:null,sampledSpans:spans,ambiguousRays:ambiguous,warnings};
}
