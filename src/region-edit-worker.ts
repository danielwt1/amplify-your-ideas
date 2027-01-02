import {runRegionJob,type RegionRequest} from './region-edit-plan.ts';
self.addEventListener('message',(event:MessageEvent<{id:number;job:RegionRequest}>)=>{
  const {id,job}=event.data;
  try{
    const result=runRegionJob(job);
    const transfer=result.kind==='plan'&&result.changed?[result.clay.buffer,...(result.preview?[result.preview.positions.buffer,result.preview.indices.buffer,result.preview.normals.buffer]:[])]:[];
    self.postMessage({id,result},{transfer:transfer as ArrayBuffer[]});
  }catch(error){self.postMessage({id,error:error instanceof Error?error.message:'No se pudo calcular la región.'});}
});
