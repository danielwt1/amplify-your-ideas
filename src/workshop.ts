import { decodePieces, encodePieces, newPiece, pieceLimit, shapes, type Participant, type Piece, type Shape } from './sculpture.ts';
import { mountViewer, type Tool } from './viewer.ts';
import { assemble } from './assembly.ts';
import { checkSurface, roundSurface, stlOf, type Surface } from './mesh.ts';

export function startWorkshop() {
  function get<T extends HTMLElement>(id: string): T { return document.getElementById(id) as T; }
  const host = get('viewer');
  if (host.querySelector('canvas')) return;
  const status = get('sculpt-status');
  const chooser = get<HTMLSelectElement>('piece');
  const radius = get<HTMLInputElement>('clay-radius');
  const gap = get<HTMLInputElement>('gap');
  const fileInput = get<HTMLInputElement>('part-file');
  const isolateToggle = get<HTMLButtonElement>('isolate');
  const removeButton = get<HTMLButtonElement>('remove-piece');
  const undoButton = get<HTMLButtonElement>('sculpt-undo');
  const saveButton = get<HTMLButtonElement>('export-part');
  const stlButton = get<HTMLButtonElement>('assembly-stl');
  const roundSculpture = get<HTMLInputElement>('round-sculpture');
  const settingsKey = 'shadowverse-assembly-settings-v1';
  const poseInputs = ['pose-x', 'pose-y', 'pose-z'].map(id => get<HTMLInputElement>(id));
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
  let fusedSurface: Surface | undefined;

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
  const viewer = mountViewer(host, id => {
    selection[participant] = id;
    refresh();
  }, register);

  function save(id: Participant) {
    try { localStorage.setItem(storageKey(id), encodePieces(pieces[id])); }
    catch { status.textContent = 'No se pudo guardar el borrador en este navegador. Puedes guardar un archivo.'; }
  }

  function register(restore: () => void) {
    const history = undo[participant];
    history.push(restore);
    if (history.length > 30) history.shift();
    undoButton.disabled = false;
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
    stlButton.disabled = true;
    try {
      const { surface: lattice, pitch, origin } = assemble(composedParts());
      const surface = roundSculpture.checked ? roundSurface(lattice) : lattice;
      const display: Surface = {
        indices: surface.indices,
        positions: surface.positions.map((value, i) => value * pitch + origin[i % 3]),
      };
      viewer.showSurface(display, undefined, roundSculpture.checked);
      if (checkSurface(surface)) {
        fusedSurface = surface;
        stlButton.disabled = false;
        status.textContent = 'Fusión lista. Estás viendo una sola malla.';
      } else {
        status.textContent = 'La malla está unida, pero hay un contacto demasiado estrecho para exportar. Ajusta el encaje.';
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
    get('compare').setAttribute('aria-pressed', String(comparing));
    get('assembly').hidden = !combined;
    for (const owner of participants) get(`work-${owner.toLowerCase()}`).setAttribute('aria-pressed', String(!combined && !comparing && participant === owner));
    get('combine').setAttribute('aria-pressed', String(combined));
    chooser.replaceChildren(new Option('Selecciona una pieza', ''));
    pieces[participant].forEach((piece, i) => chooser.add(new Option(`${shapes[piece.shape]} ${i + 1}`, piece.id)));
    chooser.value = id ?? '';
    syncPoseInputs();
    isolateToggle.setAttribute('aria-pressed', String(isolated));
    isolateToggle.disabled = removeButton.disabled = !id;
    undoButton.disabled = !undo[participant].length;
    saveButton.disabled = !pieces[participant].length;
    for (const button of toolButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      button.disabled = button.dataset.tool !== 'orbit' && !id;
    }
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
    combined = comparing = isolated = false;
    tool = 'orbit';
    status.textContent = pieces[id].length ? '' : 'Añade una figura para empezar tu escultura.';
    refresh();
    viewer.frame();
  }
  for (const owner of participants) get(`work-${owner.toLowerCase()}`).onclick = () => open(owner);

  get('combine').onclick = () => {
    if (!pieces.A.length || !pieces.B.length) {
      status.textContent = 'Cada escultor necesita al menos una pieza para juntar las dos obras.';
      return;
    }
    combined = true;
    comparing = false;
    refresh();
    viewer.frame();
  };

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
  };

  chooser.onchange = () => {
    selection[participant] = chooser.value || null;
    if (!chooser.value) { isolated = false; tool = 'orbit'; }
    refresh();
  };
  for (const button of toolButtons) button.onclick = () => {
    tool = button.dataset.tool as Tool;
    status.textContent = tool === 'add' || tool === 'carve' ? 'Arrastra el pincel sobre la pieza seleccionada.' : '';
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
  get('frame').onclick = () => viewer.frame();
  get('front-view').onclick = () => viewer.frame('front');
  get('side-view').onclick = () => viewer.frame('side');
  get('compare').onclick = () => {
    if (comparing) { open(participant); return; }
    if (!pieces.A.length || !pieces.B.length) {
      status.textContent = 'Añade una pieza a cada taller para comparar las dos obras.';
      return;
    }
    combined = false;
    comparing = true;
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
      if (file.size > 600_000) throw new Error('El archivo es demasiado grande.');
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
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'No se pudo leer la escultura.';
    }
  };

  refresh();
  viewer.frame();
}
