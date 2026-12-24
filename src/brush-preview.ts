import {ClaySurfaceCache,claySurface} from './clay-surface.ts';
import {preservedClayData} from './preserved-clay.ts';
import {clayVolume,pristineSize,standardGrid,type Piece} from './sculpture.ts';
import {handPreview,type HandPreview} from './hand-preview.ts';

/** Same interactive surface as geometryOf; no voxel or triangle decimation. */
export function buildBrushPreview(piece:Piece,cache?:ClaySurfaceCache):HandPreview|undefined {
  if(pristineSize(piece))return undefined;
  const grid=piece.grid??standardGrid,volume=clayVolume(piece.clay!,grid);
  const data=preservedClayData(piece);
  const surface=cache?cache.patchSurface(volume,data?.signed,data?.refinement):claySurface(volume,data?.signed,data?.refinement);
  return handPreview(surface,grid.pitch,grid.origin);
}
export type BrushPreviewJob={revision:number;piece:Piece};
export type BrushPreviewResult={revision:number;preview?:HandPreview;error?:string};
