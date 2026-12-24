import {decodeSurface} from './artifacts.ts';
import {handPreview} from '../hand-preview.ts';
/** Uniform scale and translation only: exact topology and proportions. */
export function museumMesh(encoded:string){
  const surface=decodeSurface(encoded),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<surface.positions.length;i++){const a=i%3,n=surface.positions[i];lo[a]=Math.min(lo[a],n);hi[a]=Math.max(hi[a],n);}
  const scale=1.28/Math.max(...hi.map((n,i)=>n-lo[i]),1e-6);
  const center=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2];
  return handPreview(surface,scale,center.map(n=>-n*scale));
}
