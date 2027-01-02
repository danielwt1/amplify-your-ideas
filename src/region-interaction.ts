import type {RegionOperation,XYZ} from './sculpture.ts';
export type RegionAxis=-1|0|1|2;
export type AxisDirection={axis:0|1|2;sign:1|-1};
export type Point2=[number,number];
export function localDirection(normals:readonly XYZ[],axis:RegionAxis):AxisDirection{
  if(axis!==-1)return {axis,sign:1};
  const n:XYZ=[0,0,0];for(const v of normals)for(let i=0;i<3;i++)n[i]+=v[i];
  // Opposite-facing selections cancel. Choose the first face instead of
  // silently defaulting to +X, so the guide still represents material.
  if(Math.hypot(...n)<1e-7&&normals.length)n.splice(0,3,...normals[0]);
  const a=n.reduce((best,v,i)=>Math.abs(v)>Math.abs(n[best])?i:best,0) as 0|1|2;
  return {axis:a,sign:n[a]<0?-1:1};
}
export function maxRegionSteps(kind:RegionOperation){return kind==='extrude'?20:4;}
export function regionStep(kind:RegionOperation,value:number){
  return Math.max(1,Math.min(maxRegionSteps(kind),Math.round(Number.isFinite(value)?value:1)));
}
export function projectedRegionSteps(kind:RegionOperation,delta:Point2,direction:Point2){
  const px=delta[0]*direction[0]+delta[1]*direction[1];
  if(Math.abs(px)<10)return 0;
  return Math.sign(px)*Math.min(maxRegionSteps(kind),Math.max(1,Math.round(Math.abs(px)/18)));
}
/** Screen-space handles remain usable even when the axis points into the
 * camera or the selection is close to a viewport edge. In fallback mode,
 * right is positive, left negative (explicitly labeled rather than fake 3D). */
export function regionHandleLayout(anchor:Point2,projected:Point2,width:number,height:number,forceHorizontal=false){
  const delta:Point2=[projected[0]-anchor[0],projected[1]-anchor[1]],length=Math.hypot(...delta);
  const inset=29,reach=66,top=54,bottom=52;
  let direction:Point2=length>=8&&!forceHorizontal?[delta[0]/length,delta[1]/length]:[1,0];
  const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
  const safe:Point2=[clamp(anchor[0],inset,width-inset),clamp(anchor[1],top,height-bottom)];
  const make=(sign:number):Point2=>[clamp(safe[0]+sign*direction[0]*reach,inset,width-inset),clamp(safe[1]+sign*direction[1]*reach,top,height-bottom)];
  let positive=make(1),negative=make(-1),fallback=length<8||forceHorizontal;
  // If near the edge, don't let an arrow overlap the selected patch or
  // its opposite. Move the controls to a separate safe horizontal row.
  if(fallback||Math.hypot(positive[0]-safe[0],positive[1]-safe[1])<44||Math.hypot(negative[0]-safe[0],negative[1]-safe[1])<44){
    fallback=true;direction=[1,0];
    const x=clamp(safe[0],inset+reach,width-inset-reach);
    const y=safe[1]>height/2?Math.max(top,safe[1]-74):Math.min(height-bottom,safe[1]+74);
    positive=[x+reach,y];negative=[x-reach,y];
  }
  return {positive,negative,direction,fallback};
}
export function regionActionLabels(kind:RegionOperation,direction:AxisDirection){
  const a='XYZ'[direction.axis],signed=direction.sign===1?'+':'−';
  switch(kind){
    case 'extrude':return {plus:'Extraer',minus:'Hundir',axis:'Exterior por cara'};
    case 'move':return {plus:'Mover '+signed+a,minus:'Mover '+(direction.sign===1?'−':'+')+a,axis:signed+a+' local'};
    case 'stretch':return {plus:'Estirar '+a,minus:'Comprimir '+a,axis:a+' local'};
    case 'scale':return {plus:'Agrandar',minus:'Reducir',axis:'Todos los ejes'};
    case 'rotate':return {plus:'Girar +',minus:'Girar −',axis:a+' local'};
  }
}
/** One definition shared by the numerical model, preview and labels.
 * Multiplicative steps: +n and -n have inverse scale factors. */
export function regionScaleFactor(steps:number){return Math.pow(1.1,Math.max(-4,Math.min(4,steps)));}
export function regionAffine(kind:Exclude<RegionOperation,'extrude'>,axis:0|1|2,amount:number,pitch:number,pivot:XYZ){
  const step=Math.max(-4,Math.min(4,amount)),factor=regionScaleFactor(step),angle=step*8*Math.PI/180;
  return (p:XYZ,reverse=false):XYZ=>{
    const q=p.map((v,i)=>v-pivot[i]) as XYZ;
    if(kind==='move')q[axis]+=step*pitch*(reverse?-1:1);
    else if(kind==='rotate'){
      const a=(axis+1)%3,b=(axis+2)%3,c=Math.cos(angle),s=Math.sin(reverse?-angle:angle),u=q[a],v=q[b];
      q[a]=u*c-v*s;q[b]=u*s+v*c;
    }else for(let i=0;i<3;i++)if(kind==='scale'||i===axis)q[i]*=reverse?1/factor:factor;
    return q.map((v,i)=>v+pivot[i]) as XYZ;
  };
}
export function regionValue(kind:RegionOperation,steps:number,pitch:number){
  if(kind==='rotate')return (steps*8).toFixed(0)+'°';
  if(kind==='stretch'||kind==='scale')return Math.round((regionScaleFactor(steps)-1)*100)+'%';
  return (steps*pitch).toFixed(2)+' u';
}
export function mergeRegionSelection(current:readonly number[],patch:readonly number[],multiple:boolean,limit=1024){
  const next=new Set(multiple?current:[]);
  const remove=multiple&&patch.length>0&&patch.every(f=>next.has(f));
  for(const f of patch)if(remove)next.delete(f);else next.add(f);
  return next.size<=limit?[...next]:undefined;
}

/** Convert an interpolation on a projected segment back to 3D. Orthographic
 * projection has equal clip W; perspective weights the near endpoint more. */
export function perspectiveSegmentParameter(k:number,wA:number,wB:number){
  const a=(1-k)/wA,b=k/wB;return Number.isFinite(a+b)&&a+b>0?b/(a+b):k;
}
