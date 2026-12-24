import * as THREE from 'three';
import {pngUrl} from './artifacts.ts';
import type {HandPreview} from '../hand-preview.ts';
import {museumMesh} from './museum-mesh.ts';
import {presentationStyle} from './presentation.ts';
import {museumPlan,museumPosition} from './museum-layout.ts';
import {museumPalette,exhibitionRank,type MuseumTheme} from './museum-theme.ts';
import type {MuseumVisitor,VisitorPose} from './museum-presence.ts';
import type {Artwork} from './publication-client.ts';

type Options={items:(Artwork&{votes?:number})[];theme:MuseumTheme;rankOffset:number;presence?:(pose:VisitorPose|null)=>Promise<MuseumVisitor[]>;get:(id:string)=>Promise<Artwork|null>;open:(id:string)=>void;fallback:()=>void};
/** One renderer and one bounded room (12 exhibits). Public artifacts alone
 * are fetched progressively close to the visitor; no private sources. */
export function mountMuseumRoom(host:HTMLElement,{items,theme,rankOffset,presence,get,open,fallback}:Options){
  const plan=museumPlan(items.map(a=>a.mode)),renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio||1));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
  const palette=museumPalette(theme);
  const scene=new THREE.Scene();scene.background=new THREE.Color(palette.background);scene.fog=new THREE.Fog(palette.background,20,48);
  const camera=new THREE.PerspectiveCamera(70,1,.08,60);
  camera.rotation.order='YXZ';camera.position.set(0,1.68,1.2);
  const root=document.createElement('div');root.className='museum-room-shell';
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','Museo 3D. WASD o flechas para caminar, arrastra para mirar y selecciona una obra.');
  const hud=document.createElement('div');hud.className='museum-room-hud';
  const info=document.createElement('div');info.className='museum-room-info';
  const title=document.createElement('strong'),credit=document.createElement('small'),state=document.createElement('small');
  const button=(label:string,fn:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b;};
  const details=button('Ver obra',()=>{if(active>=0)open(items[active].id);});details.disabled=true;
  info.append(title,credit,state,details);
  const nav=document.createElement('div');nav.className='museum-room-nav';
  const previous=button('← Obra',()=>visit(active<=0?items.length-1:active-1));
  const next=button('Obra →',()=>visit((active+1)%items.length));
  const reset=button('Entrada',()=>{camera.position.set(0,1.68,1.2);yaw=pitch=0;camera.rotation.set(0,0,0);select(-1);draw();});
  previous.disabled=next.disabled=!items.length;nav.append(previous,next,reset);
  const shared=button('Visitar en grupo',()=>togglePresence());
  shared.hidden=!presence;shared.setAttribute('aria-pressed','false');
  const sharedStatus=document.createElement('small');sharedStatus.className='museum-visit-status';sharedStatus.setAttribute('role','status');sharedStatus.hidden=true;
  nav.append(shared,sharedStatus);hud.append(info,nav);
  const directions=document.createElement('div');directions.className='museum-room-directions';directions.setAttribute('aria-label','Controles de movimiento');
  const keys=new Set<string>();
  for(const [key,label] of [['w','Avanzar ↑'],['a','← Izquierda'],['s','Retroceder ↓'],['d','Derecha →']]){
    const b=button(label,()=>{});b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(key);step();};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{keys.delete(key);};
    b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();keys.add(key);step();}};b.onkeyup=()=>keys.delete(key);directions.append(b);
  }
  const help=document.createElement('p');help.className='museum-room-help';help.textContent='WASD / flechas · Arrastra para mirar · Selecciona una obra para conocerla';
  root.append(canvas,hud,directions,help);host.replaceChildren(root);
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
  const standard=(color:string,roughness=.85,metalness=0)=>{const m=new THREE.MeshStandardMaterial({color,roughness,metalness});materials.add(m);return m;};
  const floor=standard(palette.floor,.46,.14),wall=standard(palette.wall),trim=standard(palette.trim),brass=standard(palette.metal,.36,.45),plinth=standard(palette.plinth,.66);
  const glow=new THREE.MeshBasicMaterial({color:'#fff3ce'});materials.add(glow);
  function box(w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material,parent:THREE.Object3D=scene){
    const g=new THREE.BoxGeometry(w,h,d);geometries.add(g);const m=new THREE.Mesh(g,material);m.position.set(x,y,z);parent.add(m);return m;
  }
  const center=2-plan.length/2;
  box(8.8,.18,plan.length+4,0,-.09,center,floor);
  box(.24,4.5,plan.length+4,-4.4,2.25,center,wall);box(.24,4.5,plan.length+4,4.4,2.25,center,wall);
  box(8.8,4.5,.24,0,2.25,2.9,trim);box(8.8,4.5,.24,0,2.25,2-plan.length-2,wall);
  box(8.8,.16,plan.length+4,0,4.55,center,trim);
  for(const side of [-1,1]){
    box(.12,.22,plan.length+4,side*4.26,.12,center,trim);
    box(.08,.08,plan.length+4,side*4.24,3.75,center,brass);
    box(.055,.06,plan.length+4,side*1.05,.026,center,brass);
  }
  for(let z=1;z>2-plan.length;z-=4.8){
    if(theme==='light'){
      box(5.8,.08,1.25,0,4.37,z,glow);
    }else if(theme==='shadow'){
      for(const side of [-1,1])box(.28,.08,2.5,side*2.6,4.37,z,glow);
    }else if(theme==='clay'){
      const ring=new THREE.TorusGeometry(1.2,.055,8,36);geometries.add(ring);
      const fixture=new THREE.Mesh(ring,glow);fixture.rotation.x=Math.PI/2;fixture.position.set(0,4.33,z);scene.add(fixture);
    }else{
      box(7.2,.1,.21,0,4.35,z,glow);
      box(1.55,.018,.27,0,.016,z,brass);
    }
    box(8.4,.012,.025,0,.015,z,trim);
    for(const side of [-1,1]){
      box(theme==='honors'?.27:.19,4.4,.28,side*4.19,2.2,z,trim);
      if(theme==='honors')box(.35,.2,.42,side*4.12,4.14,z,brass);
    }
  }
  scene.add(new THREE.HemisphereLight(palette.light,'#646f70',palette.ambient));
  const key=new THREE.DirectionalLight(palette.light,palette.key);key.position.set(0,8,4);scene.add(key);
  function texture(image:HTMLImageElement|HTMLCanvasElement){const t=new THREE.Texture(image);t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;textures.add(t);return t;}
  function imagePlane(w:number,h:number,mat:THREE.Material,parent:THREE.Object3D,x=0,y=0,z=.025){
    const g=new THREE.PlaneGeometry(w,h);geometries.add(g);const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);parent.add(m);return m;
  }
  function plaque(label:string,sub:string,parent:THREE.Object3D,y:number,depth=.05){
    const c=document.createElement('canvas');c.width=768;c.height=240;const ctx=c.getContext('2d')!;
    ctx.fillStyle='#242e29';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#d3b88c';ctx.fillRect(24,25,3,190);
    ctx.fillStyle='#fff1dc';ctx.font='40px Georgia';ctx.fillText(label.slice(0,31),46,94,678);
    ctx.font='26px system-ui';ctx.fillStyle='#c0d5ca';ctx.fillText(sub.slice(0,47),46,151,678);
    const m=new THREE.MeshBasicMaterial({map:texture(c)});materials.add(m);return imagePlane(1.5,.47,m,parent,0,y,depth);
  }
  type Exhibit={item:Artwork&{votes?:number};group:THREE.Group;picture:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;status:'idle'|'loading'|'ready'|'unavailable';index:number};
  const exhibits:Exhibit[]=[],pickables:THREE.Object3D[]=[];
  let disposed=false,active=-1,yaw=0,pitch=0,raf=0,last=0,inflight=false;
  function draw(){if(!disposed)renderer.render(scene,camera);}
  // Deliberately room-scoped and opt-in. A failed heartbeat never blocks the solo museum.
  const visitors=new Map<string,THREE.Group>();
  const motions=new Map<string,{start:THREE.Vector3;end:THREE.Vector3;fromYaw:number;toYaw:number;time:number}>();
  let visitorRaf=0;
  function animateVisitors(now:number){
    visitorRaf=0;
    for(const [slot,m] of motions){
      const g=visitors.get(slot);if(!g||!g.visible){motions.delete(slot);continue;}
      const t=Math.min(1,(now-m.time)/380);
      g.position.lerpVectors(m.start,m.end,t);
      g.rotation.y=m.fromYaw+(m.toYaw-m.fromYaw)*t;
      if(t===1)motions.delete(slot);
    }
    draw();if(motions.size&&!disposed)visitorRaf=requestAnimationFrame(animateVisitors);
  }
  const visitorColors:Record<string,string>={A:'#a6d8c3',B:'#e7ac88',C:'#b2a6db',D:'#e7cc77'};
  let joined=false,presenceTimer:ReturnType<typeof setTimeout>|undefined,heartbeat:Promise<unknown>|undefined,presenceEpoch=0;
  function removeVisitors(){cancelAnimationFrame(visitorRaf);visitorRaf=0;motions.clear();for(const g of visitors.values()){scene.remove(g);g.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();geometries.delete(o.geometry);const m=o.material as THREE.Material;m.dispose();materials.delete(m);const map=(m as THREE.MeshBasicMaterial).map;if(map){map.dispose();textures.delete(map);}}});}visitors.clear();draw();}
  function showVisitors(rows:MuseumVisitor[]){
    for(const [slot,g] of visitors){if(!rows.some(v=>v.slot===slot)){g.visible=false;}}
    for(const v of rows){
      let group=visitors.get(v.slot);
      if(!group){
        group=new THREE.Group();scene.add(group);visitors.set(v.slot,group);
        const suit=standard(visitorColors[v.slot],.65),head=standard('#d8cbbb',.8);
        const body=new THREE.CapsuleGeometry(.22,.52,4,12),face=new THREE.SphereGeometry(.19,16,12);geometries.add(body);geometries.add(face);
        const a=new THREE.Mesh(body,suit),b=new THREE.Mesh(face,head);a.position.y=.78;b.position.y=1.35;group.add(a,b);
        box(.13,.09,.22,0,1.35,-.17,suit,group);
        const caption=plaque('Artista '+v.slot,'Visita compartida',group,1.85,.02);caption.scale.set(.53,.53,.53);
      }
      const destination=new THREE.Vector3(v.x,0,v.z),distance=group.position.distanceTo(destination);
      if(!group.visible||distance>5||!group.userData.positioned){
        group.position.copy(destination);group.rotation.y=v.yaw;motions.delete(v.slot);
      }else if(distance>.015||Math.abs(group.rotation.y-v.yaw)>.015){
        const angle=Math.atan2(Math.sin(v.yaw-group.rotation.y),Math.cos(v.yaw-group.rotation.y));
        motions.set(v.slot,{start:group.position.clone(),end:destination,fromYaw:group.rotation.y,toYaw:group.rotation.y+angle,time:performance.now()});
      }
      group.visible=true;group.userData.positioned=true;
    }
    if(motions.size&&!visitorRaf)visitorRaf=requestAnimationFrame(animateVisitors);
    sharedStatus.textContent=rows.length?rows.length+' acompañante'+(rows.length===1?'':'s')+' en esta sala':'Esperando a otros artistas de tu partida…';draw();
  }
  function pulse(epoch:number){
    if(!joined||disposed||epoch!==presenceEpoch||!presence)return;
    if(document.hidden){presenceTimer=setTimeout(()=>pulse(epoch),1200);return;}
    const job=presence({x:camera.position.x,z:camera.position.z,yaw});
    heartbeat=job.then(rows=>{if(joined&&!disposed&&epoch===presenceEpoch)showVisitors(rows);},()=>{if(joined&&!disposed&&epoch===presenceEpoch){removeVisitors();sharedStatus.textContent='Conexión interrumpida; reintentando…';}}).finally(()=>{if(joined&&!disposed&&epoch===presenceEpoch)presenceTimer=setTimeout(()=>pulse(epoch),1200);});
  }
  function stopPresence(){
    const wasJoined=joined;joined=false;presenceEpoch++;clearTimeout(presenceTimer);removeVisitors();
    shared.setAttribute('aria-pressed','false');shared.textContent='Visitar en grupo';sharedStatus.hidden=true;
    if(wasJoined&&presence){const epoch=presenceEpoch;const pending=heartbeat??Promise.resolve();heartbeat=pending.then(()=>{if(!joined&&epoch===presenceEpoch)return presence(null);}).catch(()=>{});}
  }
  function togglePresence(){
    if(joined){stopPresence();return;}
    if(!presence||disposed)return;
    joined=true;const epoch=++presenceEpoch;shared.setAttribute('aria-pressed','true');shared.textContent='Salir de visita grupal';sharedStatus.hidden=false;sharedStatus.textContent='Conectando…';
    void (heartbeat??Promise.resolve()).then(()=>pulse(epoch));
  }
  const paintMat=()=>{const m=new THREE.MeshBasicMaterial({color:'#b8b09d'});materials.add(m);return m;};
  async function setImage(ex:Exhibit,src:string,full:boolean){
    const img=new Image();img.src=src;await img.decode();
    if(img.naturalWidth!==(full?512:128)||img.naturalHeight!==(full?512:128))throw Error('Dimensiones incorrectas');
    {
      if(disposed||(!full&&ex.status==='ready'))return;
      const old=ex.picture.material.map;if(old){old.dispose();textures.delete(old);}
      ex.picture.material.map=texture(img);ex.picture.material.color.set('#ffffff');ex.picture.material.needsUpdate=true;draw();
    }
  }
  items.slice(0,plan.slots.length).forEach((item,i)=>{
    const slot=plan.slots[i],group=new THREE.Group();group.position.set(slot.x,0,slot.z);
    group.rotation.y=slot.side<0?Math.PI/2:-Math.PI/2;scene.add(group);
    if(item.mode==='painting'){
      box(2.85,3.04,.055,0,1.91,-.045,plinth,group);
      box(2.16,2.16,.10,0,2,0,brass,group);box(2.04,2.04,.07,0,2,.07,trim,group);
    }else{
      box(1.66,.95,1.66,0,.475,0,plinth,group);box(1.74,.07,1.74,0,1,0,brass,group);
    }
    const picture=imagePlane(item.mode==='painting'?1.94:1.15,item.mode==='painting'?1.94:1.15,paintMat(),group,0,item.mode==='painting'?2:1.65,item.mode==='painting'?.12:0) as Exhibit['picture'];
    const rank=exhibitionRank(item.votes,rankOffset+i);
    if(rank&&rankOffset+i<3){
      box(item.mode==='painting'?2.65:1.85,.07,item.mode==='painting'?.16:1.85,0,item.mode==='painting'?3.36:1.075,0,brass,group);
    }
    plaque(item.title,rank||item.authors.map(a=>a.name).join(' · '),group,item.mode==='painting'?.65:.35,item.mode==='painting'?.07:.85);
    // Transparent pick target includes pedestal/frame, independent of mesh size.
    const hitMaterial=new THREE.MeshBasicMaterial({visible:false});materials.add(hitMaterial);
    const hit=box(item.mode==='painting'?2.3:1.9,2.8,item.mode==='painting'?.35:1.9,0,1.6,0,hitMaterial,group);
    hit.userData.index=i;pickables.push(hit);
    const ex:Exhibit={item,group,picture,status:'idle',index:i};exhibits.push(ex);
    try{void setImage(ex,pngUrl(item.thumbnail,128),false).catch(()=>{});}catch{/* invalid thumbnail stays neutral */}
  });
  function select(i:number){
    active=i;const ex=exhibits[i];
    title.textContent=ex?.item.title??palette.name;
    credit.textContent=ex?ex.item.authors.map(a=>a.name).join(' · '):items.length?'Acércate a una obra o utiliza las flechas de obra.':'Todavía no hay obras públicas.';
    state.textContent=ex?(exhibitionRank(ex.item.votes,rankOffset+i)?exhibitionRank(ex.item.votes,rankOffset+i)+' · ':'')+(ex.status==='ready'?'Obra original':ex.status==='unavailable'?'Detalle no disponible': 'Vista preliminar · cargando el original…'):'';
    details.disabled=!ex||ex.status==='unavailable';
  }
  function visit(i:number){
    const slot=plan.slots[i];if(!slot)return;
    camera.position.set(slot.side*(slot.kind==='painting'?1.25:.65),1.68,slot.z);yaw=-slot.side*Math.PI/2;pitch=0;camera.rotation.set(pitch,yaw,0);select(i);draw();void loadNearest();
  }
  let meshWorker:Worker|undefined,rejectMesh:((reason:Error)=>void)|undefined;
  function getMesh(encoded:string):Promise<HandPreview>{
    try{meshWorker??=new Worker(new URL('./museum-mesh-worker.ts',import.meta.url),{type:'module'});}
    catch{return Promise.resolve(museumMesh(encoded));}
    const worker=meshWorker;
    return new Promise((resolve,reject)=>{
      rejectMesh=reject;
      worker.onmessage=e=>{rejectMesh=undefined;if(e.data.error)reject(Error(e.data.error));else resolve(e.data.preview);};
      worker.onerror=()=>{rejectMesh=undefined;worker.terminate();meshWorker=undefined;reject(Error('No se pudo cargar la escultura.'));};
      worker.postMessage(encoded);
    });
  }
  async function loadNearest(){
    if(disposed||inflight)return;
    const pending=exhibits.filter(e=>e.status==='idle').sort((a,b)=>distance(a)-distance(b));
    const ex=active>=0&&exhibits[active].status==='idle'?exhibits[active]:pending.find(e=>distance(e)<7);
    if(!ex)return;
    inflight=true;ex.status='loading';if(active===ex.index)select(active);
    try{
      const a=await get(ex.item.id);if(disposed)return;
      if(!a){ex.group.visible=false;throw Error('Obra retirada');}
      if(!a.artifact||a.mode!==ex.item.mode)throw Error('Obra no disponible');
      if(a.mode==='painting'){
        const src=pngUrl(a.artifact,512);await setImage(ex,src,true);if(disposed)return;
      }else{
        const preview=await getMesh(a.artifact);if(disposed)return;
        const g=new THREE.BufferGeometry();geometries.add(g);
        g.setAttribute('position',new THREE.BufferAttribute(preview.positions,3));g.setAttribute('normal',new THREE.BufferAttribute(preview.normals,3));g.setIndex(new THREE.BufferAttribute(preview.indices,1));
        const mat=new THREE.MeshStandardMaterial({color:presentationStyle(a.presentation).material,roughness:.55});materials.add(mat);
        const mesh=new THREE.Mesh(g,mat);mesh.position.y=1.035;ex.group.add(mesh);ex.picture.visible=false;
      }
      ex.status='ready';draw();
    }catch{if(!disposed){ex.status='unavailable';ex.picture.visible=false;draw();}}
    finally{inflight=false;if(!disposed){if(active===ex.index)select(active);void loadNearest();}}
  }
  function distance(ex:Exhibit){return Math.hypot(camera.position.x-ex.group.position.x,camera.position.z-ex.group.position.z);}
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
  let drag:{id:number;x:number;y:number;startX:number;startY:number;moved:boolean}|undefined;
  canvas.onpointerdown=e=>{if(e.button!==0)return;canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};};
  canvas.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>4)drag.moved=true;
    if(drag.moved){yaw-=dx*.005;pitch=Math.max(-.65,Math.min(.65,pitch-dy*.005));camera.rotation.set(pitch,yaw,0);draw();}
    drag.x=e.clientX;drag.y=e.clientY;
  };
  canvas.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;const moved=drag.moved;drag=undefined;if(moved)return;
    const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(pointer,camera);
    const hit=ray.intersectObjects(pickables.filter(p=>p.parent?.visible!==false),false)[0];if(hit){select(hit.object.userData.index);void loadNearest();}
  };
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=undefined;};
  const mapping:Record<string,string>={ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d',w:'w',a:'a',s:'s',d:'d'};
  function down(e:KeyboardEvent){if(e.ctrlKey||e.metaKey||e.altKey||(e.target instanceof HTMLElement&&(e.target.matches('input,textarea,select')||e.target.isContentEditable)))return;const k=mapping[e.key]??mapping[e.key.toLowerCase()];if(!k)return;e.preventDefault();keys.add(k);step();}
  function up(e:KeyboardEvent){const k=mapping[e.key]??mapping[e.key.toLowerCase()];if(k)keys.delete(k);}
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);
  const release=()=>keys.clear();canvas.addEventListener('blur',release);window.addEventListener('blur',release);
  function step(now=performance.now()){
    if(disposed||raf)return;
    const dt=Math.min(.045,last?(now-last)/1000:.016);last=now;
    if(keys.size){const f=Number(keys.has('w'))-Number(keys.has('s')),r=Number(keys.has('d'))-Number(keys.has('a'));
      const speed=3.2*dt/Math.max(1,Math.hypot(f,r)),dx=(-Math.sin(yaw)*f+Math.cos(yaw)*r)*speed,dz=(-Math.cos(yaw)*f-Math.sin(yaw)*r)*speed;
      const moved=museumPosition(plan,camera.position.x+dx,camera.position.z+dz);
      if(moved){camera.position.x=moved.x;camera.position.z=moved.z;draw();void loadNearest();}
    }
    if(keys.size)raf=requestAnimationFrame(t=>{raf=0;step(t);});else last=0;
  }
  const resize=new ResizeObserver(()=>{if(disposed)return;const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw();});
  resize.observe(canvas);canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback();});
  select(-1);step();void loadNearest();
  return ()=>{stopPresence();disposed=true;meshWorker?.terminate();rejectMesh?.(Error('Visita cancelada'));cancelAnimationFrame(raf);resize.disconnect();window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',release);
    for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();renderer.dispose();renderer.forceContextLoss();root.remove();};
}
