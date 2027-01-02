import * as THREE from 'three';
import {buildRegionBVH} from './region-bvh.ts';
import {TriangleSelection} from './triangle-selection.ts';
export type RegionResourceJob={positions:Float32Array;indices:Uint32Array;topology:boolean};
self.addEventListener('message',(event:MessageEvent<RegionResourceJob>)=>{
  const {positions,indices,topology}=event.data;
  try{
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setIndex(new THREE.BufferAttribute(indices,1));
    // A small crease threshold floods the viewport after curved sculpting.
    // Keep actual triangle edges available in the explicit triangle mode.
    const edge=new THREE.EdgesGeometry(geometry,12);
    const edges=edge.getAttribute('position').array as Float32Array;
    const prepared=topology?new TriangleSelection(positions,indices).prepare():undefined;
    const bvh=buildRegionBVH(positions,indices);
    edge.dispose();geometry.dispose();
    const transfer=[edges.buffer,...(prepared?Object.values(prepared).map(a=>a.buffer):[]),...Object.values(bvh).map(a=>a.buffer)] as ArrayBuffer[];
    self.postMessage({edges,prepared,bvh},{transfer});
  }catch(error){self.postMessage({error:error instanceof Error?error.message:'No se pudo preparar la malla.'});}
});
