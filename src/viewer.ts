import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Surface } from './mesh.ts';

export function mountViewer(host: HTMLElement, surface: Surface) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#202327');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  host.append(renderer.domElement);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
  geometry.setIndex(surface.indices);
  geometry.computeVertexNormals();
  geometry.center();
  geometry.computeBoundingSphere();
  const radius = geometry.boundingSphere!.radius;
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#cf755b', roughness: 0.9, flatShading: true });
  const mesh = new THREE.Mesh(geometry, bodyMaterial);
  mesh.castShadow = true;
  scene.add(mesh, new THREE.HemisphereLight('#fff4de', '#52596a', 1.4));

  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#d6c6aa', roughness: 1 });
  const wallGeometry = new THREE.PlaneGeometry(radius * 3, radius * 2.8);
  const wall = new THREE.Mesh(wallGeometry, wallMaterial);
  wall.receiveShadow = true;
  scene.add(wall);

  const light = new THREE.DirectionalLight('#fff3d5', 2.5);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, {
    left: -radius * 1.55, right: radius * 1.55,
    top: radius * 1.45, bottom: -radius * 1.45,
    near: radius, far: radius * 7,
  });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias = -0.0003;
  scene.add(light, light.target);

  const camera = new THREE.PerspectiveCamera(38, 1, radius * 0.01, radius * 30);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = radius * 1.6;
  controls.maxDistance = radius * 12;
  const render = () => renderer.render(scene, camera);
  controls.addEventListener('change', render);
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    render();
  });
  resize.observe(host);

  function showLight(view: 'A' | 'B') {
    if (view === 'A') {
      light.position.set(0, 0, radius * 4);
      wall.position.set(0, 0, -radius * 1.25);
      wall.rotation.y = 0;
      camera.position.set(radius * 3.2, radius * 1.8, radius * 4.1);
    } else {
      light.position.set(-radius * 4, 0, 0);
      wall.position.set(radius * 1.25, 0, 0);
      wall.rotation.y = -Math.PI / 2;
      camera.position.set(-radius * 4.1, radius * 1.8, radius * 3.2);
    }
    controls.update();
    render();
  }
  showLight('A');

  return {
    showLight,
    dispose() {
      resize.disconnect();
      controls.dispose();
      geometry.dispose();
      bodyMaterial.dispose();
      wallGeometry.dispose();
      wallMaterial.dispose();
      light.shadow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
