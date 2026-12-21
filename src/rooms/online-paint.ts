import { Painting } from '../painting.ts';
import { decodePaintingDraft } from '../painting-draft.ts';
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

export function mountPaintingRound(actions: {
  submit: (png: string) => Promise<void>;
  result: () => Promise<PaintContribution[]>;
}) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(`game-online-paint-${id}`) as T;
  const status = get('status');
  const title = get('title');
  const players = get('players');
  const editor = get('editor');
  const paper = get('paper');
  const tools = get('tools');
  const gallery = get('gallery');
  const color = get<HTMLInputElement>('color');
  const width = get<HTMLInputElement>('width');
  const brush = get<HTMLButtonElement>('brush');
  const eraser = get<HTMLButtonElement>('eraser');
  const submit = get<HTMLButtonElement>('submit');
  const mix = get<HTMLButtonElement>('mix');
  const result = get<HTMLCanvasElement>('result');
  const choices = get('views');
  const retry = get<HTMLButtonElement>('retry');
  let activeRound = '';
  let painting: Painting | undefined;
  let tool: 'brush' | 'eraser' = 'brush';
  let editing = false;
  let finished = false;
  let sending = false;
  let pendingArt: string | undefined;
  let submitError = '';
  let storageFailed = false;
  let allDelivered = false;
  let loaded = false;
  let loading = false;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function save() {
    if (!timer || !painting) return;
    clearTimeout(timer);
    timer = undefined;
    try {
      localStorage.setItem(activeRound, JSON.stringify({version: 1, canvases: [painting.exportStrokes(), []], mixed: false, smooth: false}));
    } catch { storageFailed = true; }
  }

  function changed() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, 180);
  }

  function drawReveal() {
    gallery.hidden = !allDelivered || !loaded;
    mix.hidden = !allDelivered || loaded || failed;
    mix.disabled = loading;
    retry.hidden = !allDelivered || !failed;
    if (!allDelivered) return;
    title.textContent = loaded ? 'Revelación' : 'Pinturas listas';
    if (!loaded && !failed) status.textContent = loading ? 'Mezclando las pinturas…' : 'Todos entregaron. Ya puedes ver la obra conjunta.';
  }

  function showResult() {
    if (!allDelivered || loading || loaded) return;
    failed = false;
    loading = true;
    drawReveal();
    const round = activeRound;
    void actions.result().then(async contributions => {
      const decoded = await Promise.allSettled(contributions.map(art => pixelsFromPng(art.png)));
      if (round !== activeRound) return;
      const originals = contributions.flatMap((art, index) => {
        const frame = decoded[index];
        return frame.status === 'fulfilled' ? [{name: `${art.slot} · ${art.name}`, pixels: frame.value}] : [];
      });
      if (!originals.length) throw Error('No readable paintings');
      const scenes = [{name: 'Obra conjunta', pixels: blendPaintings(originals.map(art => art.pixels))}, ...originals];
      const context = result.getContext('2d')!;
      const display = (index: number) => {
        context.putImageData(scenes[index].pixels, 0, 0);
        result.setAttribute('aria-label', scenes[index].name);
        Array.from(choices.children).forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)));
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
      status.textContent = originals.length < contributions.length ? 'Algunos aportes no se pudieron mostrar.' : '';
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
  brush.onclick = () => { tool = 'brush'; brush.ariaPressed = 'true'; eraser.ariaPressed = 'false'; };
  eraser.onclick = () => { tool = 'eraser'; brush.ariaPressed = 'false'; eraser.ariaPressed = 'true'; };
  get('undo').onclick = () => { if (editing && painting?.undo()) changed(); };
  get('redo').onclick = () => { if (editing && painting?.redo()) changed(); };
  submit.onclick = async () => {
    if (!painting || finished || sending) return;
    save();
    sending = true;
    submit.disabled = true;
    tools.inert = true;
    status.textContent = 'Entregando tu pintura…';
    try {
      pendingArt ??= painting.canvas.toDataURL('image/png').split(',')[1];
      await actions.submit(pendingArt);
      submitError = '';
    } catch {
      submitError = 'No pudimos confirmar la entrega. Puedes volver a intentarlo.';
      status.textContent = submitError;
    } finally {
      sending = false;
      submit.disabled = finished;
    }
  };
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  return (room: LobbyRoom) => {
    const key = `shadowverse-paint-round:${room.id}:${room.round}:${room.me}`;
    if (key !== activeRound) {
      save();
      activeRound = key;
      finished = loaded = loading = failed = storageFailed = false;
      pendingArt = undefined;
      submitError = '';
      choices.replaceChildren();
      result.getContext('2d')!.clearRect(0, 0, size, size);
      const canvas = document.createElement('canvas');
      canvas.className = 'game-online-canvas';
      canvas.setAttribute('aria-label', 'Mi lienzo de pintura');
      paper.replaceChildren(canvas);
      painting = new Painting(canvas, () => editing && !sending && !pendingArt
        ? {tool, eraser: tool === 'eraser', color: color.value, width: width.valueAsNumber}
        : {tool: 'pan', eraser: false, color: color.value, width: width.valueAsNumber}, changed, () => {});
      try {
        const draft = localStorage.getItem(key);
        if (draft) painting.restore(decodePaintingDraft(draft).canvases[0]);
      } catch { storageFailed = true; }
    }
    allDelivered = room.phase === 'revealed';
    finished = room.players.some(player => player.slot === room.me && player.ready);
    editing = !finished && !allDelivered;
    if (!allDelivered) title.textContent = 'Tu pintura';
    editor.hidden = allDelivered;
    drawReveal();
    tools.inert = !editing || sending || !!pendingArt;
    submit.hidden = finished;
    submit.disabled = sending;
    players.replaceChildren(...room.players.map(player => {
      const row = document.createElement('li');
      row.textContent = `${player.name}${player.slot === room.me ? ' (tú)' : ''} · ${player.ready ? 'Entregó' : 'Pintando'}`;
      return row;
    }));
    if (!allDelivered && !sending) status.textContent = finished ? 'Tu pintura está entregada. Esperando a los demás.'
      : submitError || (storageFailed ? 'El navegador no pudo guardar tu borrador.' : 'Las pinturas de los demás se revelan cuando todos entreguen.');
  };
}
