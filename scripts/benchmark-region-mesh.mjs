// Reproducible CPU microbenchmark (not a browser/mobile FPS benchmark).
import * as THREE from 'three';
import {performance} from 'node:perf_hooks';
import {buildRegionBVH,raycastRegionBVH} from '../src/region-bvh.ts';
import {TriangleSelection} from '../src/triangle-selection.ts';
for(const [w,h] of [[64,40],[128,96],[256,192]]){
  const g=new THREE.SphereGeometry(1,w,h),mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());mesh.updateMatrixWorld(true);
  const index=Uint32Array.from(g.index.array),positions=g.attributes.position.array;
  const rays=Array.from({length:60},(_,i)=>{const origin=new THREE.Vector3(2*Math.sin(i),.2,4),direction=new THREE.Vector3(Math.cos(i)*.4,Math.sin(i*.6)*.5,0).sub(origin).normalize();return new THREE.Raycaster(origin,direction);});
  let t=performance.now();const tree=buildRegionBVH(positions,index),build=performance.now()-t;
  t=performance.now();const prepared=new TriangleSelection(positions,index).prepare(),topologyMs=performance.now()-t;
  for(const ray of rays.slice(0,5)){ray.intersectObject(mesh);raycastRegionBVH(tree,mesh,ray.ray);}
  function measure(fn){const ms=rays.map(r=>{const start=performance.now();fn(r);return performance.now()-start;}).sort((a,b)=>a-b);return {p50:ms[30].toFixed(3),p95:ms[56].toFixed(3)};}
  console.log(JSON.stringify({triangles:index.length/3,buildMs:Math.round(build),topologyMs:Math.round(topologyMs),bvhBytes:Object.values(tree).reduce((n,a)=>n+a.byteLength,0),topologyBytes:Object.values(prepared).reduce((n,a)=>n+a.byteLength,0),three:measure(r=>r.intersectObject(mesh)),bvh:measure(r=>raycastRegionBVH(tree,mesh,r.ray))}));
}
