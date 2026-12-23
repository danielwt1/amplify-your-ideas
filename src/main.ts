import { mountRenderRecovery, rendererUnavailable } from './render-recovery.ts';
import {readDraftData,writeDraftData} from './rooms/private-draft-sync.ts';
import './gallery/gallery.css';
import './style.css';
import './game-shell.css';
import './paint-atelier.css';
import './online-sculpt.css';
import {cameraZoom,sceneScale} from './paint-camera.ts';
import {mountGameShell,type GameMode} from './game-shell.ts';
import type { Mask } from './geometry.ts';
import { mountCurve } from './paint-curve.ts';
import { mountPaintSelection } from './paint-selection.ts';
import { swatches,validHex,rgbOf,hexOf,hslOf,hexFromHsl,type Symmetry } from './paint-color.ts';
import { Painting, type BrushStyle, type PaintTool } from './painting.ts';
import { composePaint,type CompositionJob } from './paint-composition-job.ts';
import { reframePaint, mixPaint, softenPaintEdges } from './composition.ts';
import { paintProvenance } from './provenance.ts';
import { decodeOnlinePaintingDraft, decodePaintingDraft } from './painting-draft.ts';
import {validPaintResolution,type PaintResolution} from './paint-resolution.ts';
import {readLargePaintDraft,writeLargePaintDraft} from './paint-draft-storage.ts';
import { newLayer } from './paint-layers.ts';
import type { OnlineStudio } from './rooms/online-lobby.ts';
import { bindReveal } from './reveal.ts';
import type { createRelief } from './relief.ts';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Falta el elemento ${id}`);
  return value as T;
}

const paint = element('paint');
const paintWorkspace = element('paint-workspace');
const sculpt = element('sculpt');
const modeLabel = element('studio-mode-label');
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
  const painting=paintings[activePainting];
  element<HTMLButtonElement>('undo').disabled=!painting.canUndo;
  element<HTMLButtonElement>('redo').disabled=!painting.canRedo;
  element<HTMLButtonElement>('paint-clear-all').disabled=!painting.hasPaint;
  nativeSize.value=String(painting.nativeResolution);
  nativeSize.disabled=Boolean(onlinePaint)||[...paintings,retouch].some(p=>p.hasPaint||p.canUndo||p.canRedo||p.drawing);
  const project = painting.exportLayers();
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
  element('paint-layers-owner').textContent=onlinePaint ? 'Mis capas' : 'Capas '+(activePainting===0?'A':'B');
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
function syncCamera(){
  paint.style.setProperty('--desk-camera-scale',String(sceneScale(zooms[activePainting])));
  element('paint-zoom-reset').textContent=Math.round(zooms[activePainting]*100)+'%';
}
function updateZoom(index: number, value: number, anchor?: {x:number;y:number}) {
  if(paintings[index].drawing)return;
  const node=viewport(index),canvas=paintings[index].canvas;
  const bounds=node.getBoundingClientRect();
  const ax=anchor?.x??node.clientWidth/2,ay=anchor?.y??node.clientHeight/2;
  const x=(node.scrollLeft+ax)/Math.max(1,canvas.clientWidth),y=(node.scrollTop+ay)/Math.max(1,canvas.clientHeight);
  const next=cameraZoom(value);zooms[index]=next;
  paintingBoards[index].style.setProperty('--paper-distance',String(Math.min(1,next)));
  canvas.style.width=Math.max(1,next)*100+'%';
  // Preserve the logical paint point under the cursor while zooming within the paper.
  const moved=node.getBoundingClientRect();
  const nextAx=anchor?bounds.left+ax-moved.left:node.clientWidth/2;
  const nextAy=anchor?bounds.top+ay-moved.top:node.clientHeight/2;
  node.scrollLeft=x*canvas.clientWidth-nextAx;
  node.scrollTop=y*canvas.clientHeight-nextAy;
  region.draw();curve.draw();drawGuides();hidePaintCursor();syncCamera();
}
const paintStatus = element('paint-status');
const composition = element('composition');
const showPaintingPane = bindReveal(composition);
const merged = element<HTMLCanvasElement>('mixed-painting');
const finalPaint=document.createElement('canvas');
const retouchCanvas=element<HTMLCanvasElement>('retouch-canvas');
let editingRetouch=false;
const retouch=new Painting(retouchCanvas,()=>({color:element<HTMLInputElement>('retouch-color').value,width:element<HTMLInputElement>('retouch-width').valueAsNumber,eraser:element<HTMLInputElement>('retouch-erase').checked,tool:element<HTMLInputElement>('retouch-erase').checked?'eraser':'brush',style:'round'}),()=>{schedulePaintingWork();},()=>{});
function setRetouch(editing:boolean){
  editingRetouch=editing;retouchCanvas.hidden=!editing;element('paint-retouch-tools').hidden=!editing;
  element('paint-retouch').hidden=editing;
  paintSources.disabled=editing;if(editing)paintSources.checked=false;
  updateComposition();
}
element('paint-retouch').onclick=()=>setRetouch(true);
element('retouch-finish').onclick=()=>{setRetouch(false);savePaintingDraft();};
element('retouch-undo').onclick=()=>stepPaintHistory(false,true);
element('retouch-redo').onclick=()=>stepPaintHistory(true,true);
element('retouch-reset').onclick=()=>{if(!confirm('¿Eliminar los retoques de la obra conjunta? Los aportes A y B se conservan.'))return;if(retouch.clearAll())schedulePaintingWork();};
const paintSources = element<HTMLInputElement>('paint-provenance');
const paintMap = element<HTMLCanvasElement>('paint-provenance-canvas');
const relief = element('relief');
const smoothPaint = element<HTMLInputElement>('smooth-paint');
const paintFusionMode = element<HTMLSelectElement>('paint-fusion-mode');
const paintDraftKey = 'shadowverse-painting-draft-v1';
const largeDraftMarker='@indexeddb:local';
let persistentLargeDraft=false;
let saveSequence=0,largeWrites=Promise.resolve();
const nativeSize=element<HTMLSelectElement>('paint-native-size');
let onlinePaint: {
  editor: OnlineStudio;
  local: { layers: ReturnType<Painting['exportLayers']>; history: ReturnType<Painting['exportHistory']>;
    active: number; zoom: number; focused: boolean;resolution:PaintResolution };
} | undefined;
const reliefToggle = element<HTMLButtonElement>('show-relief');
let reliefViewer: ReturnType<typeof createRelief> | undefined;
let activePainting = 0;
let paintTool: PaintTool = 'brush';
const boards = element('boards');
const shapePicker = element<HTMLButtonElement>('shape-picker');
const shapeMenu = element('shape-menu');
const comparePaint = element<HTMLButtonElement>('compare-paint');
let focusedPainting = true;
let temporaryPan=false;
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
document.querySelectorAll<HTMLButtonElement>('button[data-focus]').forEach(button => {
  button.onclick = () => {
    focusedPainting = true;
    selectPainting(Number(button.dataset.focus));
    comparePaint.setAttribute('aria-pressed','false');
    comparePaint.focus({ preventScroll: true });
  };
});
comparePaint.onclick = () => {
  focusedPainting = !focusedPainting;
  if(focusedPainting) boards.dataset.focus=String(activePainting); else boards.removeAttribute('data-focus');
  comparePaint.setAttribute('aria-pressed',String(!focusedPainting)); hidePaintCursor();
  chooseButtons[activePainting].focus();
};

const chooseButtons = ['select-a', 'select-b'].map(id => element<HTMLButtonElement>(id));
const paintingBoards = [...document.querySelectorAll<HTMLElement>('#boards .board')];
const brushSettings=()=>({
    color: color.value, width: brushWidth.valueAsNumber, eraser: paintTool === 'eraser',
    tool: (temporaryPan?'pan':paintTool) as PaintTool, solid: solidShapes.checked,
    style: (paintTool === 'eraser' ? 'round' : brushStyle.value) as BrushStyle,
    opacity: opacity.valueAsNumber / 100, smoothing: smoothing.valueAsNumber / 100,
    tolerance: tolerance.valueAsNumber, secondary:secondary.value,gradient:gradient.value as "linear"|"radial",symmetry:symmetry.value as Symmetry,hardness:hardness.valueAsNumber/100,flow:flow.valueAsNumber/100,texture:texture.valueAsNumber/100,
});
const paintings = ['canvas-a', 'canvas-b'].map((id, index) => {
  const canvas = element<HTMLCanvasElement>(id);
  canvas.tabIndex=0;
  canvas.addEventListener('pointerdown', () => {
    if(index!==activePainting) selectPainting(index);
    const p=paintings[index].exportLayers();
    const l=p.layers.find(layer=>layer.id===p.active)!;
    if (paintTool!=='pan' && paintTool!=='sample' && (l.locked||!l.visible)) paintStatus.textContent='La capa está bloqueada u oculta. Elige una capa editable.';
  });
  chooseButtons[index].onclick = () => selectPainting(index);
  return new Painting(canvas, brushSettings, onPaintingChange, sampled => {
    color.value = sampled;
    rememberColor(); renderPalette(); savePaintingDraft();
    selectTool('brush');
    paintStatus.textContent = `Color seleccionado: ${sampled}.`;
  },()=>{paintStatus.textContent="Origen de clonación establecido. Pinta para copiar material de la capa activa.";});
});

const region = mountPaintSelection(paintings,()=>activePainting,()=>paintTool==='select'&&!temporaryPan,onPaintingChange,text=>{paintStatus.textContent=text;});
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
const curve=mountCurve(paintings,()=>activePainting,()=>paintTool==='pen'&&!temporaryPan,()=>({color:color.value,width:brushWidth.valueAsNumber,eraser:false,opacity:opacity.valueAsNumber/100}),onPaintingChange);
element('paint-clone-reset').onclick=()=>{paintings[activePainting].resetClone();paintStatus.textContent='Toca el nuevo origen de clonación.';};
let draftTimer: ReturnType<typeof setTimeout>|undefined;
function savePaintingDraft() {
  clearTimeout(draftTimer);draftTimer=undefined;
  if (onlinePaint) {
    const layers = paintings[0].exportLayers();
    if(!writeDraftData(onlinePaint.editor.key,JSON.stringify({layers,history:paintings[0].exportHistory()}))&&
      !writeDraftData(onlinePaint.editor.key,JSON.stringify({layers}))){
      paintStatus.textContent='El borrador sigue en memoria. Mantén abierta la pestaña hasta sincronizarlo.';
    }
    return;
  }
  try {
    const draft = {
      version: paintings[0].nativeResolution===1024?2:1,
      ...(paintings[0].nativeResolution===1024?{resolution:1024}:{}),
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
    if(!persistentLargeDraft){
      try {localStorage.setItem(paintDraftKey,complete);return;}
      catch { /* use the larger transactional store rather than discarding history */ }
    }
    persistentLargeDraft=true;
    const seq=++saveSequence;
    largeWrites=largeWrites.catch(()=>{}).then(async()=>{
      if(seq!==saveSequence)return;
      await writeLargePaintDraft(complete);
      localStorage.setItem(paintDraftKey,largeDraftMarker);
    }).catch(()=>{
      if(seq!==saveSequence)return;
      try {localStorage.setItem(paintDraftKey,complete);persistentLargeDraft=false;}
      catch {paintStatus.textContent='No se pudo guardar el borrador. Mantén abierta esta pestaña.';}
    });
  } catch {
    paintStatus.textContent = 'No se pudo guardar el borrador. Los lienzos siguen editables en esta sesión.';
  }
}

function selectPainting(index: number) {
  if((index!==0&&index!==1)||(onlinePaint&&index!==0))return;
  if(index!==activePainting)hidePaintCursor();
  if(activePainting!==index) {region.clear();curve.clear();}
  activePainting = index;
  syncCamera();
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
  hidePaintCursor();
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
  const node=viewport(index);
  node.addEventListener('wheel',event=>{
    if(paintings[index].drawing || (focusedPainting && index!==activePainting))return;
    event.preventDefault(); if(activePainting!==index)selectPainting(index);
    const r=node.getBoundingClientRect();
    updateZoom(index,zooms[index]*Math.exp(-event.deltaY*.002),{x:event.clientX-r.left,y:event.clientY-r.top});
  },{passive:false});
  let drag: { id: number; x: number; y: number; left: number; top: number } | undefined;
  canvas.addEventListener('pointerdown', event => {
    if ((!temporaryPan && paintTool !== 'pan') || event.button !== 0) return;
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
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,e=>{if(drag?.id===(e as PointerEvent).pointerId)drag=undefined;});
});
boards.addEventListener('wheel',event=>{
  if((event.target as HTMLElement).closest('.paint-viewport')||paint.hidden||!focusedPainting||paintings[activePainting].drawing)return;
  event.preventDefault();updateZoom(activePainting,zooms[activePainting]*Math.exp(-event.deltaY*.002));
},{passive:false});
document.addEventListener('keydown', event => {
  if (paint.hidden || paintWorkspace.inert) return;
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
  if(event.key.toLowerCase()==='f'&&!event.ctrlKey&&!event.metaKey){toggleClean();event.preventDefault();return;}
  if(event.code==='Space' && !(event.target instanceof HTMLButtonElement) && !(event.target instanceof HTMLElement&&event.target.tagName==='SUMMARY')){
    if(!paintings.some(p=>p.drawing)){temporaryPan=true;boards.dataset.tool='pan';hidePaintCursor();}event.preventDefault();return;
  }
  if(event.ctrlKey||event.metaKey) {
    const key=event.key.toLowerCase();
    if(key==='z'||key==='y') {if(!event.repeat)stepPaintHistory(key==='y'||event.shiftKey,!onlinePaint&&editingRetouch);event.preventDefault();}
    else if(paintTool==='select'&&key==='c'&&region.hasSelection()){region.copy();event.preventDefault();}
    else if(paintTool==='select'&&key==='v'&&region.hasClipboard()){region.paste();event.preventDefault();}
    else if(paintTool==='select'&&key==='d'&&region.hasSelection()){region.duplicate();event.preventDefault();}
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
function stopTemporaryPan(){temporaryPan=false;boards.dataset.tool=paintTool;}
window.addEventListener('keyup',event=>{if(event.code==='Space')stopTemporaryPan();});
window.addEventListener('blur',()=>{stopTemporaryPan();hidePaintCursor();});
const cleanButton=element('paint-clean');
function toggleClean(){const clean=paint.classList.toggle('clean-view');cleanButton.setAttribute('aria-pressed',String(clean));cleanButton.textContent=clean?'Mostrar herramientas':'Vista limpia';}
cleanButton.onclick=toggleClean;
const quickPaint=document.createElement('div');quickPaint.className='paint-quick';quickPaint.hidden=true;quickPaint.setAttribute('role','group');quickPaint.setAttribute('aria-label','Paleta rápida');document.body.append(quickPaint);
function closeQuick(){quickPaint.hidden=true;}
function showQuick(x:number,y:number){hidePaintCursor();quickPaint.replaceChildren();const choices=document.createElement('div');choices.className='quick-swatches';
 for(const value of [...new Set([color.value,...recentColors,...swatches])].slice(0,15)){const b=document.createElement('button');b.type='button';b.title=value;b.setAttribute('aria-label','Color '+value);b.style.setProperty('--swatch',value);b.onclick=()=>{useColor(value);selectTool('brush');closeQuick();};choices.append(b);}
 const label=document.createElement('label');label.textContent='Grosor ';const range=document.createElement('input');range.type='range';range.min=brushWidth.min;range.max=brushWidth.max;range.value=brushWidth.value;range.oninput=()=>{brushWidth.value=range.value;syncPaintValues();};range.onchange=savePaintingDraft;label.append(range);
 const done=document.createElement('button');done.textContent='Cerrar';done.onclick=closeQuick;quickPaint.append(choices,label,done);quickPaint.hidden=false;quickPaint.style.left=Math.max(4,Math.min(x,innerWidth-230))+'px';quickPaint.style.top=Math.max(4,Math.min(y,innerHeight-220))+'px';choices.querySelector('button')?.focus();}
document.addEventListener('pointerdown',e=>{if(!quickPaint.hidden&&!quickPaint.contains(e.target as Node)){closeQuick();if((e.target as HTMLElement).closest('#boards canvas')){e.stopImmediatePropagation();e.preventDefault();}}},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeQuick();});
const cursorMode=element<HTMLSelectElement>('paint-cursor-style');
const paper=element<HTMLSelectElement>('paint-paper');
paper.onchange=()=>{boards.dataset.paper=paper.value;try{localStorage.setItem('shadowverse-paper',paper.value);}catch{}};
cursorMode.onchange=()=>{hidePaintCursor();try{localStorage.setItem('shadowverse-cursor',cursorMode.value);}catch{}};
try{paper.value=localStorage.getItem('shadowverse-paper')??'plain';cursorMode.value=localStorage.getItem('shadowverse-cursor')??'art';}catch{}
boards.dataset.paper=paper.value;
const cursor=document.createElement('div');cursor.className='paint-instrument';cursor.hidden=true;cursor.setAttribute('aria-hidden','true');
cursor.innerHTML='<i class="instrument-grip"></i><i class="instrument-metal"></i><i class="instrument-tip"></i>';
document.body.append(cursor);
const footprints=paintings.map(p=>{const c=document.createElement('canvas');c.width=c.height=512;c.className='paint-footprint';c.setAttribute('aria-hidden','true');p.canvas.parentElement!.append(c);return c;});
function hidePaintCursor(){cursor.hidden=true;footprints.forEach(c=>c.getContext('2d')!.clearRect(0,0,512,512));boards.classList.remove('has-instrument');}
paintingBoards.forEach((board,index)=>{
  const p=paintings[index],canvas=p.canvas;
  canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(!p.drawing)showQuick(e.clientX,e.clientY);});
  const touches=new Map<number,{x:number;y:number}>();let pinching=false;let distance=0;
  const gap=()=>{const [a,b]=[...touches.values()];return a&&b?Math.hypot(b.x-a.x,b.y-a.y):0;};
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch')return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(touches.size>=2){p.cancelStroke();region.clear();curve.clear();pinching=true;distance=gap();canvas.setPointerCapture(e.pointerId);e.stopImmediatePropagation();e.preventDefault();}
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerType!=='touch'||!touches.has(e.pointerId))return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinching){const next=gap();const [a,b]=[...touches.values()];if(a&&b&&distance>0&&next>0){const r=viewport(index).getBoundingClientRect();updateZoom(index,zooms[index]*next/distance,{x:(a.x+b.x)/2-r.left,y:(a.y+b.y)/2-r.top});distance=next;}e.stopImmediatePropagation();e.preventDefault();}
  },true);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{const ev=e as PointerEvent;if(ev.pointerType!=='touch')return;touches.delete(ev.pointerId);if(pinching){e.stopImmediatePropagation();if(!touches.size)pinching=false;}},true);
  const overlay=footprints[index],ctx=overlay.getContext('2d')!;
  const update=(event:PointerEvent)=>{
    const settings=brushSettings(),tool=settings.tool;
    if(event.pointerType==='touch'||!['brush','eraser','smudge','blend','clone'].includes(tool)||viewport(index).classList.contains('layer-readonly')){hidePaintCursor();return;}
    const b=canvas.getBoundingClientRect(),v=viewport(index).getBoundingClientRect();
    if(event.clientX<Math.max(b.left,v.left)||event.clientX>Math.min(b.right,v.right)||event.clientY<Math.max(b.top,v.top)||event.clientY>Math.min(b.bottom,v.bottom)){hidePaintCursor();return;}
    const x=(event.clientX-b.left)*512/b.width,y=(event.clientY-b.top)*512/b.height;
    const style=tool==='brush'?settings.style:tool;
    const pressure=event.pointerType==='pen'&&event.pressure>0?.2+.8*event.pressure:1;
    const r=settings.width/2*(tool==='brush'||tool==='eraser'?pressure:1)*(style==='pencil'?.3:1);
    overlay.style.width=canvas.style.width||'100%';ctx.clearRect(0,0,512,512);
    if(tool==='brush'&&!p.drawing){p.previewBrush(ctx,event,settings);}
    ctx.save();ctx.translate(x,y);ctx.lineWidth=1/(b.width/512);ctx.strokeStyle='#fff';ctx.shadowColor='#222';ctx.shadowBlur=2;
    ctx.beginPath();
    if(style==='marker'){ctx.rotate(-Math.PI/5);ctx.rect(-r,-r*.35,2*r,.7*r);}
    else ctx.ellipse(0,0,r,style==='ink'?r*.24:r,style==='ink'?-.6:0,0,Math.PI*2);
    ctx.stroke();ctx.restore();
    if(tool==='clone'&&p.cloneSource){const a=p.cloneSource;ctx.strokeStyle='#164d43';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(a.x-6,a.y);ctx.lineTo(a.x+6,a.y);ctx.moveTo(a.x,a.y-6);ctx.lineTo(a.x,a.y+6);ctx.stroke();}
    cursor.hidden=cursorMode.value==='precision';cursor.dataset.kind=style;cursor.dataset.down=String(p.drawing);
    cursor.style.setProperty('--pigment',settings.color);cursor.style.left=event.clientX+'px';cursor.style.top=event.clientY+'px';
    boards.classList.add('has-instrument');
  };
  for(const event of ['pointerenter','pointermove','pointerdown','pointerup'])canvas.addEventListener(event,update as EventListener);
  canvas.addEventListener('pointerleave',hidePaintCursor);canvas.addEventListener('pointercancel',hidePaintCursor);
});
window.addEventListener('scroll',hidePaintCursor,true);
solidShapes.onchange = () => selectTool(paintTool);

function showMode(sculpting: boolean) {
  region.clear();curve.clear(); closeQuick();stopTemporaryPan();closeShapes(); closeProject(); advanced.open=false; layersPanel.open=false; hidePaintCursor();
  element('paint-project-bar').hidden = sculpting;
  document.querySelector<HTMLElement>('.sculpt-project-bar')!.hidden = !sculpting;
  paint.hidden = sculpting;
  sculpt.hidden = !sculpting;
  modeLabel.textContent=sculpting?'Escultura local':'Pintura local';
  document.body.dataset.studioMode=sculpting?'sculpt':'paint';
}
type SculptureWorkshop = ReturnType<typeof import('./workshop.ts').startWorkshop>;
let workshop: Promise<SculptureWorkshop> | undefined;
let sculptureWorkshop: SculptureWorkshop;
let sculptureRoom: OnlineStudio | undefined;
const sculptRecovery = mountRenderRecovery(sculpt, () => openSculpture(sculptureRoom), rendererUnavailable);
const sculptProject = document.querySelector<HTMLElement>('.sculpt-project-bar')!;
const sculptActions = element('online-sculpt-actions');

function openSculpture(editor?: OnlineStudio) {
  sculptureRoom = editor;
  element('online-sculpt-actions').hidden = !editor;
  showMode(true);
  if (editor) {
    document.body.dataset.sculptScope = 'online';
    modeLabel.textContent = `Escultura online · ${editor.slot}`;
  } else delete document.body.dataset.sculptScope;
  if (sculptureWorkshop) {
    sculptureWorkshop.setOnlineRoom(editor?.key);
    return;
  }
  if (workshop) return;
  sculptRecovery.setFailed(false);
  sculptProject.inert = sculptActions.inert = true;
  sculpt.inert = true;
  sculpt.setAttribute('aria-busy','true');
  workshop = import('./workshop.ts').then(module => {
    sculptureWorkshop = module.startWorkshop();
    if (!sculptureWorkshop) throw Error('Workshop unavailable');
    sculptureWorkshop.setOnlineRoom(sculptureRoom?.key);
    sculptProject.inert = sculptActions.inert = false;
    return sculptureWorkshop;
  }).catch(() => {
    sculptRecovery.setFailed(true);
    workshop = undefined;
    return undefined;
  }).finally(() => { sculpt.inert = false; sculpt.removeAttribute('aria-busy'); });
}

function openStudio(mode:GameMode) {
  if (mode === 'paint') { showMode(false); return; }
  if (!paint.hidden && draftTimer !== undefined) savePaintingDraft();
  openSculpture();
}

function compositionJob(a:ImageData,b:ImageData):CompositionJob {
  return {a:a.data,b:b.data,width:a.width,height:a.height,creative:paintFusionMode.value==='creative',balance:balance.valueAsNumber/100,blend:blend.value as CompositionJob['blend'],smooth:smoothPaint.checked};
}
function updateComposition(prepared?:ReturnType<typeof composePaint>) {
  clearTimeout(compositionTimer);compositionTimer=undefined;compositionPending=false;compositionVersion++;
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
  const {sourceA,sourceB,pixels}=prepared??composePaint(compositionJob(a,b));
  element("paint-balance-value").textContent=balance.value+"%";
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
  try{if(compositionPending)updateComposition();const result=reliefViewer?.exportSTL();if(!result)throw Error('Abre el relieve antes de exportar.');const url=URL.createObjectURL(new Blob([result.bytes],{type:'model/stl'}));const a=document.createElement('a');a.href=url;a.download='shadowverse-relieve-80mm.stl';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);element('relief-status').textContent='STL validado geométricamente. Revisa espesores y soportes en el laminador.';}
  catch(e){element('relief-status').textContent=e instanceof Error?e.message:'No se pudo exportar el relieve.';}
};
element('relief-zoom-in').onclick = () => reliefViewer?.zoom(.8);
element('relief-zoom-out').onclick = () => reliefViewer?.zoom(1.25);
element('relief-frame').onclick = () => reliefViewer?.frame();
element('relief-front').onclick = () => reliefViewer?.frame('front');
element('relief-side').onclick = () => reliefViewer?.frame('side');

let openingRelief = false;
const reliefRecovery = mountRenderRecovery(relief, () => void openRelief(), rendererUnavailable);
reliefToggle.onclick = () => {
  relief.hidden = !relief.hidden;
  reliefToggle.setAttribute('aria-pressed', String(!relief.hidden));
  if (!relief.hidden) void openRelief();
};
async function openRelief() {
  if (relief.hidden || openingRelief) return;
  reliefRecovery.setFailed(false);
  openingRelief = true;
  relief.inert = true;
  try {
    reliefViewer ??= (await import('./relief.ts')).createRelief(element('relief-viewer'));
    if(compositionPending)updateComposition();
    if (!relief.hidden) reliefViewer.update(finalPaint, true, reliefSmooth.checked,reliefDepth.valueAsNumber/100,reliefProfile.value as "dark"|"light"|"flat");
  } catch {
    reliefRecovery.setFailed(true);
  } finally {
    openingRelief = false;
    relief.inert = false;
  }
}

let compositionTimer:ReturnType<typeof setTimeout>|undefined;
let compositionVersion=0,compositionPending=false;
let paintWorker:Worker|undefined;
function requestComposition(){
  const [a,b]=paintings.map(p=>p.canvas.getContext('2d')!.getImageData(0,0,p.canvas.width,p.canvas.height));
  try{
    if(!paintWorker){
      paintWorker=new Worker(new URL('./paint-composition-worker.ts',import.meta.url),{type:'module'});
      paintWorker.onmessage=e=>{
        if(e.data.id!==compositionVersion||!compositionPending)return;
        if(paintings.some(p=>p.drawing)||retouch.drawing){compositionTimer=setTimeout(refreshAfterDrawing,180);return;}
        updateComposition(e.data.error?undefined:e.data.result);
      };
      paintWorker.onerror=()=>{paintWorker?.terminate();paintWorker=undefined;if(compositionPending)updateComposition();};
    }
    paintWorker.postMessage({id:compositionVersion,job:compositionJob(a,b)});
  }catch{updateComposition();}
}
function schedulePaintingWork(){
  clearTimeout(draftTimer);draftTimer=setTimeout(savePaintingDraft,250);
  clearTimeout(compositionTimer);
  if(!onlinePaint&&!composition.hidden){compositionPending=true;compositionVersion++;compositionTimer=setTimeout(refreshAfterDrawing,180);}
}
function refreshAfterDrawing(){
  if(paintings.some(p=>p.drawing)||retouch.drawing){compositionTimer=setTimeout(refreshAfterDrawing,180);return;}
  if(!composition.hidden)requestComposition();
}
window.addEventListener('pagehide',()=>{if(draftTimer!==undefined)savePaintingDraft();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&draftTimer!==undefined)savePaintingDraft();});
function onPaintingChange() {
  region.clear();curve.clear();
  rememberColor(); renderPalette();
  renderLayers(); region.sync();
  paintStatus.textContent = '';
  schedulePaintingWork();
}

function missingPainting(masks: Mask[]): string | undefined {
  const missing = masks.map((mask, i) => mask.cells.includes(1) ? '' : ['A', 'B'][i]).filter(Boolean);
  if (missing.length === 1) return `Pinta algo en el lienzo ${missing[0]}.`;
  if (missing.length) return 'Pinta algo en los lienzos A y B.';
}

function stepPaintHistory(redo:boolean,retouching=false){
  const target=retouching?retouch:paintings[activePainting];
  if(!(redo?target.redo():target.undo()))return;
  if(retouching)schedulePaintingWork();
  else onPaintingChange();
}
element('undo').onclick=()=>stepPaintHistory(false);
element('redo').onclick=()=>stepPaintHistory(true);
element('paint-clear-all').onclick=()=>{
  const painting=paintings[activePainting],author=onlinePaint ? '' : activePainting===0?' A':' B';
  if(painting.drawing||!painting.hasPaint)return;
  if(!confirm('¿Borrar todas las capas del lienzo'+author+', incluidas las ocultas y bloqueadas? Puedes deshacerlo.'))return;
  if(painting.clearAll())onPaintingChange();
};
element('join').onclick = () => {
  if (onlinePaint) return;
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
  if (onlinePaint) return;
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
    if(compositionPending)updateComposition();
    const size=Number(element<HTMLSelectElement>('paint-export-size').value),source=element<HTMLSelectElement>('paint-export-source').value;
    const out=document.createElement('canvas');out.width=out.height=size;const ctx=out.getContext('2d')!;
    if(source==='a'||source==='b')ctx.drawImage(paintings[source==='a'?0:1].renderForExport(size),0,0);
    else if(size===finalPaint.width)ctx.drawImage(finalPaint,0,0);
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
  const stored=localStorage.getItem(paintDraftKey);
  persistentLargeDraft=stored===largeDraftMarker;
  const raw = persistentLargeDraft?await readLargePaintDraft():stored;
  if(persistentLargeDraft&&!raw)throw Error('Borrador de alta resolución no encontrado.');
  if (raw) {
    const draft = decodePaintingDraft(raw);
    if(draft.resolution)for(const p of [...paintings,retouch])p.restoreResolution(draft.resolution);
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

element('paint-new-local').onclick=()=>{
  if(onlinePaint||[...paintings,retouch].some(p=>p.drawing))return;
  if([...paintings,retouch].some(p=>p.hasPaint||p.canUndo||p.canRedo)&&!confirm('¿Empezar una obra nueva? Se sustituirán ambos lienzos locales, los retoques y su historial.'))return;
  region.clear();curve.clear();
  for(const p of [...paintings,retouch]){const layer=newLayer('Capa 1');p.restoreLayers({active:layer.id,layers:[layer]});}
  clearTimeout(compositionTimer);compositionPending=false;compositionVersion++;
  composition.hidden=true;relief.hidden=true;setRetouch(false);
  closeProject();onPaintingChange();savePaintingDraft();paintStatus.textContent='Obra nueva. Puedes elegir la resolución antes de dibujar.';
};
nativeSize.onchange=()=>{
  const size=Number(nativeSize.value);
  if(!validPaintResolution(size)||onlinePaint||[...paintings,retouch].some(p=>p.hasPaint||p.canUndo||p.canRedo||p.drawing)){renderLayers();return;}
  region.clear();curve.clear();
  for(const p of [...paintings,retouch])p.restoreResolution(size);
  closeProject();onPaintingChange();
  paintStatus.textContent='Resolución de edición: '+size+' × '+size+' px.';
  savePaintingDraft();
};
element('paint-layer-duplicate').onclick=()=>withLayer(p=>p.duplicateLayer());
element('paint-layer-merge').onclick=()=>{
  const plan=paintings[activePainting].mergePlan;
  if(!plan)return;
  if(plan.dependent&&!confirm('Estas capas dependen del fondo. Se combinarán las '+(plan.end-plan.start+1)+' capas desde el fondo hasta la activa. Puedes deshacerlo. ¿Continuar?'))return;
  try{withLayer(p=>p.mergeLayer());}
  catch(error){paintStatus.textContent=error instanceof Error?error.message:'No se pudieron combinar las capas.';}
};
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


function setPaintOwner(slot?: string) {
  element('paint-owner-slot').textContent = slot ?? 'A';
  element('paint-owner-label').textContent = slot ? 'Mi lienzo' : 'Lienzo A';
  paintings[0].canvas.setAttribute('aria-label', slot ? 'Mi lienzo de pintura' : 'Lienzo editable de pintura A');
  element('online-paint-actions').hidden = !slot;
  if (slot) document.body.dataset.paintScope = 'online';
  else delete document.body.dataset.paintScope;
}

function openOnlinePaint(editor: OnlineStudio) {
  if (draftTimer !== undefined) savePaintingDraft();
  const painting = paintings[0];
  painting.cancelStroke();
  onlinePaint = { editor, local: { layers: painting.exportLayers(), history: painting.exportHistory(),
    active: activePainting, zoom: zooms[0], focused: focusedPainting,resolution:painting.nativeResolution } };
  clearTimeout(compositionTimer);
  compositionPending = false;
  compositionVersion++;
  const layer = newLayer('Capa 1');
  painting.restoreLayers({ active: layer.id, layers: [layer] },512);
  showMode(false);
  setPaintOwner(editor.slot);
  modeLabel.textContent = 'Pintura online';
  focusedPainting = true;
  comparePaint.setAttribute('aria-pressed','false');
  paintStatus.textContent = '';
  try {
    const raw = readDraftData(editor.key);
    if (raw) {
      const draft = decodeOnlinePaintingDraft(raw);
      if (draft.layers) painting.restoreLayers(draft.layers);
      else if (draft.strokes) painting.restore(draft.strokes);
      if (draft.history) painting.restoreHistory(draft.history);
    }
  } catch { paintStatus.textContent = 'No se pudo recuperar el borrador de esta partida.'; }
  selectPainting(0);
  updateZoom(0, 1);
}

function leaveStudio() {
  sculptureRoom = undefined;
  element('online-sculpt-actions').hidden = true;
  delete document.body.dataset.sculptScope;
  stopTemporaryPan();closeQuick();closeShapes();closeProject();hidePaintCursor();
  if (!paint.hidden && draftTimer !== undefined) savePaintingDraft();
  if (!onlinePaint) return;
  const { local } = onlinePaint;
  onlinePaint = undefined;
  const painting = paintings[0];
  painting.cancelStroke();
  painting.restoreLayers(local.layers,local.resolution);
  painting.restoreHistory(local.history);
  paintWorkspace.inert = false;
  setPaintOwner();
  focusedPainting = local.focused;
  comparePaint.setAttribute('aria-pressed',String(!focusedPainting));
  if (!focusedPainting) boards.removeAttribute('data-focus');
  selectPainting(local.active);
  updateZoom(0, local.zoom);
  if (!composition.hidden) updateComposition();
}

function capturePaint() {
  if (!onlinePaint || paintings[0].drawing) return;
  savePaintingDraft();
  return paintings[0].canvas.toDataURL('image/png').split(',')[1];
}

function captureSculpture() {
  if (!sculptureRoom || !sculptureWorkshop || sculpt.inert) return;
  return sculptureWorkshop.captureOnlineProject(sculptureRoom.key);
}

function restoreOnlineDraft(editor:OnlineStudio,payload:string,expected:string|null):boolean {
  if(editor.mode==='sculpt'){
    return Boolean(sculptureRoom?.key===editor.key&&sculptureWorkshop&&
      sculptureWorkshop.restoreOnlineDraft(editor.key,payload,expected));
  }
  if(onlinePaint?.editor.key!==editor.key||paintings[0].drawing||draftTimer!==undefined||readDraftData(editor.key)!==expected)return false;
  const draft=decodeOnlinePaintingDraft(payload);
  writeDraftData(editor.key,payload);
  const painting=paintings[0];
  region.clear(); curve.clear(); painting.cancelStroke();
  if(draft.layers)painting.restoreLayers(draft.layers);
  else if(draft.strokes)painting.restore(draft.strokes);
  if(draft.history)painting.restoreHistory(draft.history);
  selectPainting(0);
  return true;
}

function openOnlineStudio(editor: OnlineStudio) {
  if (editor.mode === 'sculpt') openSculpture(editor);
  else openOnlinePaint(editor);
}

// Mount after the existing draft restoration and control bindings.
mountGameShell({ openStudio, leaveStudio, openOnlineStudio, capturePaint, captureSculpture, restoreOnlineDraft });
