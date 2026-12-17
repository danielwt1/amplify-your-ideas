import './style.css';
import { reconstruct, type Mask } from './geometry.ts';
import { checkSurface, stlOf, surfaceOf, type Surface } from './mesh.ts';
import { Painting } from './painting.ts';
import type { mountViewer } from './viewer.ts';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Falta el elemento ${id}`);
  return value as T;
}

const paint = element('paint');
const sculpt = element('sculpt');
const paintTab = element<HTMLButtonElement>('paint-tab');
const sculptTab = element<HTMLButtonElement>('sculpt-tab');
const brushButton = element<HTMLButtonElement>('brush');
const eraserButton = element<HTMLButtonElement>('erase');
const brushWidth = element<HTMLInputElement>('width');
const color = element<HTMLInputElement>('color');
const paintStatus = element('paint-status');
const composition = element('composition');
const sculptStatus = element('sculpt-status');
const resultPanel = element('sculpt-result');
const viewerHost = element('viewer');
const lightA = element<HTMLButtonElement>('light-a');
const lightB = element<HTMLButtonElement>('light-b');
const exportButton = element<HTMLButtonElement>('export');
const height = element<HTMLInputElement>('height');
let activePainting = 0;
let eraser = false;
let generation = 0;
let viewer: ReturnType<typeof mountViewer> | undefined;
let printableSurface: Surface | undefined;

const chooseButtons = ['select-a', 'select-b'].map(id => element<HTMLButtonElement>(id));
const paintings = ['canvas-a', 'canvas-b'].map((id, index) => {
  const canvas = element<HTMLCanvasElement>(id);
  canvas.addEventListener('pointerdown', () => selectPainting(index));
  chooseButtons[index].onclick = () => selectPainting(index);
  return new Painting(canvas, () => ({ color: color.value, width: brushWidth.valueAsNumber, eraser }), onPaintingChange);
});

function selectPainting(index: number) {
  activePainting = index;
  chooseButtons.forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === index));
    button.closest('figure')?.classList.toggle('selected', i === index);
  });
}

function selectTool(useEraser: boolean) {
  eraser = useEraser;
  brushButton.setAttribute('aria-pressed', String(!eraser));
  eraserButton.setAttribute('aria-pressed', String(eraser));
}
brushButton.onclick = () => selectTool(false);
eraserButton.onclick = () => selectTool(true);

function showMode(sculpting: boolean) {
  paint.hidden = sculpting;
  sculpt.hidden = !sculpting;
  paintTab.setAttribute('aria-pressed', String(!sculpting));
  sculptTab.setAttribute('aria-pressed', String(sculpting));
}
paintTab.onclick = () => showMode(false);
sculptTab.onclick = () => showMode(true);

function updateComposition() {
  ['combined-a', 'combined-b'].forEach((id, i) => {
    const destination = element<HTMLCanvasElement>(id);
    const source = paintings[i].canvas;
    destination.width = source.width;
    destination.height = source.height;
    destination.getContext('2d')?.drawImage(source, 0, 0);
  });
}

function onPaintingChange() {
  paintStatus.textContent = '';
  if (!composition.hidden) updateComposition();
  if (!resultPanel.hidden) {
    generation++;
    printableSurface = undefined;
    syncExport();
    sculptStatus.textContent = 'Las pinturas cambiaron. Genera de nuevo para actualizar la pieza.';
  }
}

function missingPainting(masks: Mask[]): string | undefined {
  const missing = masks.map((mask, i) => mask.cells.includes(1) ? '' : ['A', 'B'][i]).filter(Boolean);
  if (missing.length === 1) return `Pinta algo en el lienzo ${missing[0]}.`;
  if (missing.length) return 'Pinta algo en los lienzos A y B.';
}

element('undo').onclick = () => {
  paintings[activePainting].undo();
  onPaintingChange();
};
element('join').onclick = () => {
  const error = missingPainting(paintings.map(painting => painting.snapshot()));
  if (error) {
    paintStatus.textContent = error;
    return;
  }
  updateComposition();
  composition.hidden = false;
  paintStatus.textContent = 'La composición está lista. Puedes seguir editando ambos lienzos.';
  composition.scrollIntoView({ block: 'nearest' });
};
element('example').onclick = () => {
  if (paintings.some(painting => painting.snapshot().cells.includes(1))) {
    paintStatus.textContent = 'El ejemplo se puede cargar cuando ambos lienzos están vacíos.';
    return;
  }
  const ink = { color: '#3b4648', width: 82, eraser: false };
  paintings[0].addStroke([{ x: .23, y: .78 }, { x: .5, y: .24 }, { x: .77, y: .78 }], ink);
  paintings[0].addStroke([{ x: .35, y: .58 }, { x: .65, y: .58 }], ink);
  paintings[1].addStroke([{ x: .31, y: .24 }, { x: .31, y: .78 }, { x: .72, y: .78 }], ink);
  onPaintingChange();
};

function renderMask(id: string, mask: Mask, incompatible: number[] = []) {
  const canvas = element<HTMLCanvasElement>(id);
  canvas.width = mask.width;
  canvas.height = mask.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const flagged = new Set(incompatible);
  for (let row = 0; row < mask.height; row++) {
    ctx.fillStyle = flagged.has(row) ? '#b04631' : '#282b29';
    for (let x = 0; x < mask.width; x++) {
      if (mask.cells[row * mask.width + x]) ctx.fillRect(x, row, 1, 1);
    }
  }
}

function selectLight(id: 'A' | 'B') {
  lightA.setAttribute('aria-pressed', String(id === 'A'));
  lightB.setAttribute('aria-pressed', String(id === 'B'));
  viewer?.showLight(id);
}
lightA.onclick = () => selectLight('A');
lightB.onclick = () => selectLight('B');
const syncExport = () => { exportButton.disabled = !printableSurface || !height.validity.valid || !height.value; };
height.oninput = syncExport;

exportButton.onclick = () => {
  if (!printableSurface || exportButton.disabled) return;
  const url = URL.createObjectURL(new Blob([stlOf(printableSurface, height.valueAsNumber)], { type: 'model/stl' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'shadowverse.stl';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

element('generate').onclick = async () => {
  const currentGeneration = ++generation;
  const masks = paintings.map(painting => painting.snapshot());
  const error = missingPainting(masks);
  printableSurface = undefined;
  syncExport();
  viewer?.dispose();
  viewer = undefined;
  viewerHost.textContent = '';
  lightA.disabled = lightB.disabled = true;
  selectLight('A');
  if (error) {
    resultPanel.hidden = true;
    sculptStatus.textContent = error;
    return;
  }
  const result = reconstruct(masks[0], masks[1]);
  renderMask('target-a', masks[0], result.incompatibleRows);
  renderMask('target-b', masks[1], result.incompatibleRows);
  renderMask('projection-a', result.front);
  renderMask('projection-b', result.side);
  resultPanel.hidden = false;
  if (!result.occupiedVoxels) {
    viewerHost.textContent = 'Sin volumen para mostrar.';
    sculptStatus.textContent = 'Las dos pinturas necesitan coincidir en altura en al menos una fila.';
    return;
  }
  const surface = surfaceOf(result.volume);
  const warning = result.components !== 1
    ? `La pieza tiene ${result.components} partes separadas.`
    : checkSurface(surface) ? '' : 'La superficie tiene uniones que impiden exportar un sólido.';
  if (!warning) printableSurface = surface;
  syncExport();
  const score = (value: number | null) => value === null ? '—' : `${Math.round(value * 100)} %`;
  const mismatch = result.incompatibleRows.length ? 'Las porciones perdidas están marcadas en rojo.' : '';
  sculptStatus.textContent = [`Coincidencia A ${score(result.frontIoU)} · B ${score(result.sideIoU)}.`, mismatch, warning].filter(Boolean).join(' ');
  try {
    const { mountViewer } = await import('./viewer.ts');
    if (currentGeneration !== generation) return;
    viewer = mountViewer(viewerHost, surface);
    lightA.disabled = lightB.disabled = false;
  } catch {
    if (currentGeneration !== generation) return;
    viewerHost.textContent = 'El visor WebGL no está disponible. Las dos proyecciones siguen visibles.';
  }
};
