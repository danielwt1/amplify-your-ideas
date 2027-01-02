export type MuseumMoveKey = 'w'|'a'|'s'|'d';
export function museumMoveKey(key:string):MuseumMoveKey|undefined {
  const lower=key.toLowerCase();
  return lower==='w'||lower==='a'||lower==='s'||lower==='d'?lower:undefined;
}
