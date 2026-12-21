import {composePaint,type CompositionJob} from './paint-composition-job.ts';
self.addEventListener('message',(event:MessageEvent<{id:number;job:CompositionJob}>)=>{
  const {id,job}=event.data;
  try {const result=composePaint(job);self.postMessage({id,result});}
  catch {self.postMessage({id,error:true});}
});
