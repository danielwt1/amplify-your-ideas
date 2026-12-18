import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { Surface } from './mesh.ts';
import { claySurface } from './clay-surface.ts';
import { brushClay, clayFrom, clayVolume, standardGrid, type Participant, type Piece, type XYZ } from './sculpture.ts';

export type Tool = 'orbit' | 'translate' | 'rotate' | 'scale' | 'add' | 'carve';
type Entry = { participant: Participant; piece: Piece; offset: number };
type WorkshopView = {
  entries: Entry[];
  selected: string | null;
  tool: Tool;
  radius: number;
  combined: boolean;
};

function geometryOf(piece: Piece): THREE.BufferGeometry {
  if (!piece.clay) {
    switch (piece.shape) {
      case 'sphere': return new THREE.SphereGeometry(.75, 32, 24);
      case 'cube': return new THREE.BoxGeometry(1.4, 1.4, 1.4);
      case 'cylinder': return new THREE.CylinderGeometry(.64, .64, 1.4, 32);
      case 'cone': return new THREE.ConeGeometry(.65, 1.4, 32);
    }
  }
  const grid = piece.grid ?? standardGrid;
  const surface = claySurface(clayVolume(piece.clay, grid));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
  geometry.setIndex(surface.indices);
  geometry.scale(grid.pitch, grid.pitch, grid.pitch);
  geometry.translate(...grid.origin);
  geometry.computeVertexNormals();
  return geometry;
}

function meshOf({ participant, piece, offset }: Entry, selected = false) {
  const mesh = new THREE.Mesh(geometryOf(piece), new THREE.MeshStandardMaterial({
    color: participant === 'A' ? '#cc8969' : '#81a99b',
    roughness: .86,
    emissive: selected ? '#38251b' : '#000000',
    emissiveIntensity: .34,
  }));
  mesh.position.set(piece.position[0] + offset, piece.position[1], piece.position[2]);
  mesh.rotation.set(...piece.rotation);
  mesh.scale.set(...piece.scale);
  mesh.userData.pieceId = piece.id;
  return mesh;
}

export function mountViewer(host: HTMLElement, onSelect: (id: string) => void, onEdit: (undo: () => void) => void) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#222723');
  scene.fog = new THREE.Fog('#222723', 10, 32);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-label', 'Área de trabajo 3D');
  host.append(renderer.domElement);
  const canvas = renderer.domElement;
  const brushCursor = document.createElement('div');
  brushCursor.className = 'brush-cursor';
  brushCursor.hidden = true;
  brushCursor.setAttribute('aria-hidden', 'true');
  host.append(brushCursor);

  const camera = new THREE.PerspectiveCamera(42, 1, .02, 100);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = .5;
  orbit.maxDistance = 45;
  orbit.rotateSpeed = .8;
  orbit.panSpeed = .8;
  orbit.zoomSpeed = .8;
  orbit.maxPolarAngle = Math.PI - .02;
  const transform = new TransformControls(camera, canvas);
  transform.setSize(.78);
  scene.add(transform.getHelper());
  const area = new THREE.Group();
  scene.add(area, new THREE.GridHelper(30, 30, '#68746c', '#373f39'));
  scene.add(new THREE.HemisphereLight('#fff0da', '#727f9d', 2.15));
  const key = new THREE.DirectionalLight('#ffe7bd', 2.5);
  key.position.set(4, 8, 5);
  scene.add(key);

  const ray = new THREE.Raycaster();
  const coords = new THREE.Vector2();
  const render = () => renderer.render(scene, camera);
  const meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  let view: WorkshopView = { entries: [], selected: null, tool: 'orbit', radius: .3, combined: false };
  let poseBefore: { piece: Piece; position: XYZ; rotation: XYZ; scale: XYZ } | undefined;
  let down: { pointer: number; x: number; y: number; gizmo: boolean } | undefined;
  let navigating = false;
  let updateFrame = 0;
  let dirtyPiece: Piece | undefined;
  let stroke: { piece: Piece; before?: Uint8Array; last?: THREE.Vector3; changed: boolean } | undefined;

  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    render();
  });
  resize.observe(host);
  orbit.addEventListener('change', render);
  transform.addEventListener('change', render);

  function selected() { return view.entries.find(({ piece }) => piece.id === view.selected)?.piece; }
  function clayTool() { return view.tool === 'add' || view.tool === 'carve'; }
  function brushActive() { return clayTool() && !navigating; }
  function setOrbit() {
    orbit.enabled = !transform.dragging;
    orbit.mouseButtons.LEFT = brushActive() ? null : THREE.MOUSE.ROTATE;
    orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
    orbit.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    orbit.touches.ONE = brushActive() ? null : THREE.TOUCH.ROTATE;
    orbit.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    canvas.style.cursor = brushActive() ? 'crosshair' : 'grab';
    if (!brushActive()) brushCursor.hidden = true;
  }

  function setNavigation(active: boolean) {
    navigating = active;
    transform.enabled = !active;
    setOrbit();
  }

  transform.addEventListener('dragging-changed', setOrbit);
  transform.addEventListener('mouseDown', () => {
    const piece = selected();
    if (piece) poseBefore = { piece, position: [...piece.position], rotation: [...piece.rotation], scale: [...piece.scale] };
  });
  transform.addEventListener('objectChange', () => {
    const object = transform.object;
    if (!object) return;
    if (transform.getMode() === 'scale') {
      object.scale.clampScalar(.1, 8);
    } else if (transform.getMode() === 'translate') {
      object.position.clampScalar(-30, 30);
    }
  });

  function finishDrag() {
    if (!poseBefore || !transform.object) return;
    const { piece, position, rotation, scale } = poseBefore;
    const mesh = transform.object;
    poseBefore = undefined;
    piece.position = mesh.position.toArray();
    piece.rotation = [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z].map(angle =>
      THREE.MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI) as XYZ;
    piece.scale = mesh.scale.toArray();
    if ([...piece.position, ...piece.rotation, ...piece.scale].some((value, i) => value !== [...position, ...rotation, ...scale][i])) {
      onEdit(() => Object.assign(piece, { position, rotation, scale }));
    }
  }
  transform.addEventListener('mouseUp', finishDrag);

  function hit(event: PointerEvent, targets: THREE.Object3D[]) {
    const bounds = canvas.getBoundingClientRect();
    coords.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    ray.setFromCamera(coords, camera);
    return ray.intersectObjects(targets, false)[0];
  }

  function scheduleGeometry(piece: Piece) {
    dirtyPiece = piece;
    if (updateFrame) return;
    updateFrame = requestAnimationFrame(() => {
      updateFrame = 0;
      if (!dirtyPiece) return;
      const mesh = meshes.get(dirtyPiece.id);
      if (mesh) {
        mesh.geometry.dispose();
        mesh.geometry = geometryOf(dirtyPiece);
        render();
      }
      dirtyPiece = undefined;
    });
  }

  function showBrush(event: PointerEvent) {
    if (!brushActive() || transform.dragging || (event.buttons !== 0 && event.buttons !== 1)) {
      brushCursor.hidden = true;
      return;
    }
    const intersection = hit(event, [...meshes.values()]);
    brushCursor.hidden = !intersection;
    if (!intersection) return;
    const viewPoint = intersection.point.clone().applyMatrix4(camera.matrixWorldInverse);
    const scale = intersection.object.scale;
    const size = Math.min(300, view.radius * Math.max(scale.x, scale.y, scale.z) * host.clientHeight /
      (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.abs(viewPoint.z)));
    const bounds = canvas.getBoundingClientRect();
    brushCursor.style.left = `${event.clientX - bounds.left}px`;
    brushCursor.style.top = `${event.clientY - bounds.top}px`;
    brushCursor.style.width = brushCursor.style.height = `${Math.max(10, size)}px`;
  }

  function sculpt(event: PointerEvent) {
    if (!stroke) return;
    const mesh = meshes.get(stroke.piece.id);
    if (!mesh) return;
    const intersection = hit(event, [mesh]);
    if (!intersection) { stroke.last = undefined; return; }
    const point = mesh.worldToLocal(intersection.point.clone());
    const cells = stroke.piece.clay ?? clayFrom(stroke.piece.shape);
    const old = stroke.piece.clay ? cells.slice() : undefined;
    const last = stroke.last ?? point;
    const steps = Math.max(1, Math.ceil(last.distanceTo(point) / (view.radius * .45)));
    let changed = false;
    const normal = intersection.normal;
    const inset = new THREE.Vector3();
    if (normal) inset.copy(normal).normalize().multiplyScalar(view.radius * (view.tool === 'carve' ? -.22 : .18));
    for (let i = 1; i <= steps; i++) {
      const center = last.clone().lerp(point, i / steps).add(inset);
      changed = brushClay(cells, center.toArray(), view.radius, view.tool === 'add', stroke.piece.grid) || changed;
    }
    stroke.last = point;
    if (!changed) return;
    if (!cells.includes(1)) { stroke.piece.clay = old; return; }
    stroke.piece.clay = cells;
    stroke.changed = true;
    scheduleGeometry(stroke.piece);
  }

  canvas.addEventListener('pointerdown', event => {
    if (down && event.pointerType === 'touch' && event.pointerId !== down.pointer) {
      if (stroke?.changed) {
        const piece = stroke.piece;
        piece.clay = stroke.before;
        const mesh = meshes.get(piece.id);
        if (mesh) { mesh.geometry.dispose(); mesh.geometry = geometryOf(piece); render(); }
      }
      stroke = undefined;
      down = undefined;
      return;
    }
    if (event.button !== 0 || view.combined || navigating || down) return;
    down = { pointer: event.pointerId, x: event.clientX, y: event.clientY, gizmo: transform.dragging };
    if (!brushActive()) return;
    const id = hit(event, [...meshes.values()])?.object.userData.pieceId;
    if (typeof id !== 'string') return;
    if (id !== view.selected) onSelect(id);
    const piece = selected();
    if (piece?.id !== id) return;
    canvas.setPointerCapture(event.pointerId);
    stroke = { piece, before: piece.clay?.slice(), changed: false };
    sculpt(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (down?.pointer === event.pointerId) sculpt(event);
    showBrush(event);
  });
  canvas.addEventListener('pointerleave', () => { brushCursor.hidden = true; });
  function finish(event: PointerEvent) {
    if (down?.pointer !== event.pointerId) return;
    const start = down;
    down = undefined;
    if (stroke) {
      const finished = stroke;
      stroke = undefined;
      if (finished.changed) onEdit(() => { finished.piece.clay = finished.before; });
      return;
    }
    if (event.type === 'pointerup' && !start.gizmo && !brushActive() &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) {
      const object = hit(event, [...meshes.values()])?.object;
      const id = object?.userData.pieceId;
      if (typeof id === 'string') onSelect(id);
    }
  }
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);

  function frame(angle: 'orbit' | 'front' | 'side' = 'orbit') {
    const box = new THREE.Box3().setFromObject(area);
    const center = box.isEmpty() ? new THREE.Vector3(0, .55, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 3.1 : Math.max(2, box.getSize(new THREE.Vector3()).length());
    orbit.target.copy(center);
    const direction = angle === 'front' ? new THREE.Vector3(0, 0, 1) :
      angle === 'side' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(1, .75, 1.35);
    const visibleAspect = Math.min(1, host.clientWidth / Math.max(1, host.clientHeight));
    camera.position.copy(center).add(direction.normalize().multiplyScalar(Math.min(34, size * 1.75 / Math.max(.65, visibleAspect))));
    orbit.update();
    render();
  }

  function clearArea() {
    transform.detach();
    for (const child of area.children) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    area.clear();
    meshes.clear();
  }

  function showSurface(surface?: Surface, colors?: number[], rounded = false) {
    clearArea();
    view = { entries: [], selected: null, tool: 'orbit', radius: .3, combined: true };
    if (surface) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
      geometry.setIndex(surface.indices);
      geometry.computeVertexNormals();
      if (colors) {
        const color = new THREE.Color();
        const rgb: number[] = [];
        for (let i = 0; i < colors.length; i += 3) {
          color.setRGB(colors[i] / 255, colors[i + 1] / 255, colors[i + 2] / 255, THREE.SRGBColorSpace);
          rgb.push(color.r, color.g, color.b);
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
      }
      area.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: colors ? '#ffffff' : '#cf9776', vertexColors: Boolean(colors), roughness: .86, flatShading: !rounded,
      })));
    }
    setOrbit();
    render();
  }

  function update(next: WorkshopView) {
    view = next;
    clearArea();
    for (const { participant, piece, offset } of view.entries) {
      const mesh = meshOf({ participant, piece, offset }, piece.id === view.selected);
      area.add(mesh);
      meshes.set(view.combined ? `${participant}:${piece.id}` : piece.id, mesh);
    }
    if (view.selected && (view.tool === 'translate' || view.tool === 'rotate' || view.tool === 'scale')) {
      const mesh = meshes.get(view.selected);
      if (mesh) {
        transform.setMode(view.tool);
        transform.attach(mesh);
      }
    }
    setOrbit();
    render();
  }

  function zoom(factor: number) {
    const distance = camera.position.distanceTo(orbit.target);
    const target = THREE.MathUtils.clamp(distance * factor, orbit.minDistance, orbit.maxDistance);
    if (distance === 0) return;
    camera.position.sub(orbit.target).multiplyScalar(target / distance).add(orbit.target);
    orbit.update();
    render();
  }

  function previewPieces(target: HTMLCanvasElement, pieces: Piece[], participant: Participant) {
    const context = target.getContext('2d');
    if (!context) return;
    const backdrop = participant === 'A' ? '#332825' : '#223633';
    target.width = 360;
    target.height = 238;
    context.fillStyle = backdrop;
    context.fillRect(0, 0, target.width, target.height);
    if (!pieces.length) return;

    const preview = new THREE.Scene();
    preview.background = new THREE.Color(backdrop);
    const objects = pieces.map(piece => meshOf({ piece, participant, offset: 0 }));
    const fill = new THREE.HemisphereLight('#fff0db', '#807990', 2.2);
    const light = new THREE.DirectionalLight('#ffe1c0', 2.8);
    light.position.set(4, 8, 5);
    preview.add(fill, light, ...objects);
    const bounds = new THREE.Box3().setFromObject(preview);
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(.5, bounds.getBoundingSphere(new THREE.Sphere()).radius);
    const aspect = canvas.width / Math.max(1, canvas.height);
    const halfY = radius * 1.15 * Math.max(1, aspect / (target.width / target.height));
    const halfX = halfY * aspect;
    const thumbnail = new THREE.OrthographicCamera(-halfX, halfX, halfY, -halfY, .01, radius * 12);
    thumbnail.position.copy(center).addScaledVector(new THREE.Vector3(1, .74, 1.55).normalize(), radius * 4);
    thumbnail.lookAt(center);
    renderer.render(preview, thumbnail);
    const cropWidth = Math.min(canvas.width, canvas.height * target.width / target.height);
    const cropHeight = Math.min(canvas.height, canvas.width * target.height / target.width);
    context.drawImage(canvas, (canvas.width - cropWidth) / 2, (canvas.height - cropHeight) / 2, cropWidth, cropHeight,
      0, 0, target.width, target.height);
    for (const mesh of objects) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    render();
  }

  return { update, frame, showSurface, zoom, setNavigation, previewPieces };
}
