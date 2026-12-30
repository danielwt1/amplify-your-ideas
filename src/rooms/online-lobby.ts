import {decideDraft,digestDraft,readDraftMeta,writeDraftMeta,readDraftData,type DraftMeta,type DraftAck} from './private-draft-sync.ts';
import { mountPaintingRound } from './online-paint.ts';
import { mountSculptureRound } from './online-sculpt.ts';
import { mountPublicationControls,type PublicationDraftArtifact } from '../gallery/publication-controls.ts';
import { failedLobbyConnection, lobbyConnectionMessage, lobbyFooterLabel, lobbyStartPolicy, lobbyWaitingMessage, participantLabel, type LobbyConnection } from './lobby-feedback.ts';
import type { MatchConfig } from '../match-config.ts';
import { connectAmplifyLobby, isOnlineInvite, LobbyError, type LobbyRoom, type PublicRoom, type PrivateDraft } from './amplify-lobby.ts';

declare const __SHADOWVERSE_BACKEND_URL__: string;
declare const __SHADOWVERSE_PUBLISHABLE_KEY__: string;

type Invitation = { code: string; expiresAt: number };
type Seat = { room: LobbyRoom; privacy: MatchConfig['privacy']; invitation?: Invitation; guestSecret?: string };
const issueInvitation = (code?: string): Invitation | undefined => code ? { code, expiresAt: Date.now() + 86_400_000 } : undefined;
const validInvitation = (value?: Invitation) => value && isOnlineInvite(value.code) && value.expiresAt > Date.now();
export type OnlineStudio = { key: string; slot: LobbyRoom['me']; mode: 'paint' | 'sculpt' };
type EntryIdentity = { name: string; guestSecret?: string };
const roomKey = 'shadowverse-online-room-v1';
const guestHostKey = 'shadowverse-guest-host-v1';
const nicknameKey = 'shadowverse-guest-nickname-v1';
const newGuestSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),
  byte => byte.toString(16).padStart(2, '0')).join('');
const modeLabel = (mode: LobbyRoom['mode']) => mode === 'painting' ? 'Pintura' : 'Escultura';

function describe(error: unknown): string {
  if (error instanceof LobbyError) {
    switch (error.message) {
      case 'room_inaccessible': return 'La sala o la invitación ya no está disponible.';
      case 'room_full': return 'La sala se llenó. Busca otra partida o vuelve a intentarlo más tarde.';
      case 'room_started': return 'La partida ya comenzó.';
      case 'round_mismatch': return 'La ronda cambió. Recuperando su estado…';
      case 'round_not_revealed': return 'Falta completar la ronda actual.';
      case 'round_limit': return 'Esta sala completó sus diez rondas. Crea una nueva partida.';
      case 'room_not_ready': return 'Faltan participantes para comenzar una ronda.';
      case 'room_creation_limit': return 'Se alcanzó el límite de creación de salas. Inténtalo más tarde.';
    }
    if (error.code === '42501') return 'Tu sesión ya no tiene acceso. Vuelve a iniciar sesión.';
  }
  return 'No se pudo conectar con la sala. Vuelve a intentarlo.';
}

export const sculptureRooms=(rooms:readonly PublicRoom[])=>rooms.filter(room=>room.mode==='sculpture');

export function mountOnlineLobby(go: (hash: string) => void, editorChanged: () => void, capturePaint: () => string | undefined, captureSculpture: () => string | undefined, restoreOnlineDraft:(editor:OnlineStudio,payload:string,expected:string|null)=>boolean) {
  const url = typeof __SHADOWVERSE_BACKEND_URL__ === 'string' ? __SHADOWVERSE_BACKEND_URL__ : '';
  const key = typeof __SHADOWVERSE_PUBLISHABLE_KEY__ === 'string' ? __SHADOWVERSE_PUBLISHABLE_KEY__ : '';
  if (!url || !key) return;

  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const deliver = get<HTMLButtonElement>('online-paint-submit');
  const progress = get('online-paint-progress');
  const deliverPrivate=get<HTMLButtonElement>('online-sculpt-submit-private');
  const deliverSculpture = get<HTMLButtonElement>('online-sculpt-submit');
  const sculptureProgress = get('online-sculpt-progress');
  const studioLabel = get('studio-mode-label');
  const start = get<HTMLButtonElement>('game-lobby-start');
  const account = get<HTMLDialogElement>('game-account');
  const form = get<HTMLFormElement>('game-account-form');
  const guestDialog = get<HTMLDialogElement>('game-guest');
  const guestForm = get<HTMLFormElement>('game-guest-form');
  const accountStatus = get('game-account-status');
  const lobbyStatus = get('game-lobby-message');
  const listStatus = get('game-public-status');
  const list = get('game-public-list');
  const copy = get<HTMLButtonElement>('game-invite-copy');
  const renew = get<HTMLButtonElement>('game-invite-renew');
  const leave = get<HTMLButtonElement>('game-lobby-leave');
  const invite = get<HTMLInputElement>('game-invite-link');
  const resumeButtons = [get<HTMLButtonElement>('game-online-resume'), get<HTMLButtonElement>('game-home-resume')];
  const listing = get<HTMLButtonElement>('game-public-refresh');
  let connection: ReturnType<typeof connectAmplifyLobby> | undefined;
  let current: Seat | undefined;
  let historyRound: number|undefined;
  let roundError = '';
  let saved: Pick<Seat, 'privacy' | 'guestSecret' | 'invitation'> & { id: string } | undefined;
  try { saved = JSON.parse(sessionStorage.getItem(roomKey) ?? 'null') ?? undefined; } catch {}
  const client = () => connection ??= connectAmplifyLobby(url, key).catch(error => {
    connection = undefined;
    throw error;
  });
  let linkState: LobbyConnection = 'connecting';
  const makeConnectivity = (id: string, parent: HTMLElement, after?: HTMLElement) => {
    const notice = document.createElement('div');
    notice.id = id;
    notice.className = 'game-connection-notice';
    notice.hidden = true;
    const text = document.createElement('span');
    text.setAttribute('role', 'status');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reintentar conexión';
    button.onclick = () => void refresh(true);
    notice.append(text, button);
    if (after) after.after(notice); else parent.prepend(notice);
    return { notice, text, button };
  };
  const lobbyConnection = makeConnectivity('game-lobby-connectivity', get('game-lobby'), get('game-lobby-back'));
  const studioConnection = makeConnectivity('studio-lobby-connectivity', document.querySelector<HTMLElement>('main')!);

  function drawConnection() {
    const active = location.hash === '#sala' && Boolean(saved);
    const isStudio = Boolean(editor());
    get('game-local').textContent = lobbyFooterLabel(active, linkState);
    if (current && active && isStudio) studioLabel.dataset.slot = current.room.me;
    else delete studioLabel.dataset.slot;
    for (const [ui, show] of [[lobbyConnection, active && !isStudio], [studioConnection, active && isStudio && linkState !== 'connected']] as const) {
      const message = lobbyConnectionMessage(linkState, Boolean(current));
      ui.notice.hidden = !show;
      ui.notice.dataset.state = linkState;
      if (ui.text.textContent !== message) ui.text.textContent = message;
      ui.button.hidden = linkState === 'connected' || linkState === 'connecting';
      ui.button.disabled = fetching || mutating || !navigator.onLine;
    }
    const notConnected = linkState !== 'connected';
    if (active && notConnected) {
      for (const action of [start, renew, leave, deliver, deliverSculpture, deliverPrivate, nextRound]) action.disabled = true;
      get('game-lobby-seats').setAttribute('aria-label', 'Últimas plazas confirmadas');
    } else get('game-lobby-seats').setAttribute('aria-label', 'Plazas de la sala');
  }
  function updateConnection(next: LobbyConnection) {
    linkState = next;
    // A definitive denial is not an ambiguous delivery. Release the editor so
    // the artist can continue the local draft instead of retrying forever.
    if (next === 'unavailable') {
      submission = undefined;
      sculptSubmission = undefined;
      get('paint-workspace').inert = false;
      if (!get('sculpt').hasAttribute('aria-busy')) get('sculpt').inert = false;
    }
    drawConnection();
  }
  function failedConnection(error: unknown) {
    return failedLobbyConnection(navigator.onLine, error instanceof LobbyError ? error.code : undefined,
      error instanceof Error ? error.message : undefined);
  }

  let authentication: Promise<string | undefined> | undefined;
  let fetching = false;
  let mutating = false;
  let copiedCode: string | undefined;
  let sendingPainting = false;
  let sendingSculpture = false;
  let sculptSubmission: {roomId: string; round: number; project: string; failed: boolean; publicPermission:boolean} | undefined;
  let sculptureError = '';
  let submission: { roomId: string; round:number; png: string; failed: boolean } | undefined;
  const roundTools=document.createElement('div');
  roundTools.id='game-round-tools';
  roundTools.className='game-online-tools';
  roundTools.hidden=true;
  const roundLabel=document.createElement('span');
  roundLabel.setAttribute('aria-live','polite');
  const roundSelect=document.createElement('select');
  roundSelect.id='game-round-history';
  roundSelect.setAttribute('aria-label','Elegir ronda');
  const nextRound=document.createElement('button');
  nextRound.id='game-next-round';nextRound.type='button';nextRound.textContent='Nueva ronda';
  const roundMessage=document.createElement('span');roundMessage.setAttribute('role','status');
  roundTools.append(roundLabel,roundSelect,nextRound,roundMessage);
  get('game-lobby-setup').before(roundTools);
  const studioHistoryButtons=['paint','sculpt'].map(mode=>{
    const button=document.createElement('button');
    button.id='online-'+mode+'-history';button.type='button';button.textContent='Rondas anteriores';
    button.hidden=true;
    button.onclick=()=>{
      if(!current||mutating||!current.room.previousRounds.length)return;
      historyRound=current.room.previousRounds.at(-1);
      draw();
    };
    get('online-'+mode+'-actions').prepend(button);
    return button;
  });
  function presentedRoom():LobbyRoom|undefined {
    const room=current?.room;
    if(!room)return;
    if(historyRound===undefined||!room.previousRounds.includes(historyRound))return room;
    return {...room,round:historyRound,phase:'revealed',players:room.players.map(p=>({...p,ready:true,hasDraft:true}))};
  }
  function renderRoundTools(room:LobbyRoom) {
    roundTools.hidden=room.phase==='lobby';
    roundLabel.textContent=historyRound===undefined?'Ronda '+room.round:'Ronda '+historyRound+' · anterior';
    roundSelect.hidden=room.previousRounds.length===0;
    roundSelect.disabled=mutating;
    if(!roundSelect.hidden) {
      const options=[{round:room.round,label:'Ronda actual · '+room.round},...room.previousRounds.slice().reverse().map(round=>({round,label:'Ronda '+round}))];
      const signature=options.map(o=>o.round).join(',');
      if(roundSelect.dataset.rounds!==signature){
        roundSelect.dataset.rounds=signature;
        roundSelect.replaceChildren(...options.map(o=>{const option=document.createElement('option');option.value=String(o.round);option.textContent=o.label;return option;}));
      }
      roundSelect.value=String(historyRound??room.round);
    }
    nextRound.hidden=!room.isHost||room.phase!=='revealed'||historyRound!==undefined;
    nextRound.disabled=mutating||linkState!=='connected'||room.round>=10;
    roundMessage.textContent=roundError||(room.round>=10&&room.phase==='revealed'?'La sala completó diez rondas.':'');
    for(const button of studioHistoryButtons)button.hidden=room.previousRounds.length===0||mutating;
  }
  roundSelect.onchange=()=>{
    if(!current||mutating)return;
    const picked=Number(roundSelect.value);
    historyRound=current.room.previousRounds.includes(picked)?picked:undefined;
    draw();
  };
  nextRound.onclick=async()=>{
    if(!current||mutating||linkState!=='connected'||!current.room.isHost||current.room.phase!=='revealed'||historyRound!==undefined)return;
    const seat=current;roundError='';mutating=true;renderRoundTools(seat.room);
    try {
      const room=await (await client()).lobby.nextRound(seat.room.id,seat.room.round,seat.guestSecret);
      if(current?.room.id===seat.room.id&&current.guestSecret===seat.guestSecret)remember({...current,room});
    } catch(error) {
      roundError=describe(error);
      if(!(error instanceof LobbyError&&['round_mismatch','round_not_revealed','round_limit','room_not_ready'].includes(error.message)))updateConnection(failedConnection(error));
    } finally {
      mutating=false;
      if(location.hash==='#sala'){draw();void refresh();}
    }
  };

  let pendingGuest: { target: string; secret: string } | undefined;
  let guestHostSecret: string | undefined;
  let hostRequest: { configuration: string; roomId: string } | undefined;
  try { guestHostSecret = sessionStorage.getItem(guestHostKey) ?? undefined; } catch {}

  function tabGuestSecret() {
    if (!guestHostSecret || !/^[a-f0-9]{64}$/.test(guestHostSecret)) {
      guestHostSecret = newGuestSecret();
      try { sessionStorage.setItem(guestHostKey, guestHostSecret); } catch {}
    }
    return guestHostSecret;
  }

  const getName = async () => {
    const { auth } = await client();
    const { data } = await auth.getSession();
    if (data.session) return data.session.user.name ?? 'Artista';
    return authentication ??= new Promise<string | undefined>(resolve => {
      let name: string | undefined;
      form.reset();
      accountStatus.textContent = '';
      account.onclose = () => { authentication = undefined; resolve(name); };
      form.onsubmit = async event => {
        event.preventDefault();
        const create = (event.submitter as HTMLButtonElement).value === 'signup';
        const data = new FormData(form);
        const email = String(data.get('email')).trim();
        const password = String(data.get('password'));
        const newName = String(data.get('name')).trim();
        if (create && (!newName || password.length < 12)) {
          accountStatus.textContent = 'Para crear tu cuenta, indica un nombre y usa al menos 12 caracteres de contraseña.';
          return;
        }
        const actions = Array.from(form.querySelectorAll<HTMLButtonElement>('button[type="submit"]'));
        actions.forEach(button => button.disabled = true);
        accountStatus.textContent = 'Conectando…';
        try {
          const result = create ? await auth.signUp.email({ email, password, name: newName })
            : await auth.signIn.email({ email, password });
          if (!account.open) return;
          if (result.error) {
            const errors: Record<string, string> = {
              INVALID_EMAIL_OR_PASSWORD: 'Revisa el correo y la contraseña.',
              USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Ya existe una cuenta con ese correo. Inicia sesión.',
              PASSWORD_TOO_SHORT: 'Usa al menos 12 caracteres de contraseña.',
            };
            accountStatus.textContent = errors[result.error.code ?? ''] ?? 'No se pudo completar el acceso. Inténtalo de nuevo.';
          } else if (!result.data?.session) {
            accountStatus.textContent = 'Revisa tu correo para confirmar la cuenta e inicia sesión.';
          } else {
            name = result.data.session.user.name ?? (create ? newName : 'Artista');
            account.close();
          }
        } catch {
          accountStatus.textContent = 'No se pudo conectar con la autenticación.';
        } finally {
          actions.forEach(button => button.disabled = false);
        }
      };
      account.showModal();
    });
  };

  async function entryIdentity(target: string, creating: boolean): Promise<EntryIdentity | undefined> {
    get('game-guest-title').textContent = creating ? 'Crear sala como invitado' : 'Entrar como invitado';
    get('game-guest-submit').textContent = creating ? 'Crear sin cuenta' : 'Entrar sin cuenta';
    const choice = await new Promise<{ nickname: string } | 'account' | undefined>(resolve => {
      let selection: { nickname: string } | 'account' | undefined;
      guestForm.reset();
      const nickname = guestForm.elements.namedItem('nickname') as HTMLInputElement;
      nickname.setCustomValidity('');
      try { nickname.value = sessionStorage.getItem(nicknameKey) ?? ''; } catch {}
      nickname.oninput = () => nickname.setCustomValidity('');
      guestDialog.onclose = () => resolve(selection);
      guestForm.onsubmit = event => {
        event.preventDefault();
        const name = nickname.value.trim();
        if (!name) {
          nickname.setCustomValidity('Escribe un apodo.');
          nickname.reportValidity();
          return;
        }
        selection = { nickname: name };
        guestDialog.close();
      };
      get('game-guest-account').onclick = () => { selection = 'account'; guestDialog.close(); };
      get('game-guest-cancel').onclick = () => guestDialog.close();
      guestDialog.showModal();
    });
    if (!choice) return;
    if (choice === 'account') {
      const name = await getName();
      return name ? { name } : undefined;
    }
    try { sessionStorage.setItem(nicknameKey, choice.nickname); } catch {}
    if (creating) return { name: choice.nickname, guestSecret: tabGuestSecret() };
    if (pendingGuest?.target !== target) pendingGuest = { target, secret: newGuestSecret() };
    return { name: choice.nickname, guestSecret: pendingGuest.secret };
  }

  type DraftSession={
    key:string; meta:DraftMeta; remote?:PrivateDraft; ack?:DraftAck; busy:boolean;
    conflict:boolean; decision?:'local'|'remote'; snapshot?:{payload:string|null;hash:string|null};
  };
  let draftSession:DraftSession|undefined;
  const draftControls=['paint','sculpt'].map(mode=>{
    const container=document.createElement('span');container.className='online-draft-sync';container.id='online-'+mode+'-draft-sync';
    const message=document.createElement('span');message.setAttribute('role','status');
    const local=document.createElement('button');local.type='button';local.textContent='Conservar mi borrador';local.hidden=true;
    const remote=document.createElement('button');remote.type='button';remote.textContent='Recuperar versión guardada';remote.hidden=true;
    local.onclick=()=>{if(draftSession){draftSession.decision='local';void syncDraft();}};
    remote.onclick=()=>{if(draftSession&&confirm('Se reemplazará el borrador abierto por la versión guardada. ¿Continuar?')){draftSession.decision='remote';void syncDraft();}};
    container.append(message,local,remote);
    get('online-'+mode+'-actions').append(container);
    return {container,message,local,remote};
  });
  function draftStatus(message:string,conflict=false){
    for(const ui of draftControls){
      if(ui.message.textContent!==message)ui.message.textContent=message;
      ui.local.hidden=ui.remote.hidden=!conflict;
      ui.local.disabled=ui.remote.disabled=!navigator.onLine||linkState!=='connected';
    }
  }
  function sameDraft(session:DraftSession){
    return draftSession===session&&location.hash==='#sala'&&editor()?.key===session.key;
  }
  function confirmDraft(session:DraftSession,ack:DraftAck){
    session.meta={confirmed:ack};
    writeDraftMeta(localStorage,session.key,session.meta);
    session.conflict=false;session.decision=undefined;
  }
  async function syncDraft(force=false){
    const active=editor(),seat=current;
    if(location.hash!=='#sala'||!active||!seat){draftSession=undefined;return}
    if(draftSession?.key!==active.key){
      draftSession={key:active.key,meta:readDraftMeta(localStorage,active.key),busy:false,conflict:false};
      draftStatus('Recuperando borrador…');
    }
    const session=draftSession;
    if(session.busy||mutating)return;
    if(linkState!=='connected'||!navigator.onLine){
      session.remote=undefined;session.ack=undefined;
      draftStatus('Borrador local · pendiente de conexión',session.conflict);return;
    }
    session.busy=true;
    try{
      const {lobby}=await client();
      if(!sameDraft(session))return;
      if(force||!session.remote||!session.ack){
        const remote=await lobby.draftGet(seat.room.id,seat.room.round,seat.guestSecret);
        if(!sameDraft(session))return;
        session.remote=remote;
        session.ack={version:remote.version,hash:await digestDraft(remote.payload)};
        if(!sameDraft(session))return;
      }
      const remote=session.remote, ack=session.ack;
      const local=readDraftData(active.key);
      const hash=session.snapshot?.payload===local?session.snapshot.hash:await digestDraft(local);
      session.snapshot={payload:local,hash};
      if(!sameDraft(session))return;
      let decision=decideDraft(hash,ack,session.meta);
      if(session.decision==='local'&&local!==null)decision='upload';
      if(session.decision==='remote'&&remote.payload!==null)decision='restore';
      if(decision==='conflict'){
        session.conflict=true;draftStatus('Hay dos versiones del borrador. Elige cuál conservar.',true);return;
      }
      if(decision==='restore'&&remote.payload!==null){
        // Never touch a stroke in progress or an uncommitted local gesture.
        if(!restoreOnlineDraft(active,remote.payload,local)){
          draftStatus('Versión guardada disponible · termina el gesto',session.conflict);return;
        }
        confirmDraft(session,ack);
        draftStatus('Borrador recuperado');
        return;
      }
      if(decision==='confirmed'){
        if(session.conflict||session.meta.confirmed?.version!==ack.version||session.meta.confirmed?.hash!==ack.hash||session.meta.attempt)confirmDraft(session,ack);
        draftStatus(ack.version?'Borrador sincronizado':'Borrador sin cambios');return;
      }
      if(local===null||hash===null)return;
      // Keep the exact attempted hash across reloads and lost acknowledgements.
      session.meta={...session.meta,attempt:{expected:ack.version,hash}};
      writeDraftMeta(localStorage,session.key,session.meta);
      draftStatus('Guardando borrador…');
      const version=await lobby.draftPut(seat.room.id,seat.room.round,ack.version,local,seat.guestSecret);
      if(!sameDraft(session))return;
      session.remote={version,payload:local};session.ack={version,hash};
      confirmDraft(session,session.ack);
      draftStatus(readDraftData(active.key)===local?'Borrador sincronizado':'Cambios locales pendientes');
    }catch(error){
      if(!sameDraft(session))return;
      session.remote=undefined;session.ack=undefined;session.decision=undefined;
      if(error instanceof LobbyError&&error.message==='draft_conflict'){
        // Fetch the most recent confirmed version on the next pass; never force
        // an overwrite after an optimistic concurrency failure.
        draftStatus('Recuperando la última versión guardada…');
      }else if(error instanceof LobbyError&&(error.code==='invalid_draft'||error.message==='invalid_draft')){
        draftStatus('El borrador local supera el límite de 2 MB o no es válido.');
      }else if(error instanceof LobbyError&&['draft_locked','round_mismatch'].includes(error.message)){
        draftStatus('La ronda cambió. Recuperando su estado…');
        void refresh(true);
      }else draftStatus('Borrador local · sincronización pendiente');
    }finally{session.busy=false;}
  }

  const remember = (seat?: Seat) => {
    if (current && (!seat || current.room.id !== seat.room.id || current.room.me !== seat.room.me || current.guestSecret !== seat.guestSecret)) {
      submission = undefined;
      sculptSubmission = undefined;
      sculptureError = '';
      historyRound=undefined;roundError='';
      get('paint-workspace').inert = false;
      if (!get('sculpt').hasAttribute('aria-busy')) get('sculpt').inert = false;
    }
    if(current&&seat&&current.room.id===seat.room.id&&current.room.round!==seat.room.round){
      submission=undefined;sculptSubmission=undefined;sculptureError='';roundError='';
    }
    if(historyRound!==undefined&&!seat?.room.previousRounds.includes(historyRound))historyRound=undefined;
    current = seat;
    saved = seat && { id: seat.room.id, privacy: seat.privacy, guestSecret: seat.guestSecret,
      invitation: seat.room.isHost && seat.privacy === 'private' ? seat.invitation : undefined };
    resumeButtons.forEach(button => { button.hidden = !saved; });
    try {
      if (saved) sessionStorage.setItem(roomKey, JSON.stringify(saved));
      else sessionStorage.removeItem(roomKey);
    } catch {}
  };

  const editor = (): OnlineStudio | undefined => {
    const room = current?.room;
    if (room?.phase !== 'creating'||historyRound!==undefined) return;
    if (room.sculptOnline && !room.players.some(player => player.slot === room.me && player.ready)) return { key: `shadowverse-sculpt-round:${room.id}:${room.round}:${room.me}`, slot: room.me, mode: 'sculpt' };
    if (!room.paintOnline || room.players.some(player => player.slot === room.me && player.ready)) return;
    return { key: `shadowverse-paint-round:${room.id}:${room.round}:${room.me}`, slot: room.me, mode: 'paint' };
  };

  start.onclick = async () => {
    if (!current || mutating || linkState !== 'connected' || current.room.players.length < 2 || !current.room.isHost) return;
    const seat = current;
    mutating = true;
    start.disabled = true;
    lobbyStatus.textContent = 'Iniciando partida…';
    try {
      const room = await (await client()).lobby.startOnline(seat.room.id, seat.guestSecret);
      if (current?.room.id === room.id) { remember({ ...current, room }); draw(); }
    } catch (error) {
      updateConnection(failedConnection(error));
      mutating = false;
      draw();
      lobbyStatus.textContent = describe(error);
    } finally { if (mutating) { mutating = false; draw(); } }
  };

  const publication=mountPublicationControls((name,args)=>client().then(connected=>connected.rpc(name,args)),()=>current?.guestSecret);
  function artifactChanged(room:LobbyRoom,artifact?:PublicationDraftArtifact) {
    if(!current||room.id!==current.room.id||room.round!==presentedRoom()?.round)return;
    publication(room,room.round===current.room.round&&current.room.phase==='revealed'?artifact:undefined);
  }
  const paintingRound = mountPaintingRound(async () => {
    const room=presentedRoom();if(!room)throw Error('No active painting round');
    const guestSecret=current?.guestSecret;
    return (await client()).lobby.paintingResult(room.id, guestSecret,room.round);
  },artifactChanged);

  deliver.onclick = async () => {
    if (!current || mutating || linkState !== 'connected' || editor()?.mode !== 'paint') return;
    const seat = current;
    const png = submission?.roomId === seat.room.id && submission.round===seat.room.round ? submission.png : capturePaint();
    if (!png) { progress.textContent = 'Termina el trazo antes de entregar.'; return; }
    submission = { roomId: seat.room.id, round:seat.room.round,png, failed: false };
    sendingPainting = mutating = true;
    draw();
    try {
      const room = await (await client()).lobby.submitPainting(seat.room.id, png, seat.guestSecret,seat.room.round);
      if (current?.room.id === room.id&&current.room.round===seat.room.round) remember({ ...current, room });
      submission = undefined;
    } catch (error) {
      if(error instanceof LobbyError&&['round_mismatch','paint_locked','invalid_paint'].includes(error.message)){
        submission=undefined;
        roundError=error.message==='invalid_paint'?'La pintura no es válida o excede el tamaño permitido.':describe(error);
      }else {
        submission = { roomId: seat.room.id,round:seat.room.round,png,failed:true };
        updateConnection(failedConnection(error));
      }
    } finally {
      sendingPainting = mutating = false;
      if (location.hash === '#sala') { draw(); void refresh(); }
    }
  };

  const sculptureRound = mountSculptureRound(async () => {
    const room=presentedRoom();if(!room)throw Error('No active sculpture round');
    const guestSecret=current?.guestSecret;
    return (await client()).lobby.sculptureResult(room.id, room.round, guestSecret);
  },artifactChanged,{
    get:async room=>{
      const seat=current;if(!seat||seat.room.id!==room.id)throw Error('La sala cambió.');
      return (await client()).lobby.placementGet(room.id,room.round,seat.guestSecret);
    },
    put:async (room,expected,positions)=>{
      const seat=current;if(!seat||seat.room.id!==room.id||seat.room.round!==room.round||!seat.room.isHost)throw Error('Solo el anfitrión de la ronda actual puede compartir el encaje.');
      return (await client()).lobby.placementPut(room.id,room.round,expected,positions,seat.guestSecret);
    }
  });

  async function deliverSculptureWithPermission(publicChoice:boolean) {
    if (!current || mutating || linkState !== 'connected' || editor()?.mode !== 'sculpt') return;
    const seat = current;
    const { id: roomId, round } = seat.room;
    let project: string | undefined;
    sculptureError = '';
    try {
      project = sculptSubmission?.roomId === roomId && sculptSubmission.round === round
        ? sculptSubmission.project : captureSculpture();
      if (!project) throw Error('Termina el gesto y crea al menos una pieza antes de entregar.');
    } catch (error) {
      sculptureError = error instanceof Error ? error.message : 'No se pudo preparar la escultura.';
      draw();
      return;
    }
    const allowPublic=sculptSubmission?.roomId===roomId&&sculptSubmission.round===round?sculptSubmission.publicPermission:publicChoice;
    sculptSubmission = { roomId, round, project, failed: false,publicPermission:allowPublic };
    sendingSculpture = mutating = true;
    draw();
    try {
      const room = await (await client()).lobby.submitSculpture(roomId, round, project, seat.guestSecret,allowPublic);
      if (current?.room.id === room.id && current.room.round === round) remember({ ...current, room });
      sculptSubmission = undefined;
    } catch (error) {
      if (error instanceof LobbyError && ['invalid_sculpture','round_mismatch','sculpture_locked'].includes(error.message)) {
        sculptSubmission = undefined;
        sculptureError = error.message === 'invalid_sculpture' ? 'La escultura no es válida o supera el tamaño permitido.' : 'La ronda cambió. Recuperando su estado…';
      } else {
        sculptSubmission = { roomId, round, project, failed: true,publicPermission:allowPublic };
        updateConnection(failedConnection(error));
      }
    } finally {
      sendingSculpture = mutating = false;
      if (location.hash === '#sala') { draw(); void refresh(); }
    }
  }
  deliverSculpture.onclick=()=>void deliverSculptureWithPermission(true);
  deliverPrivate.onclick=()=>void deliverSculptureWithPermission(false);

  function draw() {
    if (!current || location.hash !== '#sala') { drawConnection(); return; }
    const { room, privacy, invitation } = current;
    const painting = room.paintOnline === true && room.phase !== 'lobby';
    const sculpting = room.sculptOnline === true && room.phase !== 'lobby';
    get('game-lobby-setup').hidden = painting || sculpting;
    get('game-online-paint').hidden = !painting;
    get('game-online-sculpt').hidden = !sculpting;
    if (submission && (submission.roomId !== room.id || submission.round!==room.round || room.players.some(player => player.slot === room.me && player.ready))) submission = undefined;
    if (sculptSubmission && (sculptSubmission.roomId !== room.id || sculptSubmission.round !== room.round || room.players.some(player => player.slot === room.me && player.ready))) sculptSubmission = undefined;
    get('game-lobby-back').textContent = '← Menú';
    renderRoundTools(room);
    editorChanged();
    const active = editor();
    void syncDraft();
    if(active)studioLabel.textContent=(active.mode==='sculpt'?'Escultura':'Pintura')+' online · '+room.me+' · Ronda '+room.round;
    if (active?.mode === 'sculpt') {
      deliverPrivate.hidden=Boolean(sculptSubmission);
      if (!get('sculpt').hasAttribute('aria-busy')) get('sculpt').inert = Boolean(sculptSubmission);
      deliverPrivate.disabled = deliverSculpture.disabled = sendingSculpture || linkState !== 'connected';
      deliverSculpture.textContent = sculptSubmission?.failed ? 'Reintentar entrega' : 'Entregar para el museo';
      const ready = room.players.filter(player => player.ready).length;
      const message = sendingSculpture ? 'Entregando tu escultura…' : sculptSubmission?.failed ? 'No se pudo confirmar la entrega.'
        : sculptureError || `${ready}/${room.players.length} entregaron · ${room.players.map(p=>p.slot+': '+(p.ready?'entregó':p.hasDraft?'guardó':'creando')).join(' · ')}`;
      if (sculptureProgress.textContent !== message) sculptureProgress.textContent = message;
      drawConnection();
      return;
    }
    if (!get('sculpt').hasAttribute('aria-busy')) get('sculpt').inert = false;
    if (active) {
      const pending = submission?.roomId === room.id ? submission : undefined;
      get('paint-workspace').inert = Boolean(pending);
      deliver.disabled = sendingPainting || linkState !== 'connected';
      deliver.textContent = pending?.failed ? 'Reintentar entrega' : 'Entregar mi pintura';
      const ready = room.players.filter(player => player.ready).length;
      const message = sendingPainting ? 'Entregando tu pintura…' : pending?.failed ? 'No se pudo confirmar la entrega.'
        : roundError||`${ready}/${room.players.length} entregaron · ${room.players.map(p=>p.slot+': '+(p.ready?'entregó':p.hasDraft?'guardó':'creando')).join(' · ')}`;
      if (progress.textContent !== message) progress.textContent = message;
      drawConnection();
      return;
    }
    get('paint-workspace').inert = false;
    if (painting) {
      const shown=presentedRoom()!;
      paintingRound(shown);
      Array.from(get('game-online-paint-players').children).forEach((item, i) => {
        const player = shown.players[i];
        if (item instanceof HTMLElement && player) { item.dataset.slot = player.slot; item.textContent = `${player.slot} · ${item.textContent}`; }
      });
      drawConnection(); return;
    }
    if (sculpting) { sculptureRound(presentedRoom()!,historyRound===undefined); drawConnection(); return; }
    get('game-lobby-title').textContent = 'Sala de partida';
    get('game-lobby-state').textContent = privacy === 'public' ? 'Sala pública' : 'Sala privada';
    lobbyStatus.textContent = lobbyWaitingMessage(room.players.length, room.isHost);
    get('game-lobby-mode').textContent = modeLabel(room.mode);
    get('game-lobby-privacy').textContent = privacy === 'public' ? 'Pública' : 'Privada';
    get('game-lobby-blind').textContent = 'A ciegas';
    get('game-lobby-capacity').textContent = `${room.players.length} de ${room.capacity} plazas ocupadas`;
    get('game-lobby-seats').replaceChildren(...Array.from({ length: room.capacity }, (_, index) => {
      const slot = (['A', 'B', 'C', 'D'] as const)[index];
      const player = room.players.find(candidate => candidate.slot === slot);
      const seat = document.createElement('div');
      seat.className = 'game-lobby-seat';
      seat.dataset.slot = slot;
      seat.dataset.occupied = String(Boolean(player));
      seat.textContent = participantLabel(slot, player?.name, slot === room.me);
      return seat;
    }));
    const privateHost = privacy === 'private' && room.isHost;
    get('game-lobby-invitation').hidden = !privateHost;
    const code = privateHost && validInvitation(invitation) ? invitation?.code : undefined;
    renew.hidden = !privateHost || room.phase !== 'lobby';
    renew.textContent = code ? 'Renovar enlace' : 'Generar enlace';
    invite.value = code ? `${location.origin}${location.pathname}#unirse?codigo=${code}` : '';
    copy.disabled = !code;
    get('game-invite-note').textContent = code
      ? copiedCode === code ? 'Enlace copiado.' : 'El enlace vence 24 horas después de generarlo.'
      : 'Genera un enlace para compartir esta sala.';
    leave.hidden = room.isHost || room.phase !== 'lobby';
    get('game-lobby-back').textContent = '← Menú';
    start.hidden = !room.isHost || room.phase !== 'lobby';
    start.disabled = room.players.length < 2 || !(room.paintOnline || room.sculptOnline) || mutating;
    renew.disabled = leave.disabled = mutating;
    drawConnection();
  }

  async function refresh(force = false) {
    if (!saved || fetching || mutating || location.hash !== '#sala') return;
    if (!navigator.onLine) { updateConnection('offline'); return; }
    if (linkState === 'unavailable' && !force) return;
    const { id, privacy, guestSecret } = saved;
    const revision = current?.room.id === id ? current.room.revision : undefined;
    const sameRequest = () => saved?.id === id && saved.guestSecret === guestSecret && location.hash === '#sala';
    fetching = true;
    if (force || linkState === 'offline') updateConnection('connecting');
    try {
      const { lobby } = await client();
      const applyRoom = (room: LobbyRoom) => {
        if (!sameRequest() || mutating || (current?.room.id === id && current.room.revision > room.revision)) return false;
        remember({ room, privacy, guestSecret, invitation: saved?.invitation });
        updateConnection(navigator.onLine ? 'connected' : 'offline');
        draw();
        return true;
      };
      const room = guestSecret ? await lobby.getAsGuest(id, guestSecret) : await lobby.get(id);
      if (applyRoom(room) && room.isHost && room.phase === 'lobby' && !room.paintOnline && !room.sculptOnline) {
        const enabled = room.mode === 'painting' ? await lobby.enablePainting(id, guestSecret) : await lobby.enableSculpture(id, guestSecret);
        applyRoom(enabled);
      }
    } catch (error) {
      if (sameRequest() && !mutating && (revision === undefined || current?.room.revision === revision)) {
        updateConnection(failedConnection(error));
        if (current) draw();
        else lobbyStatus.textContent = describe(error);
      }
    } finally { fetching = false; drawConnection(); }
  }

  async function enter(status: HTMLElement, action: (identity: EntryIdentity) => Promise<Seat>, target: string, creating = false) {
    if (mutating) return;
    mutating = true;
    const origin = location.hash;
    try {
      const identity = await entryIdentity(target, creating);
      if (!identity || location.hash !== origin) return;
      status.textContent = 'Conectando con la sala…';
      const seat = await action(identity);
      remember(seat);
      linkState = 'connected';
      if (location.hash === origin) go('#sala');
    } catch (error) { status.textContent = describe(error); }
    finally { mutating = false; }
  }

  async function join(code: string, status: HTMLElement) {
    if (!isOnlineInvite(code)) { status.textContent = 'El código debe tener 32 caracteres hexadecimales.'; return; }
    if (mutating) return;
    mutating = true;
    const origin = location.hash;
    try {
      status.textContent = 'Entrando en la sala…';
      if (current?.invitation?.code !== code) {
        // A link is an invitation, not implicit acceptance of a random nickname.
        const identity = await entryIdentity('invite:'+code, false);
        if(!identity || location.hash!==origin) { status.textContent='Elige tu apodo para entrar.'; return; }
        const {name}=identity;
        const guestSecret=identity.guestSecret?tabGuestSecret():undefined;
        const lobby=(await client()).lobby;
        const room=guestSecret?await lobby.joinAsGuest({code},guestSecret,name):await lobby.join(code,name);
        remember({ room, privacy: 'private', guestSecret });
        linkState = 'connected';
      }
      if (location.hash === origin) {
        history.replaceState(null, '', '#sala');
        go('#sala');
      }
    } catch (error) { status.textContent = describe(error); }
    finally { mutating = false; }
  }

  function renderList(allRooms: PublicRoom[]) {
    const rooms = sculptureRooms(allRooms);
    list.replaceChildren(...rooms.map(room => {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'game-room-secondary';
      button.type = 'button';
      button.dataset.roomId = room.id;
      button.textContent = `${modeLabel(room.mode)} · ${room.occupied}/${room.capacity} · Unirse`;
      button.onclick = () => void enter(listStatus, async ({ name, guestSecret }) => {
        const { lobby } = await client();
        const joined = guestSecret ? await lobby.joinAsGuest({ id: room.id }, guestSecret, name) : await lobby.joinPublic(room.id, name);
        return { room: joined, privacy: 'public', guestSecret };
      }, room.id);
      row.append(button);
      return row;
    }));
    listStatus.textContent = rooms.length ? '' : 'No hay salas públicas de escultura con plazas libres.';
  }

  listing.onclick = async () => {
    listing.disabled = true;
    try {
      listStatus.textContent = 'Buscando salas…';
      renderList(await (await client()).lobby.listAsVisitor());
    } catch (error) { listStatus.textContent = describe(error); }
    finally { listing.disabled = false; }
  };
  copy.onclick = async () => {
    const invitation = current?.invitation;
    if (!invite.value || !invitation) return;
    try { await navigator.clipboard.writeText(invite.value); copiedCode = invitation.code; get('game-invite-note').textContent = 'Enlace copiado.'; }
    catch { invite.select(); get('game-invite-note').textContent = 'Copia el enlace seleccionado.'; }
  };
  renew.onclick = async () => {
    if (!current || mutating || linkState !== 'connected') return;
    mutating = true;
    const { room, guestSecret } = current;
    renew.disabled = true;
    try {
      const { lobby } = await client();
      const code = guestSecret ? await lobby.rotateAsGuest(room.id, guestSecret) : await lobby.rotate(room.id);
      if (current?.room.id === room.id && current.guestSecret === guestSecret) {
        remember({ ...current, invitation: issueInvitation(code) });
        draw();
      }
    } catch (error) {
      updateConnection(failedConnection(error));
      mutating = false;
      draw();
      get('game-invite-note').textContent = describe(error);
    } finally { if (mutating) { mutating = false; draw(); } }
  };
  leave.onclick = async () => {
    if (!current || mutating || linkState !== 'connected') return;
    mutating = true;
    try {
      const { lobby } = await client();
      const { room, guestSecret } = current;
      if (guestSecret) await lobby.leaveAsGuest(room.id, guestSecret);
      else await lobby.leave(room.id);
      pendingGuest = undefined;
      remember();
      go('#unirse');
    } catch (error) { lobbyStatus.textContent = describe(error); }
    finally { mutating = false; }
  };
  for (const button of resumeButtons) {
    button.hidden = !saved;
    button.onclick = () => go('#sala');
  }
  get('game-account-cancel').onclick = () => account.close();
  get('game-public-rooms').hidden = false;
  for (const id of ['game-match-submit', 'game-lobby-start', 'game-join-form', 'game-guest-submit']) {
    const notice = document.createElement('p');
    notice.className = 'game-room-notice';
    notice.textContent = lobbyStartPolicy;
    get(id).before(notice);
  }
  start.textContent = 'Iniciar ahora';
  get('game-match-submit').textContent = 'Crear sala';
  get('game-match-status').textContent = '';
  get('game-lobby-message').textContent = 'Recuperando sala…';
  get('game-join-submit').textContent = 'Entrar con invitación';
  const blind = get<HTMLInputElement>('game-match-blind');
  blind.checked = true;
  blind.disabled = true;
  window.setInterval(() => { if (!document.hidden) void refresh(); }, 2_500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  window.addEventListener('offline', () => { if (saved && location.hash === '#sala') updateConnection('offline'); });
  window.addEventListener('online', () => { if(draftSession){draftSession.remote=undefined;draftSession.ack=undefined;} void refresh(true); });
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#sala') {
      historyRound=undefined;
      draftSession=undefined;
      get('paint-workspace').inert = false;
      if (sculptSubmission && !get('sculpt').hasAttribute('aria-busy')) get('sculpt').inert = false;
      drawConnection();
    }
  });

  return {
    create(match: MatchConfig) {
      const configuration = `${match.mode}:${match.capacity}:${match.privacy}`;
      void enter(get('game-match-status'), async ({ name, guestSecret }) => {
        const { lobby } = await client();
        const mode = 'sculpture' as const;
        if (guestSecret) {
          if (hostRequest?.configuration !== configuration) {
            hostRequest = { configuration, roomId: crypto.randomUUID() };
          }
          const { room, inviteCode } = await lobby.createAsGuest(hostRequest.roomId, guestSecret, name, mode, match.capacity, match.privacy);
          hostRequest = undefined;
          return { room, privacy: match.privacy, invitation: issueInvitation(inviteCode), guestSecret };
        }
        const { room, inviteCode } = match.privacy === 'public'
          ? { room: await lobby.createPublic(name, mode, match.capacity), inviteCode: undefined }
          : await lobby.create(name, mode, match.capacity);
        return { room, privacy: match.privacy, invitation: issueInvitation(inviteCode) };
      }, configuration, true);
    },
    join,
    editor,
    publicationRpc:(name:string,args:Record<string,unknown>)=>client().then(connected=>connected.rpc(name,args)),
    publicationSignIn:()=>getName(),
    publicationIdentity:()=>({roomId:current?.room.id??saved?.id,secret:current?.guestSecret??saved?.guestSecret}),
    showRoom() {
      if (current) draw();
      else if (!saved) { go('#unirse'); return; }
      else lobbyStatus.textContent = 'Recuperando sala…';
      drawConnection();
      void refresh(true);
    },
  };
}
