import { mountRenderRecovery, rendererUnavailable } from '../render-recovery.ts';
import type { createRelief } from '../relief.ts';
import type { LobbyRoom, PaintContribution } from './amplify-lobby.ts';

const size = 512;

async function pixelsFromPng(png: string) {
  const binary = Uint8Array.from(atob(png), char => char.charCodeAt(0));
  const image = await createImageBitmap(new Blob([binary], {type: 'image/png'}));
  try {
    if (image.width !== size || image.height !== size) throw Error('Invalid contribution size');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, size, size);
  } finally { image.close(); }
}

// Weighted color and union coverage preserve each non-overlapping mark for 2–4 paintings.
function blendPaintings(pictures: ImageData[]) {
  const result = new ImageData(size, size);
  for (let pixel = 0; pixel < result.data.length; pixel += 4) {
    let transparency = 1;
    let coverage = 0;
    let red = 0, green = 0, blue = 0;
    for (const {data} of pictures) {
      const alpha = data[pixel + 3] / 255;
      transparency *= 1 - alpha;
      coverage += alpha;
      red += data[pixel] * alpha;
      green += data[pixel + 1] * alpha;
      blue += data[pixel + 2] * alpha;
    }
    if (!coverage) continue;
    result.data[pixel] = red / coverage;
    result.data[pixel + 1] = green / coverage;
    result.data[pixel + 2] = blue / coverage;
    result.data[pixel + 3] = (1 - transparency) * 255;
  }
  return result;
}

export function mountPaintingRound(resultForRoom: () => Promise<PaintContribution[]>, artifactChanged?:(room:LobbyRoom,artifact?:{kind:'painting';pixels:ImageData})=>void) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(`game-online-paint-${id}`) as T;
  const status = get('status');
  const title = get('title');
  const players = get('players');
  const gallery = get('gallery');
  const mix = get<HTMLButtonElement>('mix');
  const result = get<HTMLCanvasElement>('result');
  const choices = get('views');
  const retry = get<HTMLButtonElement>('retry');
  const relief = get('relief');
  const reliefToggle = get<HTMLButtonElement>('relief-toggle');
  const reliefProfile = get<HTMLSelectElement>('relief-profile');
  const reliefDepth = get<HTMLInputElement>('relief-depth');
  const reliefSmooth = get<HTMLInputElement>('relief-smooth');
  const reliefStatus = get('relief-status');
  let reliefViewer: ReturnType<typeof createRelief> | undefined;
  let activeRound = '';
  let allDelivered = false;
  let loaded = false;
  let room:LobbyRoom|undefined;
  let combined:ImageData|undefined;
  let loading = false;
  let failed = false;
  function drawReveal() {
    gallery.hidden = !allDelivered || !loaded;
    mix.hidden = !allDelivered || loaded || failed;
    mix.disabled = loading;
    retry.hidden = !allDelivered || !failed;
    if (room) artifactChanged?.(room, combined ? {kind:'painting',pixels:combined}:undefined);
    if (!allDelivered) return;
    title.textContent = loaded ? 'Revelación' : 'Pinturas listas';
    if (!loaded && !failed) status.textContent = loading ? 'Mezclando las pinturas…' : 'Todos entregaron. Ya puedes ver la obra conjunta.';
  }

  function updateRelief(frame = false) {
    if (relief.hidden || !reliefViewer) return;
    try {
      reliefViewer.update(result, frame, reliefSmooth.checked, reliefDepth.valueAsNumber / 100,
        reliefProfile.value as 'dark' | 'light' | 'flat');
      reliefStatus.textContent = '';
    } catch { reliefStatus.textContent = 'No se pudo generar este relieve.'; }
  }

  const recovery = mountRenderRecovery(relief, () => void openRelief(), rendererUnavailable);
  reliefToggle.onclick = () => {
    relief.hidden = !relief.hidden;
    reliefToggle.setAttribute('aria-expanded', String(!relief.hidden));
    reliefToggle.textContent = relief.hidden ? 'Ver relieve 3D' : 'Ocultar relieve 3D';
    if (!relief.hidden) void openRelief();
  };
  async function openRelief() {
    if (relief.hidden || reliefToggle.disabled) return;
    recovery.setFailed(false);
    reliefToggle.disabled = true;
    relief.inert = true;
    try {
      reliefViewer ??= (await import('../relief.ts')).createRelief(get('relief-viewer'));
      updateRelief(true);
      if (!relief.hidden) relief.scrollIntoView({block: 'nearest'});
    } catch { recovery.setFailed(true); }
    finally { reliefToggle.disabled = false; relief.inert = false; }
  }
  reliefProfile.onchange = reliefDepth.onchange = reliefSmooth.onchange = () => updateRelief();
  get('relief-frame').onclick = () => reliefViewer?.frame();
  get('relief-front').onclick = () => reliefViewer?.frame('front');
  get('relief-side').onclick = () => reliefViewer?.frame('side');

  function showResult() {
    if (!allDelivered || loading || loaded) return;
    failed = false;
    loading = true;
    drawReveal();
    const round = activeRound;
    void resultForRoom().then(async contributions => {
      const decoded = await Promise.allSettled(contributions.map(art => pixelsFromPng(art.png)));
      if (round !== activeRound) return;
      const originals = contributions.flatMap((art, index) => {
        const frame = decoded[index];
        return frame.status === 'fulfilled' ? [{name: `${art.slot} · ${art.name}`, pixels: frame.value}] : [];
      });
      if (originals.length !== contributions.length || contributions.length !== room?.players.length || contributions.some((art,i)=>art.slot!==room?.players[i].slot)) throw Error('No se pudieron recuperar todos los aportes.');
      combined=blendPaintings(originals.map(art => art.pixels));
      const scenes = [{name: 'Obra conjunta', pixels: combined}, ...originals];
      const context = result.getContext('2d')!;
      const display = (index: number) => {
        context.putImageData(scenes[index].pixels, 0, 0);
        result.setAttribute('aria-label', scenes[index].name);
        Array.from(choices.children).forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)));
        updateRelief();
      };
      choices.replaceChildren(...scenes.map((scene, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = scene.name;
        button.onclick = () => display(index);
        return button;
      }));
      display(0);
      loaded = true;
      status.textContent = 'Consulta la obra conjunta o cada original.';
    }).catch(() => {
      if (round !== activeRound) return;
      failed = true;
      status.textContent = 'No se pudo cargar la mezcla.';
    }).finally(() => {
      if (round !== activeRound) return;
      loading = false;
      drawReveal();
    });
  }

  mix.onclick = showResult;
  retry.onclick = showResult;
  return (next: LobbyRoom) => {
    room=next;
    const key = `shadowverse-paint-round:${room.id}:${room.round}:${room.me}`;
    if (key !== activeRound) {
      activeRound = key;
      loaded = loading = failed = false;
      combined=undefined;
      relief.hidden = true;
      reliefToggle.textContent = 'Ver relieve 3D';
      reliefToggle.setAttribute('aria-expanded', 'false');
      choices.replaceChildren();
      result.getContext('2d')!.clearRect(0, 0, size, size);
    }
    allDelivered = room.phase === 'revealed';
    if (!allDelivered) {
      title.textContent = 'Tu pintura está entregada';
      status.textContent = 'Esperando a los demás.';
    }
    drawReveal();
    players.replaceChildren(...room.players.map(player => {
      const row = document.createElement('li');
      row.textContent = `${player.name}${player.slot === next.me ? ' (tú)' : ''} · ${player.ready ? 'Entregó' : 'Pintando'}`;
      return row;
    }));

  };
}
