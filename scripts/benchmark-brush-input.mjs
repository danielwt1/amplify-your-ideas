// CPU-only simulation of bursts of 16 motion contacts per frame.
// Compare repeated Three raycasts on the last render mesh with bounded
// contacts on the live field. Not a WebGL/FPS benchmark.
import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import * as THREE from 'three';
import {BrushInputBuffer} from '../src/brush-input.ts';
import {clayContact} from '../src/clay-contact.ts';
import {buildBrushPreview} from '../src/brush-preview.ts';
import {makeClayBase,applyClayBrush} from '../src/sculpture.ts';
const p95=a=>+a.sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1].toFixed(3);
console.log(JSON.stringify({cpu:cpus()[0]?.model,node:process.version,scope:'contact CPU only, no WebGL'}));
for(const [name,size,r] of [['normal',[1.28,1.4,1.28],.64],['large',[3,4,3],1.5]]){
  const p=makeClayBase('cylinder',0,size);
  applyClayBrush(p,[0,0,r],{tool:'add',radius:.25,strength:.8,falloff:.4,normal:[0,0,1]});
  const preview=buildBrushPreview(p);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(preview.positions,3));g.setAttribute('normal',new THREE.BufferAttribute(preview.normals,3));g.setIndex(new THREE.BufferAttribute(preview.indices,1));
  const m=new THREE.Mesh(g);m.updateMatrixWorld(true);const ray=new THREE.Raycaster(),buffer=new BrushInputBuffer(6);
  const old=[],next=[];
  for(let frame=0;frame<90;frame++){
    const inputs=Array.from({length:16},(_,i)=>({clientX:frame*16+i,clientY:Math.sin((frame*16+i)*.025)*20,pressure:1}));
    const localOrigin=e=>[Math.sin(e.clientX*.017)*r*.5,e.clientY*.01,r+3];
    let t=performance.now();
    for(const e of inputs){ray.set(new THREE.Vector3(...localOrigin(e)),new THREE.Vector3(0,0,-1));ray.intersectObject(m,false);}
    const legacy=performance.now()-t;t=performance.now();
    for(const e of inputs)buffer.push(e);
    for(const e of buffer.drain())if(!clayContact(p.clay,p.grid,localOrigin(e),[0,0,-1]))throw Error('contact miss');
    const bounded=performance.now()-t;
    if(frame>=10){old.push(legacy);next.push(bounded);}
  }
  console.log(JSON.stringify({name,triangles:preview.indices.length/3,samples:old.length,legacyContactP95Ms:p95(old),boundedContactP95Ms:p95(next)}));
  g.dispose();m.material.dispose();
}
