import {constrainedMove} from './direct-sculpt-move.ts';
import {firstTouchOrbits,SculptTouchSession,secondTouchAction} from './sculpt-touch.ts';
import {handPressure,mouseHandGesture,twoHandGesture,type HandMode,type HandGesture} from './hand-deformation.ts';
import type {HandPreview} from './hand-preview.ts';
import type {HandJob} from './hand-worker.ts';
import type {BrushPreviewJob,BrushPreviewResult} from './brush-preview.ts';
import {sculptGeometryStamp,sameSculptGeometry} from './sculpt-geometry-stamp.ts';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { Surface } from './mesh.ts';
import { ClaySurfaceCache, claySurface } from './clay-surface.ts';
import {tessellateCurved} from './curved-tessellation.ts';
import {preservedClayData} from './preserved-clay.ts';
import { deformClayByHand, prepareHandSource, regionFaceKey, MAX_REGION_COLUMNS, regionPivot, selectRegionFaces, type RegionFace,type RegionAnchor,type RegionOperation,type HandSource, applyClayBrush, brushFootprintRadius, clayVolume, pristineSize, standardGrid, type ClayGrid, type ClayBrush, type Participant, type Piece, type Shape, type XYZ } from './sculpture.ts';
import { source, sourceColors } from './provenance.ts';
import { cutPlane, sectionFractions, type CutAxis } from './sculpt-operations.ts';
import { BrushTrail, brushCursorMatrix, strokePressure } from './brush-trail.ts';
import {BrushInputBuffer} from './brush-input.ts';
import {TriangleSelection,type PreparedTopology} from './triangle-selection.ts';
import {raycastRegionBVH,type RegionBVH} from './region-bvh.ts';
import type {RegionRequest,RegionJobResult,RegionPlanRequest} from './region-edit-plan.ts';
import {localDirection,regionStep,projectedRegionSteps,regionHandleLayout,regionActionLabels,regionValue,perspectiveSegmentParameter,mergeRegionSelection,type RegionAxis,type Point2} from './region-interaction.ts';
import {clayContact} from './clay-contact.ts';

export type BrushTool = ClayBrush | 'hands';
export type CameraProjection = 'perspective' | 'orthographic';
export type Tool = 'select' | 'orbit' | 'translate' | 'rotate' | 'scale' | 'place' | 'region' | BrushTool;
export function isBrushTool(tool: Tool): tool is BrushTool {
  return ['add', 'carve', 'smooth', 'pull', 'pinch', 'flatten', 'drill','hands'].includes(tool);
}
type Entry = { participant: Participant; piece: Piece; offset: number };
export type WorkshopView = {
  entries: Entry[];
  selected: string | null;
  tool: Tool;
  radius: number;
  combined: boolean;
  strength?: number;
  falloff?: number;
  depth?: number;
  symmetry?: 'none' | 'x' | 'y' | 'z';
  handMode?:HandMode;
  handRadius?:number;
  handSensitivity?:number;
  handTwoFinger?:boolean;
  selectedIds?: string[];
  cutPreview?: { axis: CutAxis; fraction: number; sections?:number };
  placement?: (point: XYZ) => void;
  placementPreview?: {shape: Shape; dimensions: XYZ};
  onError?: (message: string) => void;
  onRegionSelection?: (count:number,columns?:number,error?:string)=>void;
  onBrushNoChange?: () => void;
  editPreview?: {surface: Surface; colors?: number[]; rounded: boolean};
};

type ClayState = { clay?: Uint8Array; grid?: ClayGrid; baseSize?:XYZ; surfaceReference?:Piece['surfaceReference'] };
type PoseState = { piece: Piece; position: XYZ; rotation: XYZ; scale: XYZ };
function copyGrid(grid?: ClayGrid): ClayGrid | undefined {
  return grid && { pitch: grid.pitch, dimensions: [...grid.dimensions], origin: [...grid.origin] };
}
function snapshotClay(piece: Piece): ClayState {
  return { clay: piece.clay?.slice(), grid: copyGrid(piece.grid),baseSize:piece.baseSize&&[...piece.baseSize],surfaceReference:piece.surfaceReference };
}
function restoreClay(piece: Piece, state: ClayState) {
  piece.clay = state.clay?.slice();
  piece.grid = copyGrid(state.grid);
  piece.baseSize=state.baseSize&&[...state.baseSize];piece.surfaceReference=state.surfaceReference;
}
function snapshotPose(piece: Piece): PoseState {
  return { piece, position: [...piece.position], rotation: [...piece.rotation], scale: [...piece.scale] };
}
function restorePose(state: PoseState) {
  Object.assign(state.piece, { position: [...state.position], rotation: [...state.rotation], scale: [...state.scale] });
}

function primitiveGeometry(shape:Shape, dimensions:XYZ): THREE.BufferGeometry {
  let geometry:THREE.BufferGeometry;
  // Bound the chord error on larger shapes so the visible primitive remains
  // near the clay lattice used by local operations.
  const radial=(radius:number,min:number)=>Math.min(64,Math.max(min,Math.ceil(Math.PI/Math.acos(Math.max(-1,1-.035/Math.max(.035,radius))))));
  const sides=radial(Math.max(dimensions[0],dimensions[2])/2,8);
  const sphereSides=radial(Math.max(...dimensions)/2,12);
  switch(shape) {
    case 'sphere': geometry=new THREE.SphereGeometry(.5,sphereSides,Math.max(8,Math.ceil(sphereSides/2)));break;
    case 'cube': geometry=new THREE.BoxGeometry(1,1,1,1,1,1);break;
    case 'cylinder': geometry=new THREE.CylinderGeometry(.5,.5,1,sides);break;
    case 'cone': geometry=new THREE.ConeGeometry(.5,1,sides);break;
    case 'torus': geometry=new THREE.TorusGeometry(.34,.16,16,32).rotateX(Math.PI/2).scale(1,1/.32,1);break;
  }
  return geometry.scale(...dimensions);
}
function geometryOf(piece: Piece, cache?: ClaySurfaceCache, settled=true): THREE.BufferGeometry {
  const exact=pristineSize(piece);
  if(exact)return primitiveGeometry(piece.shape,exact);
  const grid = piece.grid ?? standardGrid;
  const volume=clayVolume(piece.clay!, grid);
  const data=preservedClayData(piece);
  let surface = cache ? cache.patchSurface(volume,data?.signed,data?.refinement) : claySurface(volume,data?.signed,data?.refinement);
  if(settled&&data?.project)surface=tessellateCurved(surface,data.project);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
  geometry.setIndex(surface.indices);
  geometry.scale(grid.pitch, grid.pitch, grid.pitch);
  geometry.translate(...grid.origin);
  geometry.computeVertexNormals();
  return geometry;
}

function surfaceGeometry(surface: Surface, colors?: number[]) {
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
  return geometry;
}
function meshOf({ participant, piece, offset }: Entry, selected = false, preview?: WorkshopView['editPreview'], settled=true, retained?:THREE.BufferGeometry) {
  const mesh = new THREE.Mesh(preview ? surfaceGeometry(preview.surface, preview.colors) : retained??geometryOf(piece,undefined,settled), new THREE.MeshStandardMaterial({
    color: preview ? (preview.colors ? '#ffffff' : '#cf9776') : new THREE.Color().setRGB(...sourceColors[source[participant]].map(c=>c/255) as XYZ, THREE.SRGBColorSpace),
    vertexColors: Boolean(preview?.colors), flatShading: preview ? !preview.rounded : false,
    roughness: .86,
    emissive: selected && !preview ? '#38251b' : '#000000',
    emissiveIntensity: .34,
  }));
  mesh.position.set(piece.position[0] + offset, piece.position[1], piece.position[2]);
  mesh.rotation.set(...piece.rotation);
  mesh.scale.set(...piece.scale);
  mesh.userData.pieceId = piece.id;
  if(!preview&&settled)mesh.userData.geometryStamp=sculptGeometryStamp(piece);
  return mesh;
}

export function mountViewer(host: HTMLElement, onSelect: (id: string | null, additive?: boolean) => void, onEdit: (undo: () => void, redo?: () => void) => void|boolean) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#252727');
  scene.fog = new THREE.Fog('#252727', 10, 32);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-label', 'Área de trabajo 3D');
  renderer.domElement.tabIndex = 0;
  host.append(renderer.domElement);
  const canvas = renderer.domElement;
  // Interactive screen-space handles follow the selected region as the
  // camera moves. They are DOM UI, never part of an exported sculpture.
  const regionHUD=document.createElement('div');regionHUD.className='region-manipulator';regionHUD.hidden=true;
  regionHUD.innerHTML='<div class="region-pivot" aria-hidden="true"><span></span></div><div class="region-axis-line" aria-hidden="true"></div><button type="button" data-region-handle="-1" class="region-handle" aria-label="Dirección negativa">−</button><button type="button" data-region-handle="1" class="region-handle" aria-label="Dirección positiva">+</button><div class="region-axis-caption"></div>';
  host.append(regionHUD);
  const regionLine=regionHUD.querySelector<HTMLElement>('.region-axis-line')!;
  const regionPivotMarker=regionHUD.querySelector<HTMLElement>('.region-pivot')!;
  const regionCaption=regionHUD.querySelector<HTMLElement>('.region-axis-caption')!;
  const handles=[...regionHUD.querySelectorAll<HTMLButtonElement>('[data-region-handle]')];

  canvas.addEventListener('pointerdown', () => canvas.focus({preventScroll: true}), {capture: true});
  // Actual surface-tangent brush indicators, using the same local radius as the operation.
  // They are separate from the editable scene and never enter an export.
  const circle = Array.from({ length: 64 }, (_, i) => {
    const radians = i / 64 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(radians), Math.sin(radians), 0);
  });
  const cursorGeometry = new THREE.BufferGeometry().setFromPoints(circle);
  const cursorMaterial = new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: .95 });
  const brushCursor = new THREE.LineLoop(cursorGeometry, cursorMaterial);
  const depthGeometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,1)]);
  const depthGuide=new THREE.Line(depthGeometry,new THREE.LineBasicMaterial({color:'#ffffff',depthTest:false,transparent:true,opacity:.9}));
  depthGuide.visible=false;depthGuide.renderOrder=21;scene.add(depthGuide);
  const mirroredCursor = new THREE.LineLoop(cursorGeometry, new THREE.LineBasicMaterial({ color: '#a5d6fc', depthTest: false }));
  for (const cursor of [brushCursor, mirroredCursor]) {
    cursor.matrixAutoUpdate = false;
    cursor.visible = false;
    cursor.renderOrder = 20;
    scene.add(cursor);
  }

  const perspective = new THREE.PerspectiveCamera(42, 1, .02, 100);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, .02, 100);
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective;
  const orbit = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(camera, canvas);
  orbit.minDistance = .5;
  orbit.maxDistance = 45;
  orbit.minZoom = .1;
  orbit.maxZoom = 50;
  orbit.rotateSpeed = .8;
  orbit.panSpeed = .8;
  orbit.zoomSpeed = .8;
  orbit.maxPolarAngle = Math.PI - .02;
  const transform = new TransformControls(camera, canvas);
  transform.setSize(window.matchMedia('(any-pointer: coarse)').matches?1:.78);
  scene.add(transform.getHelper());
  const area = new THREE.Group();
  const gridGuide=new THREE.GridHelper(30,30,'#5a625f','#383c3b');
  scene.add(area,gridGuide);
  // A separate, non-raycastable guide for the plane used by the local brush.
  const symmetryPlane = new THREE.Group();
  symmetryPlane.matrixAutoUpdate = false;
  symmetryPlane.visible = false;
  const planeGeometry = new THREE.PlaneGeometry(1, 1);
  const planeFill = new THREE.Mesh(planeGeometry, new THREE.MeshBasicMaterial({
    color: '#a5d6fc', transparent: true, opacity: .09, side: THREE.DoubleSide, depthWrite: false,
  }));
  const planeEdge = new THREE.LineSegments(new THREE.EdgesGeometry(planeGeometry), new THREE.LineBasicMaterial({
    color: '#a5d6fc', transparent: true, opacity: .72, depthTest: false,
  }));
  symmetryPlane.add(planeFill, planeEdge);
  scene.add(symmetryPlane);
  const ambientLight=new THREE.HemisphereLight('#fff0da','#727f9d',2.15);
  scene.add(ambientLight);
  const key = new THREE.DirectionalLight('#ffe7bd', 2.5);
  key.position.set(4, 8, 5);
  scene.add(key);

  const ray = new THREE.Raycaster();
  ray.params.Points.threshold=.25;ray.params.Line.threshold=.15;
  const coords = new THREE.Vector2();
  let regionWidth=-1, regionMultiple=false,regionKind:RegionOperation='extrude',regionAxis:RegionAxis=-1,regionSmooth=true,regionMagnitude=1;
  const regionFaces=new Set<number>();
  const topologyCache=new WeakMap<THREE.BufferGeometry,TriangleSelection>();
  function topology(geometry:THREE.BufferGeometry){
    let t=topologyCache.get(geometry);
    if(!t){const p=geometry.getAttribute('position');t=new TriangleSelection(p.array,geometry.index?.array??Uint32Array.from({length:p.count},(_,i)=>i));topologyCache.set(geometry,t);}
    return t;
  }
  // Resource ownership follows the settled geometry, not tools or mesh wrappers.
  const resources=new Map<THREE.BufferGeometry,{edges:THREE.BufferGeometry;bvh?:RegionBVH;points?:THREE.BufferGeometry}>();
  let resourceWorker:Worker|undefined,resourceSource:THREE.BufferGeometry|undefined;
  const resourceFailed=new WeakSet<THREE.BufferGeometry>(),observedResources=new WeakSet<THREE.BufferGeometry>();
  function disposeResources(g:THREE.BufferGeometry){
    const cached=resources.get(g);cached?.edges.dispose();cached?.points?.dispose();resources.delete(g);topologyCache.delete(g);
    for(const m of meshes.values())for(const child of [...m.children])if((child.userData.structuralOverlay||child.userData.vertexOverlay)&&child.userData.sourceGeometry===g){m.remove(child);(child as THREE.LineSegments<THREE.BufferGeometry,THREE.Material>).material.dispose();}
    if(resourceSource===g){resourceWorker?.terminate();resourceWorker=undefined;resourceSource=undefined;}
  }
  function rememberResources(g:THREE.BufferGeometry,edges:THREE.BufferGeometry,bvh?:RegionBVH){
    resources.set(g,{edges,bvh});
    if(!observedResources.has(g)){observedResources.add(g);g.addEventListener('dispose',()=>disposeResources(g));}
    // Cap retained cache for multiple large pieces; rebuild only if revisited.
    if(resources.size>4){const victim=[...resources.keys()].find(k=>k!==g&&!([...meshes.values()].some(m=>m.geometry===k&&m.userData.pieceId===view.selected)));if(victim)disposeResources(victim);}
  }
  function resourceFor(g:THREE.BufferGeometry){
    const cached=resources.get(g);if(cached)return cached;
    if(topology(g).count<=5000){const edges=new THREE.EdgesGeometry(g,12);rememberResources(g,edges);return resources.get(g);}
    if(resourceFailed.has(g)||resourceSource===g)return;
    if(resourceWorker)resourceWorker.terminate();
    try{
      const worker=new Worker(new URL('./region-resource-worker.ts',import.meta.url),{type:'module'});resourceWorker=worker;resourceSource=g;
      const positions=Float32Array.from(g.getAttribute('position').array),indices=Uint32Array.from(g.index?.array??Uint32Array.from({length:positions.length/3},(_,i)=>i));
      const finish=()=>{worker.terminate();if(resourceWorker===worker){resourceWorker=undefined;resourceSource=undefined;}};
      if(!observedResources.has(g)){observedResources.add(g);g.addEventListener('dispose',()=>disposeResources(g));}
      worker.onmessage=(e:MessageEvent<{edges?:Float32Array;prepared?:PreparedTopology;bvh?:RegionBVH;error?:string}>)=>{
        if(resourceWorker!==worker)return;finish();
        if(!e.data.edges||e.data.error){resourceFailed.add(g);view.onError?.(e.data.error??'No se pudo preparar la malla.');return;}
        const edgeGeometry=new THREE.BufferGeometry();edgeGeometry.setAttribute('position',new THREE.BufferAttribute(e.data.edges,3));
        if(e.data.prepared)topology(g).install(e.data.prepared);rememberResources(g,edgeGeometry,e.data.bvh);
        if(view.tool==='region'&&!regionFaces.size) view.onRegionSelection?.(0);
        render();
      };
      worker.onerror=()=>{if(resourceWorker===worker){finish();resourceFailed.add(g);view.onError?.('No se pudo preparar la malla. Usa Área local o una pieza menor.');}};
      worker.postMessage({positions,indices,topology:true},[positions.buffer,indices.buffer]);
    }catch{resourceFailed.add(g);}
  }
  function topologyAvailable(g:THREE.BufferGeometry){const t=topology(g);if(t.count<=5000||t.ready)return true;resourceFor(g);return false;}
  function regionHit(event:{clientX:number;clientY:number},selectedOnly=false){
    if(!setRay(event))return;
    const selectedMesh=meshes.get(view.selected??''),bvh=selectedMesh&&resources.get(selectedMesh.geometry)?.bvh;
    if(selectedOnly){if(!selectedMesh)return;return bvh?raycastRegionBVH(bvh,selectedMesh,ray.ray):ray.intersectObject(selectedMesh,false)[0];}
    if(!selectedMesh||!bvh)return ray.intersectObjects([...meshes.values()],false)[0];
    const local=raycastRegionBVH(bvh,selectedMesh,ray.ray),other=ray.intersectObjects([...meshes.values()].filter(m=>m!==selectedMesh),false)[0];
    return local&&(!other||local.distance<=other.distance)?local:other;
  }
  let regionPiece:string|undefined;
  let regionMapped:RegionFace[]=[],regionPreviewSummary="",regionAnchor:RegionAnchor="center",regionContact:XYZ|undefined;
  let regionPreviewStep=0;
  let regionWorker:Worker|undefined,regionTask:'map'|'plan'|undefined,regionJobId=0,regionCommitPending=false,regionPreviewTimer:ReturnType<typeof setTimeout>|undefined;
  let regionCandidate:{key:string;result:Extract<RegionJobResult,{kind:'plan';changed:true}>}|undefined;
  function cancelRegionCalculation(includeMap=true){
    if(regionPreviewTimer!==undefined){clearTimeout(regionPreviewTimer);regionPreviewTimer=undefined;}
    regionCandidate=undefined;regionCommitPending=false;
    if(regionTask==='map'&&!includeMap)return;
    if(regionTask||includeMap){regionJobId++;regionWorker?.terminate();regionWorker=undefined;regionTask=undefined;}
  }
  function requestRegionCalculation(job:RegionRequest,done:(result?:RegionJobResult,error?:string)=>void){
    if(regionTask){regionWorker?.terminate();regionWorker=undefined;}
    const id=++regionJobId;
    regionTask=job.kind;
    try{
      const worker=regionWorker??new Worker(new URL('./region-edit-worker.ts',import.meta.url),{type:'module'});regionWorker=worker;
      worker.onmessage=(e:MessageEvent<{id:number;result?:RegionJobResult;error?:string}>)=>{
        if(e.data.id!==id||id!==regionJobId||regionWorker!==worker)return;
        regionTask=undefined;done(e.data.result,e.data.error);
      };
      worker.onerror=()=>{if(id!==regionJobId||regionWorker!==worker)return;regionTask=undefined;worker.terminate();regionWorker=undefined;done(undefined,'No se pudo preparar la operación. Intenta de nuevo.');};
      worker.postMessage({id,job}); // structured clone: never detach the live clay buffer
    }catch{regionTask=undefined;done(undefined,'No se pudo iniciar el cálculo de malla.');}
  }

  let regionDrag:{id:number;button:HTMLButtonElement;start:Point2;direction:Point2;sign:number;steps:number;moved:boolean}|undefined;
  let handleDirection:Point2=[1,0];
  // Borrow the current render geometry; no mesh extraction, export or history.
  // Ray picking targets only the parent mesh, not this visual overlay.
  const render = () => {
    if(resourceSource&&meshes.get(view.selected??'')?.geometry!==resourceSource){resourceWorker?.terminate();resourceWorker=undefined;resourceSource=undefined;}
    for(const mesh of meshes.values()){
      let overlay=mesh.children.find(c=>c.userData.topologyOverlay||c.userData.structuralOverlay) as THREE.Mesh<THREE.BufferGeometry,THREE.Material>|THREE.LineSegments|undefined;
      const visible=mesh.material.visible&&!stroke&&!previewFlight&&!previewPending&&!dirtyPiece&&!view.combined&&!view.editPreview&&mesh.userData.pieceId===view.selected;
      const triangular=view.tool==='region'&&(regionWidth>0||regionWidth===-3);
      if(visible&&view.tool==='region'&&topology(mesh.geometry).count>5000)resourceFor(mesh.geometry);
      if(visible&&overlay&&(overlay.userData.sourceGeometry!==mesh.geometry||Boolean(overlay.userData.topologyOverlay)!==triangular)){
        mesh.remove(overlay);(overlay.material as THREE.Material).dispose();overlay=undefined;
      }
      if(visible&&!overlay){
        if(triangular){
          overlay=new THREE.Mesh(mesh.geometry,new THREE.MeshBasicMaterial({color:'#9af4da',wireframe:true,transparent:true,opacity:.26,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
          overlay.userData.topologyOverlay=true;
        }else{
          const resource=resourceFor(mesh.geometry);
          if(resource)overlay=new THREE.LineSegments(resource.edges,new THREE.LineBasicMaterial({color:'#9af4da',transparent:true,opacity:.36,depthWrite:false}));
          if(overlay)overlay.userData.structuralOverlay=true;
        }
        if(overlay){overlay.userData.sourceGeometry=mesh.geometry;overlay.renderOrder=2;mesh.add(overlay);}
      }
      if(overlay)overlay.visible=visible;
      let points=mesh.children.find(c=>c.userData.vertexOverlay) as THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>|undefined;
      const showPoints=visible&&view.tool==='region'&&regionWidth===-2;
      let pointGeometry:THREE.BufferGeometry|undefined;
      if(showPoints){
        const p=mesh.geometry.getAttribute('position'),resource=resourceFor(mesh.geometry);
        if(p.count<=4096)pointGeometry=mesh.geometry;
        else if(resource){
          if(!resource.points){const values:number[]=[],stride=Math.ceil(p.count/4096);for(let i=0;i<p.count;i+=stride)values.push(p.getX(i),p.getY(i),p.getZ(i));resource.points=new THREE.BufferGeometry();resource.points.setAttribute('position',new THREE.Float32BufferAttribute(values,3));}
          pointGeometry=resource.points;
        }
      }
      if(showPoints&&pointGeometry&&!points){points=new THREE.Points(pointGeometry,new THREE.PointsMaterial({color:'#b7fff1',size:10,sizeAttenuation:false,transparent:true,opacity:.75,depthWrite:false}));points.userData.vertexOverlay=true;points.userData.sourceGeometry=mesh.geometry;points.renderOrder=3;mesh.add(points);}
      if(points){if(pointGeometry){points.geometry=pointGeometry;points.userData.sourceGeometry=mesh.geometry;}points.visible=showPoints&&!!pointGeometry;}
    }
    renderer.render(scene, camera);
    updateRegionHUD();
  };
  const meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  let view: WorkshopView = { entries: [], selected: null, tool: 'orbit', radius: .3, combined: false };
  const groupProxy = new THREE.Object3D();
  scene.add(groupProxy);
  let poseBefore: PoseState[] | undefined;
  let groupStart: THREE.Matrix4 | undefined;
  let groupInitialMatrices = new Map<string, THREE.Matrix4>();
  let updatingGroup = false;
  let previewPlane: THREE.Group | undefined;
  let placementGhost: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
  let down: { pointer: number; x: number; y: number; gizmo: boolean } | undefined;
  let navigating = false;
  let directMove: {pointer:number;x:number;y:number; plane:THREE.Plane;anchor:THREE.Vector3;before:PoseState[];changed:boolean}|undefined;
  const activeTouches = new SculptTouchSession();
  const ignoredTouches=new Set<number>();
  const releaseTouch = (event: PointerEvent) => {
    if(event.pointerType!=='touch')return;
    if(ignoredTouches.delete(event.pointerId)){event.stopImmediatePropagation();return;}
    const wasCamera=activeTouches.camera;activeTouches.end(event.pointerId);
    if(wasCamera&&!activeTouches.size)queueMicrotask(setOrbit);
  };
  // A touch may end outside the canvas or when the app loses focus.
  // Reset the router and native control state without moving the camera.
  window.addEventListener('pointerup', releaseTouch, true);
  window.addEventListener('pointercancel', releaseTouch, true);
  window.addEventListener('blur', () => {
    const contacts=activeTouches.ids();
    activeTouches.clear();ignoredTouches.clear();cancelStroke();hideCursors();
    if(contacts.length){
      // Some mobile browsers drop pointercancel when switching apps.
      // Disconnect clears OrbitControls' internal pointer list, not its pose.
      orbit.disconnect();orbit.connect(canvas);
      for(const id of contacts)if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    }
    setOrbit();
  });
  let updateFrame = 0;
  let dirtyPiece: Piece | undefined;
  // At most one extraction in flight and one latest dirty state. The clay
  // remains authoritative on the main thread; only derived geometry is sent.
  let brushWorker:Worker|undefined,brushWorkerUnavailable=false;
  let previewRevision=0,previewFrame=0;
  let previewPending:Piece|undefined;
  let previewFlight:{revision:number;piece:Piece;clay:Uint8Array|undefined;started:number}|undefined;
  function discardBrushPreview(){
    if(previewFrame)cancelAnimationFrame(previewFrame);
    previewFrame=0;previewPending=undefined;
    if(previewFlight){brushWorker?.terminate();brushWorker=undefined;}
    previewFlight=undefined;
  }
  // One bounded cache for the active sculpture only; small pieces are faster
  // with the canonical extractor. The final surface, thumbnails and export
  // continue to use the canonical path.
  const brushSurfaceCache=new ClaySurfaceCache();
  let cachedPiece: string | undefined;
  function releaseBrushCache(){brushSurfaceCache.reset();cachedPiece=undefined;}
  type HandDrag={source?:HandSource;gesture:HandGesture;plane:THREE.Plane;worldAnchor:THREE.Vector3;right:THREE.Vector3;up:THREE.Vector3;startX:number;startY:number;pressure:number;sensitivity:number;id:number;sent:boolean;busy:boolean;base:ClayState;priorChanged:boolean;segmentChanged:boolean;lastPointer:PointerEvent;lastRequested?:string;lastApplied?:string;pair?:{ids:[number,number];start:[XYZ,XYZ];current:[XYZ,XYZ];normal:XYZ}};
  let handFrame=0,handEvent:PointerEvent|undefined,handId=0;
  let cursorFrame=0,cursorEvent:PointerEvent|undefined;
  const brushInputs=new BrushInputBuffer<PointerEvent>();
  let brushInputFrame=0;
  let handWorker:Worker|undefined,handWorkerUnavailable=false;
  let stroke: {
    piece: Piece;
    before: ClayState;
    trail: BrushTrail;
    pressure: number;
    sampled: boolean;
    lastClient?: [number,number];
    changed: boolean;
    failed: boolean;
    tool: BrushTool;
    radius: number;
    strength: number;
    falloff: number;
    depth: number;
    symmetry: NonNullable<WorkshopView['symmetry']>;
    hand?:HandDrag;
  } | undefined;

  function aspect() { return Math.max(.01, host.clientWidth / Math.max(1, host.clientHeight)); }
  function setOrthoExtent(halfHeight: number) {
    orthographic.top = halfHeight;
    orthographic.bottom = -halfHeight;
    orthographic.left = -halfHeight * aspect();
    orthographic.right = halfHeight * aspect();
    orthographic.updateProjectionMatrix();
  }
  function viewHalfHeight(distance: number) {
    return distance * Math.tan(THREE.MathUtils.degToRad(perspective.fov) / 2);
  }
  function setProjection(projection: CameraProjection) {
    const next = projection === 'orthographic' ? orthographic : perspective;
    if (camera === next || transform.dragging) return;
    cancelStroke();
    const distance = camera.position.distanceTo(orbit.target);
    next.position.copy(camera.position);
    next.quaternion.copy(camera.quaternion);
    next.far = camera.far;
    if (next === orthographic) {
      orthographic.zoom = 1;
      setOrthoExtent(viewHalfHeight(Math.max(distance,.5)));
      // Keep equivalent navigation limits to the perspective projection.
      orbit.minZoom = viewHalfHeight(Math.max(distance,.5)) / viewHalfHeight(orbit.maxDistance);
      orbit.maxZoom = viewHalfHeight(Math.max(distance,.5)) / viewHalfHeight(orbit.minDistance);
    } else {
      const height = orthographic.top / orthographic.zoom;
      const target = THREE.MathUtils.clamp(height / viewHalfHeight(1), orbit.minDistance, orbit.maxDistance);
      if (distance > 0) next.position.sub(orbit.target).multiplyScalar(target / distance).add(orbit.target);
      perspective.aspect = aspect();
    }
    camera = next;
    orbit.object = camera;
    transform.camera = camera;
    camera.updateProjectionMatrix();
    orbit.update();
    render();
  }
  function setSnap(enabled: boolean) {
    transform.setTranslationSnap(enabled ? .25 : null);
    transform.setRotationSnap(enabled ? Math.PI / 12 : null);
  }

  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    perspective.aspect = aspect();
    perspective.updateProjectionMatrix();
    setOrthoExtent(orthographic.top);
    renderer.setSize(host.clientWidth, host.clientHeight);
    render();
  });
  resize.observe(host);
  orbit.addEventListener('change',()=>{hideRegionHover();render();});
  transform.addEventListener('change', render);

  function selected() { return view.entries.find(({ piece }) => piece.id === view.selected)?.piece; }
  function selectedPieces() {
    const ids = new Set(view.selectedIds ?? (view.selected ? [view.selected] : []));
    return view.entries.map(({ piece }) => piece).filter(piece => ids.has(piece.id));
  }
  function clayTool() { return isBrushTool(view.tool); }
  function brushActive() { return clayTool() && !navigating; }
  function placementActive() { return view.tool === 'place' && !navigating; }
  function hideCursors() {
    if(cursorFrame)cancelAnimationFrame(cursorFrame);cursorFrame=0;cursorEvent=undefined;
    const visible = brushCursor.visible || mirroredCursor.visible || placementGhost?.visible;
    if (placementGhost) placementGhost.visible=false;
    brushCursor.visible = false;depthGuide.visible=false;
    mirroredCursor.visible = false;
    if (visible) render();
  }
  function regionMesh(){return regionPiece?meshes.get(regionPiece):undefined;}
  function disposeRegionVisuals(){
    for(const mesh of meshes.values())for(const child of [...mesh.children]){
      if(!child.userData.regionGuide&&!child.userData.regionGhost&&!child.userData.regionAxes&&!child.userData.regionPaths&&!child.userData.regionCandidate)continue;
      const drawable=child as THREE.Mesh<THREE.BufferGeometry,THREE.Material>;
      mesh.remove(drawable);drawable.geometry.dispose();drawable.material.dispose();
    }
  }
  function hideRegionCandidate(){
    const mesh=regionMesh();if(!mesh)return;mesh.material.visible=true;const guide=mesh.children.find(c=>c.userData.regionGuide);if(guide)guide.visible=true;
    const candidate=mesh.children.find(c=>c.userData.regionCandidate) as THREE.Mesh<THREE.BufferGeometry,THREE.Material>|undefined;
    if(candidate){mesh.remove(candidate);candidate.geometry.dispose();candidate.material.dispose();}
  }
  function cancelRegionDrag(keepPlan=false){
    const drag=regionDrag;regionDrag=undefined;regionPreviewStep=0;regionPreviewSummary="";hideRegionCandidate();if(!keepPlan)cancelRegionCalculation(false);
    if(drag?.button.hasPointerCapture(drag.id))drag.button.releasePointerCapture(drag.id);
    const ghost=regionMesh()?.children.find(c=>c.userData.regionGhost);
    if(ghost)ghost.visible=false;
    const paths=regionMesh()?.children.find(c=>c.userData.regionPaths);if(paths)paths.visible=false;
  }
  function clearRegion(){
    cancelRegionDrag();cancelRegionCalculation();regionFaces.clear();regionMapped=[];regionContact=undefined;regionPiece=undefined;disposeRegionVisuals();regionHUD.hidden=true;
    view.onRegionSelection?.(0);
  }
  function regionDirection(t:TriangleSelection){
    return localDirection(regionMapped.length?regionMapped.map(f=>[0,1,2].map(i=>i===f.axis?f.sign:0) as XYZ):[...regionFaces].map(f=>t.normal(f)),regionKind==='extrude'?-1:regionAxis);
  }
  function activeRegionAnchor():RegionAnchor{
    if(regionKind==='extrude'||regionKind==='move')return 'center';
    if(regionKind!=='stretch'&&(regionAnchor==='min'||regionAnchor==='max'))return 'center';
    return regionAnchor;
  }
  function updateRegionPivot(guide:THREE.Object3D){
    const dir=guide.userData.direction as ReturnType<typeof localDirection>;
    guide.userData.pivot=new THREE.Vector3(...regionPivot(regionMapped,activeRegionAnchor(),dir.axis,regionContact));
  }
  function regionGuide(local?:{point:XYZ;normal:XYZ;width:number;multiple:boolean}){
    const mesh=regionMesh(),piece=selected();if(!mesh||!piece)return;
    cancelRegionCalculation();hideRegionCandidate();disposeRegionVisuals();
    const prior=local?.multiple?[...regionMapped]:[];regionMapped=[];
    if(!regionFaces.size){view.onRegionSelection?.(0);render();return;}
    const t=topology(mesh.geometry),count=regionFaces.size;
    view.onRegionSelection?.(count,0,'Calculando área editable…');render();
    requestRegionCalculation({kind:'map',piece,...(local?{local}:{triangles:[...regionFaces].map(f=>({vertices:t.vertices(f),normal:t.normal(f)}))})},(result,error)=>{
      if(regionMesh()!==mesh||selected()!==piece)return;
      if(result?.kind==='map'){
        const next=new Map(prior.map(f=>[regionFaceKey(f),f]));
        const remove=local?.multiple&&result.faces.length&&result.faces.every(f=>next.has(regionFaceKey(f)));
        for(const f of result.faces)if(remove)next.delete(regionFaceKey(f));else next.set(regionFaceKey(f),f);
        if(next.size>MAX_REGION_COLUMNS){error='La región supera el límite de edición. Usa Área local.';next.clear();}
        regionMapped=[...next.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,f])=>f);
      }
      if(!regionMapped.length){
        if(local?.multiple&&!error){regionFaces.clear();view.onRegionSelection?.(0);}
        else view.onRegionSelection?.(count,0,error??'La selección no alcanza material editable. Elige Área local.');
        render();return;
      }
      // Display the editable mask rather than pretending the entire triangle is
      // a valid target: each square corresponds to one real surface column.
      const vertices=maskVertices(regionMapped).flat();
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeBoundingBox();
      const guide=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:'#ffd782',side:THREE.DoubleSide,transparent:true,opacity:.78,depthTest:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
      guide.userData.regionGuide=true;guide.userData.direction=regionDirection(t);updateRegionPivot(guide);guide.renderOrder=12;mesh.add(guide);
      let anchorWarning:string|undefined;
      if(activeRegionAnchor()==='point'&&regionContact){
        const snapped=regionPivot(regionMapped,'point',0,regionContact);
        if(Math.hypot(...snapped.map((n,i)=>n-regionContact![i]))>regionMapped[0].pitch*1.6){regionContact=snapped;updateRegionPivot(guide);anchorWarning=regionMapped.length+' columnas · Anclaje reubicado; toca la selección para cambiarlo.';}
      }
      buildRegionAxes();view.onRegionSelection?.(local?regionMapped.length:count,regionMapped.length,anchorWarning);render();
    });
  }
  function buildRegionAxes(){
    const mesh=regionMesh(),guide=mesh?.children.find(c=>c.userData.regionGuide) as THREE.Mesh<THREE.BufferGeometry>|undefined;
    if(!mesh||!guide)return;
    const old=mesh.children.find(c=>c.userData.regionAxes) as THREE.LineSegments<THREE.BufferGeometry,THREE.Material>|undefined;
    if(old){mesh.remove(old);old.geometry.dispose();old.material.dispose();}
    if(regionKind==='scale')return;
    const pivot=guide.userData.pivot as THREE.Vector3,dir=guide.userData.direction as ReturnType<typeof localDirection>;
    const pitch=selected()?.grid?.pitch??.05,length=Math.max(.18,pitch*5);
    const points:THREE.Vector3[]=[];
    function arrow(origin:THREE.Vector3,d:ReturnType<typeof localDirection>,size:number){
      const v=new THREE.Vector3().setComponent(d.axis,d.sign),tip=origin.clone().addScaledVector(v,size);
      const side=new THREE.Vector3().setComponent((d.axis+1)%3,1);
      const back=tip.clone().addScaledVector(v,-size*.24);
      points.push(origin.clone(),tip,tip.clone(),back.clone().addScaledVector(side,size*.15),tip.clone(),back.clone().addScaledVector(side,-size*.15));
    }
    if(regionKind==='extrude'){
      // Actual mapped volume columns, not the render triangle normals.
      const skip=Math.max(1,Math.ceil(regionMapped.length/12));
      for(let i=0;i<regionMapped.length;i+=skip){
        const f=regionMapped[i],p=new THREE.Vector3(...f.center);p.setComponent(f.axis,p.getComponent(f.axis)+f.sign*f.pitch/2);
        arrow(p,{axis:f.axis,sign:f.sign},length);
      }
    }else if(regionKind==='rotate'){
      const a=(dir.axis+1)%3,b=(dir.axis+2)%3,r=length*.85;
      const point=(t:number)=>pivot.clone().setComponent(a,pivot.getComponent(a)+r*Math.cos(t)).setComponent(b,pivot.getComponent(b)+r*Math.sin(t));
      for(let i=0;i<24;i++)points.push(point(i/24*Math.PI*2),point((i+1)/24*Math.PI*2));
      const tip=point(Math.PI/2),back=point(Math.PI/2-.35),w=new THREE.Vector3().setComponent(b,r*.24);
      points.push(tip,back.clone().add(w),tip,back.clone().sub(w));arrow(pivot,{axis:dir.axis,sign:1},length);
    }else{
      arrow(pivot,regionKind==='stretch'?{axis:dir.axis,sign:1}:dir,length);
      arrow(pivot,{axis:dir.axis,sign:regionKind==='stretch'?-1:dir.sign===1?-1:1},length);
    }
    const lines=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:regionKind==='extrude'?'#ffd782':['#ff9c91','#a1e69d','#91c8ff'][dir.axis],depthTest:false,transparent:true,opacity:.92}));
    lines.userData.regionAxes=true;lines.renderOrder=14;mesh.add(lines);
  }
  function updateRegionHUD(){
    const mesh=regionMesh(),guide=mesh?.children.find(c=>c.userData.regionGuide);
    const width=host.clientWidth,height=host.clientHeight;
    if(!mesh||!guide||!regionFaces.size||!regionMapped.length||view.tool!=='region'||view.combined||navigating||regionCommitPending||width<200||height<140){regionHUD.hidden=true;return;}
    const pivot=(guide.userData.pivot as THREE.Vector3).clone();
    const dir=guide.userData.direction as ReturnType<typeof localDirection>;
    const origin=mesh.localToWorld(pivot.clone()).project(camera);
    const target=mesh.localToWorld(pivot.clone().add(new THREE.Vector3().setComponent(dir.axis,dir.sign*.5))).project(camera);
    if(origin.z>1||origin.z< -1||Math.abs(origin.x)>1.1||Math.abs(origin.y)>1.1){regionHUD.hidden=true;return;}
    const screen=(p:THREE.Vector3):Point2=>[(p.x+1)*width/2,(1-p.y)*height/2];
    const anchor=screen(origin),end=screen(target),layout=regionHandleLayout(anchor,end,width,height,regionKind==='rotate'||regionKind==='scale'||regionKind==='stretch');
    regionPivotMarker.hidden=regionKind==='extrude'||regionKind==='move';regionPivotMarker.style.left=anchor[0]+'px';regionPivotMarker.style.top=anchor[1]+'px';
    const anchorNames={center:'Centro',point:'Punto',min:'Borde −',max:'Borde +'};regionPivotMarker.dataset.label=anchorNames[activeRegionAnchor()];
    if(!regionDrag)handleDirection=layout.direction;
    const labels=regionActionLabels(regionKind,dir);
    const colors=['#ff9c91','#a1e69d','#91c8ff'];regionHUD.style.setProperty('--region-axis-color',regionKind==='extrude'||regionKind==='scale'?'#ffd782':colors[dir.axis]);
    for(const b of handles){
      const sign=Number(b.dataset.regionHandle),[x,y]=sign>0?layout.positive:layout.negative;
      b.style.left=x+'px';b.style.top=y+'px';
      const label=sign>0?labels.plus:labels.minus;b.title=label;b.setAttribute('aria-label',label);
      b.textContent=(sign>0?'+':'−');
    }
    const dx=layout.positive[0]-layout.negative[0],dy=layout.positive[1]-layout.negative[1];
    regionLine.style.left=layout.negative[0]+'px';regionLine.style.top=layout.negative[1]+'px';
    regionLine.style.width=Math.hypot(dx,dy)+'px';regionLine.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
    regionLine.classList.toggle('is-fallback',layout.fallback);
    // When aligned with the camera or operating on several directions, the
    // screen controls remain explicit; don't imply a false projected axis.
    const depth=regionKind==='move'||regionKind==='extrude';
    const depthAligned=Math.hypot(end[0]-anchor[0],end[1]-anchor[1])<8;
    const toward=target.z<origin.z;
    const detail=depth&&depthAligned&&!(regionKind==='extrude'&&new Set(regionMapped.map(d=>d.axis+':'+d.sign)).size>1)?' · '+(toward?'+ hacia ti / − hacia el fondo':'+ hacia el fondo / − hacia ti'):'';
    const varied=regionKind==='extrude'&&new Set(regionMapped.map(d=>d.axis+':'+d.sign)).size>1;
    regionCaption.textContent=regionPreviewStep?'Vista previa · '+(regionPreviewStep>0?labels.plus:labels.minus)+' · '+(regionPreviewSummary||regionValue(regionKind,regionPreviewStep,selected()?.grid?.pitch??.05)):'− '+labels.minus+'  /  + '+labels.plus+' · '+(varied?'Normales locales':labels.axis)+detail;
    regionHUD.dataset.axis=String(dir.axis);regionHUD.dataset.fallback=String(layout.fallback);regionHUD.hidden=false;
  }
  function regionPlan(steps:number,preview:boolean):RegionPlanRequest|undefined{
    const piece=selected(),mesh=regionMesh();if(!piece||!mesh||!regionMapped.length)return;
    const dir=regionDirection(topology(mesh.geometry));
    return {kind:'plan',piece,faces:regionMapped,operation:regionKind,amount:steps*(regionKind==='move'?dir.sign:1),axis:dir.axis,smooth:regionSmooth,anchor:activeRegionAnchor(),contact:regionContact,preview};
  }
  const planKey=(j:RegionPlanRequest)=>JSON.stringify([j.operation,j.amount,j.axis,j.smooth,j.anchor,j.contact]);
  function showCandidate(result:Extract<RegionJobResult,{kind:'plan';changed:true}>){
    const mesh=regionMesh(),p=result.preview;if(!mesh||!p)return;
    hideRegionCandidate();
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(p.positions,3));geometry.setAttribute('normal',new THREE.BufferAttribute(p.normals,3));geometry.setIndex(new THREE.BufferAttribute(p.indices,1));
    const material=mesh.material.clone();material.visible=true;
    const candidate=new THREE.Mesh(geometry,material);candidate.userData.regionCandidate=true;mesh.add(candidate);
    mesh.material.visible=false;const guide=mesh.children.find(c=>c.userData.regionGuide);if(guide)guide.visible=false;
  }
  function previewRegion(steps:number){
    cancelRegionCalculation(false);hideRegionCandidate();regionPreviewStep=steps;
    const job=regionPlan(steps,true);if(!steps||!job){render();return;}
    regionPreviewSummary='Calculando resultado…';render();
    // Coalesce pointer steps. Once stable, show the actual candidate field.
    regionPreviewTimer=setTimeout(()=>{
      regionPreviewTimer=undefined;
      requestRegionCalculation(job,(result,error)=>{
        if(regionPreviewStep!==steps||regionCommitPending||selected()!==job.piece)return;
        if(result?.kind==='plan'&&result.changed){
          regionCandidate={key:planKey(job),result};showCandidate(result);regionPreviewSummary='Resultado listo';
        }else regionPreviewSummary=error??'Sin cambio de material';
        render();
      });
    },90);
  }
  for(const b of handles){
    b.addEventListener('pointerdown',event=>{
      if(event.button!==0||regionDrag||regionHUD.hidden)return;
      event.preventDefault();event.stopPropagation();
      const sign=Number(b.dataset.regionHandle);
      regionDrag={id:event.pointerId,button:b,start:[event.clientX,event.clientY],direction:[...handleDirection],sign,steps:sign*regionMagnitude,moved:false};
      b.setPointerCapture(event.pointerId);previewRegion(regionDrag.steps);
    });
    b.addEventListener('pointermove',event=>{
      const drag=regionDrag;if(drag?.id!==event.pointerId)return;
      const delta:Point2=[event.clientX-drag.start[0],event.clientY-drag.start[1]];
      if(Math.hypot(...delta)>=8)drag.moved=true;
      if(!drag.moved)return;
      const steps=projectedRegionSteps(regionKind,delta,drag.direction);
      if(steps!==drag.steps){drag.steps=steps;previewRegion(steps);}
    });
    b.addEventListener('pointerup',event=>{
      const drag=regionDrag;if(drag?.id!==event.pointerId)return;
      const delta:Point2=[event.clientX-drag.start[0],event.clientY-drag.start[1]];
      const steps=drag.moved||Math.hypot(...delta)>=8?projectedRegionSteps(regionKind,delta,drag.direction):drag.sign*regionMagnitude;
      cancelRegionDrag(Boolean(steps));render();if(steps)extrudeRegion(steps);
    });
    for(const name of ['pointercancel','lostpointercapture'])b.addEventListener(name,()=>{if(regionDrag?.button===b){cancelRegionDrag();render();}});
    b.addEventListener('click',event=>{if(event.detail===0&&!regionHUD.hidden)extrudeRegion(Number(b.dataset.regionHandle)*regionMagnitude);});
  }
  function maskVertices(faces:readonly RegionFace[]):XYZ[]{
    const out:XYZ[]=[];
    for(const f of faces){
      const [u,v]=[0,1,2].filter(i=>i!==f.axis),half=f.pitch/2,p=[...f.center] as XYZ;p[f.axis]+=f.sign*(half+f.pitch*.35);
      const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>{const q=[...p] as XYZ;q[u]+=x*half;q[v]+=y*half;return q;});
      for(const i of [0,1,2,0,2,3])out.push(points[i]);
    }
    return out;
  }
  const hoverFace=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color:'#b7fff1',transparent:true,opacity:.32,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
  const hoverPoint=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:'#ffd782',size:10,sizeAttenuation:false,depthWrite:false}));
  const hoverEdge=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:'#ffd782',depthWrite:false}));
  for(const [object,count] of [[hoverFace,1024*9],[hoverPoint,3],[hoverEdge,6]] as const){object.geometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(count),3));object.visible=false;object.frustumCulled=false;object.renderOrder=15;scene.add(object);}
  let hoverKey='';
  function hideRegionHover(){const changed=hoverFace.visible||hoverPoint.visible||hoverEdge.visible;for(const o of [hoverFace,hoverPoint,hoverEdge])o.visible=false;hoverKey='';return changed;}
  function frontFacing(mesh:THREE.Mesh,t:TriangleSelection,face:number){
    const normal=new THREE.Vector3(...t.normal(face)).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld));
    const point=mesh.localToWorld(new THREE.Vector3(...t.vertices(face)[0]));
    const direction=camera===orthographic?camera.getWorldDirection(new THREE.Vector3()).negate():camera.position.clone().sub(point);
    return normal.dot(direction)>1e-6;
  }
  function regionFeature(mesh:THREE.Mesh,t:TriangleSelection,face:number,event:{clientX:number;clientY:number;pointerType?:string}){
    const verts=t.vertices(face),rect=canvas.getBoundingClientRect(),world=verts.map(v=>mesh.localToWorld(new THREE.Vector3(...v)));
    const projected=world.map(v=>{const q=v.clone().project(camera);return [rect.left+(q.x+1)*rect.width/2,rect.top+(1-q.y)*rect.height/2];});
    const p=[event.clientX,event.clientY],limit=event.pointerType==='touch'?28:18;
    let best=-1,bestDist=limit,contact:XYZ|undefined;
    for(let j=0;j<3;j++){
      const a=projected[j],b=projected[(j+1)%3],dx=b[0]-a[0],dy=b[1]-a[1];
      const k=regionWidth===-2?0:Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
      const distance=Math.hypot(p[0]-a[0]-k*dx,p[1]-a[1]-k*dy);
      if(distance<=bestDist){
        const t=camera===orthographic?k:perspectiveSegmentParameter(k,-world[j].clone().applyMatrix4(camera.matrixWorldInverse).z,-world[(j+1)%3].clone().applyMatrix4(camera.matrixWorldInverse).z);
        bestDist=distance;best=j;contact=verts[j].map((v,i)=>v+t*(verts[(j+1)%3][i]-v)) as XYZ;
      }
    }
    return best<0?undefined:{distance:bestDist,faces:(regionWidth===-2?t.vertexPatch(face,best):t.edgePatch(face,best)).filter(f=>frontFacing(mesh,t,f)),contact:contact!,vertices:regionWidth===-2?[verts[best]]:[verts[best],verts[(best+1)%3]]};
  }
  const localWidth=()=>regionWidth===-4?3:regionWidth===-5?5:regionWidth===-6?9:0;
  function nearSelectedBounds(event:{clientX:number;clientY:number},padding:number){
    const mesh=meshes.get(view.selected??'');if(!mesh)return false;
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;if(!b)return false;
    const rect=canvas.getBoundingClientRect(),xs:number[]=[],ys:number[]=[];
    for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
      const p=mesh.localToWorld(new THREE.Vector3(x,y,z)).project(camera);xs.push(rect.left+(p.x+1)*rect.width/2);ys.push(rect.top+(1-p.y)*rect.height/2);
    }
    return event.clientX>=Math.min(...xs)-padding&&event.clientX<=Math.max(...xs)+padding&&event.clientY>=Math.min(...ys)-padding&&event.clientY<=Math.max(...ys)+padding;
  }
  type RegionTarget={mesh:THREE.Mesh;face:number;faces:number[];contact:XYZ;normal:XYZ;feature?:ReturnType<typeof regionFeature>;local?:RegionFace[]};
  function regionTarget(event:{clientX:number;clientY:number;pointerType?:string},allowLocalPreview=false):RegionTarget|undefined{
    const featureMode=regionWidth===-2||regionWidth===-3,primary=regionHit(event);
    const candidate=(hit:THREE.Intersection|undefined):RegionTarget|undefined=>{
      if(!hit||hit.faceIndex==null)return;const mesh=hit.object as THREE.Mesh,face=hit.faceIndex,t=topology(mesh.geometry);
      const local=localWidth(),contact=mesh.worldToLocal(hit.point.clone()).toArray() as XYZ,normal=t.normal(face);
      if(local){
        const piece=view.entries.find(e=>e.piece.id===mesh.userData.pieceId)?.piece;
        return {mesh,face,faces:[face],contact,normal,local:allowLocalPreview&&piece?.clay&&piece.grid?selectRegionFaces(piece,contact,normal,local):undefined};
      }
      if(!topologyAvailable(mesh.geometry))return;
      if(featureMode){const feature=regionFeature(mesh,t,face,event);return feature&&{mesh,face,faces:feature.faces,contact:feature.contact,normal,feature};}
      const planar=regionWidth===0?t.planarPatch(face):undefined;if(planar?.truncated)return;
      const faces=planar?.faces??(regionWidth===-1?t.quadPatch(face):regionWidth>=8?t.patchCount(face,regionWidth):t.patch(face,Math.max(0,regionWidth-1)));
      return {mesh,face,faces:faces.filter(f=>frontFacing(mesh,t,f)),contact,normal};
    };
    const first=candidate(primary);if(first||!featureMode||!nearSelectedBounds(event,event.pointerType==='touch'?28:18))return first;
    // Sampling short screen-space offsets permits selecting a visible point
    // whose disc lies just outside the solid, without raycasting back faces.
    const radius=event.pointerType==='touch'?20:12;let best:RegionTarget|undefined,bestEvent:{clientX:number;clientY:number}|undefined;
    for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]]){
      const sample={clientX:event.clientX+radius*x,clientY:event.clientY+radius*y},found=candidate(regionHit(sample,true));
      if(found?.feature&&(!best||found.feature.distance<best.feature!.distance)){best=found;bestEvent=sample;}
    }
    // Confirm that the winning sample is not occluded by another piece.
    return best&&bestEvent&&regionHit(bestEvent)?.object===best.mesh?best:undefined;
  }
  let hoverFrame=0,hoverEvent:PointerEvent|undefined;
  function queueRegionHover(event:PointerEvent){
    if(event.pointerType==='touch')return;hoverEvent=event;if(hoverFrame)return;
    hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;const latest=hoverEvent;hoverEvent=undefined;
      if(!latest||view.tool!=='region'||view.combined||navigating||down||stroke||regionDrag||regionCommitPending){if(hideRegionHover())render();return;}
      const current=meshes.get(view.selected??'');
      if(current&&!topologyAvailable(current.geometry)){canvas.style.cursor='progress';if(hideRegionHover())render();return;}
      let target:RegionTarget|undefined;try{target=regionTarget(latest,true);}catch{return;}
      if(!target||!target.faces.length){canvas.style.cursor='default';if(hideRegionHover())render();return;}
      const {mesh,faces,feature,local}=target,t=topology(mesh.geometry);
      const key=[mesh.uuid,regionWidth,local?local.map(regionFaceKey).join(','):faces.join(','),feature?.vertices.flat().join(',')].join('|');
      if(hoverKey===key)return;
      hideRegionHover();hoverKey=key;
      function setHover(object:THREE.Mesh|THREE.Points|THREE.LineSegments,vertices:XYZ[]){
        const pos=object.geometry.getAttribute('position'),count=Math.min(pos.count,vertices.length);
        for(let i=0;i<count;i++){const p=mesh.localToWorld(new THREE.Vector3(...vertices[i]));pos.setXYZ(i,p.x,p.y,p.z);}
        object.geometry.setDrawRange(0,count);pos.needsUpdate=true;object.visible=count>0;
      }
      setHover(hoverFace,local?maskVertices(local):faces.flatMap(f=>t.vertices(f)));
      if(feature)setHover(regionWidth===-2?hoverPoint:hoverEdge,feature.vertices);
      canvas.style.cursor='pointer';render();
    });
  }
  function pickRegion(event:{clientX:number;clientY:number;shiftKey:boolean;pointerType?:string}){
    if(regionCommitPending||regionTask==='map')return;
    const target=regionTarget(event);
    if(!target){
      const h=regionHit(event);
      if(h){const g=(h.object as THREE.Mesh).geometry;if(!topologyAvailable(g))view.onRegionSelection?.(regionFaces.size,regionMapped.length,resourceFailed.has(g)?'No se pudo preparar la topología. Usa Área local.':'Preparando la malla. Intenta nuevamente.');else view.onRegionSelection?.(regionFaces.size,regionMapped.length,'Acerca el puntero a un elemento visible o elige Área local.');}
      else if(regionWidth!==-2&&regionWidth!==-3){clearRegion();render();}
      return;
    }
    const id=target.mesh.userData.pieceId;if(typeof id!=='string'||!target.faces.length)return;
    if(id!==view.selected)onSelect(id);
    const piece=selected(),mesh=meshes.get(id);if(!piece||piece.id!==id||!mesh||view.tool!=='region')return;
    const multiple=regionPiece===id&&(regionMultiple||event.shiftKey),contact=target.contact;
    if(regionPiece===id&&activeRegionAnchor()==='point'&&!multiple&&regionMapped.some(f=>Math.hypot(...f.center.map((n,i)=>n-contact[i]))<=f.pitch*1.6)){
      regionContact=contact;const guide=mesh.children.find(c=>c.userData.regionGuide);if(guide){updateRegionPivot(guide);buildRegionAxes();render();}return;
    }
    const width=localWidth();
    const next=width?[target.face]:mergeRegionSelection([...regionFaces],target.faces,multiple);
    if(!next){view.onRegionSelection?.(regionFaces.size,regionMapped.length,'Demasiadas caras seleccionadas. Usa Área local.');return;}
    if(regionPiece!==id)clearRegion();
    const removed=multiple&&!width&&target.faces.every(f=>regionFaces.has(f));
    regionPiece=id;if((!removed&&!(width&&multiple))||!regionContact)regionContact=contact;regionFaces.clear();for(const face of next)regionFaces.add(face);
    regionGuide(width?{point:contact,normal:target.normal,width,multiple}:undefined);
  }
  function extrudeRegion(steps:number){
    if(view.combined||navigating||view.tool!=='region'||regionCommitPending)return false;
    const job=regionPlan(steps,false);if(!job)return false;
    const piece=job.piece,baseline=piece.clay,mesh=regionMesh();
    const before=snapshotClay(piece),cached=regionCandidate?.key===planKey(job)?regionCandidate.result:undefined;
    hideRegionCandidate();regionCommitPending=true;
    view.onRegionSelection?.(regionFaces.size,0,'Aplicando operación…');
    const finish=(result?:RegionJobResult,error?:string)=>{
      if(!regionCommitPending||regionMesh()!==mesh||selected()!==piece||piece.clay!==baseline)return;
      regionCommitPending=false;regionCandidate=undefined;
      if(result?.kind!=='plan'||!result.changed){
        view.onRegionSelection?.(regionFaces.size,regionMapped.length,error??'La región no cambió. Prueba otra dirección o un área distinta.');
        render();return;
      }
      piece.grid=result.grid;piece.clay=result.clay;
      clearRegion();const after=snapshotClay(piece);
      if(onEdit(()=>restoreClay(piece,before),()=>restoreClay(piece,after))===false){restoreClay(piece,before);return;}
      update(view);
    };
    if(cached){finish(cached);return true;}
    if(regionPreviewTimer!==undefined){clearTimeout(regionPreviewTimer);regionPreviewTimer=undefined;}
    requestRegionCalculation(job,finish);return true;
  }
  function setOrbit() {
    orbit.enabled = !transform.dragging;
    hideRegionHover();
    const selecting = (view.tool === 'select'||view.tool==='region') && !navigating;
    const translating=view.tool==='translate'&&!view.combined&&!navigating;
    const editing = brushActive() || placementActive() || selecting || translating;
    orbit.mouseButtons.LEFT = editing ? null : THREE.MOUSE.ROTATE;
    orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
    orbit.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    // Touch routing is chosen on contact, before OrbitControls observes it.
    // Do not reset an in-progress gesture on selection refresh.
    if(!activeTouches.size){
      orbit.touches.ONE = editing ? null : THREE.TOUCH.ROTATE;
      orbit.touches.TWO = navigating||view.combined||view.tool==='orbit'?THREE.TOUCH.DOLLY_PAN:THREE.TOUCH.DOLLY_ROTATE;
    }
    transform.enabled=!navigating&&!activeTouches.camera&&!directMove&&Boolean(transform.object);
    canvas.style.cursor = selecting ? 'default' : editing ? (view.tool==='hands'?'grab':'crosshair') : 'grab';
    if (!editing) hideCursors();
  }

  function setNavigation(active: boolean) {
    if (active) {cancelStroke();cancelRegionDrag();view.onRegionSelection?.(regionFaces.size,regionMapped.length);}
    navigating = active;
    transform.enabled = !active&&Boolean(transform.object);
    setOrbit();render();
  }

  transform.addEventListener('dragging-changed', setOrbit);
  transform.addEventListener('mouseDown', () => {
    const pieces = selectedPieces();
    if (!pieces.length) return;
    poseBefore = pieces.map(snapshotPose);
    if (transform.object === groupProxy) {
      groupProxy.updateMatrixWorld(true);
      groupStart = groupProxy.matrixWorld.clone();
      groupInitialMatrices = new Map(pieces.map(piece => {
        const mesh = meshes.get(piece.id)!;
        mesh.updateMatrixWorld(true);
        return [piece.id, mesh.matrixWorld.clone()];
      }));
    }
  });

  function applyGroupTransform() {
    if (!groupStart || !poseBefore || updatingGroup) return;
    updatingGroup = true;
    try {
      if (transform.getMode() === 'scale') {
        // Uniform group scaling preserves relative poses and avoids shearing rotated pieces.
        const axis = transform.axis;
        const value = axis === 'X' ? groupProxy.scale.x : axis === 'Y' ? groupProxy.scale.y :
          axis === 'Z' ? groupProxy.scale.z : Math.cbrt(Math.abs(groupProxy.scale.x * groupProxy.scale.y * groupProxy.scale.z));
        const low = Math.max(...poseBefore.flatMap(({ scale }) => scale.map(v => .1 / v)));
        const high = Math.min(...poseBefore.flatMap(({ scale }) => scale.map(v => 8 / v)));
        groupProxy.scale.setScalar(THREE.MathUtils.clamp(value, low, high));
      } else if (transform.getMode() === 'translate') {
        const start = new THREE.Vector3().setFromMatrixPosition(groupStart);
        const delta = groupProxy.position.clone().sub(start);
        for (let axis = 0; axis < 3; axis++) {
          const values = poseBefore.map(({ position }) => position[axis]);
          delta.setComponent(axis, THREE.MathUtils.clamp(delta.getComponent(axis), -30 - Math.min(...values), 30 - Math.max(...values)));
        }
        groupProxy.position.copy(start.add(delta));
      }
      groupProxy.updateMatrixWorld(true);
      const delta = groupProxy.matrixWorld.clone().multiply(groupStart.clone().invert());
      for (const [id, matrix] of groupInitialMatrices) {
        const mesh = meshes.get(id);
        if (mesh) {
          const next = delta.clone().multiply(matrix);
          next.decompose(mesh.position, mesh.quaternion, mesh.scale);
          mesh.updateMatrixWorld(true);
        }
      }
      render();
    } finally { updatingGroup = false; }
  }

  transform.addEventListener('objectChange', () => {
    const object = transform.object;
    if (!object) return;
    if (object === groupProxy) { applyGroupTransform(); return; }
    if (transform.getMode() === 'scale') {
      object.scale.clampScalar(.1, 8);
    } else if (transform.getMode() === 'translate') {
      object.position.clampScalar(-30, 30);
    }
  });

  function finishDrag() {
    if (!poseBefore || !transform.object) return;
    const before = poseBefore;
    poseBefore = undefined;
    groupStart = undefined;
    groupInitialMatrices.clear();
    for (const { piece } of before) {
      const mesh = meshes.get(piece.id);
      if (!mesh) continue;
      piece.position = mesh.position.toArray();
      piece.rotation = [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z].map(angle =>
        THREE.MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI) as XYZ;
      piece.scale = mesh.scale.toArray();
    }
    const after = before.map(({ piece }) => snapshotPose(piece));
    if (after.some(({ position }) => position.some(value => Math.abs(value) > 40))) {
      for (const state of before) {
        restorePose(state);
        const mesh = meshes.get(state.piece.id);
        if (mesh) {
          mesh.position.set(...state.position);
          mesh.rotation.set(...state.rotation);
          mesh.scale.set(...state.scale);
        }
      }
      configureTransform();
      view.onError?.('El grupo excede los límites del taller.');
      render();
      return;
    }
    const changed = before.some((state, index) =>
      [...state.position, ...state.rotation, ...state.scale].some((value, i) =>
        Math.abs(value - [...after[index].position, ...after[index].rotation, ...after[index].scale][i]) > 1e-6));
    if (changed) onEdit(() => before.forEach(restorePose), () => after.forEach(restorePose));
    if (transform.object === groupProxy) configureTransform();
  }
  transform.addEventListener('mouseUp', finishDrag);

  function setRay(event: {clientX: number; clientY: number}) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return false;
    coords.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    ray.setFromCamera(coords, camera);
    return true;
  }
  function hit(event: {clientX: number; clientY: number}, targets: THREE.Object3D[]) {
    return setRay(event) ? ray.intersectObjects(targets, false)[0] : undefined;
  }
  // Pick against the current field, not an obsolete render mesh, while the
  // worker is catching up. Other pieces still participate in occlusion.
  function brushHit(event:{clientX:number;clientY:number}):THREE.Intersection|undefined{
    const targets=[...meshes.values()];
    const pending=previewPending??previewFlight?.piece;
    const mesh=pending&&meshes.get(pending.id);
    if(!pending?.clay||!pending.grid||!mesh)return hit(event,targets);
    if(!setRay(event))return;
    const other=ray.intersectObjects(targets.filter(target=>target!==mesh),false)[0];
    const inverse=mesh.matrixWorld.clone().invert();
    const local=ray.ray.clone().applyMatrix4(inverse);
    const contact=clayContact(pending.clay,pending.grid,local.origin.toArray(),local.direction.toArray());
    if(!contact)return other;
    const point=mesh.localToWorld(new THREE.Vector3(...contact.point));
    const distance=point.distanceTo(ray.ray.origin);
    if(other&&other.distance<distance)return other;
    return {point,normal:new THREE.Vector3(...contact.normal),distance,object:mesh};
  }
  function floorPoint(event: PointerEvent) {
    if (!setRay(event)) return undefined;
    const intersection = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return intersection && Math.abs(intersection.x) <= 15 && Math.abs(intersection.z) <= 15 ? intersection : undefined;
  }

  // Opt-in browser benchmark; no telemetry or performance entries in normal use.
  const benchmark=new URLSearchParams(location.search).get('benchmark')==='1';
  let firstBrushInput:number|undefined;
  let brushRenderFrame=0,brushMeshReady=false;
  function requestBrushRender(meshReady=false){
    brushMeshReady ||= meshReady;
    if(brushRenderFrame)return;
    brushRenderFrame=requestAnimationFrame(()=>{
      brushRenderFrame=0;
      const started=benchmark?performance.now():0;
      render();
      if(benchmark){
        const end=performance.now();
        performance.measure('shadowverse.brush-render-submit',{start:started,end});
        if(brushMeshReady&&firstBrushInput!==undefined){performance.measure('shadowverse.brush-to-render',{start:firstBrushInput,end});firstBrushInput=undefined;}
      }
      brushMeshReady=false;
    });
  }
  function replaceBrushGeometry(piece: Piece, restorePreview = false) {
    const started=benchmark?performance.now():0;
    const mesh = meshes.get(piece.id);
    if (!mesh) return;
    const preview = restorePreview ? view.editPreview : undefined;
    const usePatches=!restorePreview&&!view.editPreview&&!!(piece.baseSize||piece.surfaceReference)&&(piece.clay?.length??0)>=400_000;
    if(!usePatches||cachedPiece!==piece.id)releaseBrushCache();
    if(usePatches)cachedPiece=piece.id;
    const next=preview ? surfaceGeometry(preview.surface, preview.colors) : geometryOf(piece,usePatches?brushSurfaceCache:undefined,restorePreview);
    mesh.geometry.dispose();
    mesh.geometry=next;
    // Interactive extraction is not necessarily the settled, refined surface.
    delete mesh.userData.geometryStamp;
    if (view.editPreview) {
      mesh.material.vertexColors = Boolean(preview?.colors);
      mesh.material.color.set(preview?.colors ? '#ffffff' : '#cf9776');
      mesh.material.flatShading = preview ? !preview.rounded : false;
      mesh.material.needsUpdate = true;
    }
    render();
    if(benchmark){
      const end=performance.now();
      performance.measure('shadowverse.remesh',{start:started,end});
      if(firstBrushInput!==undefined){performance.measure('shadowverse.brush-to-render',{start:firstBrushInput,end});firstBrushInput=undefined;}
    }
  }
  function installBrushPreview(piece:Piece,preview:HandPreview){
    const mesh=meshes.get(piece.id);if(!mesh)return;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(preview.positions,3));
    geometry.setAttribute('normal',new THREE.BufferAttribute(preview.normals,3));
    geometry.setIndex(new THREE.BufferAttribute(preview.indices,1));
    mesh.geometry.dispose();mesh.geometry=geometry;delete mesh.userData.geometryStamp;
    if(view.editPreview){
      mesh.material.vertexColors=false;mesh.material.color.set('#cf9776');
      mesh.material.flatShading=false;mesh.material.needsUpdate=true;
    }
    requestBrushRender(true);
  }
  function flushBrushPreview(){
    const pending=previewPending??previewFlight?.piece;
    discardBrushPreview();
    if(pending)replaceBrushGeometry(pending);
  }
  function getBrushWorker(){
    if(brushWorkerUnavailable)return undefined;
    if(brushWorker)return brushWorker;
    try{
      const worker=new Worker(new URL('./brush-preview-worker.ts',import.meta.url),{type:'module'});
      brushWorker=worker;
      const fallback=()=>{
        if(brushWorker!==worker)return;
        brushWorkerUnavailable=true;
        // Recompute the latest authoritative state, not the failed snapshot.
        const pending=previewPending??previewFlight?.piece;
        discardBrushPreview();worker.terminate();brushWorker=undefined;
        if(pending)replaceBrushGeometry(pending);
      };
      worker.onerror=fallback;
      worker.onmessage=(event:MessageEvent<BrushPreviewResult>)=>{
        const flight=previewFlight,result=event.data;
        if(brushWorker!==worker||!flight||flight.revision!==result.revision)return;
        if(result.error){fallback();return;}
        previewFlight=undefined;
        const started=benchmark?performance.now():0;
        if(result.preview)installBrushPreview(flight.piece,result.preview);
        // An exact reversal may restore the analytic primitive. Never replace
        // a newer state with a stale primitive fallback.
        else if(flight.clay===flight.piece.clay)replaceBrushGeometry(flight.piece);
        if(benchmark&&result.preview){
          const end=performance.now();
          performance.measure('shadowverse.remesh',{start:flight.started,end});
          performance.measure('shadowverse.preview-main-thread',{start:started,end});
        }
        if(previewPending)dispatchBrushPreview();
      };
      return worker;
    }catch{brushWorkerUnavailable=true;return undefined;}
  }
  function dispatchBrushPreview(){
    if(previewFrame)cancelAnimationFrame(previewFrame);
    previewFrame=0;
    if(previewFlight)return;
    const latest=previewPending;previewPending=undefined;
    if(!latest)return;
    const worker=getBrushWorker();
    if(!worker){replaceBrushGeometry(latest);return;}
    const revision=++previewRevision,started=benchmark?performance.now():0;
    previewFlight={revision,piece:latest,clay:latest.clay,started};
    const job:BrushPreviewJob={revision,piece:latest};
    try{worker.postMessage(job);}
    catch{brushWorkerUnavailable=true;flushBrushPreview();}
  }
  function queueBrushPreview(piece:Piece){
    const mesh=meshes.get(piece.id);if(mesh)delete mesh.userData.geometryStamp;
    previewPending=piece;
    if(!previewFrame&&!previewFlight)previewFrame=requestAnimationFrame(dispatchBrushPreview);
  }
  function scheduleGeometry(piece: Piece, restorePreview = false) {
    if(restorePreview)discardBrushPreview();
    if(!restorePreview&&(stroke&&stroke.tool!=='hands')&&!brushWorkerUnavailable){
      queueBrushPreview(piece);return;
    }
    if (restorePreview && updateFrame) { cancelAnimationFrame(updateFrame); updateFrame = 0; }
    dirtyPiece = piece;
    if (updateFrame) return;
    updateFrame = requestAnimationFrame(() => {
      updateFrame = 0;
      if (!dirtyPiece) return;
      replaceBrushGeometry(dirtyPiece, restorePreview);
      dirtyPiece = undefined;
      requestBrushRender();
    });
  }

  function placeCursor(cursor: THREE.LineLoop, object: THREE.Object3D | undefined, point: THREE.Vector3, normal: THREE.Vector3, radius: number) {
    cursor.matrix.copy(brushCursorMatrix(point,normal,radius,object?.matrixWorld));
    cursor.matrixWorldNeedsUpdate = true;
    cursor.visible = true;
  }
  function localNormal(intersection: THREE.Intersection) {
    // Mesh.raycast returns interpolated normals in object-local space.
    return (intersection.normal ?? intersection.face?.normal ?? new THREE.Vector3(0, 0, 1)).clone().normalize();
  }
  function showBrush(event: PointerEvent) {
    if (placementActive() && event.buttons <= 1) {
      const point = floorPoint(event);
      if (point) {
        if (placementGhost && view.placementPreview) {
          placementGhost.position.set(point.x, view.placementPreview.dimensions[1]/2, point.z);
          placementGhost.visible = true;
        }
        placeCursor(brushCursor, undefined, point, new THREE.Vector3(0, 1, 0), Math.max(.1, view.radius));
        mirroredCursor.visible = false;
        render();
      } else hideCursors();
      return;
    }
    if (!brushActive() || transform.dragging || (event.buttons !== 0 && event.buttons !== 1)) {
      hideCursors();
      return;
    }
    const intersection = view.tool==='hands'?hit(event,[...meshes.values()]):brushHit(event);
    if (!intersection || (stroke && intersection.object.userData.pieceId !== stroke.piece.id)) { hideCursors(); return; }
    const object = intersection.object;
    const point = object.worldToLocal(intersection.point.clone());
    const normal = localNormal(intersection);
    const tool = stroke?.tool ?? (isBrushTool(view.tool) ? view.tool : 'add');
    const pressure = strokePressure(event.pointerType,event.pressure,stroke?.pressure);
    const brushColors:Record<BrushTool,string>={add:'#8cf5be',carve:'#ffa68e',smooth:'#9bd8ff',pull:'#f7d997',pinch:'#d8b3ff',flatten:'#a5e8df',drill:'#ffbd85',hands:'#a2ecd4'};
    cursorMaterial.color.set(brushColors[tool]);
    const radius = tool==='hands'?(stroke?.hand?.gesture.radius??view.handRadius??.65):brushFootprintRadius(tool, stroke?.radius ?? view.radius, (stroke?.strength ?? view.strength ?? .75) * pressure, stroke?.falloff ?? view.falloff ?? .5);
    placeCursor(brushCursor, object, point, normal, radius);
    depthGuide.visible=tool==='add'||tool==='carve';
    if(depthGuide.visible){
      const extent=(stroke?.radius??view.radius)*(1-(stroke?.falloff??view.falloff??.5)*.18)*Math.min(1,(stroke?.strength??view.strength??.75)*pressure)*(stroke?.depth??view.depth??1);
      const start=object.localToWorld(point.clone()),end=object.localToWorld(point.clone().addScaledVector(normal,extent*(tool==='add'?1:-1)));
      const pos=depthGeometry.getAttribute('position');pos.setXYZ(0,start.x,start.y,start.z);pos.setXYZ(1,end.x,end.y,end.z);pos.needsUpdate=true;depthGeometry.computeBoundingSphere();
      depthGuide.material.color.set(brushColors[tool]);
    }
    const symmetry = stroke?.symmetry ?? view.symmetry ?? 'none';
    if (symmetry !== 'none') {
      const axis = { x: 0, y: 1, z: 2 }[symmetry];
      const mirroredPoint = point.clone(), mirroredNormal = normal.clone();
      mirroredPoint.setComponent(axis, -point.getComponent(axis));
      mirroredNormal.setComponent(axis, -normal.getComponent(axis));
      if (mirroredPoint.distanceTo(point) > .01) placeCursor(mirroredCursor, object, mirroredPoint, mirroredNormal, radius);
      else mirroredCursor.visible = false;
    } else mirroredCursor.visible = false;
    if(tool==='hands')render();else requestBrushRender();
  }

  function queueBrushCursor(event:PointerEvent){
    cursorEvent=event;
    if(!cursorFrame)cursorFrame=requestAnimationFrame(()=>{
      cursorFrame=0;const latest=cursorEvent;cursorEvent=undefined;
      if(latest&&!stroke?.hand)showBrush(latest);
    });
  }

  function applyHandPreview(active:NonNullable<typeof stroke>,candidate:Piece,changed:boolean,preview?:HandPreview){
    const hand=active.hand!;
    if(!changed&&!hand.segmentChanged)return;
    active.piece.clay=candidate.clay;active.piece.grid=candidate.grid;active.piece.baseSize=candidate.baseSize;active.piece.surfaceReference=candidate.surfaceReference;
    hand.segmentChanged=changed;active.changed=hand.priorChanged||changed;
    const mesh=meshes.get(active.piece.id);
    if(changed&&preview&&mesh&&candidate.grid){
      if(updateFrame)cancelAnimationFrame(updateFrame);
      updateFrame=0;dirtyPiece=undefined;
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(preview.positions,3));
      geometry.setAttribute('normal',new THREE.BufferAttribute(preview.normals,3));
      geometry.setIndex(new THREE.BufferAttribute(preview.indices,1));
      mesh.geometry.dispose();mesh.geometry=geometry;delete mesh.userData.geometryStamp;
      if(view.editPreview){mesh.material.vertexColors=false;mesh.material.color.set('#cf9776');mesh.material.flatShading=false;mesh.material.needsUpdate=true;}
      render();
    }else scheduleGeometry(active.piece,!active.changed);
  }
  function failHand(active:NonNullable<typeof stroke>,error:unknown){
    active.failed=true;
    if(active.changed){restoreClay(active.piece,active.before);active.changed=false;scheduleGeometry(active.piece,true);}
    view.onError?.(error instanceof Error?error.message:'No se pudo deformar la pieza.');
  }
  function queueHandPreview(event:PointerEvent){
    if(stroke?.hand)stroke.hand.pressure=handPressure(event.pointerType,event.pressure,stroke.hand.pressure);
    handEvent=event;
    if(!handFrame)handFrame=requestAnimationFrame(()=>{
      handFrame=0;const latest=handEvent;handEvent=undefined;if(latest)deformHand(latest);
    });
  }
  function getHandWorker(){
    if(handWorkerUnavailable)return undefined;
    if(handWorker)return handWorker;
    try{
      handWorker=new Worker(new URL('./hand-worker.ts',import.meta.url),{type:'module'});
      handWorker.onmessage=(event:MessageEvent<{id:number;changed?:boolean;piece?:Piece;preview?:HandPreview;error?:string}>)=>{
        const active=stroke,hand=active?.hand,data=event.data;
        if(!active||!hand||hand.id!==data.id)return;
        hand.busy=false;
        if(data.error){failHand(active,Error(data.error));return;}
        applyHandPreview(active,data.piece??{...active.piece,...hand.base},Boolean(data.changed),data.preview);
        hand.lastApplied=hand.lastRequested;
        if(handEvent)queueHandPreview(handEvent);
      };
      handWorker.onerror=()=>{
        handWorker?.terminate();handWorker=undefined;handWorkerUnavailable=true;
        if(stroke?.hand){stroke.hand.busy=false;if(handEvent)queueHandPreview(handEvent);}
      };
      return handWorker;
    }catch{handWorkerUnavailable=true;return undefined;}
  }
  function projectedHandPoint(hand:HandDrag,mesh:THREE.Object3D,event:PointerEvent):XYZ|undefined {
    if(!setRay(event))return undefined;
    const projected=ray.ray.intersectPlane(hand.plane,new THREE.Vector3());
    return projected?mesh.worldToLocal(projected).toArray():undefined;
  }
  function deformHand(event:PointerEvent,final=false) {
    const active=stroke,hand=active?.hand;
    if(!active||!hand||active.failed)return;
    const mesh=meshes.get(active.piece.id);
    if(!mesh)return;
    const point=projectedHandPoint(hand,mesh,event);if(!point)return;
    const delta=new THREE.Vector3(...point).sub(new THREE.Vector3(...hand.gesture.anchor));
    const radius=hand.gesture.radius,pressure=hand.pressure=handPressure(event.pointerType,event.pressure,hand.pressure);
    const pair=hand.pair;
    if(pair){const index=pair.ids.indexOf(event.pointerId);if(index>=0)pair.current[index]=point;}
    const g:HandGesture=pair?twoHandGesture(hand.gesture,pair.start,pair.current,pair.normal):
      mouseHandGesture(hand.gesture,delta.toArray(),delta.dot(hand.right)/radius,-delta.dot(hand.up)/radius,event.pointerType,hand.sensitivity,active.strength*pressure);
    const candidate={...active.piece,...hand.base},key=JSON.stringify(g);
    try{
      const end=new THREE.Vector3(...hand.gesture.anchor).add(new THREE.Vector3(...g.delta));
      const start=mesh.localToWorld(new THREE.Vector3(...hand.gesture.anchor));
      const tip=mesh.localToWorld(end);
      const attr=depthGeometry.getAttribute('position');attr.setXYZ(0,start.x,start.y,start.z);attr.setXYZ(1,tip.x,tip.y,tip.z);attr.needsUpdate=true;depthGeometry.computeBoundingSphere();
      depthGuide.visible=true;depthGuide.material.color.set('#a2ecd4');
      if(pair){
        placeCursor(brushCursor,mesh,new THREE.Vector3(...pair.current[0]),new THREE.Vector3(...g.normal),radius*.45);
        placeCursor(mirroredCursor,mesh,new THREE.Vector3(...pair.current[1]),new THREE.Vector3(...g.normal),radius*.45);
        depthGuide.visible=false;
      }else{
        placeCursor(brushCursor,mesh,new THREE.Vector3(...hand.gesture.anchor),new THREE.Vector3(...hand.gesture.normal),radius);
        mirroredCursor.visible=false;
      }
      render();
      // A settled worker result at the release position is already canonical.
      if(final&&hand.lastApplied===key)return;
      const worker=final?undefined:getHandWorker();
      if(worker){
        if(hand.busy){handEvent=event;return;}
        const job:HandJob={id:hand.id,gesture:g,symmetry:active.symmetry,...(!hand.sent?{piece:candidate}:{})};
        worker.postMessage(job);hand.sent=true;hand.busy=true;hand.lastRequested=key;
      }else{
        hand.source??=prepareHandSource(candidate);
        const changed=deformClayByHand(candidate,g,active.symmetry,hand.source);
        applyHandPreview(active,candidate,changed);hand.lastApplied=key;
      }
    }catch(error){failHand(active,error);}
  }

  function sculpt(event: PointerEvent, settle=false, initialHit?:THREE.Intersection) {
    if (!stroke || stroke.failed || (stroke.tool==='drill'&&stroke.sampled)) return;
    const active = stroke;
    if(active.tool==='hands'){deformHand(event);return;}
    const samePoint = active.lastClient?.[0]===event.clientX && active.lastClient[1]===event.clientY;
    active.pressure = strokePressure(event.pointerType,event.pressure,active.pressure);
    let samples;
    if(samePoint) {
      // The last stamp may have changed the surface under a stationary pen.
      // Do not raycast again solely because pointerup/coalescing repeats a pixel.
      active.trail.updatePressure(active.pressure);
      samples=settle?active.trail.settle():[];
    } else {
      active.lastClient=[event.clientX,event.clientY];
      const mesh = meshes.get(active.piece.id);
      if (!mesh) return;
      const intersection = initialHit??brushHit(event);
      // Never paint through another piece or onto the far side of a selected object via a ray hit on an occluder.
      if (!intersection || intersection.object !== mesh) { active.trail.break(); return; }
      const point = mesh.worldToLocal(intersection.point.clone()).toArray();
      const normal = localNormal(intersection).toArray();
      samples=active.trail.push({point,normal,pressure:active.pressure},settle);
    }
    const inputStarted=benchmark?performance.now():0;
    let changed=false;
    try {
      for (const sample of samples) {
        active.sampled=true;
        changed = applyClayBrush(active.piece, sample.point, {
          tool: active.tool, radius: active.radius, strength: active.strength * sample.pressure,
          falloff: active.falloff, depth: active.depth, normal: sample.normal,
          direction: active.tool==='pull'?sample.direction:sample.normal, symmetry: active.symmetry,
        }) || changed;
      }
    } catch (error) {
      active.failed = true;
      if (changed || active.changed) {
        restoreClay(active.piece, active.before);
        active.changed = false;
        scheduleGeometry(active.piece, true);
        changed = false;
      }
      view.onError?.(error instanceof Error ? error.message : 'No se pudo moldear la pieza.');
    }
    if(benchmark)performance.measure('shadowverse.brush-stamp-main-thread',{start:inputStarted,end:performance.now()});
    if (changed) {
      if(benchmark)firstBrushInput??=inputStarted;
      active.changed = true;
      scheduleGeometry(active.piece);
    }
  }

  function drainBrushInput(){
    if(brushInputFrame)cancelAnimationFrame(brushInputFrame);
    brushInputFrame=0;
    const inputStart=benchmark?performance.now():0;
    const batch=brushInputs.drain();
    for(const sample of batch)sculpt(sample);
    if(previewPending&&!previewFlight)dispatchBrushPreview();
    if(benchmark&&batch.length)performance.measure('shadowverse.brush-input-main-thread',{start:inputStart,end:performance.now()});
  }
  function cancelDirectMove() {
    if(!directMove)return;
    const move=directMove;directMove=undefined;
    for(const {piece,position} of move.before)meshes.get(piece.id)?.position.set(...position);
    configureTransform();setOrbit();render();
  }
  function cancelStroke(settleCompleted=true,releasePointers=true) {
    cancelDirectMove();
    if(brushInputFrame)cancelAnimationFrame(brushInputFrame);
    brushInputFrame=0;brushInputs.clear();
    if(brushRenderFrame)cancelAnimationFrame(brushRenderFrame);
    brushRenderFrame=0;brushMeshReady=false;
    const lostPreview=previewPending??previewFlight?.piece;
    // A cancelled gesture must never receive an obsolete worker mesh.
    // A completed gesture may still have a final preview waiting; settle it
    // before framing, navigation or another operation reads its geometry.
    if(stroke||!settleCompleted)discardBrushPreview();else flushBrushPreview();
    if(stroke){firstBrushInput=undefined;brushMeshReady=false;}
    if(stroke?.hand){handWorker?.terminate();handWorker=undefined;}
    if(handFrame)cancelAnimationFrame(handFrame);handFrame=0;handEvent=undefined;
    const active = stroke;
    const pointers=active?.hand?.pair?.ids??(down?[down.pointer]:[]);
    stroke = undefined;
    down = undefined;
    if(active?.hand)canvas.style.cursor='grab';
    if (active?.changed) {
      restoreClay(active.piece, active.before);
      if (updateFrame) cancelAnimationFrame(updateFrame);
      updateFrame = 0; dirtyPiece = undefined;
      replaceBrushGeometry(active.piece, true);
    }else if(active&&lostPreview){
      // A new, unchanged click may have started while the previous committed
      // gesture was still remeshing. Keep that committed material visible.
      replaceBrushGeometry(lostPreview);
    }
    if(releasePointers)for(const pointer of pointers)if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
  }

  const pairCandidate=(event:PointerEvent)=>{
    const active=stroke,hand=active?.hand;
    if(!view.handTwoFinger||!active||!hand||hand.pair||active.failed||!down||hand.lastPointer.pointerType!=='touch')return;
    const mesh=meshes.get(active.piece.id);if(!mesh)return;
    const secondHit=hit(event,[...meshes.values()]);
    // The second contact must actually be on the same piece. A finger on
    // the background always requests camera, even in the optional hand mode.
    if(!secondHit||secondHit.object!==mesh)return;
    const first=projectedHandPoint(hand,mesh,hand.lastPointer),second=projectedHandPoint(hand,mesh,event);
    if(!first||!second||Math.hypot(...first.map((n,i)=>n-second[i]))<.03)return;
    return {active,hand,first,second,firstId:down.pointer};
  };
  let pendingPair:ReturnType<typeof pairCandidate>;
  canvas.addEventListener('pointerdown',event=>{
    if(regionDrag){cancelRegionDrag();render();}
    if(event.pointerType!=='touch')return;
    if(activeTouches.size>=2||transform.dragging&&activeTouches.size){ignoredTouches.add(event.pointerId);event.stopImmediatePropagation();return;}
    const count=activeTouches.start(event.pointerId);
    if(count===1){
      const selecting=(view.tool==='select'||view.tool==='region')&&!navigating;
      const editing=brushActive()||selecting||(!navigating&&view.tool==='translate'&&!view.combined);
      const onSurface=editing&&Boolean(view.tool==='region'?(regionTarget(event)??regionHit(event)):brushActive()&&view.tool!=='hands'?brushHit(event):hit(event,[...meshes.values()]));
      orbit.touches.ONE=firstTouchOrbits({editing,placing:placementActive(),onSurface})?THREE.TOUCH.ROTATE:null;
      orbit.touches.TWO=navigating||view.combined||view.tool==='orbit'?THREE.TOUCH.DOLLY_PAN:THREE.TOUCH.DOLLY_ROTATE;
      return;
    }
    if(count===2){
      pendingPair=pairCandidate(event);
      if(secondTouchAction(Boolean(view.handTwoFinger),Boolean(pendingPair),activeTouches.camera)==='clay'){
        orbit.touches.TWO=null;return;
      }
      pendingPair=undefined;
      activeTouches.promote();
      // OrbitControls tracks the original pointer even when ONE is null.
      // Retain both captures so it can seamlessly switch to dolly/rotate.
      cancelStroke(true,false);hideCursors();
      orbit.touches.ONE=THREE.TOUCH.ROTATE;
      orbit.touches.TWO=navigating||view.combined||view.tool==='orbit'?THREE.TOUCH.DOLLY_PAN:THREE.TOUCH.DOLLY_ROTATE;
      transform.enabled=false;
      for(const id of activeTouches.ids())canvas.setPointerCapture(id);
    }
  },true);
  canvas.addEventListener('pointermove',event=>{if(ignoredTouches.has(event.pointerId))event.stopImmediatePropagation();},true);
  canvas.addEventListener('pointerdown', event => {
    if(event.pointerType==='touch'&&activeTouches.size>1){
      const pair=pendingPair;pendingPair=undefined;
      if(pair&&!activeTouches.camera){
        const {active,hand,first,second,firstId}=pair;
        if(handFrame)cancelAnimationFrame(handFrame);handFrame=0;handEvent=undefined;
        handWorker?.terminate();handWorker=undefined;hand.busy=false;
        deformHand(hand.lastPointer,true);
        if(active.failed)return;
        hand.base=snapshotClay(active.piece);hand.priorChanged=active.changed;hand.segmentChanged=false;
        hand.source=undefined;hand.id=++handId;hand.sent=false;hand.lastRequested=undefined;hand.lastApplied=undefined;
        const localNormal=hand.right.clone().cross(hand.up).normalize().toArray();
        hand.pair={ids:[firstId,event.pointerId],start:[first,second],current:[first,second],normal:localNormal};
        canvas.setPointerCapture(event.pointerId);queueHandPreview(event);
      }
      return;
    }
    if(event.pointerType==='touch'&&activeTouches.camera)return;
    if (event.button !== 0 || view.combined || navigating || down) return;
    down = { pointer: event.pointerId, x: event.clientX, y: event.clientY, gizmo: transform.dragging };
    if(view.tool==='region'){
      const contact=regionTarget(event)??regionHit(event);
      if(contact){canvas.setPointerCapture(event.pointerId);return;}
    }
    if(view.tool==='translate'&&!transform.dragging){
      const intersection=hit(event,[...meshes.values()]);
      const id=intersection?.object.userData.pieceId;
      if(intersection&&typeof id==='string'){
        if(!selectedPieces().some(p=>p.id===id))onSelect(id);
        const before=selectedPieces().map(snapshotPose);
        if(before.length&&before.some(s=>s.piece.id===id)){
          // Screen-parallel plane: a finger follows the object even in a
          // frontal/orthographic view; the existing gizmo gives axis accuracy.
          const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),intersection.point);
          directMove={pointer:event.pointerId,x:event.clientX,y:event.clientY,plane,anchor:intersection.point.clone(),before,changed:false};
          down={pointer:event.pointerId,x:event.clientX,y:event.clientY,gizmo:false};
          transform.enabled=false;
          canvas.setPointerCapture(event.pointerId);
        }
      }
      return;
    }
    if (!brushActive()) return;
    if(view.tool==='hands')flushBrushPreview();
    const initialHit=view.tool==='hands'?hit(event,[...meshes.values()]):brushHit(event);
    const id=initialHit?.object.userData.pieceId;
    if (typeof id !== 'string') return;
    if (id !== view.selected) onSelect(id);
    const piece = selected();
    if (piece?.id !== id || !isBrushTool(view.tool)) return;
    // Selection refresh can rebuild the viewer; the new active gesture starts here.
    down = { pointer: event.pointerId, x: event.clientX, y: event.clientY, gizmo: false };
    canvas.setPointerCapture(event.pointerId);
    stroke = {
      piece, before: snapshotClay(piece), changed: false, failed: false, tool: view.tool,
      trail:new BrushTrail(view.radius),pressure:strokePressure(event.pointerType,event.pressure),sampled:false,
      radius: view.radius, strength: THREE.MathUtils.clamp(view.strength ?? .75, 0, 1),
      falloff: THREE.MathUtils.clamp(view.falloff ?? .5, 0, 1), depth: THREE.MathUtils.clamp(view.depth ?? 1,.2,2), symmetry: view.symmetry ?? 'none',
    };
    if(view.tool==='hands'){
      const mesh=meshes.get(id),intersection=mesh&&hit(event,[mesh]);
      if(!mesh||!intersection){cancelStroke();return;}
      const a=intersection.point.clone(),local=mesh.worldToLocal(a.clone());
      const direction=camera.getWorldDirection(new THREE.Vector3()).normalize();
      const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
      const up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
      const localRight=mesh.worldToLocal(a.clone().add(right)).sub(local).normalize();
      const localUp=mesh.worldToLocal(a.clone().add(up)).sub(local).normalize();
      stroke.hand={gesture:{mode:view.handMode??'grab',anchor:local.toArray(),normal:localNormal(intersection).toArray(),tangent:localRight.toArray(),delta:[0,0,0],
        horizontal:0,vertical:0,radius:view.handRadius??.65,strength:stroke.strength,falloff:stroke.falloff},plane:new THREE.Plane().setFromNormalAndCoplanarPoint(direction,a),worldAnchor:a,right:localRight,up:localUp,startX:event.clientX,startY:event.clientY,pressure:handPressure(event.pointerType,event.pressure),sensitivity:view.handSensitivity??1.5,id:++handId,sent:false,busy:false,base:stroke.before,priorChanged:false,segmentChanged:false,lastPointer:event};
      canvas.style.cursor='grabbing';showBrush(event);
    }else {getBrushWorker();sculpt(event,false,initialHit?.object===meshes.get(id)?initialHit:undefined);if(previewPending&&!previewFlight)dispatchBrushPreview();if(stroke?.tool==='drill'&&stroke.sampled){hideCursors();requestBrushRender();}else showBrush(event);}
  });
  canvas.addEventListener('pointermove', event => {
    if(event.pointerType==='touch'&&activeTouches.camera)return;
    if(directMove?.pointer===event.pointerId){
      const move=directMove;
      if(!move.changed&&Math.hypot(event.clientX-move.x,event.clientY-move.y)<4)return;
      if(!setRay(event))return;
      const point=ray.ray.intersectPlane(move.plane,new THREE.Vector3());if(!point)return;
      const delta=constrainedMove(move.before.map(s=>s.position),point.sub(move.anchor).toArray(),transform.translationSnap!==null);
      move.changed=true;
      for(const {piece,position} of move.before){
        const mesh=meshes.get(piece.id);
        if(mesh)mesh.position.set(position[0]+delta[0],position[1]+delta[1],position[2]+delta[2]);
      }
      render();return;
    }
    const hand=stroke?.hand;
    if(hand&&(down?.pointer===event.pointerId||hand.pair?.ids.includes(event.pointerId))){
      if(!hand.pair)hand.lastPointer=event;
      else{const mesh=meshes.get(stroke!.piece.id),point=mesh&&projectedHandPoint(hand,mesh,event);if(point)hand.pair.current[hand.pair.ids.indexOf(event.pointerId)]=point;}
      queueHandPreview(event);
      return;
    }
    if(stroke?.tool==='drill'&&stroke.sampled)return;
    if (down?.pointer === event.pointerId && stroke) {
      // Hardware sampling can provide a curved path rather than just the
      // pointermove endpoint. Preserve those contacts in chronological order.
      const coalesced=event.getCoalescedEvents?.()??[];
      for(const sample of coalesced)brushInputs.push(sample);
      brushInputs.push(event);
      if(!brushInputFrame)brushInputFrame=requestAnimationFrame(drainBrushInput);
    }
    if(view.tool==='region'&&!down)queueRegionHover(event);else queueBrushCursor(event);
  });
  canvas.addEventListener('pointerdown',()=>{if(hoverFrame)cancelAnimationFrame(hoverFrame);hoverFrame=0;hideRegionHover();},true);
  canvas.addEventListener('pointerleave',()=>{hideCursors();if(hoverFrame)cancelAnimationFrame(hoverFrame);hoverFrame=0;hideRegionHover();render();});
  canvas.addEventListener('blur',()=>{if(stroke)cancelStroke();hideCursors();});
  window.addEventListener('blur',()=>{if(regionDrag||regionCommitPending){cancelRegionDrag();view.onRegionSelection?.(regionFaces.size,regionMapped.length);render();}});
  regionHUD.addEventListener('keydown',event=>{if(event.key==='Escape'){cancelRegionDrag();render();event.stopPropagation();}});
  function finish(event: PointerEvent) {
    if(event.pointerType==='touch'&&activeTouches.camera){hideCursors();return;}
    if(directMove?.pointer===event.pointerId){
      if(event.type!=='pointerup'){cancelDirectMove();down=undefined;return;}
      const move=directMove;directMove=undefined;down=undefined;
      for(const {piece} of move.before){const mesh=meshes.get(piece.id);if(mesh)piece.position=mesh.position.toArray();}
      const after=move.before.map(s=>snapshotPose(s.piece));
      const changed=after.some((s,i)=>s.position.some((v,j)=>Math.abs(v-move.before[i].position[j])>1e-6));
      configureTransform();setOrbit();render();
      if(changed)onEdit(()=>move.before.forEach(restorePose),()=>after.forEach(restorePose));
      return;
    }
    if (down?.pointer !== event.pointerId&&!stroke?.hand?.pair?.ids.includes(event.pointerId)) return;
    if (event.type !== 'pointerup') { cancelStroke(); hideCursors(); return; }
    const start = down!;
    if(handFrame)cancelAnimationFrame(handFrame);handFrame=0;handEvent=undefined;
    if(stroke?.hand){
      handWorker?.terminate();handWorker=undefined;
      // Always sample the final pointer, including an exact reversal to start.
      deformHand(event,true);hideCursors();
    }else if (stroke) {drainBrushInput();sculpt(event,true);}
    down = undefined;
    if (stroke) {
      const finished = stroke;
      stroke = undefined;
      if(finished.hand)canvas.style.cursor='grab';
      for(const id of finished.hand?.pair?.ids??[])if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      if(finished.hand&&updateFrame){cancelAnimationFrame(updateFrame);updateFrame=0;dirtyPiece=undefined;replaceBrushGeometry(finished.piece,!finished.changed);}
      if (finished.changed) {
        const after = snapshotClay(finished.piece);
        onEdit(() => restoreClay(finished.piece, finished.before), () => restoreClay(finished.piece, after));
      } else if (!finished.failed) view.onBrushNoChange?.();
      if (event.pointerType !== 'mouse') hideCursors();
      requestBrushRender();
      return;
    }
    if(event.type==='pointerup'&&view.tool==='region'&&!navigating&&!start.gizmo){
      if(Math.hypot(event.clientX-start.x,event.clientY-start.y)<7)pickRegion(event);
      return;
    }
    if (event.type==='pointerup' && !start.gizmo && !brushActive() && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) {
      if (placementActive()) {
        const point = floorPoint(event);
        if (point) view.placement?.(point.toArray());
        hideCursors();
        return;
      }
      const object = hit(event, [...meshes.values()])?.object;
      const id = object?.userData.pieceId;
      if (typeof id === 'string' || view.tool === 'select') onSelect(typeof id === 'string' ? id : null, event.shiftKey || event.ctrlKey || event.metaKey);
    }
  }
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);

  let presentationFrame=0, presenting=false;
  const rim=new THREE.DirectionalLight('#91b9ad',0);
  rim.position.set(-4,3,-5);scene.add(rim);
  function stopPresentation(){
    if(presentationFrame)cancelAnimationFrame(presentationFrame);
    presentationFrame=0;
    if(!presenting)return;
    presenting=false;gridGuide.visible=true;rim.intensity=0;
    scene.background=new THREE.Color('#252727');
    if(scene.fog instanceof THREE.Fog)scene.fog.color.set('#252727');
    render();
  }
  function present(){
    if(!view.combined||!area.children.length)return;
    frame();
    presenting=true;gridGuide.visible=false;rim.intensity=1.15;
    scene.background=new THREE.Color('#171c1c');
    if(scene.fog instanceof THREE.Fog)scene.fog.color.set('#171c1c');
    render();
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const center=orbit.target.clone(),offset=camera.position.clone().sub(center);
    const axis=new THREE.Vector3(0,1,0),start=performance.now(),duration=7200;
    function turn(now:number){
      if(!presenting||!host.getClientRects().length){stopPresentation();return;}
      const t=Math.max(0,Math.min(1,(now-start)/duration));
      const eased=t*t*(3-2*t);
      camera.position.copy(center).add(offset.clone().applyAxisAngle(axis,eased*Math.PI*2));
      camera.lookAt(center);orbit.update();render();
      presentationFrame=t<1?requestAnimationFrame(turn):0;
    }
    presentationFrame=requestAnimationFrame(turn);
  }
  canvas.addEventListener('pointerdown',stopPresentation,true);
  canvas.addEventListener('wheel',stopPresentation,true);

  function frame(angle: 'orbit' | 'front' | 'side' | 'top' = 'orbit', selectionOnly = false) {
    stopPresentation();
    if (transform.dragging) return;
    cancelStroke();
    const box = new THREE.Box3();
    if (selectionOnly && !view.combined) {
      for (const piece of selectedPieces()) {
        const mesh = meshes.get(piece.id);
        if (mesh) box.expandByObject(mesh);
      }
    }
    if (box.isEmpty()) box.setFromObject(area);
    const center = box.isEmpty() ? new THREE.Vector3(0, .55, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 3.1 : Math.max(2, box.getSize(new THREE.Vector3()).length());
    orbit.target.copy(center);
    const direction = angle === 'front' ? new THREE.Vector3(0, 0, 1) :
      angle === 'side' ? new THREE.Vector3(1, 0, 0) : angle === 'top' ? new THREE.Vector3(0, 1, .001) : new THREE.Vector3(1, .75, 1.35);
    const visibleAspect = Math.min(1, host.clientWidth / Math.max(1, host.clientHeight));
    const distance = size * 1.75 / Math.max(.25, visibleAspect);
    orbit.maxDistance = Math.max(45, distance * 2);
    camera.far = Math.max(100, distance * 4);
    if (camera === orthographic) {
      orthographic.zoom = 1;
      setOrthoExtent(viewHalfHeight(distance));
      orbit.minZoom = viewHalfHeight(distance) / viewHalfHeight(orbit.maxDistance);
      orbit.maxZoom = viewHalfHeight(distance) / viewHalfHeight(orbit.minDistance);
    }
    camera.updateProjectionMatrix();
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = Math.max(10, distance + size);
      scene.fog.far = Math.max(32, scene.fog.near + size * 3);
    }
    camera.position.copy(center).add(direction.normalize().multiplyScalar(distance));
    orbit.update();
    render();
  }

  function clearCutPreview() {
    if (!previewPlane) return;
    scene.remove(previewPlane);
    previewPlane.traverse(child => {
      const object = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      object.geometry?.dispose();
      object.material?.dispose();
    });
    previewPlane = undefined;
  }

  function clearArea(retained=new Set<THREE.BufferGeometry>()) {
    if(hoverFrame)cancelAnimationFrame(hoverFrame);hoverFrame=0;hideRegionHover();
    clearRegion();
    stopPresentation();
    cancelStroke(false);
    if (updateFrame) cancelAnimationFrame(updateFrame);
    updateFrame = 0;
    dirtyPiece = undefined;
    hideCursors();
    symmetryPlane.visible = false;
    if (placementGhost) {
      scene.remove(placementGhost);
      placementGhost.geometry.dispose();
      placementGhost.material.dispose();
      placementGhost=undefined;
    }
    clearCutPreview();
    poseBefore = undefined;
    groupStart = undefined;
    groupInitialMatrices.clear();
    transform.detach();
    for (const child of area.children) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      mesh.traverse(object => {
        const drawable = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        if(drawable.geometry&&!drawable.userData.topologyOverlay&&!drawable.userData.structuralOverlay&&!drawable.userData.vertexOverlay&&!retained.has(drawable.geometry))drawable.geometry.dispose();
        drawable.material?.dispose();
      });
    }
    area.clear();
    meshes.clear();
  }

  function showSurface(surface?: Surface, colors?: number[], rounded = false) {
    clearArea();
    releaseBrushCache();
    view = { entries: [], selected: null, tool: 'orbit', radius: .3, combined: true };
    if (surface) {
      const geometry = surfaceGeometry(surface, colors);
      area.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: colors ? '#ffffff' : '#cf9776', vertexColors: Boolean(colors), roughness: .86, flatShading: !rounded,
      })));
    }
    setOrbit();
    render();
  }

  function configureTransform() {
    transform.detach();
    if (!view.selected || !['translate', 'rotate', 'scale'].includes(view.tool)) return;
    const ids = selectedPieces().map(piece => piece.id);
    const mode = view.tool as 'translate' | 'rotate' | 'scale';
    transform.setMode(mode);
    if (ids.length > 1) {
      const center = new THREE.Vector3();
      for (const id of ids) center.add(meshes.get(id)!.position);
      groupProxy.position.copy(center.divideScalar(ids.length));
      groupProxy.rotation.set(0, 0, 0);
      groupProxy.scale.set(1, 1, 1);
      groupProxy.updateMatrixWorld(true);
      transform.attach(groupProxy);
    } else {
      const mesh = meshes.get(view.selected);
      if (mesh) transform.attach(mesh);
    }
  }

  function showCutPreview() {
    const cut = view.cutPreview;
    const piece = selected();
    const mesh = piece && meshes.get(piece.id);
    if (!cut || !mesh || !piece) return;
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) return;
    const root = new THREE.Group();
    const fractions=(cut.sections??2)>2?sectionFractions(cut.sections!):[cut.fraction];
    for(const fraction of fractions){
      const pos = bounds.getCenter(new THREE.Vector3());
      let normal:THREE.Vector3;
      try {
        const plane=cutPlane(piece,cut.axis,fraction);
        normal=new THREE.Vector3(...plane.normal);
        pos.addScaledVector(normal,plane.distance-pos.dot(normal));
      } catch { continue; }
      const extent = Math.max(.1,bounds.getSize(new THREE.Vector3()).length()) * 1.24;
      const group = new THREE.Group();
      group.matrixAutoUpdate = false;
      const local = new THREE.Matrix4().compose(pos,
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),normal),
        new THREE.Vector3(extent,extent,extent));
      group.matrix.multiplyMatrices(mesh.matrixWorld,local);
      const plane = new THREE.PlaneGeometry(1,1);
      const fill = new THREE.Mesh(plane,new THREE.MeshBasicMaterial({color:'#72b9c8',transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false,depthTest:false}));
      fill.renderOrder=10;
      const edge=new THREE.LineSegments(new THREE.EdgesGeometry(plane),new THREE.LineBasicMaterial({color:'#a5d6fc',depthTest:false}));
      edge.renderOrder=11;group.add(fill,edge);root.add(group);
    }
    scene.add(root);
    previewPlane=root;
  }

  function showSymmetryPlane() {
    const axis = ['x','y','z'].indexOf(view.symmetry ?? 'none');
    const mesh = view.selected && meshes.get(view.selected);
    if (axis < 0 || !mesh || !isBrushTool(view.tool)) return;
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3()).setComponent(axis, 0);
    const normal = new THREE.Vector3().setComponent(axis, 1);
    const extent = Math.max(.1, ...bounds.getSize(new THREE.Vector3()).toArray()) * 1.15;
    const matrix = new THREE.Matrix4().compose(center,
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),normal),
      new THREE.Vector3(extent,extent,extent));
    symmetryPlane.matrix.multiplyMatrices(mesh.matrixWorld, matrix);
    symmetryPlane.matrixWorldNeedsUpdate = true;
    symmetryPlane.visible = true;
  }

  let materialFinish:'authors'|'clay'|'plaster'|'ceramic'='authors';
  function applyFinish(){
    for(const entry of view.entries){
      const mesh=meshes.get(view.combined?`${entry.participant}:${entry.piece.id}`:entry.piece.id);
      if(!mesh||view.combined||view.editPreview)continue;
      const mat=mesh.material;
      if(materialFinish==='authors'){mat.color.setRGB(...sourceColors[source[entry.participant]].map(c=>c/255) as XYZ,THREE.SRGBColorSpace);mat.roughness=.86;}
      else {mat.color.set(materialFinish==='clay'?'#bb8062':materialFinish==='plaster'?'#e5dfd5':'#c1d6d5');mat.roughness=materialFinish==='ceramic'?.23:materialFinish==='plaster'?.95:.82;}
    }
  }
  function setFinish(value:typeof materialFinish){materialFinish=value;applyFinish();render();}
  function update(next: WorkshopView) {
    // A pose/control/selection change or adding another piece must not
    // re-extract and tessellate every unchanged, settled mesh.
    cancelStroke(false);
    const reused=new Map<string,THREE.BufferGeometry>();
    if(!next.editPreview)for(const {participant,piece} of next.entries){
      const key=next.combined?`${participant}:${piece.id}`:piece.id;
      const old=meshes.get(key);
      if(old&&sameSculptGeometry(old.userData.geometryStamp,sculptGeometryStamp(piece)))reused.set(key,old.geometry);
    }
    clearArea(new Set(reused.values()));
    if(next.combined||next.selected!==cachedPiece||!isBrushTool(next.tool))releaseBrushCache();
    view = next;
    const selectedIds = new Set(view.selectedIds ?? (view.selected ? [view.selected] : []));
    for (const { participant, piece, offset } of view.entries) {
      const retained=reused.get(next.combined?`${participant}:${piece.id}`:piece.id);
      const started=benchmark?performance.now():0;
      const mesh = meshOf({ participant, piece, offset }, selectedIds.has(piece.id), next.editPreview,true,retained);
      if(benchmark&&!retained)performance.measure('shadowverse.scene-extraction',{start:started,end:performance.now()});
      if (!next.combined && selectedIds.has(piece.id) && ['select','translate','rotate','scale'].includes(next.tool)) {
        mesh.geometry.computeBoundingBox();
        const bounds = mesh.geometry.boundingBox;
        if (bounds && !bounds.isEmpty()) {
          const size = bounds.getSize(new THREE.Vector3());
          const box = new THREE.BoxGeometry(size.x + .025, size.y + .025, size.z + .025);
          const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({
            color: '#a2ecd4', transparent: true, opacity: .9, depthTest: false,
          }));
          box.dispose();
          outline.position.copy(bounds.getCenter(new THREE.Vector3()));
          outline.renderOrder = 3;
          mesh.add(outline);
        }
      }
      area.add(mesh);
      mesh.updateMatrixWorld(true);
      meshes.set(view.combined ? `${participant}:${piece.id}` : piece.id, mesh);
    }
    applyFinish();
    configureTransform();
    showCutPreview();
    showSymmetryPlane();
    setOrbit();
    if(isBrushTool(view.tool)&&view.tool!=='hands'&&!view.combined)getBrushWorker();
    if (view.placementPreview && placementActive()) {
      const {shape,dimensions}=view.placementPreview;
      placementGhost=new THREE.Mesh(primitiveGeometry(shape,dimensions), new THREE.MeshBasicMaterial({
        color:'#a2ecd4', transparent:true, opacity:.34, depthWrite:false, wireframe:true,
      }));
      placementGhost.position.set(THREE.MathUtils.clamp(orbit.target.x,-15,15),dimensions[1]/2,
        THREE.MathUtils.clamp(orbit.target.z,-15,15));
      scene.add(placementGhost);
      // An orthographic front/side view is parallel to the work plane. Use
      // the orbit view in that case so the new piece can actually be placed.
      if (camera===orthographic && Math.abs(camera.getWorldDirection(new THREE.Vector3()).y)<.01)
        frame();
    }
    render();
  }

  function setBrushOptions(options:Pick<WorkshopView,'radius'|'strength'|'falloff'|'depth'|'symmetry'|'handMode'|'handRadius'|'handSensitivity'|'handTwoFinger'|'onError'|'onBrushNoChange'>){
    cancelStroke();
    view={...view,...options};
    symmetryPlane.visible=false;
    hideCursors();showSymmetryPlane();render();
  }

  // Move only the rendered copies. Source transforms, clay and export remain untouched.
  function showSeparated(entries: Entry[]) {
    update({entries:entries.map(e=>({...e,offset:0})),selected:null,combined:true,tool:'orbit',radius:.3});
    for (const participant of ['A','B'] as const) {
      const group = entries.filter(e=>e.participant===participant).map(e=>meshes.get(`${participant}:${e.piece.id}`)!);
      const bounds = new THREE.Box3();
      for (const mesh of group) bounds.expandByObject(mesh);
      if (bounds.isEmpty()) continue;
      const center=bounds.getCenter(new THREE.Vector3());
      const shift=new THREE.Vector3(participant==='A'?-.3-bounds.max.x:.3-bounds.min.x,-bounds.min.y,-center.z);
      for (const mesh of group) mesh.position.add(shift);
    }
    frame();
  }

  function zoom(factor: number) {
    stopPresentation();
    if (transform.dragging) return;
    cancelStroke();
    if (camera === orthographic) {
      orthographic.zoom = THREE.MathUtils.clamp(orthographic.zoom / factor, orbit.minZoom, orbit.maxZoom);
      orthographic.updateProjectionMatrix();
      orbit.update();
      render();
      return;
    }
    const distance = camera.position.distanceTo(orbit.target);
    const target = THREE.MathUtils.clamp(distance * factor, orbit.minDistance, orbit.maxDistance);
    if (distance === 0) return;
    camera.position.sub(orbit.target).multiplyScalar(target / distance).add(orbit.target);
    orbit.update();
    render();
  }

  function drawPreview(target: HTMLCanvasElement, objects: THREE.Mesh[], participant:Participant, size:[number,number], disposeGeometry:boolean) {
    const dispose=()=>{for(const mesh of objects){if(disposeGeometry)mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();}};
    const context = target.getContext('2d');
    if (!context) {dispose();return false;}
    const backdrop = participant === 'A' ? '#223633' : '#332825';
    target.width=size[0];target.height=size[1];
    context.fillStyle=backdrop;context.fillRect(0,0,target.width,target.height);
    if(!objects.length||!canvas.width||!canvas.height){dispose();return false;}
    const preview=new THREE.Scene();preview.background=new THREE.Color(backdrop);
    const fill=new THREE.HemisphereLight('#fff0db','#807990',2.2);
    const light=new THREE.DirectionalLight('#ffe1c0',2.8);light.position.set(4,8,5);
    preview.add(fill,light,...objects);
    const bounds=new THREE.Box3().setFromObject(preview);
    const center=bounds.getCenter(new THREE.Vector3());
    const radius=Math.max(.5,bounds.getBoundingSphere(new THREE.Sphere()).radius);
    const aspect=canvas.width/Math.max(1,canvas.height);
    const halfY=radius*1.15*Math.max(1,aspect/(target.width/target.height));
    const halfX=halfY*aspect;
    const thumbnail=new THREE.OrthographicCamera(-halfX,halfX,halfY,-halfY,.01,radius*12);
    thumbnail.position.copy(center).addScaledVector(new THREE.Vector3(1,.74,1.55).normalize(),radius*4);
    thumbnail.lookAt(center);
    try {
      renderer.render(preview,thumbnail);
      const cropWidth=Math.min(canvas.width,canvas.height*target.width/target.height);
      const cropHeight=Math.min(canvas.height,canvas.width*target.height/target.width);
      context.drawImage(canvas,(canvas.width-cropWidth)/2,(canvas.height-cropHeight)/2,cropWidth,cropHeight,0,0,target.width,target.height);
      return true;
    } finally {
      dispose();
      render();
    }
  }
  function previewPieces(target: HTMLCanvasElement, pieces: Piece[], participant: Participant) {
    const objects=pieces.map(piece=>meshOf({piece,participant,offset:0},false,undefined,false));
    drawPreview(target,objects,participant,[360,238],true);
  }
  /** Miniatures borrow the settled render geometry. No remesh, new context or mutation. */
  function previewObject(target:HTMLCanvasElement,id:string){
    if(stroke||directMove||transform.dragging||view.combined||!host.getClientRects().length||previewPending||previewFlight||dirtyPiece)return false;
    const source=meshes.get(id),entry=view.entries.find(e=>e.piece.id===id);
    if(!source||!entry)return false;
    const material=source.material.clone();material.emissive.set('#000000');
    const mesh=new THREE.Mesh(source.geometry,material);
    mesh.rotation.copy(source.rotation);mesh.scale.copy(source.scale);mesh.updateMatrixWorld(true);
    return drawPreview(target,[mesh],entry.participant,[80,80],false);
  }

  function pickAt(clientX: number, clientY: number): string | undefined {
    if (view.combined) return undefined;
    return hit({clientX, clientY}, [...meshes.values()])?.object.userData.pieceId;
  }
  return { update, setBrushOptions, setFinish, setRegionOptions:(width:number,multiple:boolean,kind:RegionOperation,axis:RegionAxis,smooth:boolean,magnitude:number,anchor:RegionAnchor)=>{cancelRegionDrag();hideRegionHover();if(regionWidth!==width)clearRegion();regionAnchor=anchor;regionWidth=width;regionMultiple=multiple;regionKind=kind;regionAxis=axis;regionSmooth=smooth;regionMagnitude=regionStep(kind,magnitude);const mesh=regionMesh(),guide=mesh?.children.find(c=>c.userData.regionGuide);if(mesh&&guide&&regionMapped.length){guide.userData.direction=regionDirection(topology(mesh.geometry));updateRegionPivot(guide);buildRegionAxes();view.onRegionSelection?.(regionFaces.size,regionMapped.length);}render();}, clearRegion:()=>{clearRegion();render();}, extrudeRegion, frame, present, setProjection, setSnap, showSurface, showSeparated, zoom, setNavigation, previewPieces, previewObject, pickAt, cancelStroke:()=>{cancelRegionDrag();cancelStroke();view.onRegionSelection?.(regionFaces.size,regionMapped.length);render();}, hasActiveStroke: () => Boolean(stroke || transform.dragging || directMove || regionDrag || regionCommitPending), focus: () => canvas.focus({preventScroll: true}) };
}
