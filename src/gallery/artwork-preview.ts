import {presentationStyle} from './presentation.ts';
import type { Artwork } from './publication-client.ts';
import { decodeSurface,pngUrl,drawSurface } from './artifacts.ts';

/** Exact stored content; thumbnails are never used for private approval. */
export async function previewArtwork(target:HTMLElement, artwork:Artwork):Promise<()=>void>{
  const style=presentationStyle(artwork.presentation);
  if(!artwork.artifact)throw new Error('La obra no contiene un artefacto.');
  if(artwork.mode==='painting'){
    const image=document.createElement('img');image.alt=artwork.title;image.src=pngUrl(artwork.artifact,512);
    await image.decode();if(image.naturalWidth!==512||image.naturalHeight!==512)throw new Error('Dimensiones incorrectas.');
    const frame=document.createElement('div');frame.style.background=style.background;frame.style.width='100%';frame.style.height='100%';frame.style.display='grid';frame.style.placeItems='center';
    if(artwork.presentation&&artwork.presentation!=='studio'){image.style.width='87.5%';image.style.height='87.5%';image.style.objectFit='contain';}
    frame.append(image);target.replaceChildren(frame);return ()=>frame.remove();
  }
  const surface=decodeSurface(artwork.artifact);
  // Make a validated exact-mesh fallback available even without WebGL.
  const raster=document.createElement('canvas');raster.width=raster.height=512;raster.setAttribute('aria-label','Vista de la escultura');drawSurface(raster,surface,.65,.28,artwork.presentation);
  const fallback=()=>{
    let yaw=.65;const turn=document.createElement('button');turn.type='button';turn.textContent='Girar escultura';
    turn.className='game-room-secondary';turn.onclick=()=>{yaw+=Math.PI/4;drawSurface(raster,surface,yaw,.28,artwork.presentation);};
    const box=document.createElement('div');box.className='publication-raster';box.append(raster,turn);target.replaceChildren(box);return ()=>box.remove();
  };
  let dispose=fallback();
  try {
    const THREE=await import('three');
    const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(surface.positions,3));
    geo.setIndex(surface.indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    const material=new THREE.MeshStandardMaterial({color:style.material,roughness:.65});
    const mesh=new THREE.Mesh(geo,material),scene=new THREE.Scene();scene.background=new THREE.Color(style.background);scene.add(mesh);
    scene.add(new THREE.HemisphereLight(0xffeee0,0x606978,style.ambient));
    const key=new THREE.DirectionalLight(0xffe9d4,style.key);key.position.set(style.direction[0],style.direction[1],style.direction[2]);scene.add(key);
    const center=geo.boundingSphere!.center,radius=geo.boundingSphere!.radius;
    mesh.position.copy(center).multiplyScalar(-1);
    const camera=new THREE.PerspectiveCamera(36,1,Math.max(radius*.001,.000001),radius*100);
    camera.position.set(radius*2,radius*1.4,radius*3.2);
    const controls=new OrbitControls(camera,renderer.domElement);controls.minDistance=radius*.5;controls.maxDistance=radius*12;
    const render=()=>renderer.render(scene,camera);controls.addEventListener('change',render);
    const resize=()=>{const w=Math.max(1,target.clientWidth),h=Math.max(1,target.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);render();};
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));renderer.domElement.setAttribute('aria-label','Escultura interactiva: arrastra para girar y usa la rueda para acercar');
    const observer=new ResizeObserver(resize);
    dispose=()=>{observer.disconnect();controls.dispose();geo.dispose();material.dispose();renderer.dispose();renderer.domElement.remove();};
    target.replaceChildren(renderer.domElement);observer.observe(target);resize();
  }catch{
    dispose();dispose=fallback();
  }
  return dispose;
}
