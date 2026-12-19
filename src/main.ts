import './style.css';
import type { Mask } from './geometry.ts';
import { mountCurve } from './paint-curve.ts';
import { mountPaintSelection } from './paint-selection.ts';
import { swatches,validHex,rgbOf,hexOf,hslOf,hexFromHsl,type Symmetry } from './paint-color.ts';
import { Painting, type BrushStyle, type PaintTool } from './painting.ts';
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
const brushStyle = element<HTMLSelectElement>('paint-style');
const opacity = element<HTMLInputElement>('paint-opacity');
const smoothing = element<HTMLInputElement>('paint-smoothing');
const tolerance = element<HTMLInputElement>('paint-tolerance');
const advanced = element<HTMLDetailsElement>('paint-advanced');
const layersPanel = element<HTMLDetailsElement>('paint-layers');
const layerName = element<HTMLInputElement>('paint-layer-name');
const layerOpacity = element<HTMLInputElement>('paint-layer-opacity');
function renderLayers() {
  const project = paintings[activePainting].exportLayers();
  const active = project.layers.find(layer=>layer.id===project.active)!;
  const list = element('paint-layer-list');
  const focus = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.layerAction : undefined;
  list.replaceChildren(...[...project.layers].reverse().map(layer=>{
    const row=document.createElement('div');
    row.className='paint-layer-row';
    row.classList.toggle('is-active',layer.id===project.active);
    const choose=document.createElement('button');
    choose.type='button'; choose.className='paint-layer-select'; choose.textContent=layer.name;
    choose.setAttribute('aria-pressed',String(layer.id===project.active));
    choose.dataset.layerAction='select:'+layer.id;
    choose.onclick=()=>{region.clear();paintings[activePainting].selectLayer(layer.id); renderLayers();region.sync();savePaintingDraft();};
    const toggle=(property:'visible'|'locked',label:string,svg:string)=>{
      const b=document.createElement('button');
      b.type='button'; b.className='layer-state'; b.innerHTML=svg;
      b.title=label; b.setAttribute('aria-label',label+' '+layer.name);
      b.setAttribute('aria-pressed',String(layer[property]));
      b.dataset.layerAction=property+':'+layer.id;
      b.onclick=()=>{paintings[activePainting].changeLayer(layer.id,{[property]:!layer[property]});onPaintingChange();};
      return b;
    };
    const visibility=layer.visible?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10 5c7-2 12 7 12 7a18 18 0 0 1-4 4M6 6a18 18 0 0 0-4 6s4 7 10 7l3-1"/></svg>';
    const lock=layer.locked?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0"/></svg>';
    row.append(toggle('visible',layer.visible?'Ocultar':'Mostrar',visibility),choose,toggle('locked',layer.locked?'Desbloquear':'Bloquear',lock));
    return row;
  }));
  if (focus) [...list.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.dataset.layerAction===focus)?.focus({preventScroll:true});
  element<HTMLSelectElement>('paint-layer-blend').value=active.blend??'source-over';(element('paint-layer-duplicate') as HTMLButtonElement).disabled=project.layers.length>=12;layerName.value=active.name; layerOpacity.value=String(Math.round(active.opacity*100));
  element('paint-layer-opacity-value').textContent=layerOpacity.value+'%';
  element('paint-layer-count').textContent=String(project.layers.length);
  element('paint-layers-owner').textContent='Capas '+(activePainting===0?'A':'B');
  (element('paint-layer-add') as HTMLButtonElement).disabled=project.layers.length>=12;
  (element('paint-layer-delete') as HTMLButtonElement).disabled=project.layers.length===1;
  (element('paint-layer-merge') as HTMLButtonElement).disabled=!paintings[activePainting].canMergeLayer;
  const index=project.layers.indexOf(active);
  (element('paint-layer-up') as HTMLButtonElement).disabled=index===project.layers.length-1;
  (element('paint-layer-down') as HTMLButtonElement).disabled=index===0;
  viewport(activePainting).classList.toggle('layer-readonly',active.locked||!active.visible);
}
const secondary=element<HTMLInputElement>('paint-secondary'),hexInput=element<HTMLInputElement>('paint-hex'),rgbInput=element<HTMLInputElement>('paint-rgb'),hslInput=element<HTMLInputElement>('paint-hsl');
const hardness=element<HTMLInputElement>('paint-hardness'),flow=element<HTMLInputElement>('paint-flow'),texture=element<HTMLInputElement>('paint-texture'),symmetry=element<HTMLSelectElement>('paint-symmetry'),gradient=element<HTMLSelectElement>('paint-gradient-kind');
const balance=element<HTMLInputElement>('paint-balance'),blend=element<HTMLSelectElement>('paint-blend'),reliefDepth=element<HTMLInputElement>('relief-depth');
const reliefProfile=element<HTMLSelectElement>('relief-profile'),reliefSmooth=element<HTMLInputElement>('relief-smooth');
let favorites:string[]=[];
let recentColors = ['#3b4648','#d47858','#2b645b','#303e72','#f6bc68'];
let zooms = [1,1];
const viewport = (index: number) => paintingBoards[index].querySelector<HTMLElement>('.paint-viewport')!;
function renderPalette() {
  const render=(id:string,values:string[])=>element(id).replaceChildren(...values.map(value => {
    const button = document.createElement('button');
    button.type = 'button'; button.style.setProperty('--swatch',value);
    button.title = value; button.setAttribute('aria-label', 'Usar color ' + value);
    button.setAttribute('aria-pressed',String(color.value === value));
    button.onclick = () => { color.value = value; rememberColor(); renderPalette(); savePaintingDraft(); };
    return button;
  }));
  render('paint-palette',recentColors);render('paint-swatches',swatches);render('paint-favorites',favorites);
  hexInput.value=color.value;rgbInput.value=rgbOf(color.value).join(', ');hslInput.value=hslOf(color.value).map(n=>Math.round(n*10)/10).join(', ');
}
function rememberColor() {
  recentColors = [color.value, ...recentColors.filter(value=>value!==color.value)].slice(0,8);
}
function syncPaintValues() {
  element('brush-size').textContent = brushWidth.value + ' px';
  element('paint-opacity-value').textContent = opacity.value + '%';
  element('paint-smoothing-value').textContent = smoothing.value + '%';
  element('paint-tolerance-value').textContent = tolerance.value;
}
function updateZoom(index: number, value: number) {
  const node = viewport(index);
  const canvas = node.querySelector('canvas')!;
  const old = zooms[index];
  const x = (node.scrollLeft + node.clientWidth / 2) / old, y = (node.scrollTop + node.clientHeight / 2) / old;
  zooms[index] = Math.min(3, Math.max(1, value));
  canvas.style.width = zooms[index]*100 + '%';
  region.draw();curve.draw();drawGuides();
  node.scrollLeft = x*zooms[index] - node.clientWidth / 2;
  node.scrollTop = y*zooms[index] - node.clientHeight / 2;
  element('paint-zoom-reset').textContent = Math.round(zooms[index]*100) + '%';
}
const paintStatus = element('paint-status');
const composition = element('composition');
const showPaintingPane = bindReveal(composition);
const merged = element<HTMLCanvasElement>('mixed-painting');
const finalPaint=document.createElement('canvas');
const retouchCanvas=element<HTMLCanvasElement>('retouch-canvas');
let editingRetouch=false;
const retouch=new Painting(retouchCanvas,()=>({color:element<HTMLInputElement>('retouch-color').value,width:element<HTMLInputElement>('retouch-width').valueAsNumber,eraser:element<HTMLInputElement>('retouch-erase').checked,tool:element<HTMLInputElement>('retouch-erase').checked?'eraser':'brush',style:'round'}),()=>{updateComposition();savePaintingDraft();},()=>{});
function setRetouch(editing:boolean){
  editingRetouch=editing;retouchCanvas.hidden=!editing;element('paint-retouch-tools').hidden=!editing;
  element('paint-retouch').hidden=editing;
  paintSources.disabled=editing;if(editing)paintSources.checked=false;
  updateComposition();
}
element('paint-retouch').onclick=()=>setRetouch(true);
element('retouch-finish').onclick=()=>{setRetouch(false);savePaintingDraft();};
element('retouch-undo').onclick=()=>{retouch.undo();updateComposition();savePaintingDraft();};
element('retouch-redo').onclick=()=>{retouch.redo();updateComposition();savePaintingDraft();};
element('retouch-reset').onclick=()=>{if(!confirm('¿Eliminar los retoques de la obra conjunta? Los aportes A y B se conservan.'))return;retouch.restore([]);updateComposition();savePaintingDraft();};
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
  if (layersPanel.open && !layersPanel.contains(target)) {
    layersPanel.open = false;
    if (target.closest('#boards canvas')) { event.stopImmediatePropagation(); event.preventDefault(); }
  }
  if (advanced.open && !advanced.contains(target)) {
    advanced.open = false;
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
  canvas.tabIndex=0;
  canvas.addEventListener('pointerdown', () => {
    selectPainting(index);
    const p=paintings[index].exportLayers();
    const l=p.layers.find(layer=>layer.id===p.active)!;
    if (paintTool!=='pan' && paintTool!=='sample' && (l.locked||!l.visible)) paintStatus.textContent='La capa está bloqueada u oculta. Elige una capa editable.';
  });
  chooseButtons[index].onclick = () => selectPainting(index);
  return new Painting(canvas, () => ({
    color: color.value, width: brushWidth.valueAsNumber, eraser: paintTool === 'eraser',
    tool: paintTool, solid: solidShapes.checked,
    style: paintTool === 'eraser' ? 'round' : brushStyle.value as BrushStyle,
    opacity: opacity.valueAsNumber / 100, smoothing: smoothing.valueAsNumber / 100,
    tolerance: tolerance.valueAsNumber, secondary:secondary.value,gradient:gradient.value as "linear"|"radial",symmetry:symmetry.value as Symmetry,hardness:hardness.valueAsNumber/100,flow:flow.valueAsNumber/100,texture:texture.valueAsNumber/100,
  }), onPaintingChange, sampled => {
    color.value = sampled;
    rememberColor(); renderPalette(); savePaintingDraft();
    selectTool('brush');
    paintStatus.textContent = `Color seleccionado: ${sampled}.`;
  },()=>{paintStatus.textContent="Origen de clonación establecido. Pinta para copiar material de la capa activa.";});
});

const region = mountPaintSelection(paintings,()=>activePainting,()=>paintTool==='select',onPaintingChange,text=>{paintStatus.textContent=text;});
const symmetryGuides=paintings.map(p=>{const c=document.createElement('canvas');c.width=c.height=512;c.className='selection-overlay';c.setAttribute('aria-hidden','true');p.canvas.parentElement!.append(c);return c;});
function drawGuides(){
  symmetryGuides.forEach((c,i)=>{
    c.style.width=paintings[i].canvas.style.width||'100%';const ctx=c.getContext('2d')!;ctx.clearRect(0,0,512,512);
    if(i!==activePainting||!['brush','eraser'].includes(paintTool)||symmetry.value==='none')return;
    ctx.strokeStyle='#24594b88';ctx.lineWidth=1;ctx.setLineDash([5,6]);ctx.beginPath();
    if(symmetry.value!=='vertical'){ctx.moveTo(256,0);ctx.lineTo(256,512);}
    if(symmetry.value!=='horizontal'){ctx.moveTo(0,256);ctx.lineTo(512,256);}
    ctx.stroke();ctx.setLineDash([]);
  });
}
const curve=mountCurve(paintings,()=>activePainting,()=>paintTool==='pen',()=>({color:color.value,width:brushWidth.valueAsNumber,eraser:false,opacity:opacity.valueAsNumber/100}),onPaintingChange);
element('paint-clone-reset').onclick=()=>{paintings[activePainting].resetClone();paintStatus.textContent='Toca el nuevo origen de clonación.';};
function savePaintingDraft() {
  try {
    const draft = {
      version: 1,
      canvases: paintings.map(painting => painting.exportLayers().layers.length===1 && painting.exportStrokes().every(s=>s.tool!=='region') ? painting.exportStrokes() : []),
      layerProjects: paintings.map(painting => painting.exportLayers()),retouch:retouch.exportLayers(),
      mixed: !composition.hidden,
      smooth: smoothPaint.checked,
      fusionMode: paintFusionMode.value,
      provenance: paintSources.checked, balance:balance.valueAsNumber/100, blend:blend.value, reliefDepth:reliefDepth.valueAsNumber/100,reliefProfile:reliefProfile.value,reliefSmooth:reliefSmooth.checked,
      preferences: { style: brushStyle.value, opacity: opacity.valueAsNumber / 100, smoothing: smoothing.valueAsNumber / 100,
        tolerance: tolerance.valueAsNumber, width: brushWidth.valueAsNumber, color: color.value, recent: recentColors, secondary:secondary.value, favorites, hardness:hardness.valueAsNumber/100,flow:flow.valueAsNumber/100,texture:texture.valueAsNumber/100,symmetry:symmetry.value,gradient:gradient.value },
    };
    const complete=JSON.stringify({...draft,histories:paintings.map(p=>p.exportHistory()),retouchHistory:retouch.exportHistory()});
    try {localStorage.setItem(paintDraftKey,complete);}
    catch {
      localStorage.setItem(paintDraftKey,JSON.stringify(draft));
      paintStatus.textContent='Se guardó la obra; el historial excede el espacio de almacenamiento local.';
    }
  } catch {
    paintStatus.textContent = 'No se pudo guardar el borrador. Los lienzos siguen editables en esta sesión.';
  }
}

function selectPainting(index: number) {
  if(activePainting!==index) {region.clear();curve.clear();}
  activePainting = index;
  element('paint-zoom-reset').textContent = Math.round(zooms[index]*100)+'%';
  if (focusedPainting) boards.dataset.focus = String(index);
  chooseButtons.forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === index));
    paintingBoards[i].classList.toggle('selected', i === index);
  });
  renderLayers(); region.sync();drawGuides();
}

function selectTool(tool: PaintTool) {
  if(paintTool!==tool) {region.clear();curve.clear();}
  paintTool = tool;
  boards.dataset.tool = tool;
  cursor.hidden = true;
  const shape = paintTools.find(button => button.dataset.paintTool === tool && shapeMenu.contains(button));
  if (shape) {
    shapePicker.querySelector('svg')?.replaceWith(shape.querySelector('svg')!.cloneNode(true));
    shapePicker.title = `Figuras · ${shape.textContent?.trim()}`;
  }
  shapePicker.setAttribute('aria-pressed', String(Boolean(shape)));
  for (const button of paintTools) button.setAttribute('aria-pressed', String(button.dataset.paintTool === tool));
  const closedShape = tool === 'rectangle' || tool === 'ellipse' || tool === 'triangle';
  element('paint-color-field').hidden = tool === 'smudge'||tool==='blend'||tool==='clone'||tool === 'eraser' || tool === 'sample' || tool === 'pan' || tool === 'select';
  element('paint-width-field').hidden = tool === 'sample' || tool === 'fill' || tool === 'pan' || tool === 'select' || (closedShape && solidShapes.checked);
  element('paint-solid-field').hidden = !closedShape;
  element('paint-gradient-field').hidden=tool!=='gradient';
  element('paint-tool-hint').hidden = tool !== 'sample';
  element('paint-style-field').hidden = tool !== 'brush';
  element('paint-smoothing-field').hidden = tool !== 'brush' && tool !== 'eraser';
  element('paint-tolerance-field').hidden = tool !== 'fill';
  element('paint-palette-field').hidden = tool === 'eraser';
  advanced.hidden = tool === 'sample' || tool === 'pan' || tool === 'select';
  if (advanced.hidden) advanced.open = false;
  region.sync();curve.draw();drawGuides();element('paint-clone-options').hidden=tool!=='clone';
}
for (const button of paintTools) {
  button.title = button.textContent?.trim() ?? '';
  button.setAttribute('aria-label', button.title);
  button.onclick = () => {
    selectTool(button.dataset.paintTool as PaintTool);
    if (!shapeMenu.hidden) closeShapes(shapeMenu.contains(button));
  };
}
for (const field of [brushWidth,opacity,smoothing,tolerance]) {
  field.oninput = syncPaintValues;
  field.onchange = savePaintingDraft;
}
brushStyle.onchange = savePaintingDraft;
color.onchange = () => { rememberColor(); renderPalette(); savePaintingDraft(); };
const useColor=(next:string)=>{color.value=next;color.onchange?.(new Event('change'));};
const readTriplet=(input:HTMLInputElement)=>{const vals=input.value.split(',').map(x=>x.trim());if(vals.length!==3||vals.some(x=>!x))throw Error('Introduce tres números separados por comas.');return vals.map(Number);};
for(const [input,convert] of [[hexInput,()=>{if(!validHex(hexInput.value))throw Error('HEX inválido.');return hexInput.value;}],[rgbInput,()=>hexOf(readTriplet(rgbInput))],[hslInput,()=>hexFromHsl(readTriplet(hslInput))]] as const){
 input.onchange=()=>{try{useColor(convert());input.setCustomValidity('');}catch{input.setCustomValidity('Color inválido.');input.reportValidity();}};
}
element('paint-swap').onclick=()=>{const old=color.value;useColor(secondary.value);secondary.value=old;savePaintingDraft();};
element('paint-favorite').onclick=()=>{favorites=favorites.includes(color.value)?favorites.filter(c=>c!==color.value):[...favorites,color.value].slice(-24);renderPalette();savePaintingDraft();};
for(const field of [secondary,hardness,flow,texture,gradient])field.onchange=savePaintingDraft;
symmetry.onchange=()=>{drawGuides();savePaintingDraft();};
element('paint-zoom-in').onclick = () => updateZoom(activePainting,zooms[activePainting]+.25);
element('paint-zoom-out').onclick = () => updateZoom(activePainting,zooms[activePainting]-.25);
element('paint-zoom-reset').onclick = () => updateZoom(activePainting,1);
paintingBoards.forEach((board,index) => {
  const canvas = board.querySelector('canvas')!;
  let drag: { id: number; x: number; y: number; left: number; top: number } | undefined;
  canvas.addEventListener('pointerdown', event => {
    if (paintTool !== 'pan' || event.button !== 0) return;
    const node = viewport(index);
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY,left:node.scrollLeft,top:node.scrollTop};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const node = viewport(index);
    node.scrollLeft = drag.left + drag.x - event.clientX;
    node.scrollTop = drag.top + drag.y - event.clientY;
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,()=>{ drag=undefined; });
});
document.addEventListener('keydown', event => {
  if (paint.hidden) return;
  if (event.key === 'Escape') {
    if (!shapeMenu.hidden) closeShapes(true);
    else if (layersPanel.open) { layersPanel.open=false; layersPanel.querySelector('summary')?.focus(); }
    else if (advanced.open) { advanced.open = false; advanced.querySelector('summary')?.focus(); }
    else if (projectMenu.open) { closeProject(); projectMenu.querySelector('summary')?.focus(); }
    else if(paintTool==='select')region.clear();
    else if(paintTool==='pen')curve.clear();
    return;
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement || event.altKey) return;
  if(event.ctrlKey||event.metaKey) {
    const key=event.key.toLowerCase();
    if(key==='z'||key==='y') {region.clear(); if(key==='y'||event.shiftKey)paintings[activePainting].redo();else paintings[activePainting].undo();onPaintingChange();event.preventDefault();}
    else if(paintTool==='select'&&key==='c'&&region.hasSelection()){region.copy();event.preventDefault();}
    else if(paintTool==='select'&&key==='v'&&region.hasClipboard()){region.paste();event.preventDefault();}
    else if(paintTool==='select'&&key==='d'&&region.hasSelection()){region.apply(true);event.preventDefault();}
    return;
  }
  if(paintTool==='select'&&event.key==='Enter'&&region.hasSelection()&&event.target instanceof HTMLCanvasElement){region.apply();event.preventDefault();return;}
  const shortcuts: Record<string, PaintTool> = { b: 'brush', e: 'eraser', g: 'fill', i: 'sample', h: 'pan', v:'select' };
  const tool = shortcuts[event.key.toLowerCase()];
  if (tool) { selectTool(tool); closeShapes(); event.preventDefault(); }
});
for (const [key, tool] of Object.entries({ B: 'brush', E: 'eraser', G: 'fill', I: 'sample', H: 'pan', V:'select' })) {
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
    const style = paintTool === 'eraser' ? 'round' : brushStyle.value;
    const pressure = event.pointerType === 'pen' && event.pressure > 0 ? .2 + .8 * event.pressure : 1;
    const size = brushWidth.valueAsNumber * bounds.width / canvas.width * pressure * (style === 'pencil' ? .3 : 1);
    cursor.style.cssText = `width:${size}px;height:${style === 'marker' ? size*.35 : size}px;left:${event.clientX-frame.left}px;top:${event.clientY-frame.top}px`;
    cursor.dataset.style = style;
    cursor.hidden = false;
  });
  canvas.addEventListener('pointerleave', () => { cursor.hidden = true; });
}

solidShapes.onchange = () => selectTool(paintTool);

function showMode(sculpting: boolean) {
  region.clear();curve.clear(); closeShapes(); closeProject(); advanced.open=false; layersPanel.open=false; cursor.hidden = true;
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
  const mixed = mixPaint(sourceA, sourceB,balance.valueAsNumber/100,blend.value as "average"|"multiply"|"screen");
  element("paint-balance-value").textContent=balance.value+"%";
  const pixels = smoothPaint.checked ? softenPaintEdges(mixed, a.width, a.height) : mixed;
  finalPaint.width=a.width;finalPaint.height=a.height;
  const ctx=finalPaint.getContext('2d')!;ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels),a.width,a.height),0,0);
  ctx.drawImage(retouchCanvas,0,0);
  const result=ctx.getImageData(0,0,a.width,a.height);
  merged.getContext('2d')?.putImageData(editingRetouch?new ImageData(new Uint8ClampedArray(pixels),a.width,a.height):result,0,0);
  merged.hidden = paintSources.checked;
  paintMap.hidden = !paintSources.checked;
  element("paint-provenance-legend").hidden = !paintSources.checked;
  if (paintSources.checked) {
    paintMap.width = a.width; paintMap.height = a.height;
    const map=paintProvenance(sourceA,sourceB,result.data),marks=retouchCanvas.getContext('2d')!.getImageData(0,0,a.width,a.height).data;
    for(let i=0;i<map.length;i+=4)if(marks[i+3]){map.set([228,184,72],i);}
    paintMap.getContext("2d")?.putImageData(new ImageData(map,a.width,a.height),0,0);
  }
  if (!relief.hidden) reliefViewer?.update(finalPaint, false, reliefSmooth.checked,reliefDepth.valueAsNumber/100,reliefProfile.value as "dark"|"light"|"flat");
}

element('relief-export').onclick=()=>{
  try{const result=reliefViewer?.exportSTL();if(!result)throw Error('Abre el relieve antes de exportar.');const url=URL.createObjectURL(new Blob([result.bytes],{type:'model/stl'}));const a=document.createElement('a');a.href=url;a.download='shadowverse-relieve-80mm.stl';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);element('relief-status').textContent='STL validado geométricamente. Revisa espesores y soportes en el laminador.';}
  catch(e){element('relief-status').textContent=e instanceof Error?e.message:'No se pudo exportar el relieve.';}
};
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
    if (!relief.hidden) reliefViewer.update(finalPaint, true, reliefSmooth.checked,reliefDepth.valueAsNumber/100,reliefProfile.value as "dark"|"light"|"flat");
  } catch {
    element('relief-status').textContent = 'No se pudo abrir el relieve 3D. Comprueba que el navegador tenga WebGL.';
  } finally {
    openingRelief = false;
  }
};

function onPaintingChange() {
  region.clear();curve.clear();
  rememberColor(); renderPalette();
  renderLayers(); region.sync();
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
  region.clear();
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
  if (paintings.some(painting => painting.exportStrokes().length || painting.exportLayers().layers.some(layer=>!layer.visible||layer.locked))) {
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


element('paint-export').onclick=()=>{
  try {
    const size=Number(element<HTMLSelectElement>('paint-export-size').value),source=element<HTMLSelectElement>('paint-export-source').value;
    const out=document.createElement('canvas');out.width=out.height=size;const ctx=out.getContext('2d')!;
    if(source==='a'||source==='b')ctx.drawImage(paintings[source==='a'?0:1].renderForExport(size),0,0);
    else if(size===512)ctx.drawImage(finalPaint,0,0);
    else{
      const [a,b]=paintings.map(p=>p.renderForExport(size).getContext('2d')!.getImageData(0,0,size,size).data);
      const [aa,bb]=paintFusionMode.value==='creative'?[reframePaint(a,size,size),reframePaint(b,size,size)]:[a,b];
      const mixed=mixPaint(aa,bb,balance.valueAsNumber/100,blend.value as 'average'|'multiply'|'screen');
      ctx.putImageData(new ImageData(new Uint8ClampedArray(smoothPaint.checked?softenPaintEdges(mixed,size,size):mixed),size,size),0,0);
      ctx.drawImage(retouch.renderForExport(size),0,0);
    }
    if(element<HTMLSelectElement>('paint-export-background').value==='paper'){
      ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fffdf8';ctx.fillRect(0,0,size,size);
    }
    out.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='shadowverse-pintura-'+size+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');
  }catch(error){paintStatus.textContent=error instanceof Error?error.message:'No se pudo exportar la pintura.';}
};
balance.oninput=()=>{updateComposition();};balance.onchange=savePaintingDraft;
reliefProfile.onchange=reliefSmooth.onchange=blend.onchange=reliefDepth.onchange=paintSources.onchange = smoothPaint.onchange = paintFusionMode.onchange = () => {
  updateComposition();
  savePaintingDraft();
};
try {
  const raw = localStorage.getItem(paintDraftKey);
  if (raw) {
    const draft = decodePaintingDraft(raw);
    if (draft.preferences) {
      const p = draft.preferences;
      brushStyle.value=p.style; opacity.value=String(p.opacity*100); smoothing.value=String(p.smoothing*100);
      tolerance.value=String(p.tolerance); brushWidth.value=String(p.width); color.value=p.color; recentColors=p.recent;
      if(p.secondary)secondary.value=p.secondary;if(p.favorites)favorites=p.favorites;
      if(p.hardness!==undefined)hardness.value=String(p.hardness*100);if(p.flow!==undefined)flow.value=String(p.flow*100);if(p.texture!==undefined)texture.value=String(p.texture*100);
      if(p.symmetry)symmetry.value=p.symmetry;if(p.gradient)gradient.value=p.gradient;
    }
    if (draft.layerProjects) draft.layerProjects.forEach((state,index)=>paintings[index].restoreLayers(state));
    else draft.canvases.forEach((strokes, index) => paintings[index].restore(strokes));
    draft.histories?.forEach((history,index)=>paintings[index].restoreHistory(history));
    if(draft.retouch)retouch.restoreLayers(draft.retouch);if(draft.retouchHistory)retouch.restoreHistory(draft.retouchHistory);
    smoothPaint.checked = draft.smooth;
    paintSources.checked = draft.provenance === true;
    if (draft.fusionMode) paintFusionMode.value = draft.fusionMode;
    if(draft.balance!==undefined)balance.value=String(draft.balance*100);if(draft.blend)blend.value=draft.blend;if(draft.reliefDepth!==undefined)reliefDepth.value=String(draft.reliefDepth*100);if(draft.reliefProfile)reliefProfile.value=draft.reliefProfile;if(draft.reliefSmooth!==undefined)reliefSmooth.checked=draft.reliefSmooth;
    if (draft.mixed) {
      updateComposition();
      composition.hidden = false;
    }
  }
} catch {
  paintStatus.textContent = 'No se pudo recuperar el borrador de pintura.';
}

element('paint-layer-duplicate').onclick=()=>withLayer(p=>p.duplicateLayer());
element('paint-layer-merge').onclick=()=>withLayer(p=>p.mergeLayer());
element<HTMLSelectElement>('paint-layer-blend').onchange=()=>withLayer((p,id)=>p.changeLayer(id,{blend:element<HTMLSelectElement>('paint-layer-blend').value as 'source-over'|'multiply'|'screen'|'overlay'}));
const withLayer = (action: (painting: Painting, id: string)=>void) => {
  region.clear();curve.clear();
  const painting=paintings[activePainting];
  action(painting,painting.exportLayers().active);
  onPaintingChange();
};
element('paint-layer-add').onclick=()=>withLayer(p=>p.addLayer());
element('paint-layer-delete').onclick=()=>withLayer((p,id)=>p.removeLayer(id));
element('paint-layer-up').onclick=()=>withLayer((p,id)=>p.reorderLayer(id,1));
element('paint-layer-down').onclick=()=>withLayer((p,id)=>p.reorderLayer(id,-1));
layerName.onchange=()=>withLayer((p,id)=>p.changeLayer(id,{name:layerName.value.trim()||'Capa'}));
layerOpacity.oninput=()=>{element('paint-layer-opacity-value').textContent=layerOpacity.value+'%';};
layerOpacity.onchange=()=>withLayer((p,id)=>p.changeLayer(id,{opacity:layerOpacity.valueAsNumber/100}));
selectTool(paintTool); syncPaintValues(); renderPalette(); renderLayers();

