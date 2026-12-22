import type { RoundPlacement } from './manual-placement-pose.ts';
import { composeSculptureRound } from './sculpt-round-composition.ts';
import type { LobbyRoom, SculptureContribution } from './amplify-lobby.ts';

self.addEventListener('message', (event: MessageEvent<{ contributions: SculptureContribution[]; slots: LobbyRoom['me'][]; placement?: RoundPlacement[] }>) => {
  try {
    self.postMessage({ result: composeSculptureRound(event.data.contributions, event.data.slots, event.data.placement) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'No se pudo leer la ronda de Escultura.' });
  }
});
