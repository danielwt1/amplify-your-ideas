/**
 * Pure room aggregate. Call only from a trusted service, using the authenticated
 * actor ID (never an ID supplied in the caller's JSON).
 * Persistence must use compare-and-swap on revision; do not expose this state
 * directly to clients. Artifact storage and authentication are adapter concerns.
 */
export type Mode = 'painting' | 'sculpture';
export type Capacity = 2 | 3 | 4;
export type Slot = 'A' | 'B' | 'C' | 'D';
export type Phase = 'lobby' | 'creating' | 'composing' | 'revealed';
export type Artifact = Readonly<{ key: string; digest: string }>;
export type Draft = Readonly<{ version: number; requestId: string; artifact: Artifact }>;
export type Player = Readonly<{ id: string; name: string; slot: Slot; draft?: Draft; ready: boolean }>;
export type SealedContribution = Readonly<{ slot: Slot; version: number; artifact: Artifact }>;
export type FinishedRound = Readonly<{ number: number; contributions: readonly SealedContribution[]; result: Artifact }>;
export type Room = Readonly<{
  id: string; hostId: string; mode: Mode; capacity: Capacity; phase: Phase;
  revision: number; round: number; players: readonly Player[];
  sealed: readonly SealedContribution[]; result?: Artifact; completed: readonly FinishedRound[];
}>;
export type ErrorCode = 'invalid' | 'forbidden' | 'full' | 'phase' | 'conflict' | 'not_ready';

export class RoomError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message); this.name = 'RoomError'; this.code = code;
  }
}
const fail = (code: ErrorCode, message: string): never => { throw new RoomError(code, message); };
const slots: readonly Slot[] = ['A', 'B', 'C', 'D'];
const validId = (value: string): boolean => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function checkedName(value: string): string {
  if (typeof value !== 'string') return fail('invalid', 'Nombre inválido.');
  const name = value.trim();
  if (!name || name.length > 40 || /[\x00-\x1f\x7f]/.test(name)) return fail('invalid', 'Nombre inválido.');
  return name;
}
function checkedArtifact(value: Artifact): Artifact {
  // Storage keys are opaque and authorized/validated by the server adapter.
  if (!value || typeof value.key !== 'string' || !/^[A-Za-z0-9_/-]{1,256}$/.test(value.key) ||
      !/^[a-f0-9]{64}$/.test(value.digest)) return fail('invalid', 'Referencia de obra inválida.');
  return {key: value.key, digest: value.digest};
}
const sameArtifact = (a: Artifact, b: Artifact) => a.key === b.key && a.digest === b.digest;
const member = (room: Room, actorId: string): Player =>
  room.players.find(p => p.id === actorId) ?? fail('forbidden', 'No perteneces a esta sala.');
function host(room: Room, actorId: string): void {
  if (room.hostId !== actorId) fail('forbidden', 'Solo el anfitrión puede realizar esta acción.');
}
function phase(room: Room, expected: Phase): void {
  if (room.phase !== expected) fail('phase', 'La sala no está en el estado requerido.');
}
function change(room: Room, patch: Partial<Room>): Room {
  return {...room, ...patch, revision: room.revision + 1};
}
function changePlayer(room: Room, player: Player): readonly Player[] {
  return room.players.map(p => p.id === player.id ? player : p);
}

export function createRoom(id: string, actorId: string, name: string, mode: Mode, capacity: Capacity): Room {
  if (!validId(id) || !validId(actorId) || !['painting', 'sculpture'].includes(mode) || ![2,3,4].includes(capacity))
    return fail('invalid', 'Sala inválida.');
  return {id, hostId: actorId, mode, capacity, phase:'lobby', revision:0, round:0,
    players:[{id:actorId, name:checkedName(name), slot:'A', ready:false}], sealed:[], completed:[]};
}
/** Caller must already have a valid invitation verified by the adapter. */
export function joinRoom(room: Room, actorId: string, name: string): Room {
  if (!validId(actorId)) return fail('invalid', 'Jugador inválido.');
  // Rejoining with the same trusted identity restores membership at any phase,
  // even if the room is full. A supplied display name never grants ownership.
  if (room.players.some(p => p.id === actorId)) return room;
  phase(room, 'lobby');
  if (room.players.length >= room.capacity) return fail('full', 'La sala está llena.');
  const slot = slots.find(s => !room.players.some(p => p.slot === s))!;
  return change(room, {players:[...room.players, {id:actorId, name:checkedName(name), slot, ready:false}]});
}
export function leaveLobby(room: Room, actorId: string): Room {
  phase(room, 'lobby'); member(room, actorId);
  if (actorId === room.hostId) return fail('forbidden', 'El anfitrión debe conservar la sala.');
  return change(room, {players:room.players.filter(p=>p.id!==actorId)});
}
export function startRound(room: Room, actorId: string): Room {
  host(room,actorId);
  if (room.phase !== 'lobby' && room.phase !== 'revealed') return fail('phase','La ronda ya está en curso.');
  if (room.players.length !== room.capacity) return fail('not_ready','Aún faltan jugadores.');
  return change(room,{phase:'creating',round:room.round+1,
    players:room.players.map(({id,name,slot})=>({id,name,slot,ready:false})),sealed:[],result:undefined});
}
function currentRound(room: Room, expected: number): void {
  if (!Number.isSafeInteger(expected) || expected !== room.round) fail('conflict','La ronda cambió.');
}
/**
 * The server validates the artifact schema, ownership, storage and digest before
 * invoking this function. A retried request for the latest version is a no-op;
 * stale competing writes never overwrite a confirmed draft.
 */
export function saveDraft(room: Room, actorId: string, round: number, expectedVersion: number,
    requestId: string, artifact: Artifact): Room {
  const player = member(room,actorId);
  currentRound(room,round);
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion<0 || !validId(requestId))
    return fail('invalid','Versión o petición inválida.');
  const next = checkedArtifact(artifact);
  if (player.draft?.requestId === requestId) {
    if (player.draft.version === expectedVersion+1 && sameArtifact(player.draft.artifact,next)) return room;
    return fail('conflict','La petición ya se usó con otro contenido.');
  }
  phase(room,'creating');
  if (player.ready) return fail('phase','El aporte ya está confirmado.');
  const version = player.draft?.version ?? 0;
  if (version !== expectedVersion) return fail('conflict','El aporte tiene una versión más reciente.');
  return change(room,{players:changePlayer(room,{...player,draft:{version:version+1,requestId,artifact:next}})});
}
export function confirmDraft(room: Room, actorId: string, round: number, version: number): Room {
  const player = member(room,actorId);
  currentRound(room,round);
  if (!player.draft || player.draft.version !== version) return fail('conflict','Confirma la versión guardada.');
  if (player.ready) return room;
  phase(room,'creating');
  const players = changePlayer(room,{...player,ready:true});
  if (!players.every(p=>p.ready)) return change(room,{players});
  // Freeze in deterministic slot order, independent of network arrival order.
  const sealed = [...players].sort((a,b)=>a.slot.localeCompare(b.slot)).map(p=>({
    slot:p.slot,version:p.draft!.version,artifact:{...p.draft!.artifact},
  }));
  return change(room,{players,sealed,phase:'composing'});
}
/** Trusted composition worker only. Never dispatch from a client command. */
export function publishResult(room: Room, round: number, artifact: Artifact): Room {
  currentRound(room,round);
  const result=checkedArtifact(artifact);
  if (room.phase==='revealed' && room.result) {
    if (sameArtifact(room.result,result)) return room;
    return fail('conflict','La obra de esta ronda ya está publicada.');
  }
  phase(room,'composing');
  if (room.sealed.length!==room.capacity) return fail('not_ready','Faltan aportes sellados.');
  return change(room,{phase:'revealed',result,completed:[...room.completed,
    {number:room.round,contributions:room.sealed,result}]});
}
/** Public-to-members projection. Never leak draft keys of other players before reveal. */
export function roomView(room: Room, actorId: string) {
  const player = member(room,actorId);
  return {
    id:room.id,mode:room.mode,capacity:room.capacity,phase:room.phase,revision:room.revision,round:room.round,
    me:player.slot,isHost:room.hostId===actorId,
    players:room.players.map(p=>({slot:p.slot,name:p.name,ready:p.ready,hasDraft:!!p.draft})),
    ownDraft:player.draft?structuredClone(player.draft):undefined,
    // An adapter must authorize asset downloads too; opaque refs are not a security boundary.
    revealed:room.phase==='revealed'?{contributions:structuredClone(room.sealed),result:structuredClone(room.result)}:undefined,
    previousRounds:room.completed.map(r=>r.number),
  };
}
