import {checkSurface,type Surface} from './mesh.ts';

export type PrintReport={
  ok:boolean; errors:string[]; warnings:string[]; triangles:number;
  dimensionsMm:[number,number,number]; volumeMm3:number; overhangRatio:number;
};

/** Mesh preflight in the actual STL coordinate system (Z build axis and
 * float32 vertices). This is not a slicer, wall-thickness or collision test. */
export function inspectPrint(surface:Surface,heightMm:number):PrintReport{
  const {positions,indices}=surface,errors:string[]=[],warnings:string[]=[];
  const report:PrintReport={ok:false,errors,warnings,triangles:indices.length/3,dimensionsMm:[0,0,0],volumeMm3:0,overhangRatio:0};
  const vertices=positions.length/3;
  if(!Number.isFinite(heightMm)||heightMm<=0||heightMm>300)errors.push('Altura STL inválida.');
  if(!positions.length||positions.length%3||!indices.length||indices.length%3||
    positions.some(n=>!Number.isFinite(n))||indices.some(n=>!Number.isInteger(n)||n<0||n>=vertices))errors.push('La malla contiene datos inválidos.');
  if(errors.length)return report;
  if(!checkSurface(surface))errors.push('La malla no está cerrada y orientada.');
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<positions.length;i++){
    lo[i%3]=Math.min(lo[i%3],positions[i]);hi[i%3]=Math.max(hi[i%3],positions[i]);
  }
  const scale=heightMm/(hi[1]-lo[1]);
  if(!Number.isFinite(scale)){errors.push('La malla no tiene altura.');return report;}
  report.dimensionsMm=[(hi[0]-lo[0])*scale,(hi[2]-lo[2])*scale,heightMm];
  const points=new Float32Array(positions.length);
  for(let i=0;i<positions.length;i+=3){
    points[i]=(positions[i]-lo[0])*scale;
    points[i+1]=(hi[2]-positions[i+2])*scale;
    points[i+2]=(positions[i+1]-lo[1])*scale;
  }
  if(points.some(n=>!Number.isFinite(n))){errors.push('Las coordenadas exceden la precisión STL.');return report;}
  let degenerate=0,totalArea=0,overhangArea=0,sixVolume=0;
  const parent=Int32Array.from({length:vertices},(_,i)=>i);
  const find=(i:number)=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  const join=(a:number,b:number)=>{const i=find(a),j=find(b);if(i!==j)parent[i]=j;};
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    join(indices[i],indices[i+1]);join(indices[i],indices[i+2]);
    const ux=points[b]-points[a],uy=points[b+1]-points[a+1],uz=points[b+2]-points[a+2];
    const vx=points[c]-points[a],vy=points[c+1]-points[a+1],vz=points[c+2]-points[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,area2=Math.hypot(nx,ny,nz);
    if(!Number.isFinite(area2)||area2<=1e-12){degenerate++;continue;}
    totalArea+=area2;
    sixVolume+=points[a]*nx+points[a+1]*ny+points[a+2]*nz;
    if(nz/area2< -Math.SQRT1_2&&Math.max(points[a+2],points[b+2],points[c+2])>.02)overhangArea+=area2;
  }
  if(degenerate)errors.push(`${degenerate} caras degeneradas en la precisión del STL.`);
  report.volumeMm3=sixVolume/6;
  if(!Number.isFinite(report.volumeMm3)||report.volumeMm3<=0)errors.push('El volumen orientado no es positivo.');
  report.overhangRatio=totalArea>0?overhangArea/totalArea:0;
  const shells=new Set<number>();for(let i=0;i<vertices;i++)shells.add(find(i));
  if(shells.size>1)warnings.push('La malla tiene varias superficies cerradas; pueden ser cavidades o cuerpos separados.');
  if(report.overhangRatio>.005)warnings.push('Hay superficies inclinadas hacia abajo; revisa soportes en el laminador.');
  warnings.push('Espesores, autointersecciones, soportes y estabilidad requieren laminado y prueba física.');
  report.ok=errors.length===0;
  return report;
}
