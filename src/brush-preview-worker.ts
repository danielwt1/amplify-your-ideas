import {buildBrushPreview,type BrushPreviewJob,type BrushPreviewResult} from './brush-preview.ts';
import {ClaySurfaceCache} from './clay-surface.ts';

const cache=new ClaySurfaceCache();
let cachedId:string|undefined;
self.addEventListener('message',(event:MessageEvent<BrushPreviewJob>)=>{
  const {revision,piece}=event.data;
  try{
    const useCache=!!(piece.baseSize||piece.surfaceReference)&&(piece.clay?.length??0)>=400_000;
    if(!useCache||cachedId!==piece.id)cache.reset();
    cachedId=useCache?piece.id:undefined;
    const preview=buildBrushPreview(piece,useCache?cache:undefined);
    const result:BrushPreviewResult={revision,preview};
    self.postMessage(result,{transfer:preview?[preview.positions.buffer,preview.normals.buffer,preview.indices.buffer]:[]});
  }catch(error){
    const result:BrushPreviewResult={revision,error:error instanceof Error?error.message:'No se pudo actualizar la superficie.'};
    self.postMessage(result);
  }
});
