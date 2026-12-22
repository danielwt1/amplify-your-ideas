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
