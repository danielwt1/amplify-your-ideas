/** Render-only camera: below 100% the whole paper recedes; above it the pixel viewport magnifies. */
export function cameraZoom(value:number):number {
  return Number.isFinite(value)?Math.max(.5,Math.min(3,value)):1;
}
export function sceneScale(zoom:number):number {
  return 1+(cameraZoom(zoom)-.5)*.16;
}
