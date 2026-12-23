// Local-only backing store for documents that exceed the synchronous storage quota.
// Resolve only after the transaction commits, not after the individual put request.
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('shadowverse-paint-drafts',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('documents');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('Almacenamiento de pintura bloqueado.'));
});
async function transact<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await open();
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction('documents',mode),request=operation(tx.objectStore('documents'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=tx.onerror=()=>reject(tx.error??Error('No se pudo guardar la pintura.'));
    });
  }finally{db.close();}
}
export const writeLargePaintDraft=(raw:string)=>transact('readwrite',store=>store.put(raw,'local'));
export const readLargePaintDraft=()=>transact('readonly',store=>store.get('local')) as Promise<string|undefined>;
