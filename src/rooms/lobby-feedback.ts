import type { Slot } from './room.ts';

/** UI identity is a stable seat, never an auth identity, and never changes the art. */
export function participantLabel(slot: Slot, name?: string, own = false) {
  return `${slot} · ${name ?? 'Libre'}${own ? ' (tú)' : ''}`;
}

export type LobbyConnection = 'connecting' | 'connected' | 'retrying' | 'offline' | 'unavailable';

/** A failed query preserves the last confirmed room; it cannot imply remote presence. */
export function failedLobbyConnection(online: boolean, code?: string, message?: string): LobbyConnection {
  if (!online) return 'offline';
  if (['42501', '401', '403', 'PGRST301', 'PGRST303'].includes(code ?? '') || message === 'room_inaccessible') return 'unavailable';
  return 'retrying';
}

export function lobbyConnectionMessage(state: LobbyConnection, hasLastRoom: boolean) {
  switch (state) {
    case 'connecting': return hasLastRoom ? 'Actualizando la sala…' : 'Recuperando plaza…';
    case 'connected': return 'Sala actualizada.';
    case 'retrying': return 'No se pudo conectar con la sala. Reintentando…';
    case 'offline': return 'Sin conexión. Mostramos los últimos datos confirmados; puedes conservar tu borrador local.';
    case 'unavailable': return 'No se pudo recuperar tu plaza. Revisa tu sesión o vuelve al menú para unirte de nuevo.';
  }
}

/** Footer reports only the currently verified room, never a cached seat as connected. */
export function lobbyFooterLabel(active: boolean, state: LobbyConnection) {
  if (!active) return 'Taller local disponible';
  switch (state) {
    case 'connecting': return 'Conectando a la sala…';
    case 'connected': return 'Sala online conectada';
    case 'retrying': return 'Reconectando a la sala…';
    case 'offline': return 'Sala sin conexión';
    case 'unavailable': return 'Sala no disponible';
  }
}

export const lobbyStartPolicy = 'La partida comienza automáticamente al llenar las plazas. El anfitrión puede iniciarla antes con al menos dos participantes.';

export function lobbyWaitingMessage(players: number, isHost: boolean) {
  return players < 2 ? 'Esperando a otro participante.'
    : isHost ? 'Puedes iniciar con los jugadores presentes.' : 'El anfitrión ya puede iniciar la partida.';
}
