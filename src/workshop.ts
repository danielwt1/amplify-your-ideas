import { clayVolume, decodePieces, encodePieces, joinedPiece, newPiece, pieceLimit, shapes, workshopFileLimit, type Participant, type Piece, type Shape } from './sculpture.ts';
import { bindReveal } from './reveal.ts';
import { mountViewer, type Tool } from './viewer.ts';
import { assemble } from './assembly.ts';
import { countComponents } from './geometry.ts';
import { claySurface } from './clay-surface.ts';
import { checkSurface, roundSurface, stlOf, type Surface } from './mesh.ts';

export function startWorkshop() {
  function get<T extends HTMLElement>(id: string): T { return document.getElementById(id) as T; }
  const host = get('viewer');
  const result = get('sculpt-work');
  const showResultPane = bindReveal(result);
  if (host.querySelector('canvas')) return;
  const status = get('sculpt-status');
  const chooser = get<HTMLSelectElement>('piece');
  const radius = get<HTMLInputElement>('clay-radius');
  const navigation = get<HTMLButtonElement>('navigate');
  const gap = get<HTMLInputElement>('gap');
  const fileInput = get<HTMLInputElement>('part-file');
  const isolateToggle = get<HTMLButtonElement>('isolate');
  const removeButton = get<HTMLButtonElement>('remove-piece');
  const undoButton = get<HTMLButtonElement>('sculpt-undo');
  const addClay = get<HTMLButtonElement>('sculpt-add');
  const carve = get<HTMLButtonElement>('sculpt-carve');
  const finishFusion = get<HTMLButtonElement>('finish-fusion');
  const saveButton = get<HTMLButtonElement>('export-part');
  const stlButton = get<HTMLButtonElement>('assembly-stl');
  const roundSculpture = get<HTMLInputElement>('round-sculpture');
  const settingsKey = 'shadowverse-assembly-settings-v1';
  const fusionDraftKey = 'shadowverse-sculpted-fusion-v1';
  const fusionRadius = get<HTMLInputElement>('fusion-radius');
  const editFusion = get<HTMLButtonElement>('edit-fusion');
  const joinWorkshop = get<HTMLButtonElement>('join-workshop');
  const poseInputs = ['pose-x', 'pose-y', 'pose-z'].map(id => get<HTMLInputElement>(id));
  const emptyState = get('sculpt-empty');
  const toolButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  const shapeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-shape]')];
  const participants = ['A', 'B'] as const;
  const storageKey = (id: Participant) => `shadowverse-sculptor-${id}-v1`;
  const pieces: Record<Participant, Piece[]> = { A: [], B: [] };
  const undo: Record<Participant, Array<() => void>> = { A: [], B: [] };
  const selection: Record<Participant, string | null> = { A: null, B: null };
  let participant: Participant = 'A';
  let combined = false;
  let comparing = false;
  let isolated = false;
  let tool: Tool = 'orbit';
  let navigating = false;
  let fusedSurface: Surface | undefined;
  let assembly: ReturnType<typeof assemble> | undefined;
  let editedFusion: Piece | undefined;
  let editingFusion = false;
  let fusionTool: Tool = 'add';
  const fusionHistory: Array<() => void> = [];

  try {
    const raw = localStorage.getItem(settingsKey);
    if (raw) {
      const settings = JSON.parse(raw);
      if (typeof settings.gap === 'number' && Number.isFinite(settings.gap)) gap.value = String(settings.gap);
      roundSculpture.checked = settings.rounded === true;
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
  const viewer = mountViewer(host, id => {
    if (editingFusion) return;
    selection[participant] = id;
    refresh();
  }, register);

  function useNavigation(active: boolean) {
    navigating = active;
    viewer.setNavigation(active);
    syncViewerTools();
  }

  function syncViewerTools() {
    result.classList.toggle('editing-fusion', editingFusion);
    const individual = !combined && !comparing;
    const canSculpt = editingFusion || (individual && Boolean(selection[participant]));
    const currentTool = editingFusion ? fusionTool : individual ? tool : 'orbit';
    const hasBrush = canSculpt && (currentTool === 'add' || currentTool === 'carve');
    const activeBrush = hasBrush && !navigating;
    navigation.setAttribute('aria-pressed', String(navigating));
    addClay.disabled = carve.disabled = !canSculpt;
    addClay.setAttribute('aria-pressed', String(activeBrush && currentTool === 'add'));
    carve.setAttribute('aria-pressed', String(activeBrush && currentTool === 'carve'));
    undoButton.disabled = editingFusion ? !fusionHistory.length : !individual || !undo[participant].length;
    finishFusion.hidden = !editingFusion;
    get('clay-radius-field').hidden = !hasBrush || editingFusion;
    get('fusion-radius-field').hidden = !hasBrush || !editingFusion;
    get('camera-hint').hidden = !hasBrush;
    const labels: Record<Tool, string> = { orbit: 'Moviendo cámara', translate: 'Moviendo pieza',
      rotate: 'Girando pieza', scale: 'Escalando pieza', add: 'Editando arcilla', carve: 'Tallando' };
    get('interaction-mode').textContent = navigating || !canSculpt ? labels.orbit : labels[currentTool];
  }

  function showToolbarOnMobile() {
    if (window.matchMedia('(max-width: 760px)').matches) get('sculpt-toolbar').scrollIntoView({ block: 'nearest' });
  }

  navigation.onclick = () => useNavigation(!navigating);

  function save(id: Participant) {
    try { localStorage.setItem(storageKey(id), encodePieces(pieces[id])); }
    catch { status.textContent = 'No se pudo guardar el borrador en este navegador. Puedes guardar un archivo.'; }
  }

  function saveEditedFusion() {
    try {
      if (editedFusion) localStorage.setItem(fusionDraftKey, encodePieces([editedFusion]));
      else localStorage.removeItem(fusionDraftKey);
    } catch { status.textContent = 'No se pudo guardar la unión. Sigue disponible durante esta sesión.'; }
  }

  function invalidateFusion() {
    if (!editedFusion) return;
    editedFusion = undefined;
    fusionHistory.length = 0;
    saveEditedFusion();
  }

  function register(restore: () => void) {
    if (editingFusion) {
      fusionHistory.push(restore);
      if (fusionHistory.length > 30) fusionHistory.shift();
      syncViewerTools();
      saveEditedFusion();
      return;
    }
    const history = undo[participant];
    history.push(restore);
    if (history.length > 30) history.shift();
    syncViewerTools();
    save(participant);
    syncPoseInputs();
  }

  function composedParts() {
    return participants.flatMap(owner => pieces[owner].map(piece => ({
      participant: owner, piece, offset: (owner === 'A' ? -1 : 1) * gap.valueAsNumber / 2,
    })));
  }

  function refreshFusion() {
    fusedSurface = undefined;
    syncViewerTools();
    stlButton.disabled = true;
    assembly = undefined;
    get('reset-fusion').hidden = !editedFusion || editingFusion;
    editFusion.hidden = editingFusion;
    editFusion.disabled = true;
    editFusion.textContent = editedFusion ? 'Seguir moldeando unión' : 'Moldear unión';
    gap.disabled = Boolean(editedFusion);
    roundSculpture.disabled = Boolean(editedFusion);
    if (editingFusion && editedFusion) {
      viewer.update({ entries: [{ participant: 'A', piece: editedFusion, offset: 0 }],
        selected: editedFusion.id, combined: false, tool: fusionTool, radius: fusionRadius.valueAsNumber });
      return;
    }

    try {
      let lattice: Surface, pitch: number, origin: number[];
      let connected = true;
      if (editedFusion?.clay && editedFusion.grid) {
        const volume = clayVolume(editedFusion.clay, editedFusion.grid);
        connected = countComponents(volume) === 1;
        lattice = claySurface(volume);
        pitch = editedFusion.grid.pitch;
        origin = editedFusion.position.map((value, i) => value + editedFusion!.grid!.origin[i]);
      } else {
        assembly = assemble(composedParts());
        ({ surface: lattice, pitch, origin } = assembly);
      }
      editFusion.disabled = false;
      const surface = !editedFusion && roundSculpture.checked ? roundSurface(lattice) : lattice;
      const display: Surface = {
        indices: surface.indices,
        positions: surface.positions.map((value, i) => value * pitch + origin[i % 3]),
      };
      viewer.showSurface(display, undefined, Boolean(editedFusion) || roundSculpture.checked);
      if (connected && checkSurface(surface)) {
        fusedSurface = surface;
        stlButton.disabled = false;
        status.textContent = editedFusion
          ? 'Fusión moldeada. Restablecer unión vuelve a usar las figuras actuales de A y B.'
          : 'Fusión lista. Estás viendo una sola malla.';
      } else {
        status.textContent = editedFusion
          ? 'La unión tiene cortes o contactos estrechos. Añade arcilla para conectarla antes de exportar.'
          : 'La malla está unida, pero hay un contacto demasiado estrecho para exportar. Ajusta el encaje o añade arcilla.';
      }
    } catch (error) {
      viewer.showSurface();
      status.textContent = error instanceof Error ? error.message : 'No se pudo fusionar la escultura.';
    }
  }

  function editablePose() {
    const piece = pieces[participant].find(entry => entry.id === selection[participant]);
    if (!piece) return;
    switch (tool) {
      case 'translate': return { piece, key: 'position' as const, values: piece.position, min: -30, max: 30, factor: 1 };
      case 'rotate': return { piece, key: 'rotation' as const, values: piece.rotation, min: -180, max: 180, factor: 180 / Math.PI };
      case 'scale': return { piece, key: 'scale' as const, values: piece.scale, min: .1, max: 8, factor: 1 };
    }
  }

  function syncPoseInputs() {
    const pose = editablePose();
    get('pose-inputs').hidden = !pose;
    if (!pose) return;
    poseInputs.forEach((input, i) => {
      input.min = String(pose.min);
      input.max = String(pose.max);
      input.value = String(Math.round(pose.values[i] * pose.factor * 1000) / 1000);
    });
  }

  poseInputs.forEach((input, i) => {
    input.onchange = () => {
      const pose = editablePose();
      if (!pose || !Number.isFinite(input.valueAsNumber)) { syncPoseInputs(); return; }
      const before = pose.values[i];
      const value = Math.max(pose.min, Math.min(pose.max, input.valueAsNumber)) / pose.factor;
      pose.values[i] = value;
      if (value !== before) register(() => { pose.piece[pose.key][i] = before; });
      refresh();
    };
  });

  function refresh() {
    const id = selection[participant];
    const entries = pieces[participant].filter(piece => !isolated || piece.id === id)
      .map(piece => ({ participant, piece, offset: 0 }));

    get('sculpt-edit').hidden = combined || comparing;
    get('sculpt-primitives').hidden = combined || comparing;
    emptyState.hidden = combined || comparing || pieces[participant].length > 0;
    get('compare').setAttribute('aria-pressed', String(comparing));
    get('assembly').hidden = !combined;
    get('sculpt-reveal-header').hidden = get('sculpt-reveal-tabs').hidden = get('sculpt-source-list').hidden = !combined;
    result.classList.toggle('has-reveal', combined);
    for (const owner of participants) get(`work-${owner.toLowerCase()}`).setAttribute('aria-pressed', String(!combined && !comparing && participant === owner));
    get('combine').setAttribute('aria-pressed', String(combined));
    chooser.replaceChildren(new Option('Selecciona una pieza', ''));
    pieces[participant].forEach((piece, i) => chooser.add(new Option(`${piece.grid ? 'Unión' : shapes[piece.shape]} ${i + 1}`, piece.id)));
    chooser.value = id ?? '';
    get('piece-inspector').hidden = !id;
    syncPoseInputs();
    isolateToggle.setAttribute('aria-pressed', String(isolated));
    isolateToggle.disabled = removeButton.disabled = !id;
    saveButton.disabled = !pieces[participant].length;
    joinWorkshop.disabled = pieces[participant].length < 2;
    for (const button of toolButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      button.disabled = !id;
    }
    syncViewerTools();
    if (combined) refreshFusion();
    else if (comparing) {
      const comparison = participants.flatMap(owner => pieces[owner].map(piece => ({
        participant: owner, piece, offset: owner === 'A' ? -2 : 2,
      })));
      viewer.update({ entries: comparison, selected: null, combined: true, tool: 'orbit', radius: radius.valueAsNumber });
    } else viewer.update({ entries, selected: id, combined: false, tool, radius: radius.valueAsNumber });
  }

  function open(id: Participant) {
    participant = id;
    combined = comparing = isolated = editingFusion = false;
    showResultPane('result');
    tool = 'orbit';
    useNavigation(false);
    status.textContent = pieces[id].length ? '' : 'Añade una figura para empezar tu escultura.';
    refresh();
    viewer.frame();
  }
  for (const owner of participants) {
    get(`work-${owner.toLowerCase()}`).onclick = () => open(owner);
    get(`sculpt-edit-${owner.toLowerCase()}`).onclick = () => {
      open(owner);
      get(`work-${owner.toLowerCase()}`).focus();
    };
  }

  function previewContributions() {
    for (const owner of participants) {
      viewer.previewPieces(get<HTMLCanvasElement>(`sculpt-preview-${owner.toLowerCase()}`), pieces[owner], owner);
    }
  }

  get('combine').onclick = () => {
    if (!editedFusion && (!pieces.A.length || !pieces.B.length)) {
      status.textContent = 'Cada escultor necesita al menos una pieza para juntar las dos obras.';
      return;
    }
    combined = true;
    comparing = false;
    useNavigation(false);
    showResultPane('result');
    refresh();
    viewer.frame();
    previewContributions();
    get('sculpt-result-title').focus({ preventScroll: true });
  };

  get('start-sphere').onclick = () => shapeButtons.find(button => button.dataset.shape === 'sphere')?.click();
  for (const button of shapeButtons) button.onclick = () => {
    const project = pieces[participant];
    if (project.length >= pieceLimit) { status.textContent = 'Alcanzaste el límite de 24 piezas.'; return; }
    const piece = newPiece(button.dataset.shape as Shape, project.length);
    project.push(piece);
    selection[participant] = piece.id;
    isolated = false;
    tool = 'translate';
    status.textContent = `${shapes[piece.shape]} añadida. Arrastra los controles del visor para mover la pieza.`;
    register(() => { project.splice(project.indexOf(piece), 1); });
    refresh();
    if (project.length === 1) viewer.frame();
    showToolbarOnMobile();
  };

  joinWorkshop.onclick = () => {
    const project = pieces[participant];
    const original = project.slice();
    const previous = selection[participant];
    try {
      const { volume, origin, pitch } = assemble(original.map(piece => ({ piece, offset: 0 })));
      const piece = joinedPiece(volume, origin, pitch);
      project.splice(0, project.length, piece);
      selection[participant] = piece.id;
      isolated = false;
      tool = 'add';
      useNavigation(false);
      register(() => {
        project.splice(0, project.length, ...original);
        selection[participant] = previous;
      });
      refresh();
      viewer.frame();
      showToolbarOnMobile();
      status.textContent = 'Las figuras unidas son una pieza de arcilla. Puedes moldearla o deshacer la unión.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'No se pudieron unir las figuras.';
    }
  };
  editFusion.onclick = () => {
    if (!editedFusion && assembly) editedFusion = joinedPiece(assembly.volume, assembly.origin, assembly.pitch);
    if (!editedFusion) return;
    editingFusion = true;
    showResultPane('result');
    fusionTool = 'add';
    useNavigation(false);
    refreshFusion();
    saveEditedFusion();
    showToolbarOnMobile();
    status.textContent = 'La unión está lista para esculpir. Usa la rueda o Acercar y Alejar para cambiar el zoom.';
  };
  finishFusion.onclick = () => { editingFusion = false; useNavigation(false); refreshFusion(); };
  get('reset-fusion').onclick = () => { invalidateFusion(); refreshFusion(); };
  function selectBrush(brush: 'add' | 'carve') {
    if (editingFusion) fusionTool = brush;
    else tool = brush;
    useNavigation(false);
    status.textContent = 'Arrastra el pincel sobre la pieza seleccionada.';
    refresh();
  }
  addClay.onclick = () => selectBrush('add');
  carve.onclick = () => selectBrush('carve');
  fusionRadius.oninput = refreshFusion;

  chooser.onchange = () => {
    selection[participant] = chooser.value || null;
    if (!chooser.value) { isolated = false; tool = 'orbit'; }
    refresh();
  };
  for (const button of toolButtons) button.onclick = () => {
    tool = button.dataset.tool as Tool;
    useNavigation(false);
    status.textContent = '';
    refresh();
  };
  radius.oninput = refresh;
  function saveAssemblySettings() {
    refreshFusion();
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ gap: gap.valueAsNumber, rounded: roundSculpture.checked }));
    } catch { status.textContent += ' No se pudieron guardar los ajustes en este navegador.'; }
  }
  gap.oninput = refreshFusion;
  gap.onchange = roundSculpture.onchange = saveAssemblySettings;
  get('zoom-in').onclick = () => viewer.zoom(.8);
  get('zoom-out').onclick = () => viewer.zoom(1.25);
  get('frame').onclick = () => viewer.frame();
  get('front-view').onclick = () => viewer.frame('front');
  get('side-view').onclick = () => viewer.frame('side');
  get('compare').onclick = () => {
    if (comparing) { open(participant); return; }
    if (!pieces.A.length || !pieces.B.length) {
      status.textContent = 'Añade una pieza a cada taller para comparar las dos obras.';
      return;
    }
    combined = editingFusion = false;
    comparing = true;
    useNavigation(false);
    status.textContent = 'Comparación de las obras originales A y B.';
    refresh();
    viewer.frame('front');
  };
  isolateToggle.onclick = () => { isolated = !isolated; refresh(); viewer.frame(); };
  removeButton.onclick = () => {
    const project = pieces[participant];
    const index = project.findIndex(piece => piece.id === selection[participant]);
    if (index < 0) return;
    const [piece] = project.splice(index, 1);
    selection[participant] = null;
    isolated = false;
    tool = 'orbit';
    register(() => { project.splice(index, 0, piece); });
    refresh();
  };
  undoButton.onclick = () => {
    if (editingFusion) {
      fusionHistory.pop()?.();
      saveEditedFusion();
      refreshFusion();
      return;
    }
    undo[participant].pop()?.();
    if (!pieces[participant].some(piece => piece.id === selection[participant])) {
      selection[participant] = null;
      isolated = false;
      tool = 'orbit';
    }
    save(participant);
    refresh();
  };

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  saveButton.onclick = () => {
    download(new Blob([encodePieces(pieces[participant])], { type: 'application/json' }), `shadowverse-escultura-${participant}.json`);
  };
  stlButton.onclick = () => {
    const height = get<HTMLInputElement>('assembly-height');
    if (!fusedSurface || !height.reportValidity()) return;
    try {
      const model = stlOf(fusedSurface, height.valueAsNumber);
      download(new Blob([model], { type: 'model/stl' }), 'shadowverse-esculturas.stl');
      status.textContent = 'STL descargado. Revisa el encaje y el espesor en el laminador.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'No se pudo exportar el conjunto.';
    }
  };
  get('import-part').onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    const owner = participant;
    const project = pieces[owner];
    fileInput.value = '';
    if (!file) return;
    try {
      if (file.size > workshopFileLimit) throw new Error('El archivo es demasiado grande.');
      const imported = decodePieces(await file.text());
      if (!imported.length) throw new Error('El archivo no trae piezas.');
      if (project.length + imported.length > pieceLimit) throw new Error('El taller admite hasta 24 piezas.');
      for (const piece of imported) piece.id = crypto.randomUUID();
      project.push(...imported);
      const importedIds = new Set(imported.map(piece => piece.id));
      const restore = () => {
        for (let i = project.length - 1; i >= 0; i--) if (importedIds.has(project[i].id)) project.splice(i, 1);
      };
      if (owner === participant) {
        register(restore);
        status.textContent = `Piezas añadidas al taller ${owner}.`;
        refresh();
        viewer.frame();
      } else {
        undo[owner].push(restore);
        save(owner);
        if (combined) { refreshFusion(); previewContributions(); }
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'No se pudo leer la escultura.';
    }
  };

  refresh();
  viewer.frame();
}
