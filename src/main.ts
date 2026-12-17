import './style.css';
import type { Mask } from './geometry.ts';
import { Painting } from './painting.ts';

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
let activePainting = 0;
let eraser = false;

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
let workshop: Promise<unknown> | undefined;
sculptTab.onclick = () => {
  showMode(true);
  workshop ??= import('./workshop.ts').then(module => module.startWorkshop()).catch(() => {
    element('sculpt-status').textContent = 'No se pudo abrir el taller 3D. Comprueba que el navegador tenga WebGL.';
    workshop = undefined;
  });
};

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

