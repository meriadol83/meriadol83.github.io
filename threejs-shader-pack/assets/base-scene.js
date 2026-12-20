// Reference scene used by the post-processing demos (also rendered under every post FX in the previews).
import * as THREE from 'three';

export function createBaseScene() {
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
