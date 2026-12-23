// Shared demo scene builder for the Miren Three.js TSL (WebGPU) Shader Pack
// Used by examples, the validation harness and the live demo page.
import * as THREE from 'three/webgpu';

export function createDemoScene(def, material) {
  const d = def.demo || {};
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(d.bg || '#060a18');
  const camera = new THREE.PerspectiveCamera(d.fov || 42, 1, 0.05, 100);
  camera.position.set(...(d.camera || [0, 0, 2.8]));
  if (d.lookAt) camera.lookAt(new THREE.Vector3(...d.lookAt));

  scene.add(new THREE.HemisphereLight(0xbfdbfe, 0x1e1b4b, 1.5));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.8);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new THREE.PointLight(0x22d3ee, 40, 20);
  rim.position.set(-2.2, 1.2, 2.0);
  scene.add(rim);
  const rim2 = new THREE.PointLight(0xf472b6, 34, 20);
  rim2.position.set(2.4, -1.0, 1.8);
  scene.add(rim2);

  const g = d.geo || 'sphere';
  let geometry;
  if (g === 'sphere') geometry = new THREE.SphereGeometry(1, 96, 64);
  else if (g === 'torusKnot') geometry = new THREE.TorusKnotGeometry(0.85, 0.3, 220, 32);
  else if (g === 'icosahedron') geometry = new THREE.IcosahedronGeometry(1.02, d.detail !== undefined ? d.detail : 4);
  else {
    const s = d.size || [2.4, 2.4];
    const seg = d.seg || [1, 1];
    geometry = new THREE.PlaneGeometry(s[0], s[1], seg[0], seg[1]);
  }
  const mesh = new THREE.Mesh(geometry, material);
  if (d.rotateX) mesh.rotation.x = d.rotateX;
  else if (g === 'sphere' || g === 'torusKnot' || g === 'icosahedron') {
    mesh.rotation.y = 0.5;
    mesh.rotation.x = 0.12;
  }
  scene.add(mesh);
  return { scene, camera, mesh };
}

// Reference scene rendered under every post-processing effect.
export function createPostScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1024');
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0.5, 5.2);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xbfdbfe, 0x1e1b4b, 1.4));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.8);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new THREE.PointLight(0x22d3ee, 40, 20);
  rim.position.set(-2.2, 1.2, 2.0);
  scene.add(rim);
  const rim2 = new THREE.PointLight(0xf472b6, 34, 20);
  rim2.position.set(2.4, -1.0, 1.8);
  scene.add(rim2);

  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.02, 0.36, 220, 40),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.25, metalness: 0.55 })
  );
  scene.add(knot);

  const cubes = [];
  const palette = [0x22d3ee, 0xf472b6, 0xfacc15, 0x818cf8, 0x34d399];
  for (let i = 0; i < 9; i++) {
    const c = palette[i % palette.length];
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.2, emissive: c, emissiveIntensity: 0.45 })
    );
    const a = (i / 9) * Math.PI * 2;
    m.position.set(Math.cos(a) * 2.35, Math.sin(a * 2.0) * 1.15, Math.sin(a) * 1.4 - 0.6);
    m.userData.baseY = m.position.y;
    cubes.push(m);
    scene.add(m);
  }

  const grid = new THREE.GridHelper(14, 28, 0x38bdf8, 0x334155);
  grid.position.y = -1.8;
  scene.add(grid);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 48, 32),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.15, metalness: 0.9, emissive: 0x38bdf8, emissiveIntensity: 0.15 })
  );
  sphere.position.set(-2.1, 0.9, 0.4);
  scene.add(sphere);

  function update(t) {
    knot.rotation.x = t * 0.4;
    knot.rotation.y = t * 0.65;
    sphere.rotation.y = t * 0.6;
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i];
      c.rotation.x = t * (0.5 + i * 0.07);
      c.rotation.y = t * (0.3 + i * 0.05);
      c.position.y = c.userData.baseY + Math.sin(t * (0.8 + i * 0.11) + i) * 0.18;
    }
  }

  return { scene, camera, knot, cubes, sphere, update };
}
