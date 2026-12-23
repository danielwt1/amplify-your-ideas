import {presentationStyle} from './presentation.ts';
import type {Artwork} from './publication-client.ts';
import {decodeSurface,pngUrl} from './artifacts.ts';

export const videoDuration=6000;
export const videoFps=24;
const frameInterval=1000/videoFps;
// A successful download must not silently pass a severely throttled capture.
// This measures rendered frames; the browser acceptance test separately
// inspects the actual encoded frames, since MediaRecorder may drop them.
export function acceptableVideoCadence(frames:readonly number[]){
  if(frames.length<Math.ceil(videoDuration*videoFps/1000*.8)||frames[0]!==0||
     (frames.at(-1)??0)<videoDuration)return false;
  return frames.every((t,i)=>Number.isFinite(t)&&(i===0||(t>frames[i-1]&&t-frames[i-1]<=250)));
}
export const frameProgress=(elapsed:number)=>Math.min(1,Math.max(0,elapsed/videoDuration));
export function recordingType(supports:(type:string)=>boolean){
  return ['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm','video/mp4'].find(supports);
}
const cancelled=()=>new DOMException('Video cancelado.','AbortError');
type Scene={draw:(progress:number)=>void;dispose:()=>void};

async function sceneFor(artwork:Artwork,ctx:CanvasRenderingContext2D):Promise<Scene>{
  const style=presentationStyle(artwork.presentation);
  if(!artwork.artifact)throw Error('La obra no contiene un artefacto.');
  if(artwork.mode==='painting'){
    const img=new Image();img.src=pngUrl(artwork.artifact,512);await img.decode();
    if(img.naturalWidth!==512||img.naturalHeight!==512)throw Error('Imagen inválida.');
    return {draw(p){const size=508+32*Math.sin(Math.PI*p);ctx.fillStyle=style.background;ctx.fillRect(0,0,720,720);ctx.drawImage(img,(720-size)/2,(630-size)/2,size,size);},dispose(){}};
  }
  const surface=decodeSurface(artwork.artifact),THREE=await import('three');
  // Draw the exact validated surface, not an approximation or the thumbnail.
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});
  const geo=new THREE.BufferGeometry();let material:InstanceType<typeof THREE.MeshStandardMaterial>|undefined;
  try{
    renderer.setSize(720,630,false);renderer.setPixelRatio(1);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(surface.positions,3));geo.setIndex(surface.indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    material=new THREE.MeshStandardMaterial({color:style.material,roughness:.65});
    const mesh=new THREE.Mesh(geo,material),scene=new THREE.Scene();scene.background=new THREE.Color(style.background);scene.add(mesh);
    const radius=geo.boundingSphere!.radius;mesh.position.copy(geo.boundingSphere!.center).multiplyScalar(-1);
    scene.add(new THREE.HemisphereLight(0xffeee0,0x606978,style.ambient));const light=new THREE.DirectionalLight(0xffe9d4,style.key);light.position.set(style.direction[0],style.direction[1],style.direction[2]);scene.add(light);
    const camera=new THREE.PerspectiveCamera(36,720/630,Math.max(radius*.001,.000001),radius*100);
    return {draw(p){const angle=.65+2*Math.PI*p;camera.position.set(Math.sin(angle)*radius*3.8,radius*1.4,Math.cos(angle)*radius*3.8);camera.lookAt(0,0,0);renderer.render(scene,camera);ctx.drawImage(renderer.domElement,0,0);},
      dispose(){geo.dispose();material?.dispose();renderer.dispose();renderer.forceContextLoss();}};
  }catch(e){geo.dispose();material?.dispose();renderer.dispose();renderer.forceContextLoss();throw e;}
}

/** Local-only video recording. Real-time capture is cancelled when hidden; no
 * frame rendering or upload continues after route change/cancel. */
export async function recordArtworkVideo(artwork:Artwork,signal:AbortSignal,onProgress:(p:number)=>void){
  if(signal.aborted)throw cancelled();
  if(typeof MediaRecorder==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function')throw Error('Este navegador no permite grabar canvas.');
  const mime=recordingType(t=>MediaRecorder.isTypeSupported(t));
  if(!mime)throw Error('No hay un formato de video compatible.');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=720;
  const ctx=canvas.getContext('2d')!;let scene:Scene|undefined,stream:MediaStream|undefined;
  let frameTimer:ReturnType<typeof setTimeout>|undefined,timer:ReturnType<typeof setTimeout>|undefined,recorder:MediaRecorder|undefined;
  try{
    scene=await sceneFor(artwork,ctx);if(signal.aborted)throw cancelled();
    const render=(p:number)=>{scene!.draw(p);ctx.fillStyle='#202a2a';ctx.fillRect(0,630,720,90);
      ctx.fillStyle='#f4e7d4';ctx.font='25px system-ui';ctx.textAlign='center';ctx.fillText(artwork.title,360,665,680);
      ctx.font='16px system-ui';ctx.fillStyle='#b9c4bf';ctx.fillText(artwork.authors.map(a=>a.name).join(' · ')+' · Shadowverse',360,695,680);};
    render(0);
    // Explicit capture avoids relying on a display refresh or compositing
    // cadence: a canvas not attached to the DOM can be throttled by rAF.
    const manual=typeof globalThis.CanvasCaptureMediaStreamTrack!=='undefined'&&
      typeof CanvasCaptureMediaStreamTrack.prototype.requestFrame==='function';
    stream=canvas.captureStream(manual?0:videoFps);
    const track=stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack|undefined;
    const requestFrame=()=>{if(manual)track?.requestFrame();};
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3_000_000});
    const chunks:Blob[]=[];
    return await new Promise<{blob:Blob;extension:string}>((resolve,reject)=>{
      let done=false,failed:unknown;
      const finish=(error?:unknown)=>{if(done)return;done=true;clearTimeout(frameTimer);clearTimeout(timer);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);
        if(error){reject(error);return;}const blob=new Blob(chunks,{type:recorder!.mimeType||mime});if(!blob.size){reject(Error('No se grabaron cuadros.'));return;}resolve({blob,extension:blob.type.includes('mp4')?'mp4':'webm'});};
      const stop=(error?:unknown)=>{failed=error;if(recorder!.state!=='inactive')recorder!.stop();else finish(error);};
      const abort=()=>stop(cancelled());
      const visibility=()=>{if(document.hidden)stop(Error('Mantén esta pestaña visible para generar el video.'));};
      signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility);
      recorder!.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder!.onerror=()=>stop(Error('Falló la grabación de video.'));
      recorder!.onstop=()=>finish(failed);
      try{recorder!.start(250);if(signal.aborted||document.hidden){stop(cancelled());return;}
        const started=performance.now(),frames=[0];let nextFrame=1;
        requestFrame();onProgress(0);
        const frame=()=>{if(done||recorder!.state==='inactive')return;try{
          const elapsed=performance.now()-started,progress=frameProgress(elapsed);
          render(progress);requestFrame();frames.push(elapsed);onProgress(progress);
          if(progress>=1){
            if(!acceptableVideoCadence(frames)){stop(Error('El navegador no pudo mantener una grabación fluida. Mantén la pestaña visible y vuelve a intentar.'));return;}
            // Give the last requested frame one interval to reach the recorder.
            frameTimer=setTimeout(()=>stop(),frameInterval);return;
          }
          // Schedule on a monotonic timeline, skipping missed deadlines rather
          // than encoding a burst of near-identical catch-up frames.
          nextFrame=Math.max(nextFrame+1,Math.floor(elapsed/frameInterval)+1);
          const next=Math.min(videoDuration,nextFrame*frameInterval);
          frameTimer=setTimeout(frame,Math.max(1,next-(performance.now()-started)));
        }catch(e){stop(e);}};
        frameTimer=setTimeout(frame,frameInterval);
        timer=setTimeout(()=>stop(Error('La grabación excedió el tiempo permitido.')),15000);
      }catch(e){finish(e);}
    });
  }finally{clearTimeout(frameTimer);clearTimeout(timer);if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(t=>t.stop());scene?.dispose();}
}
