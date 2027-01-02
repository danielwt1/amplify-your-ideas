import * as THREE from 'three';
export type RegionBVH={bounds:Float32Array;nodes:Int32Array;faces:Uint32Array};
/** Flat BVH in mesh-local space. Built in a worker, transferred once,
 * no object graph per triangle. Leaves retain original face indices. */
export function buildRegionBVH(positions:Float32Array,indices:Uint32Array):RegionBVH{
  const n=indices.length/3,faces=Uint32Array.from({length:n},(_,i)=>i);
  const boxes=new Float32Array(n*6),centers=new Float32Array(n*3);
  for(let f=0;f<n;f++)for(let a=0;a<3;a++){
    const v=[0,1,2].map(k=>positions[indices[3*f+k]*3+a]);
    boxes[f*6+a]=Math.min(...v);boxes[f*6+3+a]=Math.max(...v);centers[f*3+a]=(v[0]+v[1]+v[2])/3;
  }
  const bounds:number[]=[],nodes:number[]=[];
  function build(start:number,end:number):number{
    const node=nodes.length/4;nodes.push(-1,-1,start,end-start);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],cmin=[Infinity,Infinity,Infinity],cmax=[-Infinity,-Infinity,-Infinity];
    for(let i=start;i<end;i++)for(let a=0;a<3;a++){const f=faces[i],c=centers[f*3+a];lo[a]=Math.min(lo[a],boxes[f*6+a]);hi[a]=Math.max(hi[a],boxes[f*6+3+a]);cmin[a]=Math.min(cmin[a],c);cmax[a]=Math.max(cmax[a],c);}
    bounds.push(...lo,...hi);
    if(end-start>16){
      const axis=[0,1,2].reduce((b,a)=>cmax[a]-cmin[a]>cmax[b]-cmin[b]?a:b,0);
      // Median by centroid; typed-array sort is bounded in this worker.
      faces.subarray(start,end).sort((a,b)=>centers[a*3+axis]-centers[b*3+axis]||a-b);
      const mid=(start+end)>>1;nodes[node*4]=build(start,mid);nodes[node*4+1]=build(mid,end);nodes[node*4+3]=0;
    }
    return node;
  }
  if(n)build(0,n);
  return {bounds:Float32Array.from(bounds),nodes:Int32Array.from(nodes),faces};
}
export function raycastRegionBVH(tree:RegionBVH,mesh:THREE.Mesh,ray:THREE.Ray):THREE.Intersection|undefined{
  if(!tree.nodes.length)return;
  const local=ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert()),g=mesh.geometry,p=g.getAttribute('position'),indices=g.index;
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),point=new THREE.Vector3(),box=new THREE.Box3();
  let nearest=Infinity,faceIndex=-1;const best=new THREE.Vector3(),stack=[0];
  while(stack.length){
    const node=stack.pop()!,i=node*6,j=node*4;
    box.min.fromArray(tree.bounds,i);box.max.fromArray(tree.bounds,i+3);
    if(!local.intersectBox(box,point))continue;
    if(!box.containsPoint(local.origin)&&point.distanceToSquared(local.origin)>nearest)continue;
    if(tree.nodes[j]>=0){stack.push(tree.nodes[j],tree.nodes[j+1]);continue;}
    for(let k=tree.nodes[j+2];k<tree.nodes[j+2]+tree.nodes[j+3];k++){
      const f=tree.faces[k],idx=(v:number)=>indices?indices.getX(f*3+v):f*3+v;
      a.fromBufferAttribute(p,idx(0));b.fromBufferAttribute(p,idx(1));c.fromBufferAttribute(p,idx(2));
      if(!local.intersectTriangle(a,b,c,true,point))continue;
      const d=point.distanceToSquared(local.origin);if(d<nearest||(d===nearest&&f<faceIndex)){nearest=d;faceIndex=f;best.copy(point);}
    }
  }
  if(faceIndex<0)return;
  mesh.localToWorld(best);return {distance:best.distanceTo(ray.origin),point:best,object:mesh,faceIndex};
}
