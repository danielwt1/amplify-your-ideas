import type { RoundPlacement } from './manual-placement-pose.ts';
import type { Capacity, Mode, Slot } from './room.ts';

export type LobbyRoom = Readonly<{
  id: string; mode: Mode; capacity: Capacity; phase: 'lobby' | 'creating' | 'revealed'; paintOnline?: true; sculptOnline?: true;
  revision: number; round: number; me: Slot; isHost: boolean;
  players: readonly Readonly<{slot: Slot; name: string; ready: boolean; hasDraft: boolean}>[];
  previousRounds: readonly number[];
}>;
export const privateDraftLimit = 2_000_000;
export type SharedPlacement = Readonly<{version:number;positions:RoundPlacement[]|null}>;
export type PrivateDraft = Readonly<{version:number;payload:string|null}>;
export type PaintContribution = Readonly<{slot: Slot; name: string; png: string}>;
export type SculptureContribution = Readonly<{slot: Slot; name: string; project: string}>;
/** Independent online decoding/transport budget; local workshop files may be larger. */
export const sculptureSubmissionLimit = 2_000_000;
export const sculptureSubmissionCellLimit = 2_097_152;
export type PublicRoom = Readonly<{ id: string; mode: Mode; capacity: Capacity; occupied: number }>;
export type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{
  data: unknown; error: {message: string; code?: string} | null;
}>;
/** Only retry on a confirmed missing RPC; a denied, timed-out or internally
 * broken mutation may already have had effects and must not be replayed blindly. */
export function missingRpc(error:{code?:string;message:string},name:string):boolean{
  return error.code==='PGRST202'||(error.message.includes(name)&&
    (/could not find the function/i.test(error.message)||(error.code==='42883'&&/does not exist/i.test(error.message))));
}
export class LobbyError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.name = 'LobbyError'; this.code = code; }
}
const invalid = (): never => { throw new LobbyError('invalid_response','Respuesta de sala inválida.'); };
const object = (value: unknown): Record<string,unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string,unknown>;
};
const isSlot=(value:unknown):value is Slot=>typeof value==='string' && ['A','B','C','D'].includes(value);
const integer=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
export const isOnlineInvite=(value:unknown):value is string=>typeof value==='string'&&/^[A-F0-9]{32}$/.test(value);

function decodePlacement(value:unknown):SharedPlacement {
  const {version,positions}=object(value);
  if(!integer(version))return invalid();
  if(positions===null)return {version,positions:null};
  if(!Array.isArray(positions)||positions.length<2||positions.length>4||version===0)return invalid();
  const decoded=positions.map(raw=>{
    const {slot,offset}=object(raw);
    if(!isSlot(slot)||!Array.isArray(offset)||offset.length!==3||offset.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>40))return invalid();
    return {slot,offset:[...offset] as RoundPlacement['offset']};
  });
  if(decoded.some((p,i)=>i>0&&decoded[i-1].slot>=p.slot))return invalid();
  return {version,positions:decoded};
}
const isRoomId = (value: unknown): value is string => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function decodePublicRooms(value: unknown): PublicRoom[] {
  if (!Array.isArray(value) || value.length > 50) return invalid();
  return value.map(raw => {
    const { id, mode, capacity, occupied } = object(raw);
    if (!isRoomId(id) || (mode !== 'painting' && mode !== 'sculpture')
      || (capacity !== 2 && capacity !== 3 && capacity !== 4)
      || !integer(occupied) || occupied === 0 || occupied >= capacity) return invalid();
    return { id, mode, capacity, occupied };
  });
}

function decodeRoom(value: unknown): LobbyRoom {
  const v=object(value);
  if(!isRoomId(v.id)
     ||(v.mode!=='painting'&&v.mode!=='sculpture')||(v.capacity!==2&&v.capacity!==3&&v.capacity!==4)
     ||(v.phase!=='lobby'&&v.phase!=='creating'&&v.phase!=='revealed')||!integer(v.revision)||!integer(v.round)
     ||!isSlot(v.me)||typeof v.isHost!=='boolean'||!Array.isArray(v.players)
     ||v.round>10||!Array.isArray(v.previousRounds)||v.previousRounds.length!==Math.max(0,v.round-1)||!v.previousRounds.every((n,i)=>integer(n)&&n===i+1&&n<(v.round as number))) return invalid();
  const players=v.players.map(raw=>{
    const p=object(raw);
    if(!isSlot(p.slot)||typeof p.name!=='string'||typeof p.ready!=='boolean'||typeof p.hasDraft!=='boolean')return invalid();
    return {slot:p.slot,name:p.name,ready:p.ready,hasDraft:p.hasDraft};
  });
  if(!players.length||players.length>v.capacity||new Set(players.map(p=>p.slot)).size!==players.length
     ||!players.some(p=>p.slot===v.me)) return invalid();
  return {id:v.id,mode:v.mode,capacity:v.capacity,phase:v.phase,revision:v.revision,round:v.round,
    me:v.me,isHost:v.isHost,players,...(v.paintOnline===true?{paintOnline:true as const}:{}),
    ...(v.sculptOnline===true?{sculptOnline:true as const}:{}),previousRounds:[...v.previousRounds]};
}

/** No actor ID comes from this browser. Amplify supplies the authenticated session.
 * No raw SQL, unrestricted reads or arbitrary client-side room updates. */
export function createLobbyClient(rpc:Rpc) {
  async function invoke(name:string,args:Record<string,unknown>) {
    const {data,error}=await rpc('shadowverse_'+name,args);
    if(error) throw new LobbyError(error.code??'request_failed',error.message);
    return data;
  }
  return {
    async create(name:string,mode:Mode,capacity:Capacity) {
      const result=object(await invoke('create_room',{p_name:name,p_mode:mode,p_capacity:capacity}));
      if(!isOnlineInvite(result.inviteCode)) return invalid();
      return {room:decodeRoom(result.room),inviteCode:result.inviteCode};
    },
    async createPublic(name: string, mode: Mode, capacity: Capacity) {
      return decodeRoom(await invoke('create_public_room', {p_name: name, p_mode: mode, p_capacity: capacity}));
    },
    async listPublic() { return decodePublicRooms(await invoke('list_public_rooms', {})); },
    async listAsVisitor() { return decodePublicRooms(await invoke('guest_list', {})); },
    async joinAsGuest(where: { id?: string; code?: string }, secret: string, name: string) {
      return decodeRoom(await invoke('guest_join', {
        p_room: where.id ?? null, p_code: where.code ?? null, p_secret: secret, p_name: name,
      }));
    },
    async createAsGuest(id: string, secret: string, name: string, mode: Mode, capacity: Capacity, privacy: 'public' | 'private') {
      const result = object(await invoke('guest_create', {
        p_room: id, p_secret: secret, p_name: name, p_mode: mode, p_capacity: capacity, p_privacy: privacy,
      }));
      const token = result.inviteCode;
      if (token !== null && !isOnlineInvite(token)) return invalid();
      return { room: decodeRoom(result.room), inviteCode: token ?? undefined };
    },
    async rotateAsGuest(id: string, secret: string) {
      const token = await invoke('guest_rotate', {p_room: id, p_secret: secret});
      if (!isOnlineInvite(token)) return invalid();
      return token;
    },
    async getAsGuest(id: string, secret: string) {
      return decodeRoom(await invoke('guest_get', {p_room: id, p_secret: secret}));
    },
    async leaveAsGuest(id: string, secret: string) {
      await invoke('guest_leave', {p_room: id, p_secret: secret});
    },
    async joinPublic(id: string, name: string) {
      return decodeRoom(await invoke('join_public_room', {p_room: id, p_name: name}));
    },
    async join(code:string,name:string) {
      const normalized=code.trim().toUpperCase();
      if(!isOnlineInvite(normalized))throw new LobbyError('invalid_invite','Código de invitación inválido.');
      return decodeRoom(await invoke('join_room',{p_code:normalized,p_name:name}));
    },
    async get(id:string) {return decodeRoom(await invoke('get_room',{p_room:id}));},
    async rotate(id:string) {
      const token=await invoke('rotate_invite',{p_room:id});
      if(!isOnlineInvite(token))return invalid();
      return token;
    },
    async leave(id:string) {await invoke('leave_lobby',{p_room:id});},
    async enablePainting(id: string, secret?: string) {
      return decodeRoom(await invoke('paint_enable', {p_room: id, p_secret: secret ?? null}));
    },
    async enableSculpture(id: string, secret?: string) {
      return decodeRoom(await invoke('sculpt_enable', {p_room: id, p_secret: secret ?? null}));
    },
    async startOnline(id: string, secret?: string) {
      return decodeRoom(await invoke('start_online', {p_room: id, p_secret: secret ?? null}));
    },
    async draftGet(id:string, round:number, secret?:string):Promise<PrivateDraft> {
      if (!integer(round)||round<1||round>10) return invalid();
      const {version,payload}=object(await invoke('draft_get',{p_room:id,p_secret:secret??null,p_round:round}));
      if(!integer(version)||(version===0?payload!==null:typeof payload!=='string'||!payload.length||payload.length>privateDraftLimit||new TextEncoder().encode(payload).length>privateDraftLimit))return invalid();
      return {version,payload:payload as string|null};
    },
    async draftPut(id:string,round:number,expected:number,payload:string,secret?:string):Promise<number>{
      if(!integer(round)||round<1||round>10||!integer(expected)||typeof payload!=='string'||!payload.length||
        payload.length>privateDraftLimit||new TextEncoder().encode(payload).length>privateDraftLimit)
        throw new LobbyError('invalid_draft','El borrador supera 2 MB o no es válido.');
      const {version}=object(await invoke('draft_put',{p_room:id,p_secret:secret??null,p_round:round,p_expected:expected,p_payload:payload}));
      if(!integer(version)||version<=0)return invalid();
      return version;
    },
    async placementGet(id:string,round:number,secret?:string):Promise<SharedPlacement>{
      if(!integer(round)||round<1||round>10)return invalid();
      return decodePlacement(await invoke('placement_get',{p_room:id,p_secret:secret??null,p_round:round}));
    },
    async placementPut(id:string,round:number,expected:number,positions:RoundPlacement[]|null,secret?:string):Promise<SharedPlacement>{
      if(!integer(round)||round<1||round>10||!integer(expected))return invalid();
      // Apply the same bounds on both transport directions.
      decodePlacement({version:1,positions});
      return decodePlacement(await invoke('placement_put',{p_room:id,p_secret:secret??null,p_round:round,p_expected:expected,p_positions:positions}));
    },
    async nextRound(id: string, round:number, secret?:string) {
      if (!integer(round) || round < 1 || round > 10) return invalid();
      return decodeRoom(await invoke('next_round', {p_room:id,p_secret:secret??null,p_round:round}));
    },
    async submitPainting(id: string, png: string, secret?: string, round=1) {
      if (!integer(round) || round < 1) return invalid();
      return decodeRoom(await invoke('paint_submit', {p_room: id, p_secret: secret ?? null, p_round:round, p_png: png}));
    },
    async paintingResult(id: string, secret?: string, round=1): Promise<PaintContribution[]> {
      if (!integer(round) || round < 1) return invalid();
      const result = await invoke('paint_result', {p_room: id, p_secret: secret ?? null, p_round:round});
      if (!Array.isArray(result) || result.length < 2 || result.length > 4) return invalid();
      const contributions = result.map(raw => {
        const { slot, name, png } = object(raw);
        if (!isSlot(slot) || typeof name !== 'string' || typeof png !== 'string' || png.length > 1420000
          || !/^[A-Za-z0-9+/]+={0,2}$/.test(png)) return invalid();
        return { slot, name, png };
      });
      if (contributions.some((art,index)=>index>0&&contributions[index-1].slot>=art.slot)) return invalid();
      return contributions;
    },
    async submitSculpture(id: string, round: number, project: string, secret?: string, publicPermission?: boolean) {
      if (!integer(round) || round < 1 || typeof project !== 'string' || !project.length
        || project.length > sculptureSubmissionLimit || new TextEncoder().encode(project).length > sculptureSubmissionLimit) {
        throw new LobbyError('invalid_sculpture', 'Escultura o ronda inválida. El límite online es de 2 MB.');
      }
      const args={p_room:id,p_secret:secret??null,p_round:round,p_project:project};
      if(publicPermission!==undefined){
        try{return decodeRoom(await invoke('sculpt_submit_public',{...args,p_public:publicPermission}));}
        catch(error){if(!(error instanceof LobbyError)||!missingRpc(error,'shadowverse_sculpt_submit_public'))throw error;}
      }
      // The legacy submission does not persist public permission. Each author
      // must still explicitly approve the museum proposal after reveal.
      return decodeRoom(await invoke('sculpt_submit',args));
    },
    async sculptureResult(id: string, round: number, secret?: string): Promise<SculptureContribution[]> {
      if (!integer(round) || round < 1) return invalid();
      const result = await invoke('sculpt_result', {p_room: id, p_secret: secret ?? null, p_round: round});
      if (!Array.isArray(result) || result.length < 2 || result.length > 4) return invalid();
      const contributions = result.map(raw => {
        const { slot, name, project } = object(raw);
        if (!isSlot(slot) || typeof name !== 'string' || typeof project !== 'string'
          || !project.length || project.length > sculptureSubmissionLimit
          || new TextEncoder().encode(project).length > sculptureSubmissionLimit) return invalid();
        return { slot, name, project };
      });
      if (contributions.some((art, index) => index > 0 && contributions[index - 1].slot >= art.slot)) return invalid();
      return contributions;
    },
    async start(id:string) {return decodeRoom(await invoke('start_round',{p_room:id}));},
  };
}

/** Lazy load only when the online lobby is opened; no SDK network activity
 * in the existing offline studio. URL and key are public Amplify values. */
export async function connectAmplifyLobby(url:string,key:string) {
  const {createClient}=await import('@aws-amplifygen3/backend-client-js');
  const backend=createClient(url,key,{db:{timeout:12000,retry:false}});
  const rpc:Rpc=(name,args)=>backend.rpc(name,args);
  return {auth:backend.auth,lobby:createLobbyClient(rpc),rpc};
}
