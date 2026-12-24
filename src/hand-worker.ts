import {deformClayByHand,prepareHandSource,clayVolume,type Piece,type ClaySymmetry,type HandSource} from './sculpture.ts';
import type {HandGesture} from './hand-deformation.ts';
import {claySurface} from './clay-surface.ts';
import {handPreview} from './hand-preview.ts';
import {preservedClayData} from './preserved-clay.ts';
export type HandJob={id:number;piece?:Piece;gesture:HandGesture;symmetry:ClaySymmetry};
let baseline:Piece|undefined,source:HandSource|undefined,id=-1;
self.addEventListener('message',(event:MessageEvent<HandJob>)=>{
  const job=event.data;
  try {
    if(job.piece){baseline=job.piece;source=prepareHandSource(baseline);id=job.id;}
    if(!baseline||!source||id!==job.id)throw Error('Gesto desactualizado.');
    const piece={...baseline};
    const changed=deformClayByHand(piece,job.gesture,job.symmetry,source);
    if(!changed){self.postMessage({id,changed});return;}
    const data=preservedClayData(piece);
    const surface=claySurface(clayVolume(piece.clay!,piece.grid!),data?.signed,data?.refinement);
    const preview=handPreview(surface,piece.grid!.pitch,piece.grid!.origin);
    self.postMessage({id,changed,piece,preview},{transfer:[preview.positions.buffer,preview.indices.buffer,preview.normals.buffer,piece.clay!.buffer as ArrayBuffer]});
  }catch(error){self.postMessage({id:job.id,error:error instanceof Error?error.message:'No se pudo deformar la pieza.'});}
});
