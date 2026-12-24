import {museumMesh} from './museum-mesh.ts';
self.addEventListener('message',(e:MessageEvent<string>)=>{
  try{const preview=museumMesh(e.data);self.postMessage({preview},{transfer:[preview.positions.buffer,preview.indices.buffer,preview.normals.buffer]});}
  catch{self.postMessage({error:'No se pudo validar la escultura pública.'});}
});
