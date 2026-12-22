/** A versioned, private draft. Only hashes and confirmed versions are kept as
 * coordination metadata; the editable project stays in its original local key. */
export type DraftAck={version:number;hash:string|null};
export type DraftMeta={confirmed?:DraftAck;attempt?:{expected:number;hash:string}};
export type DraftDecision='confirmed'|'upload'|'restore'|'conflict';
export function decideDraft(localHash:string|null,remote:DraftAck,meta:DraftMeta):DraftDecision {
  if(localHash===remote.hash)return 'confirmed';
  if(localHash===null)return 'restore';
  if(remote.version===0)return 'upload';
  if(meta.attempt?.hash===remote.hash && remote.version>meta.attempt.expected)return 'upload';
  if(meta.confirmed?.version===remote.version && meta.confirmed.hash===remote.hash)return 'upload';
  if(meta.confirmed?.hash===localHash)return 'restore';
  return 'conflict';
}
export async function digestDraft(payload:string|null):Promise<string|null>{
  if(payload===null)return null;
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export function readDraftMeta(storage:Pick<Storage,'getItem'>,key:string):DraftMeta{
  try{
    const value=JSON.parse(storage.getItem(key+':sync-v1')??'{}') as DraftMeta;
    const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
    const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
    const c=value.confirmed,a=value.attempt;
    return {...(c&&count(c.version)&&(c.version===0?c.hash===null:hash(c.hash))?{confirmed:c}:{}),
      ...(a&&count(a.expected)&&hash(a.hash)?{attempt:a}:{})};
  }catch{return {}}
}
export function writeDraftMeta(storage:Pick<Storage,'setItem'>,key:string,meta:DraftMeta){
  try{storage.setItem(key+':sync-v1',JSON.stringify(meta));}catch{/* draft stays local; next recovery uses the conservative conflict path */}
}

/** Keep committed edits usable by the sync loop even when browser storage is
 * full or denied. In-memory fallback survives menu changes, not a tab reload. */
const volatileDrafts=new Map<string,string>();
export function readDraftData(key:string):string|null{
  if(volatileDrafts.has(key))return volatileDrafts.get(key)!;
  try{return localStorage.getItem(key)}catch{return null}
}
export function writeDraftData(key:string,payload:string):boolean{
  try{localStorage.setItem(key,payload);volatileDrafts.delete(key);return true}
  catch{volatileDrafts.set(key,payload);return false}
}
