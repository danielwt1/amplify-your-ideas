import { mountMuseum } from './gallery/museum.ts';
import { isArtworkId } from './gallery/publication-client.ts';
import { mountOnlineLobby, type OnlineStudio } from './rooms/online-lobby.ts';
import {DEFAULT_MATCH,MATCH_STORAGE_KEY,normalizeMatch,inviteCode,parseInvitation,type MatchConfig} from './match-config.ts';
export type GameMode='paint'|'sculpt';
type GamePage='home'|'modes'|'preferences'|'studio'|'match'|'lobby'|'join'|'museum'|'artwork';
export type GameRoute={page:GamePage;mode?:GameMode;code?:string;invalidInvite?:boolean;artworkId?:string};
const key='shadowverse-game-v1';
export function gameRoute(hash:string):GameRoute {
  if(hash==='#taller/pintura')return {page:'studio',mode:'paint'};
  if(hash==='#taller/escultura')return {page:'studio',mode:'sculpt'};
  if(hash==='#modalidades')return {page:'modes'};
  if(hash==='#nueva-partida')return {page:'match'};
  if(hash==='#sala')return {page:'lobby'};
  if(hash==='#unirse')return {page:'join'};
  if(hash.startsWith('#unirse?')){
    const params=new URLSearchParams(hash.slice('#unirse?'.length));
    const code=params.getAll('codigo').length===1?inviteCode(params.get('codigo')??''):undefined;
    return code?{page:'join',code}:{page:'join',invalidInvite:true};
  }
  if(hash==='#museo')return {page:'museum'};
  if(hash.startsWith('#obra/')) {const id=hash.slice(6);return {page:'artwork',artworkId:isArtworkId(id)?id:undefined};}
  if(hash==='#ajustes')return {page:'preferences'};
  return {page:'home'};
}
const routeFor=(mode:GameMode)=>mode==='paint'?'#taller/pintura':'#taller/escultura';
type GamePreferences={last?:GameMode;motion?:boolean;contrast?:boolean};
function read():GamePreferences {
  try {const p=JSON.parse(localStorage.getItem(key)??'{}');return {
    last:p.last==='paint'||p.last==='sculpt'?p.last:undefined,
    motion:p.motion===true,contrast:p.contrast===true,
  };}catch{return {};}
}
export function mountGameShell({openStudio, leaveStudio, openOnlineStudio, capturePaint, captureSculpture, restoreOnlineDraft}: {
  openStudio: (mode: GameMode) => void; leaveStudio: () => void;
  restoreOnlineDraft:(editor:OnlineStudio,payload:string,expected:string|null)=>boolean;
  openOnlineStudio: (editor: OnlineStudio) => void; capturePaint: () => string | undefined; captureSculpture: () => string | undefined;
}) {
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
  const shell=get('game-shell'),header=document.querySelector<HTMLElement>('.masthead')!,main=document.querySelector<HTMLElement>('main')!;
  const prefs=read();
  // Old local drafts exist independently of menu preferences. No new session
  // wipes them, and a returning user can resume without creating a fake room.
  if(!prefs.last){try{if(localStorage.getItem('shadowverse-sculptor-A-v1')||localStorage.getItem('shadowverse-sculptor-B-v1'))prefs.last='sculpt';else if(localStorage.getItem('shadowverse-painting-draft-v1'))prefs.last='paint';}catch{}}
  let page:GamePage='home';
  let match:MatchConfig={...DEFAULT_MATCH};
  try{match=normalizeMatch(JSON.parse(localStorage.getItem(MATCH_STORAGE_KEY)??'null'));}catch{}
  const form=get<HTMLFormElement>('game-match-form');
  function fillMatch(){
    for(const [name,value] of [
      ['match-mode',match.mode],['match-capacity',String(match.capacity)],['match-privacy',match.privacy]
    ])form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.checked=true;
    get<HTMLInputElement>('game-match-blind').checked=online ? true : match.blind;
  }
  function readMatch(){
    const data=new FormData(form);
    match=normalizeMatch({mode:data.get('match-mode'),capacity:Number(data.get('match-capacity')),
      privacy:data.get('match-privacy'),blind:get<HTMLInputElement>('game-match-blind').checked});
    try{localStorage.setItem(MATCH_STORAGE_KEY,JSON.stringify(match));}catch{}
  }
  function renderLobby(){
    get('game-lobby-mode').textContent=match.mode==='paint'?'Pintura':'Escultura';
    get('game-lobby-privacy').textContent=match.privacy==='private'?'Privada':'Pública';
    get('game-lobby-blind').textContent=match.blind?'A ciegas':'Aportes visibles';
    get('game-lobby-capacity').textContent='Capacidad prevista · '+match.capacity+' jugadores';
    const seats=Array.from({length:match.capacity},(_,index)=>{
      const seat=document.createElement('div');seat.className='game-lobby-seat';
      const icon=document.createElement('span');icon.className='game-seat-icon';icon.setAttribute('aria-hidden','true');
      const label=document.createElement('span');label.textContent='Puesto '+(index+1);
      seat.append(icon,label);return seat;
    });get('game-lobby-seats').replaceChildren(...seats);
  }
  const joinInput=get<HTMLInputElement>('game-join-code'),joinStatus=get('game-join-status');
  function showJoinStatus(message:string,error=false){
    joinStatus.textContent=message;joinInput.setAttribute('aria-invalid',String(error));
    joinStatus.classList.toggle('game-room-error',error);
  }
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}};
  const applyPreferences=()=>{
    document.body.classList.toggle('game-reduced-motion',Boolean(prefs.motion));
    document.body.classList.toggle('game-high-contrast',Boolean(prefs.contrast));
    get<HTMLInputElement>('game-reduce-motion').checked=Boolean(prefs.motion);
    get<HTMLInputElement>('game-high-contrast').checked=Boolean(prefs.contrast);
  };
  const go=(hash:string)=>{if(location.hash===hash)render();else location.hash=hash;};
  const enter=(mode:GameMode)=>go(routeFor(mode));
  let studioKey: string | undefined;
  const online = mountOnlineLobby(go, () => {
    if (location.hash === '#sala' && studioKey !== online?.editor()?.key) render();
  }, capturePaint, captureSculpture, restoreOnlineDraft);
  const museum=mountMuseum(online?.publicationRpc,()=>online?.publicationIdentity(),go,()=>online?.publicationSignIn());
  function render(){
    const next=gameRoute(location.hash);
    const editor = next.page === 'lobby' ? online?.editor() : undefined;
    const nextStudioKey = editor?.key ?? (next.page === 'studio' ? next.mode : undefined);
    const changed = studioKey !== nextStudioKey;
    if (changed && studioKey) leaveStudio();
    studioKey = nextStudioKey;
    const studio = Boolean(studioKey);
    page=next.page;
    document.body.dataset.gameScreen=studio?'studio':'menu';
    shell.hidden=studio;header.hidden=!studio;main.hidden=!studio;
    header.inert=!studio;main.inert=!studio;shell.inert=studio;
    for(const [id,route] of [['game-home','home'],['game-modes','modes'],['game-preferences','preferences'],['game-match','match'],['game-lobby','lobby'],['game-join-page','join'],['game-museum','museum'],['game-artwork','artwork']])get(id).hidden=next.page!==route;
    if(next.page==='museum'||next.page==='artwork')museum.render(next.page,next.artworkId);else museum.leave();
    if (editor) {
      if (changed) { openOnlineStudio(editor); online?.showRoom(); get('game-menu-button').focus({preventScroll:true}); }
      return;
    }
    if(studio&&next.mode){prefs.last=next.mode;save();openStudio(next.mode);get('game-menu-button').focus({preventScroll:true});return;}
    get('paint').hidden=true;get('sculpt').hidden=true;
    const resume=get<HTMLButtonElement>('game-continue');resume.hidden=!prefs.last;
    get('game-last-label').textContent=prefs.last==='paint'?'Pintura':prefs.last==='sculpt'?'Escultura':'';
    get('game-mode-title').textContent='Elige tu taller';
    get('game-mode-description').textContent='Crea los dos aportes A/B y descubre la obra conjunta.';
    if(next.page==='match')fillMatch();
    if(next.page==='lobby') { if (online) online.showRoom(); else renderLobby(); }
    if(next.page==='join'){
      joinInput.value=next.code??'';
      showJoinStatus(next.invalidInvite?'La invitación no tiene un código válido. Puedes pegar otra.':online?'':next.code?'Invitación reconocida. La sala no se puede verificar hasta conectar el servicio online.':'El servicio de salas todavía no está conectado.',Boolean(next.invalidInvite));
      // Prefill invitations, but let the player confirm before joining a room that may start immediately.
      if (next.code && online) showJoinStatus('Invitación lista. Confirma para ocupar tu plaza.', false);
    }
    // Focus follows screen changes without causing page scroll.
    const current=shell.querySelector<HTMLElement>('.game-page:not([hidden])');
    current?.querySelector<HTMLElement>('button:not([hidden])')?.focus({preventScroll:true});
  }
  get('game-continue').onclick=()=>{if(prefs.last)enter(prefs.last);};
  get('game-new').onclick=()=>go('#nueva-partida');
  get('game-join').onclick=()=>go('#unirse');
  get('game-free').onclick=()=>go('#modalidades');
  form.onchange=readMatch;
  form.onsubmit=e=>{e.preventDefault();readMatch();if (online) online.create(match); else go('#sala');};
  get('game-lobby-back').onclick=()=>go(online ? '#menu' : '#nueva-partida');
  if (!online) {
    get('game-lobby-start').hidden = false;
    const localWorkshop = get<HTMLButtonElement>('game-lobby-free');
    localWorkshop.hidden = false;
    localWorkshop.onclick = () => enter(match.mode);
  }
  get<HTMLFormElement>('game-join-form').onsubmit=e=>{
    e.preventDefault();const code=parseInvitation(joinInput.value,location.origin);
    if(!code){showJoinStatus('Pega un enlace de Shadowverse o un código de invitación válido.',true);joinInput.focus();return;}
    joinInput.value=code;
    if (online) { online.join(code, joinStatus); return; }
    showJoinStatus('Formato válido. No se puede verificar si la sala existe hasta conectar el servicio online.');
  };
  joinInput.oninput=()=>showJoinStatus(online ? '' : 'El servicio de salas todavía no está conectado.');
  get('game-museum-button').onclick=()=>go('#museo');
  get('game-settings').onclick=()=>go('#ajustes');
  shell.querySelectorAll<HTMLButtonElement>('[data-game-back]').forEach(b=>b.onclick=()=>go('#menu'));
  shell.querySelectorAll<HTMLButtonElement>('[data-game-mode]').forEach(b=>b.onclick=()=>enter(b.dataset.gameMode as GameMode));
  get('game-menu-button').onclick=()=>go('#menu');
  get<HTMLInputElement>('game-reduce-motion').onchange=e=>{prefs.motion=(e.target as HTMLInputElement).checked;applyPreferences();save();};
  get<HTMLInputElement>('game-high-contrast').onchange=e=>{prefs.contrast=(e.target as HTMLInputElement).checked;applyPreferences();save();};
  const full=get<HTMLButtonElement>('game-fullscreen');
  full.hidden=!document.fullscreenEnabled;
  full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{full.textContent='Pantalla completa no disponible';}};
  document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'Salir de pantalla completa':'Pantalla completa';});
  shell.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&page!=='home'){event.preventDefault();go('#menu');return;}
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement||event.target instanceof HTMLTextAreaElement)return;
    const buttons=Array.from(shell.querySelectorAll<HTMLButtonElement>('.game-page:not([hidden]) button:not([hidden]):not(:disabled)'));
    if(!buttons.length)return;event.preventDefault();
    const i=buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
  });
  window.addEventListener('hashchange',render);
  applyPreferences();render();
  return {enter};
}
