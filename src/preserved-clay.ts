import {primitiveDistance} from './primitive-field.ts';
import {parameterGrid,type Piece,type Shape,type XYZ} from './sculpture.ts';
import {occupied, type Volume} from './geometry.ts';
import type {EdgeRefinement} from './clay-surface.ts';
import type {SurfaceProjector} from './curved-tessellation.ts';
import {decodeSurfaceField,referenceOffset,edgeRootKey,decodeEdgeRoots} from './surface-reference.ts';

type Template={values:Float32Array; occupancy:Uint8Array; roots:Map<number,number>};
const templates=new Map<string,Template>();
// One aligned template per decoded immutable reference. The weak key keeps
// lifetime bounded by the existing two-entry decoder cache (and live users).
const unionTemplates=new WeakMap<Int16Array,{key:string;values:Float32Array;occupancy:Uint8Array}>();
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
  const result={values,occupancy,roots:new Map<number,number>()};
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
export function preservedClayData(piece:Piece):{signed:Float32Array;refinement?:EdgeRefinement;project?:SurfaceProjector}|undefined {
  if(piece.surfaceReference&&piece.grid&&piece.clay){
    const grid=piece.grid,ref=piece.surfaceReference,offset=referenceOffset(ref.grid,grid);
    if(!offset)return undefined;
    const [width,height,depth]=grid.dimensions,[w,h,d]=ref.grid.dimensions;
    const cells=piece.clay,base=decodeSurfaceField(ref.encoded,w*h*d);
    const [ox,oy,oz]=offset;
    const key=[w,h,d,width,height,depth,ox,oy,oz].join(',');
    let template=unionTemplates.get(base);
    if(template?.key!==key){
      const values=new Float32Array(cells.length).fill(2),occupancy=new Uint8Array(cells.length);
      for(let y=0;y<h;y++)for(let z=0;z<d;z++){
        const i=(y*d+z)*w,j=((y+oy)*depth+z+oz)*width+ox;
        for(let x=0;x<w;x++){values[j+x]=base[i+x]/4096;occupancy[j+x]=Number(base[i+x]<0);}
      }
      template={key,values,occupancy};unionTemplates.set(base,template);
    }
    const signed=template.values.slice();
    const v={width,height,depth,cells},dist=editDistances(v,template.occupancy);
    for(let i=0;i<signed.length;i++){
      if(dist[i]>=radius)continue;
      const mix=1-dist[i]/radius,value=signed[i]*(1-mix)+localDistance(v,i)*mix;
      signed[i]=cells[i]?Math.min(-eps,value):Math.max(eps,value);
    }
    const roots=ref.roots?decodeEdgeRoots(ref.roots,w*h*d):undefined;
    const refinement:EdgeRefinement|undefined=roots?{key:ref.roots!,root(ax,ay,az,bx,by,bz,t){
      if(ax<0||ay<0||az<0||bx<0||by<0||bz<0||ax>=width||ay>=height||az>=depth||bx>=width||by>=height||bz>=depth||
         dist[(ay*depth+az)*width+ax]<radius||dist[(by*depth+bz)*width+bx]<radius)return t;
      const x=ax-ox,y=ay-oy,z=az-oz,xx=bx-ox,yy=by-oy,zz=bz-oz;
      if(x<0||xx<0||x>=w||xx>=w||y<0||yy<0||y>=h||yy>=h||z<0||zz<0||z>=d||zz>=d)return t;
      const q=roots.get(edgeRootKey(w,d,x,y,z,xx,yy,zz));return q===undefined?t:q/65535;
    }}:undefined;
    return {signed,refinement};
  }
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
  const key=JSON.stringify([piece.shape,size,grid]);
  const prefix=initial.origin.map((n,i)=>Math.round((n-grid.origin[i])/grid.pitch));
  const shape=piece.shape;
  // Solve the implicit primitive on an original crossing edge, not by
  // moving a finished vertex off its edge. This keeps topology and material
  // signs unchanged. Never refine an edge whose blended field differs from
  // the untouched reference (including edit transitions).
  const solve:EdgeRefinement['root']=(ax,ay,az,bx,by,bz,t)=>{
    // Cube faces are already planar. At sharp caps/edges and the cone tip,
    // retain the regular interpolation to avoid collapsing tiny facets.
    if(shape==='cube')return t;
    const x0=(initial.origin[0]+(ax-prefix[0]+.5)*grid.pitch)*2/size[0];
    const y0=(initial.origin[1]+(ay-prefix[1]+.5)*grid.pitch)*2/size[1];
    const z0=(initial.origin[2]+(az-prefix[2]+.5)*grid.pitch)*2/size[2];
    const dx=(bx-ax)*grid.pitch*2/size[0],dy=(by-ay)*grid.pitch*2/size[1],dz=(bz-az)*grid.pitch*2/size[2];
    const yAt=y0+t*dy;
    if((shape==='cone'||shape==='cylinder')&&Math.abs(yAt)>1-2*grid.pitch/size[1])return t;
    const clampRoot=(u:number)=>Math.max(1e-4,Math.min(1-1e-4,u));
    // Sphere, cylinder and conical side reduce to a quadratic along the
    // edge. Stable roots avoid dozens of distance evaluations per vertex.
    if(shape!=='torus'){
      let a=dx*dx+dz*dz,b=2*(x0*dx+z0*dz),c=x0*x0+z0*z0-1;
      if(shape==='sphere'){a+=dy*dy;b+=2*y0*dy;c+=y0*y0;}
      else if(shape==='cone'){
        const r=(1-y0)/2,dr=-dy/2;
        a-=dr*dr;b-=2*r*dr;c+=1-r*r;
      }
      const valid=(u:number)=>Number.isFinite(u)&&u>=0&&u<=1&&
        (shape==='sphere'||Math.abs(y0+u*dy)<=1);
      if(Math.abs(a)<1e-12){
        const u=-c/b;return valid(u)?clampRoot(u):t;
      }
      const discriminant=b*b-4*a*c;
      if(discriminant<0)return t;
      const q=-.5*(b+(b>=0?1:-1)*Math.sqrt(discriminant));
      const u=q/a,v=c/q;
      if(valid(u)&&(!valid(v)||Math.abs(u-t)<=Math.abs(v-t)))return clampRoot(u);
      return valid(v)?clampRoot(v):t;
    }
    const value=(u:number)=>{
      const x=x0+u*dx,y=y0+u*dy,z=z0+u*dz,radial=x*x+z*z;
      return (Math.sqrt(radial)-.68)**2+(y*.32)**2-.32**2;
    };
    let lo=0,hi=1,fl=value(lo),fh=value(hi);
    if(fl===0||fh===0||(fl<0)===(fh<0))return t;
    let u=t;
    for(let step=0;step<12;step++){
      const f=value(u);
      if(Math.abs(f)<1e-10)break;
      if((f<0)===(fl<0)){lo=u;fl=f;}else{hi=u;fh=f;}
      // Secant for typical smooth crossings; a bisection every third step
      // prevents stagnation close to tangencies.
      u=step%3===2?(lo+hi)/2:(lo*fh-hi*fl)/(fh-fl);
    }
    return clampRoot(u);
  };
  const root:EdgeRefinement['root']=(ax,ay,az,bx,by,bz,t)=>{
    if(ax<0||ay<0||az<0||bx<0||by<0||bz<0||
       ax>=width||bx>=width||ay>=height||by>=height||az>=depth||bz>=depth)return t;
    const a=(ay*depth+az)*width+ax,b=(by*depth+bz)*width+bx;
    if(result[a]!==base.values[a]||result[b]!==base.values[b])return t;
    const id=a*result.length+b,cached=base.roots.get(id);
    if(cached!==undefined)return cached;
    const refined=solve(ax,ay,az,bx,by,bz,t);
    // At most two templates, each bounded to 150k immutable edge roots.
    if(base.roots.size<150_000)base.roots.set(id,refined);
    return refined;
  };
  const project:SurfaceProjector=(x,y,z)=>{
    if(shape==='cube')return undefined;
    const ix=Math.floor(x-.5),iy=Math.floor(y-.5),iz=Math.floor(z-.5);
    for(let j=0;j<2;j++)for(let k=0;k<2;k++)for(let i=0;i<2;i++){
      const a=ix+i,b=iy+j,c=iz+k;
      if(a<0||b<0||c<0||a>=width||b>=height||c>=depth||dist[(b*depth+c)*width+a]<radius)return undefined;
    }
    const rx=size[0]/2,ry=size[1]/2,rz=size[2]/2;
    let px=(grid.origin[0]+x*grid.pitch)/rx,py=(grid.origin[1]+y*grid.pitch)/ry,pz=(grid.origin[2]+z*grid.pitch)/rz;
    const radial=Math.hypot(px,pz);
    if(shape==='sphere'){
      const n=Math.hypot(radial,py);if(n<1e-8)return undefined;
      px/=n;py/=n;pz/=n;
    }else if(shape==='torus'){
      const r=Math.hypot(radial-.68,py*.32);if(r<1e-8||radial<1e-8)return undefined;
      const target=.68+(radial-.68)*.32/r;
      px*=target/radial;pz*=target/radial;py*=.32/r;
    }else{
      if(Math.abs(py)>1-2*grid.pitch/size[1]||radial<1e-8)return undefined;
      const target=shape==='cone'?(1-py)/2:1;
      px*=target/radial;pz*=target/radial;
    }
    return [(px*rx-grid.origin[0])/grid.pitch,(py*ry-grid.origin[1])/grid.pitch,(pz*rz-grid.origin[2])/grid.pitch];
  };
  return {signed:result,refinement:{key,root},project};
}

export function preservedClayField(piece:Piece):Float32Array|undefined {
  return preservedClayData(piece)?.signed;
}
