import {presentationStyle} from './presentation.ts';
import type { Artwork } from './publication-client.ts';
import { decodeSurface,pngUrl,drawSurface } from './artifacts.ts';

/** Exact stored content; thumbnails are never used for private approval. */
export async function previewArtwork(target:HTMLElement, artwork:Artwork,options:{visitorLighting?:boolean}={}):Promise<()=>void>{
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
  // Draw the exact mesh in software only when WebGL is unavailable.
  // Eagerly rasterizing up to 200,000 triangles before initializing WebGL
  // blocks the main thread even on devices that can render them directly.
  const fallback=()=>{
    const raster=document.createElement('canvas');raster.width=raster.height=512;
    raster.setAttribute('aria-label','Vista de la escultura');
    let yaw=.65;drawSurface(raster,surface,yaw,.28,artwork.presentation);
    const turn=document.createElement('button');turn.type='button';turn.textContent='Girar escultura';
    turn.className='game-room-secondary';turn.onclick=()=>{yaw+=Math.PI/4;drawSurface(raster,surface,yaw,.28,artwork.presentation);};
    const box=document.createElement('div');box.className='publication-raster';box.append(raster,turn);target.replaceChildren(box);return ()=>box.remove();
  };
  const cleanups:(()=>void)[]=[];
  const disposeWebGL=()=>{for(const cleanup of cleanups.splice(0).reverse()){try{cleanup();}catch{/* dispose remaining resources */}}};
  try {
    const THREE=await import('three');
    const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
    cleanups.push(()=>{renderer.dispose();renderer.domElement.remove();});
    const geo=new THREE.BufferGeometry();cleanups.push(()=>geo.dispose());geo.setAttribute('position',new THREE.Float32BufferAttribute(surface.positions,3));
    geo.setIndex(surface.indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    const material=new THREE.MeshStandardMaterial({color:style.material,roughness:.65});cleanups.push(()=>material.dispose());
    const mesh=new THREE.Mesh(geo,material),scene=new THREE.Scene();scene.background=new THREE.Color(style.background);scene.add(mesh);
    const ambient=new THREE.HemisphereLight(0xffeee0,0x606978,style.ambient);scene.add(ambient);
    const key=new THREE.DirectionalLight(0xffe9d4,style.key);key.position.set(style.direction[0],style.direction[1],style.direction[2]);scene.add(key);
    const center=geo.boundingSphere!.center,radius=geo.boundingSphere!.radius;
    mesh.position.copy(center).multiplyScalar(-1);
    const camera=new THREE.PerspectiveCamera(36,1,Math.max(radius*.001,.000001),radius*100);
    camera.position.set(radius*2,radius*1.4,radius*3.2);
    const controls=new OrbitControls(camera,renderer.domElement);cleanups.push(()=>controls.dispose());controls.minDistance=radius*.5;controls.maxDistance=radius*12;
    const render=()=>renderer.render(scene,camera);controls.addEventListener('change',render);
    const resize=()=>{const w=Math.max(1,target.clientWidth),h=Math.max(1,target.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);render();};
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));renderer.domElement.setAttribute('aria-label','Escultura interactiva: arrastra para girar y usa la rueda para acercar');
    const observer=new ResizeObserver(resize);cleanups.push(()=>observer.disconnect());
    const lighting=document.createElement('div');cleanups.push(()=>lighting.remove());lighting.className='museum-lighting museum-actions';
    if(options.visitorLighting){
      const label=document.createElement('label');label.textContent='Luz de visita';label.htmlFor='artwork-visitor-light';
      const preset=document.createElement('select');preset.id=label.htmlFor;
      for(const [value,name] of [['original','Original del artista'],['warm','Cálida'],['cool','Fría'],['side','Lateral']]){
        const option=document.createElement('option');option.value=value;option.textContent=name;preset.append(option);
      }
      const angleLabel=document.createElement('label');angleLabel.textContent='Ángulo';angleLabel.htmlFor='artwork-light-angle';
      const angle=document.createElement('input');angle.id=angleLabel.htmlFor;angle.type='range';angle.min='-180';angle.max='180';angle.step='5';angle.value='0';
      const intensityLabel=document.createElement('label');intensityLabel.textContent='Intensidad';intensityLabel.htmlFor='artwork-light-intensity';
      const intensity=document.createElement('input');intensity.id=intensityLabel.htmlFor;intensity.type='range';intensity.min='25';intensity.max='175';intensity.step='5';intensity.value='100';
      const reset=document.createElement('button');reset.type='button';reset.className='game-room-secondary';reset.textContent='Restablecer luz';
      const update=()=>{
        const variant=preset.value;
        key.color.set(variant==='cool'?0xc5ddff:variant==='warm'?0xffbd77:0xffe9d4);
        ambient.intensity=variant==='side'?style.ambient*.45:style.ambient;
        key.intensity=style.key*Number(intensity.value)/100;
        key.position.set(style.direction[0],style.direction[1],style.direction[2]);
        if(variant==='side')key.position.set(-4,1.5,1);
        key.position.applyAxisAngle(new THREE.Vector3(0,1,0),Number(angle.value)*Math.PI/180);
        render();
      };
      preset.onchange=angle.oninput=intensity.oninput=update;
      reset.onclick=()=>{preset.value='original';angle.value='0';intensity.value='100';update();};
      lighting.append(label,preset,angleLabel,angle,intensityLabel,intensity,reset);
      target.after(lighting);
    }
    target.replaceChildren(renderer.domElement);observer.observe(target);resize();
    return disposeWebGL;
  }catch{
    disposeWebGL();
    return fallback();
  }
}
