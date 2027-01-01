import {drawSurface} from './artifacts.ts';
import type {Surface} from '../mesh.ts';
import type {Presentation} from './presentation.ts';

/** Read-only exact-mesh preview when WebGL cannot open.
 * The raster is presentation only; export/publication continue using the source mesh. */
export function mountSurfaceRaster(target:HTMLElement,surface:Surface,presentation:Presentation='studio',retry?:()=>void){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  canvas.setAttribute('aria-label','Vista de la escultura');
  let yaw=.65,pitch=.28,disposed=false;
  const render=()=>{if(!disposed)drawSurface(canvas,surface,yaw,pitch,presentation);};
  const button=(label:string,action:()=>void)=>{const node=document.createElement('button');node.type='button';node.textContent=label;node.className='game-room-secondary';node.onclick=()=>{if(!disposed)action();};return node;};
  const rotate=button('Girar escultura',()=>{yaw+=Math.PI/4;render();});
  const controls=document.createElement('div');controls.className='surface-raster-controls';
  controls.append(rotate,button('Frontal',()=>{yaw=0;pitch=0;render();}),button('Lateral',()=>{yaw=Math.PI/2;pitch=0;render();}));
  if(retry)controls.append(button('Reintentar visor 3D',retry));
  const box=document.createElement('div');box.className='publication-raster';box.append(canvas,controls);
  render();target.replaceChildren(box);
  return ()=>{if(!disposed){disposed=true;box.remove();}};
}
