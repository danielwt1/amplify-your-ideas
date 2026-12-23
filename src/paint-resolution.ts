/** Logical coordinates never change; only the density of the backing raster. */
export const logicalPaintSize=512;
export type PaintResolution=512|1024;
export const validPaintResolution=(value:unknown):value is PaintResolution=>value===512||value===1024;
export const rasterScale=(resolution:PaintResolution)=>resolution/logicalPaintSize;
export const rasterCacheLimit=(resolution:PaintResolution,checkpoint:boolean)=>
  Math.max(1,Math.floor((checkpoint?5:10)*logicalPaintSize**2/resolution**2));
