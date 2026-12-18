import './style.css';
import type { Mask } from './geometry.ts';
import { Painting, type PaintTool } from './painting.ts';
import { reframePaint, mixPaint, softenPaintEdges } from './composition.ts';
import { paintProvenance } from './provenance.ts';
import { decodePaintingDraft } from './painting-draft.ts';
import { bindReveal } from './reveal.ts';
import type { createRelief } from './relief.ts';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Falta el elemento ${id}`);
  return value as T;
}

const paint = element('paint');
const sculpt = element('sculpt');
const paintTab = element<HTMLButtonElement>('paint-tab');
const sculptTab = element<HTMLButtonElement>('sculpt-tab');
const paintTools = [...document.querySelectorAll<HTMLButtonElement>('[data-paint-tool]')];
const solidShapes = element<HTMLInputElement>('solid-shapes');
const brushWidth = element<HTMLInputElement>('width');
const color = element<HTMLInputElement>('color');
const paintStatus = element('paint-status');
const composition = element('composition');
const showPaintingPane = bindReveal(composition);
const merged = element<HTMLCanvasElement>('mixed-painting');
const paintSources = element<HTMLInputElement>('paint-provenance');
const paintMap = element<HTMLCanvasElement>('paint-provenance-canvas');
const relief = element('relief');
const smoothPaint = element<HTMLInputElement>('smooth-paint');
const paintFusionMode = element<HTMLSelectElement>('paint-fusion-mode');
const paintDraftKey = 'shadowverse-painting-draft-v1';
const reliefToggle = element<HTMLButtonElement>('show-relief');
let reliefViewer: ReturnType<typeof createRelief> | undefined;
let activePainting = 0;
let paintTool: PaintTool = 'brush';
const boards = element('boards');
const shapePicker = element<HTMLButtonElement>('shape-picker');
const shapeMenu = element('shape-menu');
const comparePaint = element<HTMLButtonElement>('compare-paint');
let focusedPainting = false;
const projectMenu = document.querySelector<HTMLDetailsElement>('.project-menu')!;
function closeShapes(restoreFocus = false) {
  shapeMenu.hidden = true;
  shapePicker.setAttribute('aria-expanded', 'false');
  if (restoreFocus) shapePicker.focus();
}
shapePicker.onclick = () => {
  if (!shapeMenu.hidden) { closeShapes(); return; }
  shapeMenu.hidden = false;
  shapePicker.setAttribute('aria-expanded', 'true');
  (shapeMenu.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? shapeMenu.querySelector<HTMLButtonElement>('button'))?.focus();
};
function closeProject() { projectMenu.open = false; }
document.addEventListener('pointerdown', event => {
  const target = event.target as HTMLElement;
  if (!shapeMenu.hidden && !shapeMenu.contains(target) && !shapePicker.contains(target)) {
    closeShapes();
    if (target.closest('#boards canvas')) { event.stopImmediatePropagation(); event.preventDefault(); }
  }
  if (projectMenu.open && !projectMenu.contains(target)) {
    closeProject();
    if (target.closest('#boards canvas')) { event.stopImmediatePropagation(); event.preventDefault(); }
  }
}, true);
document.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach(button => {
  button.onclick = () => {
    focusedPainting = true;
    selectPainting(Number(button.dataset.focus));
    comparePaint.hidden = false;
    comparePaint.focus({ preventScroll: true });
  };
});
comparePaint.onclick = () => {
  focusedPainting = false;
  boards.removeAttribute('data-focus');
  comparePaint.hidden = true;
  chooseButtons[activePainting].focus();
};

const chooseButtons = ['select-a', 'select-b'].map(id => element<HTMLButtonElement>(id));
const paintingBoards = [...document.querySelectorAll<HTMLElement>('#boards .board')];
const paintings = ['canvas-a', 'canvas-b'].map((id, index) => {
  const canvas = element<HTMLCanvasElement>(id);
  canvas.addEventListener('pointerdown', () => selectPainting(index));
  chooseButtons[index].onclick = () => selectPainting(index);
  return new Painting(canvas, () => ({
    color: color.value, width: brushWidth.valueAsNumber, eraser: paintTool === 'eraser',
    tool: paintTool, solid: solidShapes.checked,
  }), onPaintingChange, sampled => {
    color.value = sampled;
    selectTool('brush');
    paintStatus.textContent = `Color seleccionado: ${sampled}.`;
  });
});

function savePaintingDraft() {
  try {
    localStorage.setItem(paintDraftKey, JSON.stringify({
      version: 1,
      canvases: paintings.map(painting => painting.exportStrokes()),
      mixed: !composition.hidden,
      smooth: smoothPaint.checked,
      fusionMode: paintFusionMode.value,
      provenance: paintSources.checked,
    }));
  } catch {
    paintStatus.textContent = 'No se pudo guardar el borrador. Los lienzos siguen editables en esta sesión.';
  }
}

function selectPainting(index: number) {
  activePainting = index;
  if (focusedPainting) boards.dataset.focus = String(index);
  chooseButtons.forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === index));
    paintingBoards[i].classList.toggle('selected', i === index);
  });
}

function selectTool(tool: PaintTool) {
  paintTool = tool;
  cursor.hidden = true;
  const shape = paintTools.find(button => button.dataset.paintTool === tool && shapeMenu.contains(button));
  if (shape) {
    shapePicker.querySelector('svg')?.replaceWith(shape.querySelector('svg')!.cloneNode(true));
    shapePicker.title = `Figuras · ${shape.textContent?.trim()}`;
  }
  shapePicker.setAttribute('aria-pressed', String(Boolean(shape)));
  for (const button of paintTools) button.setAttribute('aria-pressed', String(button.dataset.paintTool === tool));
  const closedShape = tool === 'rectangle' || tool === 'ellipse' || tool === 'triangle';
  element('paint-color-field').hidden = tool === 'eraser' || tool === 'sample';
  element('paint-width-field').hidden = tool === 'sample' || tool === 'fill' || (closedShape && solidShapes.checked);
  element('paint-solid-field').hidden = !closedShape;
  element('paint-tool-hint').hidden = tool !== 'sample';
}
for (const button of paintTools) {
  button.title = button.textContent?.trim() ?? '';
  button.setAttribute('aria-label', button.title);
  button.onclick = () => {
    selectTool(button.dataset.paintTool as PaintTool);
    if (!shapeMenu.hidden) closeShapes(shapeMenu.contains(button));
  };
}
brushWidth.oninput = () => { element('brush-size').textContent = `${brushWidth.value} px`; };
document.addEventListener('keydown', event => {
  if (paint.hidden) return;
  if (event.key === 'Escape') {
    if (!shapeMenu.hidden) closeShapes(true);
    else if (projectMenu.open) { closeProject(); projectMenu.querySelector('summary')?.focus(); }
    return;
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey || event.altKey) return;
  const shortcuts: Record<string, PaintTool> = { b: 'brush', e: 'eraser', g: 'fill', i: 'sample' };
  const tool = shortcuts[event.key.toLowerCase()];
  if (tool) { selectTool(tool); closeShapes(); event.preventDefault(); }
});
for (const [key, tool] of Object.entries({ B: 'brush', E: 'eraser', G: 'fill', I: 'sample' })) {
  const button = paintTools.find(button => button.dataset.paintTool === tool)!;
  button.title += ` (${key})`;
  button.setAttribute('aria-keyshortcuts', key);
}
const cursor = document.createElement('div');
cursor.className = 'brush-cursor paint-cursor';
cursor.hidden = true;
boards.append(cursor);
for (const board of paintingBoards) {
  const canvas = board.querySelector('canvas')!;
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || (paintTool !== 'brush' && paintTool !== 'eraser')) { cursor.hidden = true; return; }
    const bounds = canvas.getBoundingClientRect();
    const frame = boards.getBoundingClientRect();
    const size = brushWidth.valueAsNumber * bounds.width / canvas.width;
    cursor.style.cssText = `width:${size}px;height:${size}px;left:${event.clientX-frame.left}px;top:${event.clientY-frame.top}px`;
    cursor.hidden = false;
  });
  canvas.addEventListener('pointerleave', () => { cursor.hidden = true; });
}

solidShapes.onchange = () => selectTool(paintTool);

function showMode(sculpting: boolean) {
  closeShapes(); closeProject(); cursor.hidden = true;
  element('paint-project-bar').hidden = sculpting;
  document.querySelector<HTMLElement>('.sculpt-project-bar')!.hidden = !sculpting;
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
  const [a, b] = paintings.map(({ canvas }) => {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D no está disponible.');
    return context.getImageData(0, 0, canvas.width, canvas.height);
  });
  [a, b].forEach((image, index) => {
    const preview = element<HTMLCanvasElement>(index === 0 ? 'paint-preview-a' : 'paint-preview-b');
    preview.width = image.width;
    preview.height = image.height;
    preview.getContext('2d')?.putImageData(image, 0, 0);
  });
  merged.width = a.width;
  merged.height = a.height;
  const [sourceA, sourceB] = paintFusionMode.value === 'creative'
    ? [reframePaint(a.data,a.width,a.height), reframePaint(b.data,b.width,b.height)] : [a.data,b.data];
  const mixed = mixPaint(sourceA, sourceB);
  const pixels = smoothPaint.checked ? softenPaintEdges(mixed, a.width, a.height) : mixed;
  merged.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(pixels), a.width, a.height), 0, 0);
  merged.hidden = paintSources.checked;
  paintMap.hidden = !paintSources.checked;
  element("paint-provenance-legend").hidden = !paintSources.checked;
  if (paintSources.checked) {
    paintMap.width = a.width; paintMap.height = a.height;
    paintMap.getContext("2d")?.putImageData(new ImageData(paintProvenance(sourceA,sourceB,pixels),a.width,a.height),0,0);
  }
  if (!relief.hidden) reliefViewer?.update(merged, false, smoothPaint.checked);
}

element('relief-zoom-in').onclick = () => reliefViewer?.zoom(.8);
element('relief-zoom-out').onclick = () => reliefViewer?.zoom(1.25);
element('relief-frame').onclick = () => reliefViewer?.frame();
element('relief-front').onclick = () => reliefViewer?.frame('front');
element('relief-side').onclick = () => reliefViewer?.frame('side');

let openingRelief = false;
reliefToggle.onclick = async () => {
  relief.hidden = !relief.hidden;
  reliefToggle.setAttribute('aria-pressed', String(!relief.hidden));
  if (relief.hidden || openingRelief) return;
  openingRelief = true;
  try {
    reliefViewer ??= (await import('./relief.ts')).createRelief(element('relief-viewer'));
    if (!relief.hidden) reliefViewer.update(merged, true, smoothPaint.checked);
  } catch {
    element('relief-status').textContent = 'No se pudo abrir el relieve 3D. Comprueba que el navegador tenga WebGL.';
  } finally {
    openingRelief = false;
  }
};

function onPaintingChange() {
  paintStatus.textContent = '';
  if (!composition.hidden) updateComposition();
  savePaintingDraft();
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
element('redo').onclick = () => {
  paintings[activePainting].redo();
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
  showPaintingPane('result');
  element('composition-title').focus({ preventScroll: true });
  paintStatus.textContent = 'Las dos pinturas están mezcladas. Puedes seguir editando los originales.';
  savePaintingDraft();
  composition.scrollIntoView({ block: 'nearest' });
};
['paint-edit-a', 'paint-edit-b'].forEach((id, index) => {
  element(id).onclick = () => {
    selectPainting(index);
    chooseButtons[index].focus({ preventScroll: true });
    element('paint-workspace').scrollIntoView({ block: 'start' });
  };
});
element('example').onclick = () => {
  closeProject();
  if (paintings.some(painting => painting.snapshot().cells.includes(1))) {
    paintStatus.textContent = 'El ejemplo se puede cargar cuando ambos lienzos están vacíos.';
    return;
  }
  const shape = (tool: 'ellipse' | 'rectangle' | 'triangle', color: string) => ({
    tool, color, width: 18, eraser: false, solid: true,
  });
  const box = (x: number, y: number, right: number, bottom: number) => [{ x, y }, { x: right, y: bottom }];
  paintings[0].addStroke(box(.18, .12, .76, .71), shape('ellipse', '#d47858'));
  paintings[0].addStroke(box(.17, .52, .83, .82), shape('rectangle', '#2b645b'));
  paintings[0].addStroke(box(.55, .27, .8, .52), shape('ellipse', '#f6bc68'));
  paintings[1].addStroke(box(.18, .30, .86, .73), shape('triangle', '#303e72'));
  paintings[1].addStroke(box(.37, .13, .69, .45), shape('ellipse', '#91ab83'));
  paintings[1].addStroke(box(.22, .60, .77, .78), shape('ellipse', '#82515d'));
  onPaintingChange();
};


paintSources.onchange = smoothPaint.onchange = paintFusionMode.onchange = () => {
  updateComposition();
  savePaintingDraft();
};
try {
  const raw = localStorage.getItem(paintDraftKey);
  if (raw) {
    const draft = decodePaintingDraft(raw);
    draft.canvases.forEach((strokes, index) => paintings[index].restore(strokes));
    smoothPaint.checked = draft.smooth;
    paintSources.checked = draft.provenance === true;
    if (draft.fusionMode) paintFusionMode.value = draft.fusionMode;
    if (draft.mixed) {
      updateComposition();
      composition.hidden = false;
    }
  }
} catch {
  paintStatus.textContent = 'No se pudo recuperar el borrador de pintura.';
}
