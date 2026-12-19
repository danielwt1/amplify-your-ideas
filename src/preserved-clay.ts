import {primitiveDistance} from './primitive-field.ts';
import {parameterGrid,type Piece,type Shape,type XYZ} from './sculpture.ts';
import {occupied, type Volume} from './geometry.ts';

type Template={values:Float32Array; occupancy:Uint8Array};
const templates=new Map<string,Template>();
const radius=3;
const eps=1e-5;

/** Match baseField's occupancy rule (including closed boundary samples) rather
 * than infer edits from the sign of rounded floating-point distances. */
function inside(shape:Shape,x:number,y:number,z:number) {
  const radial=x*x+z*z;
  return shape==='sphere'?radial+y*y<=1:
    shape==='cube'?Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<=1:
    shape==='cylinder'?Math.abs(y)<=1&&radial<=1:
    shape==='torus'?Math.hypot(Math.sqrt(radial)-.68,y*.32)<=.32:
    Math.abs(y)<=1&&radial<=((1-y)/2)**2;
}

function reference(piece:Piece,size:XYZ):Template {
  const grid=piece.grid!,[w,h,d]=grid.dimensions;
  const key=JSON.stringify([piece.shape,size,grid]);
  const cached=templates.get(key);
  if(cached){templates.delete(key);templates.set(key,cached);return cached;}
  const initial=parameterGrid(size);
  const prefix=initial.origin.map((n,i)=>Math.round((n-grid.origin[i])/grid.pitch));
  const values=new Float32Array(w*h*d),occupancy=new Uint8Array(values.length);
  let i=0;
  for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++,i++){
    const px=initial.origin[0]+(x-prefix[0]+.5)*grid.pitch,py=initial.origin[1]+(y-prefix[1]+.5)*grid.pitch,pz=initial.origin[2]+(z-prefix[2]+.5)*grid.pitch;
    const material=inside(piece.shape,px*2/size[0],py*2/size[1],pz*2/size[2]);
    occupancy[i]=Number(material);
    const dist=primitiveDistance(piece.shape,size,px,py,pz)/grid.pitch;
    values[i]=material?Math.min(-eps,dist):Math.max(eps,dist);
  }
  const result={values,occupancy};
  templates.set(key,result);if(templates.size>2)templates.delete(templates.keys().next().value!);
  return result;
}

/** Bounded Manhattan distance to edited samples. For a small gesture mark
 * only its immediate neighborhood; for wholesale edits use three separable
 * passes instead of a per-change cubic loop. */
function editDistances(volume:Volume,base:Uint8Array) {
  const {width:w,height:h,depth:d,cells}=volume;
  const dist=new Uint8Array(cells.length).fill(radius);
  const changed:number[]=[];let count=0;
  for(let i=0;i<cells.length;i++) if(cells[i]!==base[i]){
    dist[i]=0;count++;if(count<=4096)changed.push(i);
  }
  if(count<=4096){
    for(const index of changed){
      const x=index%w,y=Math.floor(index/(w*d)),z=Math.floor(index/w)%d;
      for(let j=-radius+1;j<radius;j++)for(let k=-radius+1;k<radius;k++)for(let i=-radius+1;i<radius;i++){
        const n=Math.abs(i)+Math.abs(j)+Math.abs(k);
        if(n>=radius||x+i<0||x+i>=w||y+j<0||y+j>=h||z+k<0||z+k>=d)continue;
        const target=index+(j*d+k)*w+i;
        if(n<dist[target])dist[target]=n;
      }
    }
  }else{
    function line(start:number,stride:number,len:number){
      for(let i=1;i<len;i++){const p=start+i*stride;dist[p]=Math.min(dist[p],dist[p-stride]+1);}
      for(let i=len-2;i>=0;i--){const p=start+i*stride;dist[p]=Math.min(dist[p],dist[p+stride]+1);}
    }
    for(let y=0;y<h;y++)for(let z=0;z<d;z++)line((y*d+z)*w,1,w);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)line(y*d*w+x,w,d);
    for(let z=0;z<d;z++)for(let x=0;x<w;x++)line(z*w+x,w*d,h);
  }
  return dist;
}

/** Approximate signed distance close to a material change. For crossings
 * the six face neighbors give the exact half-cell distance. Diagonal
 * neighbors reduce discontinuities without a full distance transform. */
function localDistance(v:Volume,index:number):number{
  const x=index%v.width,y=Math.floor(index/(v.width*v.depth)),z=Math.floor(index/v.width)%v.depth;
  const material=Boolean(v.cells[index]);let best=4;
  for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)for(let i=-1;i<=1;i++){
    const squared=i*i+j*j+k*k;
    if(squared>=best||!squared)continue;
    if(Boolean(occupied(v,x+i,y+j,z+k))!==material)best=squared;
  }
  return (material?-1:1)*(Math.sqrt(best)-.5);
}

/** Signed field in lattice-cell units. Away from changed occupancy samples,
 * retain the analytic primitive instead of relaxing the entire voxel model.
 * Near edits blend into the edited material field; sign is always constrained
 * to the saved occupancy, so edits cannot be erased or invented by blending.
 * Joined/free voxel pieces have no parametric provenance and retain their path. */
export function preservedClayField(piece:Piece):Float32Array|undefined {
  const size=piece.baseSize,grid=piece.grid,cells=piece.clay;
  if(!size||!grid||!cells)return undefined;
  // The reference must still be in the original local coordinates. Older
  // cut drafts sometimes retained baseSize even after recentering fragments.
  const initial=parameterGrid(size),expectedPitch=initial.pitch;
  if(Math.abs(grid.pitch-expectedPitch)>1e-9)return undefined;
  for(let axis=0;axis<3;axis++){
    const lo=initial.origin[axis],hi=-lo;
    const offset=(lo-grid.origin[axis])/expectedPitch;
    if(offset< -1e-7||Math.abs(offset-Math.round(offset))>1e-6||
      grid.origin[axis]+grid.dimensions[axis]*grid.pitch<hi-1e-7)return undefined;
  }
  const [width,height,depth]=grid.dimensions;
  if(cells.length!==width*height*depth)return undefined;
  const v={width,height,depth,cells};
  const base=reference(piece,size),dist=editDistances(v,base.occupancy);
  const result=base.values.slice();
  for(let i=0;i<result.length;i++){
    if(dist[i]>=radius)continue;
    const mix=1-dist[i]/radius;
    const value=base.values[i]*(1-mix)+localDistance(v,i)*mix;
    result[i]=cells[i]?Math.min(-eps,value):Math.max(eps,value);
  }
  return result;
}
