import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {Surface} from './mesh.ts';

type LightSetting={enabled:boolean;azimuth:number;elevation:number;intensity:number};
type Presentation={lights:[LightSetting,LightSetting];material:'neutral'|'sources';receiver:'floor'|'wall';view:'orbit'|'shadow'};
const key='shadowverse-lighting-v1';
const defaults=():Presentation=>({lights:[{enabled:true,azimuth:35,elevation:45,intensity:3},{enabled:false,azimuth:225,elevation:35,intensity:2}],material:'neutral',receiver:'floor',view:'orbit'});
const finite=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export function decodePresentation(raw:string):Presentation {
  const p=JSON.parse(raw) as Presentation;
  if(!p||!Array.isArray(p.lights)||p.lights.length!==2||!p.lights.every(l=>l&&typeof l.enabled==='boolean'&&finite(l.azimuth,-180,360)&&finite(l.elevation,15,85)&&finite(l.intensity,0,5))||!['neutral','sources'].includes(p.material)||!['floor','wall'].includes(p.receiver)||!['orbit','shadow'].includes(p.view))throw Error('Configuración de iluminación inválida.');
  return p;
}
export function lightDirection(azimuth:number,elevation:number){
  const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;
  return [Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)] as const;
}
/** Independent presentation only. Never modifies the workshop's mesh. */
export function mountLightStudio(host:HTMLElement,controls:HTMLElement){
  const get=<T extends HTMLElement>(id:string)=>controls.querySelector<T>('#'+id)!;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#282b2e');
  const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label','Escultura iluminada y superficie de sombra');host.append(renderer.domElement);
  const camera=new THREE.PerspectiveCamera(40,1,.01,100);
  const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=false;
  const material=new THREE.MeshStandardMaterial({color:'#eee3d1',roughness:.85});
  const receiverMaterial=new THREE.MeshStandardMaterial({color:'#b9b7af',roughness:1,side:THREE.DoubleSide});
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(24,24),receiverMaterial);floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
  const wall=new THREE.Mesh(new THREE.PlaneGeometry(24,24),receiverMaterial);wall.position.set(0,0,-2);wall.receiveShadow=true;scene.add(wall);
  const ambient=new THREE.AmbientLight('#ffffff',.38);scene.add(ambient);
  const lights=[new THREE.DirectionalLight('#fff3df',3),new THREE.DirectionalLight('#d5e8ff',2)];
  for(const light of lights){light.castShadow=true;light.shadow.mapSize.set(1024,1024);light.shadow.camera.near=.1;light.shadow.camera.far=35;light.shadow.camera.left=light.shadow.camera.bottom=-8;light.shadow.camera.right=light.shadow.camera.top=8;light.shadow.normalBias=.012;light.shadow.bias=-.0001;scene.add(light,light.target);}
  let settings=defaults(),mesh:THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>|undefined,canShowSources=false;
  try{const raw=localStorage.getItem(key);if(raw)settings=decodePresentation(raw);}catch{}
  function render(){if(host.clientWidth&&host.clientHeight){renderer.setSize(host.clientWidth,host.clientHeight,false);camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();renderer.render(scene,camera);}}
  orbit.addEventListener('change',render);
  const observer=new ResizeObserver(render);observer.observe(host);
  function frame(){
    orbit.target.set(0,1.25,0);
    if(settings.view==='shadow'){
      if(settings.receiver==='wall'){camera.position.set(0,3,13);}
      else{camera.position.set(0,13,.01);orbit.target.set(0,0,0);}
    }else camera.position.set(6,4.5,7);
    orbit.update();render();
  }
  function updateLights(){
    lights.forEach((l,i)=>{
      const s=settings.lights[i],d=lightDirection(s.azimuth,s.elevation);
      l.visible=s.enabled;l.intensity=s.intensity;
      l.position.set(d[0]*10,d[1]*10+1,d[2]*10);l.target.position.set(0,1,0);
    });
    floor.visible=settings.receiver==='floor';wall.visible=settings.receiver==='wall';
    material.vertexColors=settings.material==='sources'&&canShowSources;material.color.set(material.vertexColors?'#ffffff':'#eee3d1');material.needsUpdate=true;
    get<HTMLSelectElement>('light-material').querySelector<HTMLOptionElement>('option[value=sources]')!.disabled=!canShowSources;
    get<HTMLSelectElement>('light-material').value=canShowSources?settings.material:'neutral';
    render();
  }
  function sync(){
    settings.lights.forEach((s,i)=>{const n=i+1;get<HTMLInputElement>('light-enabled-'+n).checked=s.enabled;for(const k of ['azimuth','elevation','intensity'] as const){get<HTMLInputElement>('light-'+k+'-'+n).value=String(s[k]);get('light-'+k+'-value-'+n).textContent=String(s[k])+(k==='intensity'?'':'°');}});
    get<HTMLSelectElement>('light-material').value=settings.material;get<HTMLSelectElement>('light-receiver').value=settings.receiver;get<HTMLSelectElement>('light-view').value=settings.view;
  }
  function save(){try{localStorage.setItem(key,JSON.stringify(settings));}catch{get('light-status').textContent='No se pudo guardar la iluminación en este navegador.';}}
  for(let i=0;i<2;i++){const n=i+1;
    get<HTMLInputElement>('light-enabled-'+n).onchange=()=>{settings.lights[i].enabled=get<HTMLInputElement>('light-enabled-'+n).checked;updateLights();save();};
    for(const k of ['azimuth','elevation','intensity'] as const){const field=get<HTMLInputElement>('light-'+k+'-'+n);field.oninput=()=>{settings.lights[i][k]=field.valueAsNumber;get('light-'+k+'-value-'+n).textContent=field.value+(k==='intensity'?'':'°');updateLights();};field.onchange=save;}
  }
  get<HTMLSelectElement>('light-material').onchange=()=>{settings.material=get<HTMLSelectElement>('light-material').value as Presentation['material'];updateLights();save();};
  get<HTMLSelectElement>('light-receiver').onchange=()=>{settings.receiver=get<HTMLSelectElement>('light-receiver').value as Presentation['receiver'];updateLights();frame();save();};
  get<HTMLSelectElement>('light-view').onchange=()=>{settings.view=get<HTMLSelectElement>('light-view').value as Presentation['view'];frame();save();};
  get('light-reset').onclick=()=>{settings=defaults();sync();updateLights();frame();save();};
  get('light-frame').onclick=frame;
  sync();updateLights();frame();
  return {
    update(surface:Surface,colors?:number[]){
      if(mesh){scene.remove(mesh);mesh.geometry.dispose();}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(surface.positions,3));g.setIndex(surface.indices);g.computeBoundingBox();
      const b=g.boundingBox!,center=b.getCenter(new THREE.Vector3()),size=b.getSize(new THREE.Vector3()),scale=2.5/Math.max(size.x,size.y,size.z,.001);
      g.translate(-center.x,-b.min.y,-center.z);g.scale(scale,scale,scale);g.computeVertexNormals();
      canShowSources=Boolean(colors&&colors.length===surface.positions.length);
      if(canShowSources){const rgb:number[]=[];const c=new THREE.Color();for(let i=0;i<colors!.length;i+=3){c.setRGB(colors![i]/255,colors![i+1]/255,colors![i+2]/255,THREE.SRGBColorSpace);rgb.push(c.r,c.g,c.b);}g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));}
      mesh=new THREE.Mesh(g,material);mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);
      updateLights();frame();
    },
    dispose(){observer.disconnect();orbit.dispose();mesh?.geometry.dispose();material.dispose();floor.geometry.dispose();wall.geometry.dispose();receiverMaterial.dispose();for(const l of lights)l.shadow.dispose();renderer.dispose();renderer.domElement.remove();}
  };
}
