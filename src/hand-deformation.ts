import type { XYZ } from './sculpture.ts';

export type HandMode = 'grab' | 'press' | 'stretch' | 'bend' | 'squeeze' | 'twist';
export type HandGesture = {
  mode: HandMode | 'pair';
  anchor: XYZ;
  normal: XYZ;
  tangent: XYZ;
  delta: XYZ;
  /** Signed movement in the camera plane, normalized by the influence radius. */
  horizontal: number;
  vertical: number;
  radius: number;
  strength: number;
  falloff: number;
  pair?: { logScale:number; angle:number };
};
const clamp = (n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
const dot=(a:XYZ,b:XYZ)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:XYZ,b:XYZ):XYZ=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const scale=(a:XYZ,k:number):XYZ=>[a[0]*k,a[1]*k,a[2]*k];
const sub=(a:XYZ,b:XYZ):XYZ=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:XYZ,b:XYZ):XYZ=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const unit=(v:XYZ,f:XYZ):XYZ=>Math.hypot(...v)>1e-8?scale(v,1/Math.hypot(...v)):f;

export function reflectHandGesture(g:HandGesture,axis:number):HandGesture{
  const mirror=(v:XYZ)=>v.map((n,i)=>axis===i?-n:n) as XYZ;
  // Rotation changes handedness under reflection. Signed axis commands remain
  // consistent because the reflected tangent is used for bend/press.
  return {...g,anchor:mirror(g.anchor),normal:mirror(g.normal),tangent:mirror(g.tangent),delta:mirror(g.delta),
    horizontal:g.mode==='twist'||g.mode==='bend'?-g.horizontal:g.horizontal,
    vertical:g.mode==='twist'||g.mode==='bend'?-g.vertical:g.vertical,
    ...(g.pair?{pair:{...g.pair,angle:-g.pair.angle}}:{})};
}

export function handWarp(g:HandGesture){
  const {anchor,radius,mode}=g;
  const strength=clamp(g.strength,0,1);
  const normal=unit(g.normal,[0,0,1]);
  const fallback=unit(cross(normal,Math.abs(normal[1])<.9?[0,1,0]:[1,0,0]),[1,0,0]);
  const tangent=unit(sub(g.tangent,scale(normal,dot(g.tangent,normal))),fallback);
  const distance=Math.hypot(...g.delta)*strength;
  const magnitude=Math.min(distance,radius*.8);
  // Keep the inverse translation contractive, enlarging the local influence
  // when the hand drags farther. This avoids folded-over or disconnected blobs.
  const reach=mode==='stretch'?Math.min(radius*2.8,radius+distance*1.6):mode==='grab'?Math.max(radius,Math.min(radius*2.1,magnitude*2.6)):radius;
  const move=scale(unit(g.delta,[0,0,0]),Math.min(mode==='stretch'?distance*1.35:magnitude,reach*.38));
  const travel=1-Math.exp(-1.8*Math.hypot(g.horizontal,g.vertical)*strength);
  const signed=Math.tanh((Math.abs(g.horizontal)>=Math.abs(g.vertical)?g.horizontal:-g.vertical)*strength*1.7);
  const pivot=sub(anchor,scale(normal,radius*.28));
  const pairLog=clamp((g.pair?.logScale??0)*strength,-.48,.48),pairAngle=clamp((g.pair?.angle??0)*strength,-1.25,1.25);
  const width=clamp(.7+.3*g.falloff,.7,1);
  function weight(p:XYZ){
    const t=clamp((1-Math.sqrt((p[0]-anchor[0])**2+(p[1]-anchor[1])**2+(p[2]-anchor[2])**2)/reach)/width,0,1);
    return t*t*(3-2*t);
  }
  const axis=mode==='squeeze'?tangent:normal;
  function inverse(p:XYZ):XYZ{
    const w=weight(p);
    if(!w)return p;
    if(mode==='grab'||mode==='stretch'){
      let q:XYZ=[...p];
      for(let i=0;i<7;i++){const k=weight(q);q[0]=p[0]-move[0]*k;q[1]=p[1]-move[1]*k;q[2]=p[2]-move[2]*k;}
      return q;
    }
    const rel=sub(p,pivot);
    if(mode==='pair'){
      // Two contacts define translation, signed rotation and stretch along
      // the original contact axis. Keep the local affine determinant at one.
      const f=Math.exp(pairLog*w),angle=-pairAngle*w,c=Math.cos(angle),s=Math.sin(angle);
      const shifted=sub(rel,scale(move,w));
      const rotated=add(add(scale(shifted,c),scale(cross(normal,shifted),s)),scale(normal,dot(normal,shifted)*(1-c)));
      const parallel=scale(tangent,dot(rotated,tangent));
      return add(pivot,add(scale(parallel,1/f),scale(sub(rotated,parallel),Math.sqrt(f))));
    }
    if(mode==='bend'||mode==='twist'){
      const rotationAxis=mode==='twist'?normal:tangent;
      const angle=-signed*w*(mode==='twist'?1.25:.9);
      const c=Math.cos(angle),s=Math.sin(angle);
      return add(pivot,add(add(scale(rel,c),scale(cross(rotationAxis,rel),s)),scale(rotationAxis,dot(rotationAxis,rel)*(1-c))));
    }
    // Determinant one for the local affine component: when flattening along
    // one axis, expand the two perpendicular axes. Spatial falloff and binary
    // sampling mean global volume is approximate, not mathematically exact.
    const factor=Math.max(.46,1-travel*.54);
    const f=1+(factor-1)*w;
    const parallel=scale(axis,dot(rel,axis));
    return add(pivot,add(scale(parallel,1/f),scale(sub(rel,parallel),Math.sqrt(f))));
  }
  const maxShift=mode==='pair'?(Math.hypot(...move)+(reach+radius*.28)*(2*Math.sin(Math.abs(pairAngle)/2)+Math.exp(Math.abs(pairLog))-1))*Math.exp(Math.abs(pairLog)):(mode==='grab'||mode==='stretch')?Math.hypot(...move):mode==='bend'||mode==='twist'?2*Math.sin(Math.abs(signed)*(mode==='twist'?1.25:.9)/2)*(reach+radius*.28):
    (reach+radius*.28)*(1/Math.max(.46,1-travel*.54)-1);
  const shiftMin=(mode==='grab'||mode==='stretch')?move.map(n=>Math.min(0,n)) as XYZ:[-maxShift,-maxShift,-maxShift] as XYZ;
  const shiftMax=(mode==='grab'||mode==='stretch')?move.map(n=>Math.max(0,n)) as XYZ:[maxShift,maxShift,maxShift] as XYZ;
  return {reach,maxShift,shiftMin,shiftMax,inverse,weight,active:mode==='pair'?Math.hypot(...move)>1e-7||Math.abs(pairLog)>1e-7||Math.abs(pairAngle)>1e-7:(mode==='grab'||mode==='stretch')?Math.hypot(...move)>1e-7:travel>1e-7};
}

/** A release event reports zero pen pressure. Keep the last contact force. */
export function handPressure(pointerType:string,pressure:number,last=1):number {
  return pointerType==='pen'?(pressure>0?.25+.75*clamp(pressure,0,1):last):1;
}

/** A continuous two-contact gesture in the same local camera plane. Contact
 * order does not change the result. Both fingers may translate, pinch and
 * turn in one gesture, rather than switching discontinuously between tools. */
export function twoHandGesture(base:HandGesture,start:[XYZ,XYZ],current:[XYZ,XYZ],planeNormal:XYZ):HandGesture {
  const a=sub(start[1],start[0]),b=sub(current[1],current[0]),length=Math.hypot(...a);
  const normal=unit(planeNormal,base.normal),mid=scale(add(start[0],start[1]),.5);
  const delta=sub(scale(add(current[0],current[1]),.5),mid),next=Math.hypot(...b);
  const tangent=unit(a,base.tangent);
  const angle=length>1e-6&&next>1e-6?Math.atan2(dot(normal,cross(a,b)),dot(a,b)):0;
  return {...base,mode:'pair',anchor:mid,normal,tangent,delta,
    radius:clamp(Math.max(base.radius,length*.65+base.radius*.5),.05,4),
    horizontal:0,vertical:0,pair:{logScale:length>1e-6?Math.log(Math.max(next,length*.1)/length):0,angle}};
}


/** Mouse travel can be amplified without altering the touch/pen gesture or
 * changing the origin. Returning to the anchor always produces a zero delta. */
export function mouseHandGesture(base:HandGesture,delta:XYZ,horizontal:number,vertical:number,pointerType:string,sensitivity:number,strength:number):HandGesture{
  const gain=pointerType==='mouse'?clamp(Number.isFinite(sensitivity)?sensitivity:1,0.5,2.5):1;
  return {...base,delta:scale(delta,gain),horizontal:horizontal*gain,vertical:vertical*gain,strength};
}
