import type {Volume} from './geometry.ts';
const INF=1e8;
const cellIndex=(v:Volume,x:number,y:number,z:number)=>(y*v.depth+z)*v.width+x;
/** Exact squared Euclidean distance on a sampled lattice, separable in 3 axes.
 * Each one-dimensional pass computes the lower envelope of parabolas. */
export function squaredDistances(v: Volume, seed: 0 | 1): Float32Array {
  const result = Float32Array.from(v.cells, c => c===seed ? 0 : INF);
  const max = Math.max(v.width,v.height,v.depth);
  const line = new Float64Array(max), output = new Float64Array(max);
  const sites = new Int32Array(max), cut = new Float64Array(max+1);
  function transform(n: number) {
    let k=0; sites[0]=0; cut[0]=-Infinity; cut[1]=Infinity;
    for(let q=1;q<n;q++) {
      let p=sites[k];
      let s=((line[q]+q*q)-(line[p]+p*p))/(2*(q-p));
      while(k>0 && s<=cut[k]) {
        p=sites[--k]; s=((line[q]+q*q)-(line[p]+p*p))/(2*(q-p));
      }
      sites[++k]=q; cut[k]=s; cut[k+1]=Infinity;
    }
    k=0;
    for(let q=0;q<n;q++) {
      while(cut[k+1]<q) k++;
      const p=sites[k];
      output[q]=(q-p)**2+line[p];
    }
  }
  function apply(start: number,stride: number,n: number) {
    for(let i=0;i<n;i++) line[i]=result[start+i*stride];
    transform(n);
    for(let i=0;i<n;i++) result[start+i*stride]=output[i];
  }
  for(let y=0;y<v.height;y++) for(let z=0;z<v.depth;z++) apply(cellIndex(v,0,y,z),1,v.width);
  for(let y=0;y<v.height;y++) for(let x=0;x<v.width;x++) apply(cellIndex(v,x,y,0),v.width,v.depth);
  for(let z=0;z<v.depth;z++) for(let x=0;x<v.width;x++) apply(cellIndex(v,x,0,z),v.width*v.depth,v.height);
  return result;
}
