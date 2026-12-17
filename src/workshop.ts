import { decodePieces, encodePieces, newPiece, pieceLimit, shapes, type Participant, type Piece, type Shape } from './sculpture.ts';
import { mountViewer, type Tool } from './viewer.ts';
import { assemble } from './assembly.ts';
import { checkSurface, stlOf, type Surface } from './mesh.ts';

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
  const toolButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  const shapeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-shape]')];
  const participants = ['A', 'B'] as const;
  const storageKey = (id: Participant) => `shadowverse-sculptor-${id}-v1`;
  const pieces: Record<Participant, Piece[]> = { A: [], B: [] };
  const undo: Record<Participant, Array<() => void>> = { A: [], B: [] };
  const selection: Record<Participant, string | null> = { A: null, B: null };
  let participant: Participant = 'A';
  let combined = false;
  let isolated = false;
  let tool: Tool = 'orbit';
  let fusedSurface: Surface | undefined;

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
      const { surface, pitch, origin } = assemble(composedParts());
      const display: Surface = {
        indices: surface.indices,
        positions: surface.positions.map((value, i) => value * pitch + origin[i % 3]),
      };
      viewer.showSurface(display);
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

  function refresh() {
    const id = selection[participant];
    const entries = pieces[participant].filter(piece => !isolated || piece.id === id)
      .map(piece => ({ participant, piece, offset: 0 }));

    get('sculpt-edit').hidden = combined;
    get('assembly').hidden = !combined;
    for (const owner of participants) get(`work-${owner.toLowerCase()}`).setAttribute('aria-pressed', String(!combined && participant === owner));
    get('combine').setAttribute('aria-pressed', String(combined));
    chooser.replaceChildren(new Option('Selecciona una pieza', ''));
    pieces[participant].forEach((piece, i) => chooser.add(new Option(`${shapes[piece.shape]} ${i + 1}`, piece.id)));
    chooser.value = id ?? '';
    isolateToggle.setAttribute('aria-pressed', String(isolated));
    isolateToggle.disabled = removeButton.disabled = !id;
    undoButton.disabled = !undo[participant].length;
    saveButton.disabled = !pieces[participant].length;
    for (const button of toolButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      button.disabled = button.dataset.tool !== 'orbit' && !id;
    }
    if (combined) refreshFusion();
    else viewer.update({ entries, selected: id, combined: false, tool, radius: radius.valueAsNumber });
  }

  function open(id: Participant) {
    participant = id;
    combined = isolated = false;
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
  gap.oninput = refreshFusion;
  get('frame').onclick = viewer.frame;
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
