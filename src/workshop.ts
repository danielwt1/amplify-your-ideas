import {regionValue} from './region-interaction.ts';
import {mountSculptBaseShortcuts} from './sculpt-base-shortcuts.ts';
import {SculptObjectState, alignObjectCenters, proportionalScalePlan, type ObjectFlag} from './sculpt-object-state.ts';
import {mountObjectPanel} from './sculpt-object-panel.ts';
import {mountMobileSculptDock} from './mobile-sculpt-dock.ts';
import {makeTemplate,templates,type Template} from './sculpture-templates.ts';
import {readDraftData,writeDraftData} from './rooms/private-draft-sync.ts';
import type {HandMode} from './hand-deformation.ts';
import {editedReferenceTags} from './surface-reference.ts';
import type {PrintAnalysis} from './print-analysis.ts';
import {inspectPrint,type PrintReport} from './print-check.ts';
import {preservedClayData} from './preserved-clay.ts';
import { clayVolume, decodePieces, encodePieces, joinedPiece, makeClayBase, pieceLimit, shapes, workshopFileLimit, type ClayBrush, type Participant, type Piece, type Shape, type XYZ } from './sculpture.ts';
import { bindReveal } from './reveal.ts';
import { mountViewer, type Tool } from './viewer.ts';
import { surfaceProvenance } from './provenance.ts';
import { assemble } from './assembly.ts';
import { artisticFusion } from './artistic-fusion.ts';
import { booleanPieces, booleanResult, clonePieces, prepareComponentCopies, splitPiece, partitionPiece, selectionSurface, type CutAxis } from './sculpt-operations.ts';
import { countComponents } from './geometry.ts';
import { claySurface } from './clay-surface.ts';
import { checkSurface, roundSurface, stlOf, type Surface } from './mesh.ts';
import { WorkshopHistory, type WorkshopSnapshot } from './workshop-history.ts';
import type {mountLightStudio} from './light-studio.ts';
import { mountQuickTools } from './quick-tools.ts';
import { decodeOnlineSculpture } from './rooms/sculpt-round-composition.ts';

type Brush = ClayBrush|'hands';
type Axis = 'x' | 'y' | 'z';
type BooleanMode = 'union' | 'difference' | 'intersection';
const brushIds: Record<Brush, string> = {
  hands:'sculpt-hands', add: 'sculpt-add', carve: 'sculpt-carve', smooth: 'sculpt-smooth',
  pull: 'sculpt-pull', pinch: 'sculpt-pinch', flatten: 'sculpt-flatten', drill: 'sculpt-drill',
};
const isBrush = (tool: Tool): tool is Brush => Object.hasOwn(brushIds, tool);
const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export function startWorkshop() {
  function get<T extends HTMLElement>(id: string): T { return document.getElementById(id) as T; }
  function button(id: string) { return get<HTMLButtonElement>(id); }
  function input(id: string) { return get<HTMLInputElement>(id); }
  function select(id: string) { return get<HTMLSelectElement>(id); }
  const host = get('viewer');
  const result = get('sculpt-work');
  const showResultPane = bindReveal(result);
  if (host.querySelector('canvas')) return;
  const status = get('sculpt-status');
  const chooser = select('piece');
  const pieceList = select('piece-list');
  const pieceName = input('piece-name');
  const radius = input('clay-radius');
  const strength = input('clay-strength');
  const falloff = input('clay-falloff');
  const depth = input('clay-depth');
  const symmetry = select('clay-symmetry');
  const navigation = button('navigate');
  const gap = input('gap');
  const placementInputs={A:['x','y','z'].map(axis=>input('assembly-a-'+axis)),B:['x','y','z'].map(axis=>input('assembly-b-'+axis))};
  const placementFields=[...placementInputs.A,...placementInputs.B];
  const placementReset=button('assembly-reset-placement');
  const assemblyFields=()=>[gap,roundSculpture,fusionMode,fusionBalance,fusionStrength,...placementFields,placementReset];
  const placementOf=(owner:Participant):XYZ=>placementInputs[owner].map(field=>Math.max(-8,Math.min(8,Number.isFinite(field.valueAsNumber)?field.valueAsNumber:0))) as XYZ;
  const fusionMode = select('sculpt-fusion-mode');
  const fusionBalance = input('fusion-balance');
  const fusionStrength = input('fusion-strength');
  const fusionModeValue = () => fusionMode.value as 'hybrid' | 'organic' | 'manual';
  const fileInput = input('part-file');
  const isolateToggle = button('isolate');
  const removeButton = button('remove-piece');
  const undoButton = button('sculpt-undo');
  const redoButton = button('sculpt-redo');
  const finishFusion = button('finish-fusion');
  const saveButton = button('export-part');
  const stlButton = button('assembly-stl');
  const printButton=button('check-print'),printReport=get('print-report');
  const roundSculpture = input('round-sculpture');
  const sculptSources = input('sculpt-provenance');
  const sourceLegend = get('sculpt-provenance-legend');
  const sourceHint = get('sculpt-provenance-hint');
  const settingsKey = 'shadowverse-assembly-settings-v1';
  const fusionDraftKey = 'shadowverse-sculpted-fusion-v1';
  const fusionRadius = input('fusion-radius');
  const editFusion = button('edit-fusion');
  const joinWorkshop = button('join-workshop');
  const poseInputs = ['pose-x', 'pose-y', 'pose-z'].map(input);
  const baseInputs = ['base-size-x', 'base-size-y', 'base-size-z'].map(input);
  const emptyState = get('sculpt-empty');
  const toolButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  const shapeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-shape]')];
  const brushButtons = (Object.entries(brushIds) as [Brush, string][]).map(([brush, id]) => ({ brush, button: button(id) }));
  const participants = ['A', 'B'] as const;
  const storageKey = (id: Participant) => `shadowverse-sculptor-${id}-v1`;
  let onlineKey: string | undefined;
  let workshopEpoch=0;
  let pieces: Record<Participant, Piece[]> = { A: [], B: [] };
  let selections: Record<Participant, string[]> = { A: [], B: [] };
  let selection: Record<Participant, string | null> = { A: null, B: null };
  let participant: Participant = 'A';
  let objectStates={A:new SculptObjectState(),B:new SculptObjectState()};
  const objectState=()=>objectStates[participant];
  const editableIds=()=>objectState().editableIds(pieces[participant]);
  const protectedObjects=()=>pieces[participant].some(p=>!objectState().editable(p.id));
  let combined = false;
  let comparing = false;
  let isolated = false;
  let tool: Tool = 'orbit';
  let multiSelect = false;
  let navigating = false;
  let fusedSurface: Surface | undefined;
  let assembly: ReturnType<typeof assemble> | undefined;
  let editedFusion: Piece | undefined;
  // A brush target is disposable until a material-changing gesture commits it.
  let pendingFusion: Piece | undefined;
  let pendingBaseline: string | undefined;
  let editingFusion = false;
  let fusionTool: Brush = 'add';
  let cutActive = false;
  let booleanActive = false;
  let booleanReady = false;
  let pendingBase: {shape: Shape; dimensions: XYZ; free: boolean} | undefined;
  let clipboard: Piece[] = [];
  let previousFusionInvalid = false;

  try {
    const raw = localStorage.getItem(settingsKey);
    if (raw) {
      const settings = JSON.parse(raw);
      if (typeof settings.gap === 'number' && Number.isFinite(settings.gap)) gap.value = String(settings.gap);
      for(const owner of ['A','B'] as const) {
        const pose=settings.placement?.[owner];
        if(Array.isArray(pose)&&pose.length===3&&pose.every(Number.isFinite))placementInputs[owner].forEach((field,i)=>field.value=String(Math.max(-8,Math.min(8,pose[i]))));
      }
      roundSculpture.checked = settings.rounded === true;
      sculptSources.checked = settings.provenance === true;
      if (['hybrid','organic','manual'].includes(settings.mode)) fusionMode.value = settings.mode;
      if (typeof settings.balance === 'number' && Number.isFinite(settings.balance)) fusionBalance.value = String(settings.balance);
      if (typeof settings.strength === 'number' && Number.isFinite(settings.strength)) fusionStrength.value = String(settings.strength);
    }
  } catch { status.textContent = 'No se pudieron recuperar los ajustes de fusión.'; }

  for (const id of participants) {
    try {
      const value = localStorage.getItem(storageKey(id));
      if (value) pieces[id] = decodePieces(value);
    } catch { status.textContent = 'No se pudo recuperar uno de los borradores locales.'; }
  }
  try {
    const raw = localStorage.getItem(fusionDraftKey);
    if (raw) editedFusion = decodePieces(raw)[0];
  } catch { status.textContent = 'No se pudo recuperar el borrador de la unión.'; }

  // A restored workshop opens ready to manipulate its first piece.
  for(const id of participants)if(pieces[id].length){selection[id]=pieces[id][0].id;selections[id]=[pieces[id][0].id];}
  if(selection[participant])tool='hands';
  const snapshot = (id: Participant): WorkshopSnapshot => ({encoded: encodePieces(pieces[id]), selected: [...selections[id]]});
  let histories = { A: new WorkshopHistory(snapshot('A')), B: new WorkshopHistory(snapshot('B')) };
  const localProjects = { pieces, selections, selection, histories };
  type Projects = typeof localProjects;
  let onlineProjects: { key: string; data: Projects } | undefined;
  let localParticipant: Participant = 'A';
  let localClipboard: Piece[] = [];
  const fusionSnapshot = (): WorkshopSnapshot => ({encoded: encodePieces(editedFusion ? [editedFusion] : []), selected: []});
  let fusionHistory = new WorkshopHistory(fusionSnapshot());

  function setSelected(ids: string[], primary?: string | null, remember = false) {
    const validIds = editableIds();
    selections[participant] = [...new Set(ids)].filter(id => validIds.has(id));
    selection[participant] = primary && selections[participant].includes(primary) ? primary : selections[participant].at(-1) ?? null;
    if (remember) histories[participant].setSelection(selections[participant]);
  }
  function groupIds(id: string) {
    const piece = pieces[participant].find(entry => entry.id === id);
    if (!piece) return [];
    return piece.group ? pieces[participant].filter(entry => entry.group === piece.group).map(entry => entry.id) : [id];
  }
  function selectedPieces() {
    const ids = new Set(selections[participant]);
    const primary = selection[participant];
    // For a difference, the primary piece is the target and other selected pieces are cutters.
    return pieces[participant].filter(piece => ids.has(piece.id)).sort((a, b) => Number(b.id === primary) - Number(a.id === primary));
  }
  function selectedPiece() { return pieces[participant].find(piece => piece.id === selection[participant]); }
  function individual() { return !combined && !comparing; }
  function componentEditorAvailable() {
    const studio=get('sculpt');
    return individual() && !studio.hidden && !studio.closest('[inert]')
      && !cutActive && !booleanActive && !pendingBase && (!onlineKey || participant==='A');
  }
  function guardComponents() {
    if(!componentEditorAvailable())return false;
    if(viewer.hasActiveStroke()){
      status.textContent='Termina el gesto antes de copiar, importar o exportar piezas.';
      return false;
    }
    return true;
  }
  function clearPreview() {
    cutActive = booleanActive = booleanReady = false;
    button('cut-preview').setAttribute('aria-pressed', 'false');
    button('boolean-preview').setAttribute('aria-pressed', 'false');
  }
  function cancelPlacement() { pendingBase = undefined; if (tool === 'place') tool = 'orbit'; }

  const viewer = mountViewer(host, (id, additive = false) => {
    if (!individual() || editingFusion || booleanActive) return;
    if(id&&!editableIds().has(id)){status.textContent='La pieza está oculta o bloqueada. Puedes desbloquearla en Objetos.';return;}
    clearPreview();
    if (!id) {
      if (multiSelect || additive) return;
      setSelected([], null, true); isolated = false; refresh(); return;
    }
    additive = additive || (tool === 'select' && multiSelect);
    const ids = isBrush(tool)||tool==='region' ? [id] : groupIds(id);
    const current = selections[participant];
    const next = additive
      ? ids.every(value => current.includes(value)) ? current.filter(value => !ids.includes(value)) : [...current, ...ids]
      : ids;
    setSelected(next, id, true);
    if (!next.length) { isolated = false; if (tool !== 'select') tool = 'orbit'; }
    refresh();
  }, register);

  function changeObjectFlag(id:string,flag:ObjectFlag){
    if(!guardComponents())return;
    objectState().toggle(pieces[participant],id,flag);
    isolated=false;refresh();
  }
  const objectPanel=mountObjectPanel(get('sculpt-object-panel'),{
    select:id=>{if(!guardComponents()||!editableIds().has(id))return;setSelected(groupIds(id),id,true);tool='select';useNavigation(false);refresh();},
    flag:changeObjectFlag,
    clear:flag=>{if(!guardComponents())return;objectState().clear(flag);refresh();},
    align:axis=>{
      if(!guardComponents()||!selection[participant])return;
      const selected=selectedPieces(),plan=alignObjectCenters(selected,selection[participant]!,axis);
      if(!plan.length){status.textContent='Selecciona dos objetos independientes dentro de los límites del taller.';return;}
      for(const item of plan){const piece=selected.find(p=>p.id===item.id)!;piece.position[axis]=item.coordinate;}
      register();refresh();
    },
    frame:()=>viewer.frame('orbit',true),preview:(canvas,id)=>viewer.previewObject(canvas,id),
    isolate:()=>{if(!guardComponents())return;isolated=!isolated;refresh();viewer.frame();}
  });
  mountSculptBaseShortcuts(get('sculpt-primitives'));
  const mobileDock=mountMobileSculptDock(get('sculpt-live-pane'));
  const quickTools = mountQuickTools(host, button('quick-tools-trigger'), get('quick-tools'), {
    active: () => (individual() || editingFusion) && !cutActive && !booleanActive && !pendingBase,
    selectAt: (x, y) => {
      if (!individual()) return;
      const id = viewer.pickAt(x, y);
      if (id && editableIds().has(id) && !selections[participant].includes(id)) {
        setSelected(groupIds(id), id, true);
        refresh();
      }
    },
    focus: viewer.focus,
    touchContext:()=>individual()&&tool==='select'&&!navigating&&!cutActive&&!booleanActive&&!pendingBase,
    cancelGesture:()=>viewer.cancelStroke(),
    frameSelection:()=>{if(selection[participant])viewer.frame('orbit',true);},
  });
  const canvas = host.querySelector('canvas')!;
  // Hold Space for temporary camera control without losing the active brush.
  let temporaryNavigation = false;
  function endTemporaryNavigation() {
    if (!temporaryNavigation) return;
    temporaryNavigation = false;
    useNavigation(false);
  }
  canvas.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (event.repeat || navigating || pendingBase || cutActive || booleanActive) return;
    temporaryNavigation = true;
    useNavigation(true);
  });
  window.addEventListener('keyup', event => { if (event.code === 'Space') endTemporaryNavigation(); });
  window.addEventListener('blur', endTemporaryNavigation);
  canvas.addEventListener('blur', endTemporaryNavigation);

  function useNavigation(active: boolean) {
    navigating = active;
    viewer.setNavigation(active);
    syncViewerTools();
  }

  const finishSelect=select('sculpt-finish');
  const projectionButton=button('sculpt-projection'),snapButton=button('sculpt-snap');
  type ViewPreferences = {orthographic: boolean; snap: boolean; finish: 'authors'|'clay'|'plaster'|'ceramic'};
  let viewPreferences: ViewPreferences = {orthographic:false,snap:false,finish:'authors'};
  let viewPreferencesKey = '';
  function applyViewPreferences() {
    projectionButton.setAttribute('aria-pressed', String(viewPreferences.orthographic));
    snapButton.setAttribute('aria-pressed', String(viewPreferences.snap));
    finishSelect.value=viewPreferences.finish;
    viewer.setProjection(viewPreferences.orthographic?'orthographic':'perspective');
    viewer.setSnap(viewPreferences.snap);
    viewer.setFinish(viewPreferences.finish);
  }
  function syncViewPreferences() {
    const key = 'shadowverse-sculpt-view-v1:'+(onlineKey??(combined?'fusion':comparing?'comparison':participant));
    if(key===viewPreferencesKey)return;
    viewPreferencesKey=key;
    viewPreferences={orthographic:false,snap:false,finish:'authors'};
    try {
      const raw=JSON.parse(localStorage.getItem(key)??'null');
      if(raw) {
        viewPreferences.orthographic=raw.orthographic===true;
        viewPreferences.snap=raw.snap===true;
        if(['authors','clay','plaster','ceramic'].includes(raw.finish))viewPreferences.finish=raw.finish;
      }
    }catch{/* malformed or unavailable preferences do not affect the work */}
    applyViewPreferences();
  }
  function saveViewPreferences() {
    try {localStorage.setItem(viewPreferencesKey,JSON.stringify(viewPreferences));}catch{/* preferences are optional */}
    applyViewPreferences();
  }
  finishSelect.onchange=()=>{viewPreferences.finish=finishSelect.value as ViewPreferences['finish'];saveViewPreferences();};
  projectionButton.onclick=()=>{viewPreferences.orthographic=!viewPreferences.orthographic;saveViewPreferences();};
  snapButton.onclick=()=>{viewPreferences.snap=!viewPreferences.snap;saveViewPreferences();};
  function syncViewerTools() {
    result.classList.toggle('editing-fusion', editingFusion);
    quickTools.update();
    get('sculpt-selection-bar').hidden = !individual();
    const canSelect = individual() && !cutActive && !booleanActive && !pendingBase;
    button('sculpt-select').disabled = button('sculpt-multi').disabled = !canSelect;
    button('sculpt-select').setAttribute('aria-pressed', String(canSelect && tool === 'select' && !navigating));
    button('sculpt-multi').setAttribute('aria-pressed', String(canSelect && tool === 'select' && multiSelect && !navigating));
    syncViewPreferences();
    button('center-selection').disabled = !individual() || !selections[participant].length || Boolean(pendingBase) || booleanActive;
    const editable = individual();
    const canSculpt = !booleanActive && !cutActive && (editingFusion || (editable && Boolean(selection[participant])));
    const currentTool = editingFusion ? fusionTool : editable ? tool : 'orbit';
    const hasBrush = canSculpt && isBrush(currentTool);
    get('face-editor').hidden=!individual();
    const regionActive=individual()&&tool==='region'&&!cutActive&&!booleanActive&&!pendingBase;
    get('region-controls').hidden=!regionActive;
    get('region-mobile-actions').hidden=!regionActive||navigating;
    get('sculpt-live-pane').classList.toggle('editing-region',regionActive&&!navigating);
    const activeBrush = hasBrush && !navigating;
    get('sculpt-finish-field').hidden=!individual();
    get('sculpt-toolbar').dataset.mounting=String(individual());

    navigation.setAttribute('aria-pressed', String(navigating));
    for (const item of brushButtons) {
      item.button.disabled = !canSculpt;
      item.button.setAttribute('aria-pressed', String(activeBrush && currentTool === item.brush));
    }
    const history = editingFusion ? fusionHistory : histories[participant];
    button('sculpt-clear-all').hidden=!individual();
    button('sculpt-clear-all').disabled=!canSelect||!pieces[participant].length||protectedObjects();
    undoButton.disabled = !(editingFusion || editable) || !history.canUndo;
    redoButton.disabled = !(editingFusion || editable) || !history.canRedo;
    finishFusion.hidden = !editingFusion;
    const hands=hasBrush&&currentTool==='hands';
    get('sculpt-hand-mode-field').hidden=true;
    for(const action of document.querySelectorAll<HTMLButtonElement>('[data-hand-mode]')){
      action.disabled=!canSculpt;
      action.setAttribute('aria-pressed',String(hands&&!navigating&&action.dataset.handMode===select('sculpt-hand-mode').value));
    }
    get('hand-multi-hint').hidden=!hands;
    get('hand-two-finger-field').hidden=!hands;
    const twoFingerClay=hands&&input('hand-two-finger').checked;
    get('hand-multi-hint').textContent=twoFingerClay?'Dos dedos sobre la misma pieza moldean; fuera de ella, navegan.':'Un dedo moldea. Dos dedos giran o acercan la vista.';
    get('sculpt-touch-guide').textContent=navigating||!editable&&!editingFusion||currentTool==='orbit'?'Un dedo gira · Dos dedos desplazan o acercan':twoFingerClay?'Dos dedos sobre la pieza moldean · Fuera de ella, navegan':currentTool==='place'?'Toca el suelo para colocar · Dos dedos: girar y zoom':currentTool==='select'?'Toca para seleccionar · Mantén para herramientas · Doble toque para encuadrar':['translate','rotate','scale'].includes(currentTool)?(currentTool==='translate'?'Arrastra la figura para mover · Ejes para precisión':'Arrastra los ejes para transformar · Dos dedos: girar y zoom'):'Un dedo sobre la pieza: editar · Dos dedos: girar y zoom';
    if(currentTool==='region'&&!navigating)get('sculpt-touch-guide').textContent='Toca caras · Usa +/− sobre la pieza · Dos dedos para navegar';
    get('hand-mouse-hint').hidden=!hands;
    get('hand-sensitivity-field').hidden=!hands;
    get('hand-sensitivity-value').textContent=input('hand-sensitivity').valueAsNumber.toFixed(1).replace('.',',')+'×';
    get('hand-radius-field').hidden=!hands;
    get('hand-radius-value').textContent=input('hand-radius').valueAsNumber.toFixed(2).replace('.',',');
    get('clay-radius-field').hidden = !hasBrush || editingFusion||hands;
    get('fusion-radius-field').hidden = !hasBrush || !editingFusion||hands;
    get('clay-settings').hidden = !hasBrush;
    get('clay-depth-field').hidden = !hasBrush || !['add','carve'].includes(currentTool);
    get('clay-depth-value').textContent = Math.round(depth.valueAsNumber*100)+'%';
    get('camera-hint').hidden = !(editable || editingFusion);
    const handLabels:Record<HandMode,string>={grab:'Agarra y arrastra',press:'Arrastra para aplastar',stretch:'Tira para estirar',bend:'Arrastra para doblar',squeeze:'Arrastra para comprimir',twist:'Arrastra a un lado para retorcer'};
    const labels: Record<Tool, string> = {hands:handLabels[select('sculpt-hand-mode').value as HandMode], select: multiSelect ? 'Toca piezas para sumar o quitar' : 'Seleccionando piezas', orbit: 'Moviendo cámara', translate: 'Moviendo pieza',
      rotate: 'Girando pieza', scale: 'Escalando pieza', region:'Selecciona caras de la malla', add: 'Editando arcilla', carve: 'Tallando',
      smooth: 'Alisando', pull: 'Estirando arcilla', pinch: 'Pellizcando', flatten: 'Aplanando', drill: 'Perforando de lado a lado', place: 'Colocando figura' };
    get('interaction-mode').textContent = cutActive ? 'Vista previa del corte' : booleanActive ? 'Vista previa de la operación' :
      navigating || (!canSculpt && currentTool !== 'place' && currentTool !== 'select' && currentTool!=='region') ? labels.orbit : labels[currentTool];
    mobileDock.update(editable||editingFusion,get('interaction-mode').textContent??'');
  }

  function showToolbarOnMobile() {
    if (window.matchMedia('(max-width: 760px)').matches && get('sculpt-live-pane').dataset.mobileWorkspace!=='true') get('sculpt-toolbar').scrollIntoView({ block: 'nearest' });
  }
  navigation.onclick = () => {
    if (pendingBase && !navigating) { cancelPlacement(); refresh(); }
    useNavigation(!navigating);
  };

  function save(id: Participant) {
    if(onlineKey){
      if(!writeDraftData(onlineKey,histories[id].current.encoded))status.textContent='El borrador sigue en memoria. Mantén abierta la pestaña hasta sincronizarlo.';
      return;
    }
    try { localStorage.setItem(storageKey(id), histories[id].current.encoded); }
    catch { status.textContent = 'No se pudo guardar el borrador en este navegador. Puedes guardar un archivo.'; }
  }
  function saveEditedFusion() {
    try {
      if (editedFusion) localStorage.setItem(fusionDraftKey, fusionHistory.current.encoded);
      else localStorage.removeItem(fusionDraftKey);
    } catch { status.textContent = 'No se pudo guardar la unión. Sigue disponible durante esta sesión.'; }
  }
  function discardPendingFusion() { pendingFusion = undefined; pendingBaseline = undefined; }
  function invalidateFusion() {
    if (onlineKey) return;
    discardPendingFusion();
    if (!editedFusion && !fusionHistory.canRedo && !fusionHistory.canUndo) return;
    editedFusion = undefined;
    fusionHistory = new WorkshopHistory(fusionSnapshot());
    saveEditedFusion();
  }
  function restoreSource(id: Participant, frame: WorkshopSnapshot) {
    pieces[id].splice(0, pieces[id].length, ...decodePieces(frame.encoded));
    selections[id] = frame.selected.filter(value => pieces[id].some(piece => piece.id === value));
    selection[id] = selections[id].at(-1) ?? null;
  }
  function register(_undo?: () => void, _redo?: () => void) {
    if (editingFusion) {
      const target = editedFusion ?? pendingFusion;
      if (!target) return false;
      const next: WorkshopSnapshot = {encoded: encodePieces([target]), selected: []};
      const first = !editedFusion;
      if (first && next.encoded === pendingBaseline) {
        refreshFusion();
        return false;
      }
      if (next.encoded.length > workshopFileLimit) {
        editedFusion = decodePieces(fusionHistory.current.encoded)[0];
        discardPendingFusion();
        refreshFusion();
        status.textContent = 'El volumen editable es demasiado grande. La última operación se revirtió.';
        return false;
      }
      if (!fusionHistory.record(next)) return false;
      clearedFusion=undefined;
      editedFusion = target;
      discardPendingFusion();
      saveEditedFusion();
      if (first) refreshFusion(); // Switch to editable material and invalidate the map only now.
      else syncViewerTools();
      return true;
    }
    const next = snapshot(participant);
    if (next.encoded.length > workshopFileLimit) {
      restoreSource(participant, histories[participant].current);
      refresh();
      status.textContent = 'El taller supera el límite de 8 MB. La última operación se revirtió.';
      return false;
    }
    if (histories[participant].record(next)) invalidateFusion();
    syncViewerTools();
    objectPanel.update(pieces[participant],selections[participant],objectState(),pieceLabel,individual()&&!cutActive&&!booleanActive&&!pendingBase,isolated);
    save(participant);
    syncPoseInputs();
    return true;
  }

  function composedParts() {
    return participants.flatMap(owner => pieces[owner].map(piece => ({
      participant: owner,
      piece:{...piece, position:piece.position.map((n,i)=>n+placementOf(owner)[i]) as XYZ},
      offset: (owner === 'A' ? -1 : 1) * gap.valueAsNumber / 2,
    })));
  }
  let regionOperation:import('./sculpture.ts').RegionOperation='extrude',regionAxis:-1|0|1|2=-1;
  function syncRegionSelection(count:number,columns=0,error?:string){
    for(const id of ['region-pull','region-push','region-mobile-pull','region-mobile-push'])button(id).disabled=!columns;
    for(const id of ['region-clear','region-mobile-clear'])button(id).disabled=!count;
    const message=error??(count?columns+' columnas de arcilla · Usa +/−.':'Toca una cara o un área local para seleccionarla.');
    get('region-status').textContent=get('region-mobile-status').textContent=message;
  }
  function regionSettings(){
    const labels={move:['Mover +','Mover −','Desplaza la región en el eje elegido. Auto usa el eje local más cercano a la cara.'],stretch:['Estirar','Comprimir','Cambia la longitud en el eje elegido desde el anclaje.'],scale:['Agrandar','Reducir','Cambia el tamaño en todos los ejes desde el anclaje.'],rotate:['Girar +','Girar −','Rota alrededor del eje local elegido.'],extrude:['Extraer','Hundir','Extrae hacia fuera o hunde sin atravesar la última capa. Para abrir un hueco, usa Perforar.']}[regionOperation];
    button('region-mobile-pull').textContent=button('region-pull').textContent='+ '+labels[0].replace(' +','');
    button('region-mobile-push').textContent=button('region-push').textContent='− '+labels[1].replace(' −','');
    get('region-operation-help').textContent=labels[2];
    get('region-axis-controls').hidden=get('region-mobile-axis').hidden=regionOperation==='extrude'||regionOperation==='scale';
    get('region-smooth-field').hidden=get('region-mobile-smooth').hidden=regionOperation==='extrude';
    button('region-mobile-smooth').setAttribute('aria-pressed',String(input('region-smooth').checked));
    const useAnchor=['stretch','scale','rotate'].includes(regionOperation);
    get('region-anchor-field').hidden=get('region-anchor-help').hidden=get('region-mobile-anchor').hidden=!useAnchor;
    for(const id of ['region-anchor','region-mobile-anchor']){
      for(const opt of select(id).options)if(opt.value==='min'||opt.value==='max')opt.disabled=regionOperation!=='stretch';
    }
    const anchor=select('region-anchor');
    if(regionOperation!=='stretch'&&['min','max'].includes(anchor.value))anchor.value='center';
    select('region-mobile-anchor').value=anchor.value;
    get('region-anchor-help').textContent=anchor.value==='point'?'Toca una cara ya seleccionada para cambiar el anclaje.':anchor.value==='center'?'El centro es el origen fijo de la transformación.':'El borde elegido es el origen fijo de la transformación.';
    const depth=input('region-depth');depth.max=regionOperation==='extrude'?'20':'4';
    if(depth.valueAsNumber>Number(depth.max))depth.value=depth.max;
    const n=depth.valueAsNumber,pitch=selectedPieces()[0]?.grid?.pitch??.05;
    get('region-mobile-step-value').textContent=get('region-step-value').textContent='+'+regionValue(regionOperation,n,pitch)+' / '+regionValue(regionOperation,-n,pitch);
    input('region-mobile-depth').max=depth.max;input('region-mobile-depth').value=depth.value;
    select('region-mobile-width').value=select('region-width').value;
    button('region-mobile-multiple').setAttribute('aria-pressed',String(input('region-multiple').checked));
    viewer.setRegionOptions(Number(select('region-width').value),input('region-multiple').checked,regionOperation,regionAxis,input('region-smooth').checked,n,anchor.value as import('./sculpture.ts').RegionAnchor);
  }
  select('region-width').onchange=input('region-multiple').onchange=input('region-smooth').onchange=regionSettings;
  input('region-depth').oninput=regionSettings;
  input('region-mobile-depth').oninput=()=>{input('region-depth').value=input('region-mobile-depth').value;regionSettings();};
  button('region-mobile-smooth').onclick=()=>{input('region-smooth').checked=!input('region-smooth').checked;regionSettings();};
  select('region-anchor').onchange=regionSettings;
  select('region-mobile-anchor').onchange=()=>{select('region-anchor').value=select('region-mobile-anchor').value;regionSettings();};
  document.querySelectorAll<HTMLButtonElement>('[data-region-mode]').forEach(b=>b.onclick=()=>{
    regionOperation=b.dataset.regionMode as typeof regionOperation;
    document.querySelectorAll<HTMLButtonElement>('[data-region-mode]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.regionMode===b.dataset.regionMode)));regionSettings();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-region-axis]').forEach(b=>b.onclick=()=>{
    regionAxis=Number(b.dataset.regionAxis) as -1|0|1|2;
    document.querySelectorAll<HTMLButtonElement>('[data-region-axis]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.regionAxis===b.dataset.regionAxis)));regionSettings();
  });
  button('region-clear').onclick=button('region-mobile-clear').onclick=()=>viewer.clearRegion();
  select('region-mobile-width').onchange=()=>{select('region-width').value=select('region-mobile-width').value;regionSettings();};
  button('region-mobile-multiple').onclick=()=>{input('region-multiple').checked=!input('region-multiple').checked;regionSettings();};
  function editRegion(direction:number){
    const field=input('region-depth');
    if(!field.reportValidity()||!Number.isInteger(field.valueAsNumber))return;
    viewer.extrudeRegion(direction*field.valueAsNumber);
  }
  button('region-mobile-pull').onclick=button('region-pull').onclick=()=>editRegion(1);
  button('region-mobile-push').onclick=button('region-push').onclick=()=>editRegion(-1);
  function brushOptions() {
    return {handMode:select('sculpt-hand-mode').value as HandMode,handRadius:input('hand-radius').valueAsNumber,handSensitivity:input('hand-sensitivity').valueAsNumber,handTwoFinger:input('hand-two-finger').checked,strength: strength.valueAsNumber, falloff: falloff.valueAsNumber, depth: depth.valueAsNumber, symmetry: symmetry.value as 'none' | Axis,
      onRegionSelection: syncRegionSelection,
      onError: (message: string) => { status.textContent = message; },
      onBrushNoChange: () => { status.textContent = 'El trazo no cambió la superficie. Prueba mayor tamaño o intensidad, o una zona con relieve.'; }};
  }
  function displaySurface(surface: Surface, pitch: number, origin: number[]) {
    return {indices: surface.indices, positions: surface.positions.map((value, i) => value * pitch + origin[i % 3])};
  }

  function showRecovery(message:string, separated:boolean) {
    get('fusion-recovery').hidden=false;
    get('fusion-recovery-reason').textContent=message;
    get('fusion-recovery-detail').textContent=separated
      ? 'Vista de los aportes originales, no de una fusión. El STL no está disponible.'
      : 'El STL no está disponible hasta que la unión sea válida.';
    status.textContent=message;
  }
  function fallbackPreview(mode:string){
    if (mode==='manual') {
      viewer.update({entries:composedParts(),selected:null,combined:true,tool:'orbit',radius:.3});
      viewer.frame();
    } else viewer.showSeparated(composedParts());
  }
  const presentButton=button('sculpt-present');
  presentButton.onclick=()=>{if(combined&&!editingFusion&&!presentButton.disabled)viewer.present();};
  const lightOpen=button('light-open'),lightPanel=get('light-studio');
  let lighting:ReturnType<typeof mountLightStudio>|undefined,lightData:(()=>{surface:Surface;colors?:number[]})|undefined,openingLight=false;
  function closeLighting(){
    lightPanel.hidden=true;lightOpen.setAttribute('aria-expanded','false');
    lighting?.dispose();lighting=undefined;
  }
  button('light-close').onclick=closeLighting;
  lightOpen.onclick=async()=>{
    if(!lightData||openingLight)return;
    if(!lightPanel.hidden){closeLighting();return;}
    openingLight=true;
    try{
      const {mountLightStudio}=await import('./light-studio.ts');
      if(!lightData||!combined||editingFusion)return;
      lightPanel.hidden=false;lightOpen.setAttribute('aria-expanded','true');
      lighting=mountLightStudio(get('light-viewer'),lightPanel);
      const data=lightData();lighting.update(data.surface,data.colors);
      lightPanel.scrollIntoView({block:'nearest'});
    }catch(error){closeLighting();status.textContent=errorText(error,'No se pudo abrir el estudio de iluminación.');}
    finally{openingLight=false;}
  };
  function refreshFusion() {
    closeLighting();lightData=undefined;lightOpen.disabled=true;presentButton.disabled=true;
    fusedSurface = undefined;
    syncViewerTools();
    stlButton.disabled = true;
    get('fusion-recovery').hidden=true;
    button('fusion-retry-organic').disabled=Boolean(editedFusion)||fusionModeValue()==='organic';
    button('fusion-retry-manual').disabled=Boolean(editedFusion)||fusionModeValue()==='manual';
    printButton.disabled=true;printReport.hidden=true;
    assembly = undefined;
    sculptSources.disabled = true;
    sourceLegend.hidden = true;
    get('fusion-retention').hidden=true;
    sourceHint.textContent = editedFusion
      ? 'La unión fue remodelada. Restablece la unión para recuperar el mapa de aportes.'
      : 'Disponible cuando las dos obras forman una unión.';
    get('reset-fusion').hidden = !editedFusion || editingFusion;
    editFusion.hidden = editingFusion;
    editFusion.disabled = true;
    editFusion.textContent = editedFusion ? 'Seguir moldeando unión' : 'Moldear unión';
    const mode = fusionModeValue();
    for (const field of assemblyFields()) field.disabled = Boolean(editedFusion) || editingFusion;
    get('gap-field').hidden = get('round-field').hidden = get('manual-placement').hidden = mode !== 'manual';
    get('fusion-balance-field').hidden = mode !== 'hybrid';
    get('fusion-strength-field').hidden = mode === 'manual';
    get('fusion-balance-value').textContent = `${(1+(.5-fusionBalance.valueAsNumber)*.6).toFixed(2)}× / ${(1+(fusionBalance.valueAsNumber-.5)*.6).toFixed(2)}×`;
    if (editingFusion && editedFusion) {
      viewer.update({ entries: [{ participant: 'A', piece: editedFusion, offset: 0 }],
        selected: editedFusion.id, selectedIds: [editedFusion.id], combined: false, tool: fusionTool,
        radius: fusionRadius.valueAsNumber, ...brushOptions() });
      return;
    }

    try {
      let lattice: Surface, pitch: number, origin: number[];
      let connected = true;
      if (editedFusion?.clay && editedFusion.grid) {
        const volume = clayVolume(editedFusion.clay, editedFusion.grid);
        connected = countComponents(volume) === 1;
        const data=preservedClayData(editedFusion);lattice = claySurface(volume,data?.signed,data?.refinement);
        pitch = editedFusion.grid.pitch;
        origin = editedFusion.position.map((value, i) => value + editedFusion!.grid!.origin[i]);
      } else {
        assembly = mode === 'manual' ? assemble(composedParts(), {allowDisconnected: true, trackProvenance: true}) :
          artisticFusion(pieces.A, pieces.B, mode, fusionBalance.valueAsNumber, fusionStrength.valueAsNumber);
        ({ surface: lattice, pitch, origin } = assembly);
        connected = assembly.components === 1;
        if (!connected) {
          viewer.update({ entries: composedParts(), selected: null, combined: true, tool: 'orbit', radius: .3 });
          viewer.frame();
          previousFusionInvalid = true;
          showRecovery('Las obras aún están separadas. Ajusta Separación o vuelve a editar los aportes para acercarlos.',true);
          return;
        }
      }
      editFusion.disabled = false;
      const surface = !editedFusion && mode === 'manual' && roundSculpture.checked ? roundSurface(lattice) : lattice;
      const tags = assembly?.provenance ?? (editedFusion?editedReferenceTags(editedFusion):undefined);
      const tagVolume=assembly?.volume??(editedFusion?.grid&&editedFusion.clay?clayVolume(editedFusion.clay,editedFusion.grid):undefined);
      const available = Boolean(tags && tagVolume && connected);
      sculptSources.disabled = !available;
      sourceLegend.hidden = !available || !sculptSources.checked;
      if (available) sourceHint.textContent = editedFusion?
        'A y B: material de la unión original que permanece. Amarillo: material generado o añadido. No identifica al autor del retoque.':mode === 'hybrid'
        ? 'A y B conservan material remuestreado. Morado: solapamiento; amarillo: costura nueva. No es autoría exacta de la superficie interpolada.'
        : 'Ocupación de los aportes en la rejilla de unión; los colores se interpolan en la superficie.';
      const colors = available && sculptSources.checked && tagVolume && tags ? surfaceProvenance(surface, tagVolume, tags) : undefined;
      if(assembly&&'sourceCounts' in assembly&&'contributionA' in assembly&&'contributionB' in assembly&&'shared' in assembly&&'added' in assembly){
        const f=assembly as ReturnType<typeof artisticFusion>;
        const measure=get('fusion-retention');measure.hidden=false;
        const percent=(n:number,d:number)=>(100*n/d).toFixed(2)+'%';
        measure.textContent='Material remuestreado: A '+percent(f.contributionA+f.shared,f.sourceCounts[0])+' · B '+percent(f.contributionB+f.shared,f.sourceCounts[1])+' · transición '+(f.added*f.pitch**3).toFixed(4)+' u³. No es volumen exacto de la superficie.';
      }
      const rounded = Boolean(editedFusion) || mode !== 'manual' || roundSculpture.checked;
      if (editingFusion && !editedFusion && assembly) {
        if (!pendingFusion) {
          pendingFusion = joinedPiece(assembly.volume, assembly.origin, assembly.pitch,
            'reference' in assembly&&typeof assembly.reference==='string'?assembly.reference:undefined,
            'referenceTags' in assembly&&typeof assembly.referenceTags==='string'?assembly.referenceTags:undefined,
            'referenceRoots' in assembly&&typeof assembly.referenceRoots==='string'?assembly.referenceRoots:undefined);
          pendingBaseline = encodePieces([pendingFusion]);
          if (pendingBaseline.length > workshopFileLimit) throw new Error('El volumen editable supera el límite de memoria.');
        }
        const candidate = pendingFusion;
        const local = displaySurface(surface, pitch, origin.map((n,i)=>n-candidate.position[i]));
        viewer.update({entries:[{participant:'A',piece:candidate,offset:0}], selected:candidate.id,
          selectedIds:[candidate.id], combined:false, tool:fusionTool, radius:fusionRadius.valueAsNumber,
          editPreview:{surface:local,colors,rounded}, ...brushOptions()});
        status.textContent = 'Puedes navegar y moldear. Solo un trazo que cambie material sustituye la fusión original.';
        return;
      }
      viewer.showSurface(displaySurface(surface, pitch, origin), colors, rounded);
      if (previousFusionInvalid) viewer.frame();
      previousFusionInvalid = false;
      if (connected && checkSurface(surface)) {
        fusedSurface = surface;
        lightData=()=>({surface:displaySurface(surface,pitch,origin),colors:available&&tagVolume&&tags?colors??surfaceProvenance(surface,tagVolume,tags):undefined});
        lightOpen.disabled=false;presentButton.disabled=false;
        stlButton.disabled = false;
        printButton.disabled=false;
        status.textContent = editedFusion
          ? 'Fusión moldeada. Restablecer unión vuelve a usar las figuras actuales de A y B.'
          : mode === 'hybrid' ? 'Nueva escultura híbrida: ajuste de escala y transición local; ambas formas conservan su material remuestreado.' :
            mode === 'organic' ? 'Fusión orgánica: conserva la escala original y une las formas mediante una transición local. Puedes seguir moldeando la obra.' :
            'Encaje manual listo. Estás viendo una sola malla.';
      } else {
        showRecovery(editedFusion
          ? 'La unión tiene cortes o contactos estrechos. Añade arcilla para conectarla antes de exportar.'
          : 'La malla está unida, pero hay un contacto demasiado estrecho para exportar. Ajusta el encaje o añade arcilla.',false);
      }
    } catch (error) {
      if (editingFusion && !editedFusion) {
        editingFusion = false;
        discardPendingFusion();
        for (const field of assemblyFields()) field.disabled = false;
        syncViewerTools();
        editFusion.hidden = false;
        sculptSources.disabled = true; sourceLegend.hidden = true;
      }
      // A failed synthesis must never erase the visible source contributions.
      // The fallback is explicitly marked; export stays disabled.
      assembly=undefined;
      sculptSources.disabled=true;
      sourceLegend.hidden=true;
      get('fusion-retention').hidden=true;
      editFusion.disabled=true;
      previousFusionInvalid = true;
      showRecovery(errorText(error, 'No se pudo fusionar la escultura.') +
        (mode === 'manual' ? '' : ' Los aportes están intactos. Prueba otro balance o modo de fusión.'),true);
      fallbackPreview(mode);
    }
  }

  function editablePose() {
    const piece = selectedPiece();
    if (!piece) return;
    const selected = selectedPieces();
    if (selected.length > 1) {
      if (tool !== 'translate') return;
      return {pieces: selected, key: 'position' as const, values: [0,1,2].map(axis => selected.reduce((sum, item) => sum + item.position[axis], 0) / selected.length) as XYZ, min: -30, max: 30, factor: 1};
    }
    switch (tool) {
      case 'translate': return {piece, key: 'position' as const, values: piece.position, min: -30, max: 30, factor: 1};
      case 'rotate': return {piece, key: 'rotation' as const, values: piece.rotation, min: -180, max: 180, factor: 180 / Math.PI};
      case 'scale': return {piece, key: 'scale' as const, values: piece.scale, min: .1, max: 8, factor: 1};
    }
  }
  function syncPoseInputs() {
    const pose = editablePose();
    get('pose-inputs').hidden = !pose || cutActive || booleanActive;
    if (!pose) return;
    get('pose-caption').textContent = 'pieces' in pose ? 'Centro del conjunto' : 'Transformación de pieza';
    poseInputs.forEach((field, i) => {
      field.min = String(pose.min);
      field.max = String(pose.max);
      field.value = String(Math.round(pose.values[i] * pose.factor * 1000) / 1000);
    });
  }
  poseInputs.forEach((field, i) => {
    field.onchange = () => {
      const pose = editablePose();
      if (!pose || !Number.isFinite(field.valueAsNumber)) { syncPoseInputs(); return; }
      const value = Math.max(pose.min, Math.min(pose.max, field.valueAsNumber)) / pose.factor;
      if (value === pose.values[i]) return;
      if ('pieces' in pose && pose.pieces) {
        const delta = Math.max(-30 - Math.min(...pose.pieces.map(p => p.position[i])), Math.min(30 - Math.max(...pose.pieces.map(p => p.position[i])), value - pose.values[i]));
        for (const piece of pose.pieces) piece.position[i] += delta;
      } else pose.values[i] = value;
      register();
      refresh();
    };
  });

  function pieceLabel(piece: Piece, index: number) {
    return piece.name || `${piece.grid && !piece.baseSize ? 'Unión' : shapes[piece.shape]} ${index + 1}`;
  }
  function syncSelectionControls() {
    const id = selection[participant];
    const selected = selectedPieces();
    const active = selectedPiece();
    const allowed=editableIds();
    objectPanel.update(pieces[participant],selections[participant],objectState(),pieceLabel,individual()&&!cutActive&&!booleanActive&&!pendingBase,isolated);
    chooser.replaceChildren(new Option('Selecciona una pieza', ''));
    pieceList.replaceChildren();
    pieces[participant].forEach((piece, i) => {
      const label = pieceLabel(piece, i);
      const choice=new Option(label,piece.id);choice.disabled=!allowed.has(piece.id);chooser.add(choice);
      const opt = new Option(piece.group ? `${label} · Grupo` : label, piece.id);
      opt.selected = selections[participant].includes(piece.id);opt.disabled=!allowed.has(piece.id);
      pieceList.add(opt);
    });
    chooser.value = id ?? '';
    // Keep the list available even when no active piece is selected.
    get('piece-inspector').hidden = !pieces[participant].length && !clipboard.length;
    pieceName.value = active?.name ?? '';
    pieceName.placeholder = active ? pieceLabel(active, pieces[participant].indexOf(active)) : 'Nombre de la pieza';
    pieceName.disabled = !active || selected.length !== 1 || cutActive || booleanActive;
    const disabled = !individual() || booleanActive || cutActive;
    chooser.disabled = pieceList.disabled = !individual() || booleanActive || cutActive;
    button('sculpt-select-all').disabled = disabled || Boolean(pendingBase) || !allowed.size;
    button('sculpt-clear-selection').disabled = disabled || Boolean(pendingBase) || !selected.length;
    get('sculpt-selection-count').textContent = selected.length === 1 ? '1 pieza' : `${selected.length} piezas`;
    const group = selected[0]?.group;
    const clipboardDisabled = disabled || Boolean(pendingBase);
    button('copy-piece').disabled = !selected.length || clipboardDisabled;
    button('paste-piece').disabled = button('paste-piece-in-place').disabled = !clipboard.length || clipboardDisabled;
    button('duplicate-piece').disabled = !selected.length || clipboardDisabled;
    button('group-pieces').disabled = selected.length < 2 || disabled || Boolean(group && selected.every(piece => piece.group === group));
    button('ungroup-pieces').disabled = !selected.some(piece => piece.group) || disabled;
    button('export-selection').disabled = button('export-selection-stl').disabled = !selected.length || disabled;
    input('keep-cutters').disabled = select('boolean-mode').value !== 'difference';
    isolateToggle.disabled = !id || disabled;
    removeButton.disabled = !selected.length || disabled || Boolean(pendingBase);
    isolateToggle.textContent = isolated ? 'Mostrar todas' : selected.length > 1 ? 'Aislar selección' : 'Aislar pieza';
    get('remove-piece-label').textContent = selected.length > 1 ? `Eliminar ${selected.length}` : 'Eliminar';
    removeButton.setAttribute('aria-label',selected.length>1?`Eliminar ${selected.length} piezas seleccionadas`:'Eliminar pieza seleccionada');
    isolateToggle.setAttribute('aria-pressed', String(isolated));
    saveButton.disabled = !pieces[participant].length;
    joinWorkshop.disabled = pieces[participant].length < 2 || disabled || (selected.length<2&&protectedObjects());
    for (const btn of toolButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
      btn.disabled = !id || disabled;
    }
    button('scale-smaller').disabled=button('scale-larger').disabled=!selected.length||disabled||Boolean(pendingBase);
    for(const btn of document.querySelectorAll<HTMLButtonElement>('[data-boolean-action]')){
      btn.disabled=selected.length<2||disabled||Boolean(pendingBase);
    }
    button('cut-preview').disabled = !active || selected.length !== 1 || !individual() || booleanActive;
    button('cut-confirm').disabled = !cutActive || !active;
    button('cut-cancel').disabled = !cutActive;
    button('cut-preview').setAttribute('aria-pressed', String(cutActive));
    button('boolean-preview').disabled = selected.length < 2 || !individual() || cutActive;
    button('boolean-confirm').disabled = !booleanActive || !booleanReady;
    button('boolean-cancel').disabled = !booleanActive;
    button('boolean-preview').setAttribute('aria-pressed', String(booleanActive));
  }
  function refresh() {
    objectState().prune(pieces[participant]);
    setSelected(selections[participant],selection[participant]);
    const id=selection[participant];
    if(!id){isolated=false;if(isBrush(tool)||['translate','rotate','scale'].includes(tool))tool='select';}
    const entries = pieces[participant].filter(piece => !objectState().has(piece.id,'hidden') && (!isolated || selections[participant].includes(piece.id)))
      .map(piece => ({participant, piece, offset: 0}));
    get('sculpt-edit').hidden = !individual();
    get('sculpt-primitives').hidden = !individual();
    emptyState.hidden = !individual() || pieces[participant].length > 0 || Boolean(pendingBase);
    button('compare').setAttribute('aria-pressed', String(comparing));
    get('assembly').hidden = !combined;
    get('sculpt-reveal-header').hidden = get('sculpt-reveal-tabs').hidden = get('sculpt-source-list').hidden = !combined;
    result.classList.toggle('has-reveal', combined);
    for (const owner of participants) button(`work-${owner.toLowerCase()}`).setAttribute('aria-pressed', String(individual() && participant === owner));
    button('combine').setAttribute('aria-pressed', String(combined));
    syncSelectionControls();
    syncPoseInputs();
    syncViewerTools();
    if (!combined) {get('fusion-recovery').hidden=true;closeLighting();lightData=undefined;lightOpen.disabled=true;presentButton.disabled=true;}
    if (combined) refreshFusion();
    else if (comparing) {
      const comparison = participants.flatMap(owner => pieces[owner].map(piece => ({participant: owner, piece, offset: owner === 'A' ? -2 : 2})));
      viewer.update({entries: comparison, selected: null, combined: true, tool: 'orbit', radius: radius.valueAsNumber});
    } else if (booleanActive) {
      try {
        const preview = booleanResult(selectedPieces(), booleanMode());
        booleanReady = !(booleanMode() === 'union' && preview.components !== 1);
        viewer.showSurface(displaySurface(preview.surface, preview.pitch, preview.origin), undefined, true);
        status.textContent = booleanReady ? 'Vista previa. Confirma para conservar el resultado o cancela para volver a las piezas.' :
          'La unión queda separada. Cancela y ajusta la posición de las piezas.';
      } catch (error) {
        booleanReady = false;
        viewer.update({entries, selected: id, selectedIds: selections[participant], combined: true, tool: 'orbit', radius: radius.valueAsNumber});
        status.textContent = errorText(error, 'No se pudo obtener una vista previa de la operación.');
      }
      syncSelectionControls();
    } else viewer.update({entries, selected: id, selectedIds: selections[participant], combined: false, tool: cutActive ? 'orbit' : tool,
      radius: radius.valueAsNumber, ...brushOptions(), cutPreview: cutActive ? {axis: cutAxis(), fraction: input('cut-position').valueAsNumber, sections: cutSections()} : undefined,
      placementPreview: pendingBase, placement: pendingBase ? point => placePending(point) : undefined});
  }

  function open(id: Participant) {
    if (onlineKey && id!=='A')return;
    workshopEpoch++;
    quickTools.close();
    endTemporaryNavigation();
    participant = id;
    objectPanel.reset();
    discardPendingFusion();
    combined = comparing = isolated = editingFusion = false;
    clearPreview();
    cancelPlacement();
    showResultPane('result');
    tool = pieces[id].length&&selection[id]?'hands':'orbit'; multiSelect = false;
    useNavigation(false);
    status.textContent = pieces[id].length ? '' : 'Añade una figura o arcilla libre para empezar tu escultura.';
    refresh();
    viewer.frame();
  }
  for (const owner of participants) {
    button(`work-${owner.toLowerCase()}`).onclick = () => open(owner);
    button(`sculpt-edit-${owner.toLowerCase()}`).onclick = () => {
      open(owner);
      button(`work-${owner.toLowerCase()}`).focus();
    };
  }
  function previewContributions() {
    for (const owner of participants) {
      viewer.previewPieces(get<HTMLCanvasElement>(`sculpt-preview-${owner.toLowerCase()}`), pieces[owner], owner);
    }
  }

  button('combine').onclick = () => {
    if (onlineKey) return;
    if (!editedFusion && (!pieces.A.length || !pieces.B.length)) {
      status.textContent = 'Cada escultor necesita al menos una pieza para juntar las dos obras.';
      return;
    }
    clearPreview(); cancelPlacement();
    combined = true;
    comparing = false;
    useNavigation(false);
    showResultPane('result');
    refresh(); viewer.frame(); previewContributions();
    get('sculpt-result-title').focus({preventScroll: true});
  };

  function baseDimensions(): XYZ | undefined {
    const dimensions = baseInputs.map(field => field.valueAsNumber) as XYZ;
    for (const field of baseInputs) if (!field.reportValidity()) return;
    if (dimensions.every(value => Number.isFinite(value) && value >= .4 && value <= 4)) return dimensions;
    status.textContent = 'Las dimensiones deben estar entre 0,4 y 4 unidades.';
  }
  function createBase(shape: Shape, dimensions: XYZ, free = false, point?: XYZ) {
    const project = pieces[participant];
    if (project.length >= pieceLimit) { status.textContent = 'Alcanzaste el límite de 24 piezas.'; return; }
    try {
      const piece = makeClayBase(shape, project.length, dimensions);
      piece.name = free ? `Arcilla ${project.length + 1}` : `${shapes[shape]} ${project.length + 1}`;
      if (point) { piece.position[0] = point[0]; piece.position[2] = point[2]; }
      project.push(piece);
      setSelected([piece.id], piece.id);
      isolated = false;
      tool = 'hands';
      useNavigation(false);
      if (!register()) return;
      refresh();
      if (project.length === 1) viewer.frame();
      showToolbarOnMobile();
      status.textContent = free ? 'Arcilla lista. Añade, talla o deforma el material con los pinceles.' :
        `${shapes[shape]} añadida. Puedes transformarla o remodelarla con arcilla.`;
    } catch (error) { status.textContent = errorText(error, 'No se pudo crear la figura.'); }
  }
  function selectBase(shape: Shape, free = false) {
    if (!individual()) return;
    const dimensions = baseDimensions();
    if (!dimensions) return;
    clearPreview(); cancelPlacement();
    if (input('place-base').checked) {
      pendingBase = {shape, dimensions, free};
      tool = 'place'; isolated = false; useNavigation(false);
      refresh();
      status.textContent = 'Toca el plano de trabajo para colocar el material. Pulsa Escape para cancelar.';
    } else createBase(shape, dimensions, free);
  }
  function placePending(point: XYZ) {
    if (!pendingBase || !individual()) return;
    const base = pendingBase;
    pendingBase = undefined;
    createBase(base.shape, base.dimensions, base.free, point);
  }
  button('start-sphere').onclick = () => selectBase('sphere');
  button('start-clay').onclick = () => selectBase('sphere', true);
  button('free-clay').onclick = () => selectBase('sphere', true);
  for (const btn of shapeButtons) btn.onclick = () => selectBase(btn.dataset.shape as Shape);
  for(const btn of document.querySelectorAll<HTMLButtonElement>('[data-template]'))btn.onclick=()=>{
    if(!individual()||cutActive||booleanActive)return;
    const kind=btn.dataset.template as Template, project=pieces[participant];
    try{
      const additions=makeTemplate(kind,project.length);
      if(project.length+additions.length>pieceLimit)throw Error('La plantilla supera el límite de 24 piezas.');
      clearPreview();cancelPlacement();project.push(...additions);
      setSelected(additions.map(p=>p.id),additions[0].id);
      isolated=false;tool='hands';useNavigation(false);
      if(!register())return;
      refresh();viewer.frame();showToolbarOnMobile();
      status.textContent=templates[kind]+' · Base editable. Desagrupa las partes si quieres remodelarlas por separado.';
    }catch(error){status.textContent=errorText(error,'No se pudo insertar la base.');}
  };

  function replacePieces(source: Piece[], replacements: Piece[], message: string) {
    const project = pieces[participant];
    if (project.length - source.length + replacements.length > pieceLimit) {
      status.textContent = 'El resultado supera el límite de 24 piezas.';
      return;
    }
    const ids = new Set(source.map(piece => piece.id));
    const first = Math.min(...source.map(piece => project.indexOf(piece)));
    const rest = project.filter(piece => !ids.has(piece.id));
    rest.splice(first, 0, ...replacements);
    project.splice(0, project.length, ...rest);
    clearPreview(); cancelPlacement(); isolated = false;
    setSelected(replacements.map(piece => piece.id));
    tool = 'add'; useNavigation(false);
    if (!register()) return;
    refresh(); viewer.frame(); showToolbarOnMobile();
    status.textContent = message;
  }
  joinWorkshop.onclick = () => {
    const project = pieces[participant];
    const selected = selectedPieces();
    const source = selected.length > 1 ? selected : [...project];
    if(source.some(p=>!editableIds().has(p.id))){status.textContent='Muestra y desbloquea las piezas antes de unirlas.';return;}
    try {
      const {volume, origin, pitch} = assemble(source.map(piece => ({piece, offset: 0})));
      const piece = joinedPiece(volume, origin, pitch);
      replacePieces(source, [piece], 'Las figuras unidas son una pieza de arcilla. Puedes moldearla o deshacer la unión.');
    } catch (error) { status.textContent = errorText(error, 'No se pudieron unir las figuras.'); }
  };

  editFusion.onclick = () => {
    if (!editedFusion && !assembly) return;
    discardPendingFusion();
    editingFusion = true;
    showResultPane('result');
    fusionTool = 'add';
    useNavigation(false);
    refreshFusion();
    showToolbarOnMobile();
    if (editedFusion) status.textContent = 'La unión está lista para esculpir. Usa la rueda o Acercar y Alejar para cambiar el zoom.';
  };
  finishFusion.onclick = () => {
    viewer.cancelStroke();
    editingFusion = false;
    discardPendingFusion();
    useNavigation(false);
    refreshFusion();
  };
  button('reset-fusion').onclick = () => { clearedFusion=undefined; invalidateFusion(); refreshFusion(); };
  function selectBrush(brush: Brush) {
    clearPreview(); cancelPlacement();
    if (editingFusion) fusionTool = brush;
    else {
      tool = brush;
      // Brushes edit one surface at a time even when an assembly was previously selected.
      if (selection[participant]) setSelected([selection[participant]!], selection[participant], true);
    }
    useNavigation(false);
    status.textContent = brush==='hands'?'Agarra el material y arrastra. Usa dos dedos para navegar o activa el moldeado de dos dedos.':'Arrastra el pincel sobre la superficie seleccionada.';
    refresh();
  }
  for (const item of brushButtons) item.button.onclick = () => selectBrush(item.brush);
  for(const action of document.querySelectorAll<HTMLButtonElement>('[data-hand-mode]'))action.onclick=()=>{
    select('sculpt-hand-mode').value=action.dataset.handMode!;
    selectBrush('hands');
  };
  function updateBrushSettings(){
    // Settings affect the next gesture only: no remesh, history or fusion rebuild.
    syncViewerTools();
    viewer.setBrushOptions({radius:editingFusion?fusionRadius.valueAsNumber:radius.valueAsNumber,...brushOptions()});
  }
  for (const field of [fusionRadius, radius, strength, falloff, depth, symmetry,input('hand-radius'),input('hand-sensitivity'),input('hand-two-finger'),select('sculpt-hand-mode')]) field.oninput = updateBrushSettings;

  chooser.onchange = () => {
    clearPreview(); cancelPlacement();
    setSelected(chooser.value ? groupIds(chooser.value) : [], chooser.value || null, true);
    if (!chooser.value) { isolated = false; tool = 'orbit'; }
    refresh();
  };
  pieceList.onchange = () => {
    clearPreview(); cancelPlacement();
    const ids = [...pieceList.selectedOptions].flatMap(option => groupIds(option.value));
    const newlySelected = ids.find(id => !selections[participant].includes(id));
    setSelected(ids, newlySelected ?? selection[participant], true);
    if (!ids.length) { isolated = false; tool = 'select'; }
    else if (isBrush(tool) && ids.length > 1) tool = 'select';
    refresh();
  };
  pieceName.onchange = () => {
    const piece = selectedPiece();
    if (!piece || selections[participant].length !== 1) return;
    const name = pieceName.value.trim().slice(0, 48);
    if (name) piece.name = name; else delete piece.name;
    register(); refresh();
  };
  for (const btn of toolButtons) btn.onclick = () => {
    clearPreview(); cancelPlacement();
    tool = btn.dataset.tool as Tool;
    setSelected(tool==='region'&&selection[participant]?[selection[participant]!]:selections[participant].flatMap(groupIds), selection[participant], true);
    useNavigation(false); status.textContent = ''; regionSettings(); refresh();
  };

  function scaleSelection(factor:number){
    if(!guardComponents())return;
    const selected=selectedPieces(),plan=proportionalScalePlan(selected,factor);
    if(!plan.length){status.textContent='No se puede cambiar más el tamaño dentro de los límites del taller.';return;}
    for(const item of plan){const piece=selected.find(p=>p.id===item.id)!;piece.position=item.position;piece.scale=item.scale;}
    tool='scale';useNavigation(false);
    if(register()){refresh();status.textContent=factor>1?'Tamaño aumentado proporcionalmente.':'Tamaño reducido proporcionalmente.';}
  }
  button('scale-larger').onclick=()=>scaleSelection(1.1);
  button('scale-smaller').onclick=()=>scaleSelection(1/1.1);

  function enterSelection(multiple: boolean) {
    if (!individual() || cutActive || booleanActive || pendingBase) return;
    tool = 'select'; multiSelect = multiple;
    setSelected(selections[participant].flatMap(groupIds), selection[participant], true);
    useNavigation(false); refresh();
  }
  function selectAll() {
    if (!individual() || cutActive || booleanActive || pendingBase) return;
    isolated = false;
    setSelected(pieces[participant].map(piece => piece.id), selection[participant], true);
    enterSelection(true);
  }
  function clearSelection() {
    if (!individual() || cutActive || booleanActive || pendingBase) return;
    setSelected([], null, true); isolated = false; enterSelection(false);
  }
  button('sculpt-select').onclick = () => enterSelection(false);
  button('sculpt-multi').onclick = () => enterSelection(tool !== 'select' || !multiSelect);
  button('sculpt-select-all').onclick = selectAll;
  button('sculpt-clear-selection').onclick = clearSelection;

  function copySelection() {
    if (!guardComponents() || !selectedPieces().length) return;
    clipboard = clonePieces(selectedPieces(), [0, 0, 0]);
    syncSelectionControls();
    status.textContent = `${clipboard.length} pieza(s) copiadas. Puedes pegarlas en este taller.`;
  }
  function pastePieces(source: Piece[], inPlace = false) {
    if (!guardComponents() || !source.length) return;
    const project = pieces[participant];
    try {
      const copies=prepareComponentCopies(project,source,inPlace,onlineKey?decodeOnlineSculpture:undefined);
      project.push(...copies);
      setSelected(copies.map(piece => piece.id));
      isolated = false; tool = 'translate'; useNavigation(false);
      if (!register()) return;
      refresh(); viewer.frame();
      status.textContent = inPlace ? `${copies.length} pieza(s) pegadas en su posición original. Las copias son independientes.` : `${copies.length} pieza(s) duplicadas. Las copias son independientes.`;
    } catch (error) { status.textContent = errorText(error, 'No se pudo copiar la selección.'); }
  }
  button('copy-piece').onclick = copySelection;
  button('paste-piece').onclick = () => pastePieces(clipboard);
  button('paste-piece-in-place').onclick = () => pastePieces(clipboard, true);
  button('duplicate-piece').onclick = () => pastePieces(selectedPieces());
  button('group-pieces').onclick = () => {
    if (!individual() || cutActive || booleanActive || pendingBase) return;
    setSelected(selections[participant].flatMap(groupIds), selection[participant], true);
    const selected = selectedPieces();
    if (selected.length < 2 || (selected[0].group && selected.every(piece => piece.group === selected[0].group))) return;
    const group = crypto.randomUUID();
    for (const piece of selected) piece.group = group;
    if (!register()) return;
    enterSelection(false);
    status.textContent = 'Grupo creado. Puedes transformar el conjunto o desagrupar para editar sus piezas.';
  };
  button('ungroup-pieces').onclick = () => {
    const included = new Set(selectedPieces().map(piece => piece.group).filter(Boolean));
    for (const piece of pieces[participant]) if (piece.group && included.has(piece.group)) delete piece.group;
    if (!register()) return;
    enterSelection(false);
    status.textContent = 'Piezas desagrupadas. Siguen siendo editables por separado.';
  };

  const cutAxis = () => select('cut-axis').value as CutAxis;
  const cutSections = () => Number(select('cut-sections').value);
  const cutKeep = () => select('cut-keep').value as 'both' | 'negative' | 'positive';
  button('cut-preview').onclick = () => {
    if (!selectedPiece() || selectedPieces().length !== 1) return;
    cutActive = !cutActive; booleanActive = false;
    cancelPlacement(); tool = 'orbit'; useNavigation(false);
    refresh();
    status.textContent = cutActive ? 'Ajusta el plano de corte y elige qué fragmentos conservar.' : 'Corte cancelado.';
  };
  for (const field of [select('cut-axis'), input('cut-position'), select('cut-keep'), select('cut-sections')]) {
    field.oninput = () => { const multiple=cutSections()>2; input('cut-position').disabled=select('cut-keep').disabled=multiple; if (cutActive) refresh(); };
  }
  button('cut-confirm').onclick = () => {
    const piece = selectedPiece();
    if (!piece || !cutActive) return;
    try {
      const fragments = cutSections()>2 ? partitionPiece(piece,cutAxis(),cutSections()) : splitPiece(piece, cutAxis(), input('cut-position').valueAsNumber, cutKeep());
      replacePieces([piece], fragments, 'Corte realizado. Selecciona y moldea cada fragmento de forma independiente.');
    } catch (error) { status.textContent = errorText(error, 'No se pudo cortar la pieza.'); }
  };
  button('cut-cancel').onclick = () => { clearPreview(); refresh(); status.textContent = 'Corte cancelado.'; };
  const booleanMode = () => select('boolean-mode').value as BooleanMode;
  button('boolean-preview').onclick = () => {
    if (selectedPieces().length < 2) return;
    booleanActive = !booleanActive; booleanReady = cutActive = false;
    cancelPlacement(); tool = 'orbit'; useNavigation(false);
    refresh(); viewer.frame();
    if (!booleanActive) status.textContent = 'Operación cancelada.';
  };
  for(const action of document.querySelectorAll<HTMLButtonElement>('[data-boolean-action]'))action.onclick=()=>{
    if(action.disabled)return;
    select('boolean-mode').value=action.dataset.booleanAction!;
    select('boolean-mode').dispatchEvent(new Event('change',{bubbles:true}));
    get<HTMLDetailsElement>('boolean-controls').open=true;
    button('boolean-preview').click();
  };
  select('boolean-mode').onchange = () => { input('keep-cutters').disabled = booleanMode() !== 'difference'; if (booleanActive) { refresh(); viewer.frame(); } };
  button('boolean-confirm').onclick = () => {
    if (!booleanActive || !booleanReady) return;
    const source = selectedPieces();
    try {
      const piece = booleanPieces(source, booleanMode());
      const keepCutters = booleanMode() === 'difference' && input('keep-cutters').checked;
      replacePieces(keepCutters ? source.slice(0, 1) : source, [piece], 'Operación realizada. El resultado es arcilla editable.');
    } catch (error) { status.textContent = errorText(error, 'No se pudo realizar la operación.'); }
  };
  button('boolean-cancel').onclick = () => { clearPreview(); refresh(); viewer.frame(); status.textContent = 'Operación cancelada.'; };

  function saveAssemblySettings() {
    refreshFusion();
    try { localStorage.setItem(settingsKey, JSON.stringify({gap: gap.valueAsNumber, placement:{A:placementOf('A'),B:placementOf('B')}, rounded: roundSculpture.checked, provenance: sculptSources.checked, mode: fusionModeValue(), balance: fusionBalance.valueAsNumber, strength: fusionStrength.valueAsNumber})); }
    catch { status.textContent += ' No se pudieron guardar los ajustes en este navegador.'; }
  }
  function changedAssemblySettings() {
    if (!editedFusion) invalidateFusion();
    saveAssemblySettings();
  }
  for(const field of placementFields) field.onchange=()=>{
    if(!field.checkValidity()){field.reportValidity();return;}
    changedAssemblySettings(); viewer.frame();
  };
  placementReset.onclick=()=>{placementFields.forEach(field=>field.value='0');changedAssemblySettings();viewer.frame();};
  gap.oninput = () => { if (!editedFusion) invalidateFusion(); refreshFusion(); };
  sculptSources.onchange = saveAssemblySettings;
  gap.onchange = roundSculpture.onchange = fusionBalance.onchange = fusionStrength.onchange = changedAssemblySettings;
  fusionMode.onchange = () => { changedAssemblySettings(); viewer.frame(); };
  button('fusion-retry-organic').onclick=()=>{
    if(editedFusion)return;
    fusionMode.value='organic';changedAssemblySettings();viewer.frame();
  };
  button('fusion-retry-manual').onclick=()=>{
    if(editedFusion)return;
    fusionMode.value='manual';changedAssemblySettings();viewer.frame();
  };
  fusionBalance.oninput = () => { get('fusion-balance-value').textContent = `${(1+(.5-fusionBalance.valueAsNumber)*.6).toFixed(2)}× / ${(1+(fusionBalance.valueAsNumber-.5)*.6).toFixed(2)}×`; };
  button('zoom-in').onclick = () => viewer.zoom(.8);
  button('zoom-out').onclick = () => viewer.zoom(1.25);
  button('frame').onclick = () => viewer.frame();
  button('center-selection').onclick = () => viewer.frame('orbit',true);
  button('front-view').onclick = () => viewer.frame('front');
  button('side-view').onclick = () => viewer.frame('side');
  button('top-view').onclick = () => viewer.frame('top');
  button('compare').onclick = () => {
    if (onlineKey) return;
    if (comparing) { open(participant); return; }
    if (!pieces.A.length || !pieces.B.length) {
      status.textContent = 'Añade una pieza a cada taller para comparar las dos obras.';
      return;
    }
    clearPreview(); cancelPlacement();
    discardPendingFusion();
    combined = editingFusion = false; comparing = true;
    useNavigation(false);
    status.textContent = 'Comparación de las obras originales A y B.';
    refresh(); viewer.frame('front');
  };
  isolateToggle.onclick = () => { isolated = !isolated; refresh(); viewer.frame(); };
  // Restore the last edited joint work only when both source histories
  // return to the exact frames from before clearing the workshop.
  let clearedFusion: {A: WorkshopSnapshot; B: WorkshopSnapshot; encoded: string}|undefined;
  button('sculpt-clear-all').onclick=()=>{
    if(!individual()||pendingBase||cutActive||booleanActive||!pieces[participant].length||protectedObjects())return;
    const warning=!onlineKey&&editedFusion?' También se quitarán los retoques de la unión.':'';
    const owner = onlineKey ? 'de tu escultura' : 'del escultor '+participant;
    if(!confirm('¿Borrar todas las piezas '+owner+'? Puedes deshacer el borrado de las piezas.'+warning))return;
    if(!onlineKey&&editedFusion)clearedFusion={A:histories.A.current,B:histories.B.current,encoded:fusionHistory.current.encoded};
    pieces[participant].length=0;
    setSelected([]);isolated=false;tool='orbit';
    register();refresh();
  };
  removeButton.onclick = () => {
    if (!guardComponents()) return;
    const ids = new Set(selections[participant]);
    if (!ids.size) return;
    const project = pieces[participant];
    const remaining=project.filter(piece => !ids.has(piece.id));
    const removed=project.length-remaining.length;
    if(!removed)return;
    project.splice(0, project.length, ...remaining);
    setSelected([]);
    isolated = false; tool = remaining.length?'select':'orbit'; multiSelect=false;
    useNavigation(false);
    if(!register())return;
    refresh();
    status.textContent=removed===1?'Pieza eliminada. Puedes deshacer.':`${removed} piezas eliminadas. Puedes deshacer.`;
  };

  function stepHistory(redo: boolean) {
    if(viewer.hasActiveStroke()){ viewer.cancelStroke(); return; }
    workshopEpoch++;
    clearPreview(); cancelPlacement();
    if (editingFusion) {
      const next = redo ? fusionHistory.redo() : fusionHistory.undo();
      if (!next) return;
      editedFusion = decodePieces(next.encoded)[0];
      discardPendingFusion();
      saveEditedFusion(); refreshFusion();
      return;
    }
    if (!individual()) return;
    const next = redo ? histories[participant].redo() : histories[participant].undo();
    if (!next) return;
    restoreSource(participant, next);
    invalidateFusion();
    if(!onlineKey && clearedFusion && histories.A.current===clearedFusion.A && histories.B.current===clearedFusion.B){
      editedFusion=decodePieces(clearedFusion.encoded)[0];
      fusionHistory=new WorkshopHistory(fusionSnapshot());
      saveEditedFusion();
    }
    if (!selection[participant]) { isolated = false; tool = 'orbit'; }
    save(participant); refresh();
  }
  undoButton.onclick = () => stepHistory(false);
  redoButton.onclick = () => stepHistory(true);

  document.addEventListener('keydown', event => {
    const studio=get('sculpt');
    if (studio.hidden || studio.closest('[inert]') || event.defaultPrevented || event.repeat || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.matches('input,textarea,select') || target.isContentEditable || (target !== document.body && !target.closest('#sculpt')))) return;
    if(event.key==='Escape'&&viewer.hasActiveStroke()){viewer.cancelStroke();event.preventDefault();return;}
    if (event.key === 'Escape' && (pendingBase || booleanActive || cutActive)) {
      clearPreview(); cancelPlacement(); refresh(); status.textContent = 'Operación cancelada.';
      event.preventDefault(); return;
    }
    if (event.key === 'Escape' && individual() && tool === 'select') { clearSelection(); event.preventDefault(); return; }
    if (!(event.ctrlKey || event.metaKey)) return;
    if(viewer.hasActiveStroke())return;
    if (!individual() || cutActive || booleanActive || pendingBase) {
      if (!editingFusion) return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z' && (individual() || editingFusion)) { stepHistory(event.shiftKey); event.preventDefault(); }
    else if (key === 'y' && (individual() || editingFusion)) { stepHistory(true); event.preventDefault(); }
    else if (individual() && !cutActive && !booleanActive) {
      if (key === 'a') { selectAll(); event.preventDefault(); }
      if (key === 'g') { button(event.shiftKey ? 'ungroup-pieces' : 'group-pieces').click(); event.preventDefault(); }
      if (key === 'c' && selectedPieces().length) { copySelection(); event.preventDefault(); }
      if (key === 'v' && clipboard.length) { pastePieces(clipboard, event.shiftKey); event.preventDefault(); }
      if (key === 'd' && selectedPieces().length) { pastePieces(selectedPieces()); event.preventDefault(); }
    }
  });

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  saveButton.onclick = () => {
    if(!guardComponents())return;
    download(new Blob([encodePieces(pieces[participant])], {type: 'application/json'}), `shadowverse-escultura-${participant}.json`);
  };
  button('export-selection').onclick = () => {
    if(!guardComponents())return;
    const selected = selectedPieces();
    if (!selected.length) return;
    download(new Blob([encodePieces(selected)], {type: 'application/json'}), 'shadowverse-componentes.json');
  };
  button('export-selection-stl').onclick = () => {
    if(!guardComponents())return;
    const selected = selectedPieces();
    const height = input('selection-height');
    if (!selected.length || !height.reportValidity()) return;
    try {
      const surface = selectionSurface(selected);
      const report=inspectPrint(surface,height.valueAsNumber);
      if(!report.ok)throw new Error(report.errors.join(' '));
      download(new Blob([stlOf(surface, height.valueAsNumber)], {type: 'model/stl'}), 'shadowverse-seleccion.stl');
      status.textContent = 'STL descargado. Revisa el espesor y la geometría en el laminador.';
    } catch (error) { status.textContent = errorText(error, 'No se pudo exportar la selección.'); }
  };
  function showPrintReport(report:PrintReport){
    printReport.hidden=false;
    const [x,y,z]=report.dimensionsMm.map(n=>n.toFixed(1));
    printReport.textContent=report.ok
      ? `Malla cerrada · ${x} × ${y} × ${z} mm · ${report.triangles.toLocaleString('es-CO')} triángulos. ${report.warnings.join(' ')}`
      : report.errors.join(' ');
  }
  let printWorker:Worker|undefined;
  printButton.onclick=()=>{
    const height=input('assembly-height');
    if(!fusedSurface||!height.reportValidity())return;
    const surface=fusedSurface,mm=height.valueAsNumber,basic=inspectPrint(surface,mm);
    printWorker?.terminate();printWorker=undefined;
    showPrintReport(basic);if(!basic.ok)return;
    const current=()=>fusedSurface===surface&&height.valueAsNumber===mm&&!printReport.hidden;
    printReport.textContent+=' Estimando espesor y apoyo…';
    try{
      const worker=new Worker(new URL('./print-analysis-worker.ts',import.meta.url),{type:'module'});printWorker=worker;
      const finish=()=>{worker.terminate();if(printWorker===worker)printWorker=undefined;};
      worker.onerror=()=>{if(current()){showPrintReport(basic);printReport.textContent+=' No se pudo estimar el apoyo y el espesor.';}finish();};
      worker.onmessage=(event:MessageEvent<{report?:PrintAnalysis;error?:string}>)=>{
        if(current()){showPrintReport(basic);const r=event.data.report;
          if(r)printReport.textContent+=` Apoyo convexo aproximado: ${r.supportAreaMm2.toFixed(1)} mm²; margen de masa: ${r.supportMarginMm===null?'indeterminado':r.supportMarginMm.toFixed(1)+' mm'}. Tramo mínimo muestreado: ${r.minSampleMm===null?'indeterminado':r.minSampleMm.toFixed(2)+' mm'} (${r.sampledSpans} tramos). ${r.warnings.join(' ')} Estimaciones orientativas, no certificación de impresión.`;
          else printReport.textContent+=' '+(event.data.error??'No se pudo estimar la impresión.');
        }finish();
      };
      worker.postMessage({surface,height:mm});
    }catch{showPrintReport(basic);printReport.textContent+=' No se pudo iniciar el análisis avanzado.';}
  };
  input('assembly-height').addEventListener('input',()=>{printWorker?.terminate();printWorker=undefined;printReport.hidden=true;});
  stlButton.onclick = () => {
    const height = input('assembly-height');
    if (!fusedSurface || !height.reportValidity()) return;
    try {
      const report=inspectPrint(fusedSurface,height.valueAsNumber);showPrintReport(report);
      if(!report.ok)throw new Error(report.errors.join(' '));
      const model = stlOf(fusedSurface, height.valueAsNumber);
      download(new Blob([model], {type: 'model/stl'}), 'shadowverse-esculturas.stl');
      status.textContent = 'STL descargado. Revisa el encaje y el espesor en el laminador.';
    } catch (error) { status.textContent = errorText(error, 'No se pudo exportar el conjunto.'); }
  };
  const importScope=()=>({owner:participant,project:pieces[participant],scope:onlineKey,epoch:workshopEpoch});
  let pendingImport:ReturnType<typeof importScope>|undefined;
  button('import-part').onclick = () => {
    if(!guardComponents())return;
    pendingImport=importScope();
    fileInput.click();
  };
  fileInput.addEventListener('cancel',()=>{pendingImport=undefined;});
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    const {owner,project,scope,epoch}=pendingImport??importScope();
    pendingImport=undefined;
    if (!file || !guardComponents() || epoch!==workshopEpoch || scope!==onlineKey || owner!==participant || project!==pieces[owner]) return;
    // File.text() is asynchronous: a room or author switch, hiding the studio
    // or restoring history must not apply a late import to another draft.
    try {
      if (file.size > workshopFileLimit) throw new Error('El archivo es demasiado grande.');
      const source=decodePieces(await file.text());
      if (epoch!==workshopEpoch || scope!==onlineKey || owner!==participant || project!==pieces[owner] || !guardComponents()) return;
      const imported=prepareComponentCopies(project,source,true,onlineKey?decodeOnlineSculpture:undefined);
      project.push(...imported);
      setSelected(imported.map(piece => piece.id));
      tool='translate';isolated=false;
      if(!register())return;
      refresh(); viewer.frame();
      status.textContent=onlineKey?'Piezas añadidas a tu escultura.':`Piezas añadidas al taller ${owner}.`;
    } catch (error) {
      if(epoch===workshopEpoch && scope===onlineKey && owner===participant)
        status.textContent=errorText(error,'No se pudo leer la escultura.');
    }
  };

  function setOnlineRoom(key?: string, reload=false) {
    if (onlineKey === key && !reload) return;
    viewer.cancelStroke();
    if (!onlineKey) { localParticipant = participant; localClipboard = clipboard; }
    if (key && (onlineProjects?.key !== key || reload)) {
      let ownPieces: Piece[] = [];
      try {
        const raw = readDraftData(key);
        if (raw) ownPieces = decodePieces(raw);
      } catch { status.textContent = 'No se pudo recuperar la escultura de esta partida.'; }
      const first = ownPieces[0]?.id ?? null;
      const selected = first ? [first] : [];
      onlineProjects = { key, data: { pieces: { A: ownPieces, B: [] },
        selections: { A: selected, B: [] }, selection: { A: first, B: null },
        histories: { A: new WorkshopHistory({ encoded: encodePieces(ownPieces), selected }),
          B: new WorkshopHistory({ encoded: encodePieces([]), selected: [] }) } } };
    }
    const project = key && onlineProjects ? onlineProjects.data : localProjects;
    ({ pieces, selections, selection, histories } = project);
    onlineKey = key;
    objectStates={A:new SculptObjectState(),B:new SculptObjectState()};
    clipboard = key ? [] : localClipboard;
    open(key ? 'A' : localParticipant);
  }

  /** Only committed geometry belonging to this exact local room key is sealed.
   * A pointer gesture, pending cut/boolean/placement, and local A/B projects
   * must never leak into the submitted sculpture. */
  function captureOnlineProject(key: string): string | undefined {
    if (!onlineKey || key !== onlineKey || participant !== 'A' || !individual()) return;
    if (pendingBase || cutActive || booleanActive) throw Error('Confirma o cancela la herramienta pendiente antes de entregar.');
    if (viewer.hasActiveStroke()) throw Error('Termina el gesto antes de entregar.');
    if (!pieces.A.length) return;
    const encoded = encodePieces(pieces.A);
    if (encoded !== histories.A.current.encoded) throw Error('Termina el gesto antes de entregar.');
    // Validate the stricter online size/cell budget before starting the request.
    decodeOnlineSculpture(encoded);
    save('A');
    return encoded;
  }

  function restoreOnlineDraft(key:string,payload:string,expected:string|null):boolean{
    if(key!==onlineKey||viewer.hasActiveStroke()||pendingBase||cutActive||booleanActive)return false;
    if(readDraftData(key)!==expected)return false;
    decodePieces(payload);
    writeDraftData(key,payload);
    setOnlineRoom(key,true);
    return true;
  }
  refresh();
  viewer.frame();
  return { setOnlineRoom, captureOnlineProject, restoreOnlineDraft };
}
