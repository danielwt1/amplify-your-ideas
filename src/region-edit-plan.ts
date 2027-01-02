import {regionFacesFromTriangles,selectRegionFaces,extrudeRegionFaces,transformRegionFaces,clayVolume,type Piece,type RegionFace,type RegionOperation,type RegionAnchor,type XYZ} from './sculpture.ts';
import type {RegionTriangle} from './region-raster.ts';
import {claySurface} from './clay-surface.ts';
import {preservedClayData} from './preserved-clay.ts';
import {tessellateCurved} from './curved-tessellation.ts';
import {handPreview} from './hand-preview.ts';
export type RegionMapRequest={kind:'map';piece:Piece;triangles?:RegionTriangle[];local?:{point:XYZ;normal:XYZ;width:number}};
export type RegionPlanRequest={kind:'plan';piece:Piece;faces:RegionFace[];operation:RegionOperation;amount:number;axis:0|1|2;smooth:boolean;anchor:RegionAnchor;contact?:XYZ;preview:boolean};
export type RegionRequest=RegionMapRequest|RegionPlanRequest;
export function runRegionJob(job:RegionRequest){
  if(job.kind==='map')return {kind:'map' as const,faces:job.local?selectRegionFaces(job.piece,job.local.point,job.local.normal,job.local.width):regionFacesFromTriangles(job.piece,job.triangles??[])};
  // No mutation of the input baseline: only the successful candidate is returned.
  const candidate={...job.piece};
  const changed=job.operation==='extrude'?extrudeRegionFaces(candidate,job.faces,job.amount):transformRegionFaces(candidate,job.faces,job.operation,job.axis,job.amount,job.smooth,job.anchor,job.contact);
  if(!changed)return {kind:'plan' as const,changed:false as const};
  let preview;
  if(job.preview){
    const grid=candidate.grid!,data=preservedClayData(candidate);
    let surface=claySurface(clayVolume(candidate.clay!,grid),data?.signed,data?.refinement);
    if(data?.project)surface=tessellateCurved(surface,data.project);
    preview=handPreview(surface,grid.pitch,grid.origin);
  }
  return {kind:'plan' as const,changed:true as const,grid:candidate.grid!,clay:candidate.clay!,preview};
}
export type RegionJobResult=ReturnType<typeof runRegionJob>;
