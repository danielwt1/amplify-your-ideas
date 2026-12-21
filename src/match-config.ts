import type {GameMode} from './game-shell.ts';
export type MatchConfig={mode:GameMode;capacity:2|3|4;privacy:'private'|'public';blind:boolean};
export const DEFAULT_MATCH:Readonly<MatchConfig>={mode:'paint',capacity:2,privacy:'private',blind:true};
export const MATCH_STORAGE_KEY='shadowverse-match-setup-v1';
/** A configuration is not a room. It contains no server identity or membership. */
export function normalizeMatch(value:unknown):MatchConfig{
  const v=value&&typeof value==='object'?value as Record<string,unknown>:{};
  return {mode:v.mode==='sculpt'?'sculpt':'paint',
    capacity:v.capacity===3||v.capacity===4?v.capacity:2,
    privacy:v.privacy==='public'?'public':'private',
    blind:typeof v.blind==='boolean'?v.blind:true};
}
export function inviteCode(value:string):string|undefined{
  const code=value.trim().toUpperCase();
  return /^(?:[A-Z0-9]{6,12}|[A-F0-9]{32})$/.test(code)?code:undefined;
}
/** Accept only the intended route on this deployment. Never navigate to pasted URLs. */
export function parseInvitation(value:string,origin:string):string|undefined{
  const raw=value.trim();
  if(raw.length>512)return;
  const code=inviteCode(raw);if(code)return code;
  try{
    const url=new URL(raw);
    if(url.origin!==origin||url.username||url.password)return;
    const [route,query]=url.hash.split('?');
    if(route!=='#unirse'||!query)return;
    const params=new URLSearchParams(query);
    if(params.getAll('codigo').length!==1)return;
    return inviteCode(params.get('codigo')??'');
  }catch{return;}
}
