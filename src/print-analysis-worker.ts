import {analyzePrint} from './print-analysis.ts';
import type {Surface} from './mesh.ts';
self.onmessage=(e:MessageEvent<{surface:Surface;height:number}>)=>{
  try{self.postMessage({report:analyzePrint(e.data.surface,e.data.height)});}
  catch(error){self.postMessage({error:error instanceof Error?error.message:'No se pudo estimar la impresión.'});}
};
