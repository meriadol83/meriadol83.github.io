// Miren Three.js VFX Pack — single-file ESM bundle v1.0.0 (2026-12-23)
// 30 GPU particle systems, instanced geometry VFX, volumetric/energy effects, atmospheres and spatial-UI effects for Three.js (WebGLRenderer).
// Peer import: 'three' (npm three >= 0.160; tested on r170). License: MIT + commercial-use grant (see LICENSE.txt).
// Author: Miren Studio (Dogyun Kim).
import * as THREE from 'three';

// Miren Three.js VFX Pack — shared core (three r170, WebGLRenderer)
// Plain ESM that is valid TypeScript; full typings ship in types/index.d.ts.

const VFX_PACK_VERSION = '1.0.0';

/** Deterministic PRNG (mulberry32) used to bake per-particle seeds into geometry. */
function vfxRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shared GLSL library: hashes, value noise 3D, fbm, curl noise, rotations. */
const VFX_GLSL = `
#define VFX_PI 3.141592653589793
#define VFX_TAU 6.283185307179586

float vfxHash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float vfxHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 vfxHash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float vfxNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = vfxHash33(i).x;
  float b = vfxHash33(i + vec3(1.0, 0.0, 0.0)).x;
  float c = vfxHash33(i + vec3(0.0, 1.0, 0.0)).x;
  float d = vfxHash33(i + vec3(1.0, 1.0, 0.0)).x;
  float e = vfxHash33(i + vec3(0.0, 0.0, 1.0)).x;
  float g = vfxHash33(i + vec3(1.0, 0.0, 1.0)).x;
  float h = vfxHash33(i + vec3(0.0, 1.0, 1.0)).x;
  float k = vfxHash33(i + vec3(1.0, 1.0, 1.0)).x;
  return mix(
    mix(mix(a, b, f.x), mix(c, d, f.x), f.y),
    mix(mix(e, g, f.x), mix(h, k, f.x), f.y),
    f.z
  );
}
float vfxFbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vfxNoise3(p);
    p = p * 2.03 + 11.3;
    a *= 0.5;
  }
  return s;
}
vec3 vfxPot(vec3 p) {
  return vec3(vfxNoise3(p), vfxNoise3(p + 19.1), vfxNoise3(p + 47.3));
}
vec3 vfxCurl(vec3 p) {
  float e = 0.09;
  vec3 dx = vec3(e, 0.0, 0.0);
  vec3 dy = vec3(0.0, e, 0.0);
  vec3 dz = vec3(0.0, 0.0, e);
  vec3 px0 = vfxPot(p - dx), px1 = vfxPot(p + dx);
  vec3 py0 = vfxPot(p - dy), py1 = vfxPot(p + dy);
  vec3 pz0 = vfxPot(p - dz), pz1 = vfxPot(p + dz);
  float x = (py1.z - py0.z) - (pz1.y - pz0.y);
  float y = (pz1.x - pz0.x) - (px1.z - px0.z);
  float z = (px1.y - px0.y) - (py1.x - py0.x);
  return vec3(x, y, z) / (2.0 * e);
}
mat2 vfxRot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
vec3 vfxRotAxis(vec3 p, vec3 axis, float a) {
  float c = cos(a), s = sin(a);
  return p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
}
// GLSL smoothstep() is undefined when edge0 >= edge1 (returns 0 on ANGLE/SwiftShader).
// vfxSmooth() accepts edges in either order and behaves identically for ascending edges.
float vfxSmooth(float e0, float e1, float x) {
  float lo = min(e0, e1);
  float hi = max(e0, e1);
  float t = clamp((x - lo) / max(1e-6, hi - lo), 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  return (e0 <= e1) ? t : 1.0 - t;
}
`;

/** Shared soft-glow point sprite fragment shader (additive particles). */
const VFX_DOT_FRAG = `
uniform float uGlow;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;
  float core = 1.0 - smoothstep(0.0, 0.5, d);
  float a = pow(core, 2.4);
  float hot = pow(core, 9.0);
  vec3 col = vColor * (a + hot * 1.1) * uGlow;
  gl_FragColor = vec4(col, clamp(vAlpha * a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

/** Build the uniform object for an effect instance from its param spec. */
function makeUniforms(meta, params) {
  const u = { uTime: { value: 0 } };
  const specs = meta.params || {};
  for (const k of Object.keys(specs)) {
    const spec = specs[k];
    const v = params[k];
    if (spec.type === 'color') u[k] = { value: new THREE.Color(v) };
    else if (spec.type === 'vec2') u[k] = { value: new THREE.Vector2(v[0], v[1]) };
    else if (spec.type === 'vec3') u[k] = { value: new THREE.Vector3(v[0], v[1], v[2]) };
    else u[k] = { value: typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) };
    // GLSL convention alias: param 'speed' is also exposed to shaders as uniform 'uSpeed'
    const ukey = 'u' + k.charAt(0).toUpperCase() + k.slice(1);
    if (!u[ukey]) u[ukey] = u[k];
  }
  const fov = (meta.demo && meta.demo.fov) || 42;
  u.uProj = { value: 512 / (2 * Math.tan((fov * Math.PI) / 360)) };
  return u;
}

/** Set one param uniform by its param key (hex colour, number, vec2/vec3 array, boolean). */
function setUniformValue(u, key, value) {
  const uni = u[key];
  if (!uni) return false;
  const cur = uni.value;
  if (cur && cur.isColor) cur.set(value);
  else if (cur && cur.isVector3 && Array.isArray(value)) cur.set(value[0], value[1], value[2]);
  else if (cur && cur.isVector2 && Array.isArray(value)) cur.set(value[0], value[1]);
  else uni.value = typeof value === 'boolean' ? (value ? 1 : 0) : value;
  return true;
}

/** Points geometry: position = per-particle random seed (vec3 0..1), aRand = extra random 0..1. */
function makePointsGeometry(count, seed) {
  const rng = vfxRng(seed || 1);
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rng();
    pos[i * 3 + 1] = rng();
    pos[i * 3 + 2] = rng();
    rnd[i] = rng();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
  return g;
}

/** Instanced geometry: base geometry + per-instance aSeed (vec4 0..1) and aRand (float 0..1). */
function makeInstancedGeometry(base, count, seed) {
  const rng = vfxRng(seed || 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  const arr = new Float32Array(count * 4);
  const rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    arr[i * 4] = rng();
    arr[i * 4 + 1] = rng();
    arr[i * 4 + 2] = rng();
    arr[i * 4 + 3] = rng();
    rnd[i] = rng();
  }
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(arr, 4));
  g.setAttribute('aRand', new THREE.InstancedBufferAttribute(rnd, 1));
  g.instanceCount = count;
  return g;
}

/** Dispose a whole subtree's geometries/materials. */
function disposeTree(root) {
  root.traverse(function (o) {
    if (o.geometry && o.geometry.dispose) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.dispose) m.dispose();
    }
  });
}


// ---------- 01 · Fountain Burst (particles) ----------
const __m01 = (() => {
// 01 · Fountain Burst — GPU particle fountain with gravity and launch-hot colours

const meta = {
  num: 1,
  id: 'fountain',
  name: 'Fountain Burst',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'fountain', 'gravity', 'points', 'hero'],
  description: 'Thousands of GPU point particles launched from a nozzle in a gravity parabola, with hot-white launch cores, life fade and per-particle twinkle. Zero CPU particle updates.',
  params: {
    colorA: { type: 'color', default: '#22d3ee', label: 'Launch colour' },
    colorB: { type: 'color', default: '#a855f7', label: 'Fall colour' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    gravity: { type: 'float', default: 1.0, min: 0.4, max: 1.8, step: 0.05, label: 'Gravity' },
    spread: { type: 'float', default: 1.0, min: 0.3, max: 1.8, step: 0.05, label: 'Spread' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Neon Aqua': { colorA: '#22d3ee', colorB: '#a855f7', speed: 1.0, gravity: 1.0, spread: 1.0 },
    'Lava Fountain': { colorA: '#ff7a18', colorB: '#ffd166', speed: 1.2, gravity: 1.1, spread: 1.1 },
    'Ice Shards': { colorA: '#7dd3fc', colorB: '#e0f2fe', speed: 0.95, gravity: 0.85, spread: 0.9 },
    'Gold Dust': { colorA: '#f59e0b', colorB: '#fff3b0', speed: 0.8, gravity: 0.75, spread: 0.85, size: 0.85 },
  },
  demo: { camera: [0, 1.0, 7.2], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060f', count: 2600 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uGravity;
uniform float uSpread;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float ang = position.x * VFX_TAU;
  float rad = pow(position.y, 0.5) * 0.15;
  float life = fract(position.z + uTime * uSpeed * 0.40);
  float vy = (5.6 + 3.2 * aRand) * uSpread;
  float outSpeed = 1.35 * uSpread * (0.30 + 0.70 * position.y);
  vec3 p = vec3(0.0);
  p.xz = vec2(cos(ang), sin(ang)) * (rad + outSpeed * life);
  p.y = -1.0 + vy * life * (1.0 - life * uGravity);
  float fade = vfxSmooth(0.0, 0.06, life) * (1.0 - vfxSmooth(0.74, 1.0, life));
  vAlpha = fade * (0.75 + 0.25 * sin(uTime * 9.0 + aRand * 60.0));
  vec3 c = mix(colorA, colorB, clamp(life * 1.25, 0.0, 1.0));
  vColor = mix(c, vec3(1.0), pow(1.0 - life, 8.0) * 0.85);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.07 + 0.09 * aRand) * (1.0 - 0.45 * life) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 101);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 02 · Vortex Cyclone (particles) ----------
const __m02 = (() => {
// 02 · Vortex Cyclone — spiralling funnel of GPU particles

const meta = {
  num: 2,
  id: 'vortex',
  name: 'Vortex Cyclone',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'vortex', 'tornado', 'spiral', 'points'],
  description: 'A rising particle funnel: radius widens with height, angular speed falls off toward the rim, and a twist parameter bends the spiral arms. Particles fade in at the base and out at the top.',
  params: {
    colorA: { type: 'color', default: '#38bdf8', label: 'Rim colour' },
    colorB: { type: 'color', default: '#818cf8', label: 'Core colour' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    twist: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Twist' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Blue Cyclone': { colorA: '#38bdf8', colorB: '#818cf8', speed: 1.0, twist: 1.0 },
    'Fire Tornado': { colorA: '#ff7a18', colorB: '#c026d3', speed: 1.25, twist: 1.3 },
    'Toxic Green': { colorA: '#22c55e', colorB: '#a3e635', speed: 0.9, twist: 0.9 },
    'Void Purple': { colorA: '#a855f7', colorB: '#ec4899', speed: 1.1, twist: 1.5 },
  },
  demo: { camera: [0, 1.0, 7.4], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060f', count: 3200 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uTwist;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float h = fract(position.z + uTime * uSpeed * 0.16);
  float arm = floor(position.x * 5.0) / 5.0;
  float r = mix(0.16, 2.05, pow(h, 0.85));
  float ang = arm * VFX_TAU + aRand * 0.9
            + (1.0 - h) * 3.2 * uTwist
            + uTime * uSpeed * (1.8 / (0.55 + r));
  float y = mix(-1.55, 1.55, h);
  vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
  vAlpha = vfxSmooth(0.0, 0.10, h) * (1.0 - vfxSmooth(0.84, 1.0, h)) * (0.72 + 0.28 * sin(uTime * 7.0 + aRand * 50.0));
  vec3 c = mix(colorB, colorA, vfxSmooth(0.1, 1.7, r));
  vColor = mix(c, vec3(1.0), pow(1.0 - h, 5.0) * 0.55);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.06 + 0.08 * aRand) * mix(1.25, 0.5, h) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 202);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 03 · Spiral Galaxy (particles) ----------
const __m03 = (() => {
// 03 · Spiral Galaxy — rotating multi-arm particle disc with a hot core

const meta = {
  num: 3,
  id: 'galaxy',
  name: 'Spiral Galaxy',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'galaxy', 'spiral', 'space', 'points'],
  description: 'A four-arm spiral galaxy: each particle rides a logarithmic arm with differential rotation (inner orbits faster), a flat exponential disc thickness and a warm, bright core that blends into cool outer arms.',
  params: {
    colorA: { type: 'color', default: '#fff1c1', label: 'Core colour' },
    colorB: { type: 'color', default: '#6d5dfc', label: 'Arm colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Rotation speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    spiral: { type: 'float', default: 1.0, min: 0.3, max: 2.2, step: 0.05, label: 'Arm tightness' },
    tilt: { type: 'float', default: 0.55, min: 0.0, max: 1.2, step: 0.05, label: 'Disc tilt' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Milky Way': { colorA: '#fff1c1', colorB: '#6d5dfc', tilt: 0.55, spiral: 1.0 },
    'Andromeda Rose': { colorA: '#ffe4f1', colorB: '#e11d8f', tilt: 0.62, spiral: 1.1 },
    'Emerald Nebula': { colorA: '#d1fae5', colorB: '#059669', tilt: 0.48, spiral: 0.9 },
    'Gold Spiral': { colorA: '#fff7cc', colorB: '#b45309', tilt: 0.7, spiral: 1.25 },
  },
  demo: { camera: [0, 1.0, 6.6], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060f', count: 5200 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uSpiral;
uniform float uTilt;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float r = pow(position.y, 0.62) * 2.55 + 0.10;
  float arm = floor(position.x * 4.0) / 4.0;
  float armJ = (fract(position.x * 4.0) - 0.5) * 0.55;
  float ang = arm * VFX_TAU + armJ + r * 1.35 * uSpiral + uTime * uSpeed * (0.55 / (0.35 + r));
  float y = (position.z - 0.5) * 0.24 * exp(-r * 1.15);
  vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
  p.yz = vfxRot2(uTilt) * p.yz;
  float fade = 1.0 - vfxSmooth(2.15, 2.75, r);
  vAlpha = fade * (0.55 + 0.45 * sin(uTime * 5.0 + aRand * 60.0));
  vec3 c = mix(colorA, colorB, vfxSmooth(0.15, 2.25, r));
  vColor = mix(c, vec3(1.0), exp(-r * 3.0) * 0.85);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = mix(1.3, 0.55, vfxSmooth(0.0, 2.6, r));
  gl_PointSize = uSize * (0.055 + 0.075 * aRand) * sz * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 303);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 04 · Curl-Noise Swarm (particles) ----------
const __m04 = (() => {
// 04 · Curl-Noise Swarm — particles advected through a 3D curl-noise flow field

const meta = {
  num: 4,
  id: 'swarm',
  name: 'Curl-Noise Swarm',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'curl noise', 'flow field', 'swarm', 'points'],
  description: 'Every particle is advected in the vertex shader through a divergence-free 3D curl-noise flow field (three noise potentials, finite-difference curl), so the swarm swirls and folds like smoke or fireflies without any simulation state.',
  params: {
    colorA: { type: 'color', default: '#f0abfc', label: 'Primary' },
    colorB: { type: 'color', default: '#22d3ee', label: 'Secondary' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Flow speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    flow: { type: 'float', default: 1.0, min: 0.2, max: 2.0, step: 0.05, label: 'Flow strength' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Fireflies': { colorA: '#fde047', colorB: '#86efac', speed: 0.9, flow: 0.9 },
    'Plasma Storm': { colorA: '#f472b6', colorB: '#818cf8', speed: 1.3, flow: 1.2 },
    'Deep Sea': { colorA: '#22d3ee', colorB: '#1d4ed8', speed: 0.7, flow: 1.0 },
    'Ash Cloud': { colorA: '#cbd5e1', colorB: '#64748b', speed: 0.8, flow: 1.1 },
  },
  demo: { camera: [0, 0.2, 6.6], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060f', count: 2200 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uFlow;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  vec3 base = (position - 0.5) * 3.3;
  float tt = uTime * uSpeed * 0.20;
  vec3 p = base + vfxCurl(base * 0.52 + vec3(0.0, tt, tt * 0.55)) * uFlow * 0.72;
  p += 0.18 * vec3(sin(tt * 3.0 + aRand * 20.0), cos(tt * 2.3 + aRand * 17.0), sin(tt * 1.7 + aRand * 11.0));
  float len = length(p);
  p *= 1.0 / max(1.0, len / 1.95);
  vAlpha = 0.35 + 0.65 * vfxSmooth(0.15, 0.85, 0.5 + 0.5 * sin(uTime * 2.6 + aRand * 48.0));
  vColor = mix(colorA, colorB, clamp(length(base) * 0.30 + aRand * 0.35, 0.0, 1.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.05 + 0.075 * aRand) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 404);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 05 · Comet Trail Streams (particles) ----------
const __m05 = (() => {
// 05 · Comet Trail Streams — analytic GPU comet heads with fading particle tails

const meta = {
  num: 5,
  id: 'comet-trails',
  name: 'Comet Trail Streams',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'trail', 'comet', 'lissajous', 'points'],
  description: 'Fourteen comets fly Lissajous paths; every tail particle evaluates the same path at an earlier time (time-lagged) in the vertex shader, producing smooth analytic trails with hot heads and colour fade — no history buffers needed.',
  params: {
    colorA: { type: 'color', default: '#7dd3fc', label: 'Head colour' },
    colorB: { type: 'color', default: '#c084fc', label: 'Tail colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    trail: { type: 'float', default: 1.0, min: 0.2, max: 2.2, step: 0.05, label: 'Trail length' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Cyan Comet': { colorA: '#7dd3fc', colorB: '#c084fc', speed: 1.0, trail: 1.0 },
    'Magenta Drift': { colorA: '#f472b6', colorB: '#7c3aed', speed: 1.15, trail: 1.2 },
    'Solar Flare': { colorA: '#fde047', colorB: '#ef4444', speed: 1.3, trail: 0.9 },
    'Ghost Trail': { colorA: '#e2e8f0', colorB: '#475569', speed: 0.85, trail: 1.4 },
  },
  demo: { camera: [0, 0.4, 7.2], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060f', count: 1260 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uTrail;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
vec3 vfxCometPos(float tt, float h1, float h2, float h3) {
  float f = 0.45 + h1 * 0.45;
  return vec3(
    sin(tt * f + h1 * VFX_TAU) * (1.15 + 0.85 * h2),
    sin(tt * f * 1.31 + h2 * VFX_TAU) * (0.55 + 0.45 * h3),
    cos(tt * f * 0.83 + h3 * VFX_TAU) * (0.95 + 0.65 * h1)
  );
}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float cid = floor(position.x * 14.0);
  float h1 = vfxHash11(cid * 1.37 + 0.11);
  float h2 = vfxHash11(cid * 2.91 + 0.43);
  float h3 = vfxHash11(cid * 4.13 + 0.67);
  float trail = position.y;
  float tt = uTime * uSpeed - trail * uTrail;
  vec3 p = vfxCometPos(tt, h1, h2, h3);
  p += (vec3(vfxHash11(position.z * 31.0 + cid), vfxHash11(position.z * 17.0 + 2.0), vfxHash11(position.z * 23.0 + 5.0)) - 0.5) * 0.07 * trail;
  float head = vfxSmooth(0.05, 0.0, trail);
  vAlpha = pow(1.0 - trail, 1.25) * (0.58 + 0.42 * aRand) + head * 0.95;
  vec3 c = mix(colorA, colorB, trail);
  vColor = mix(c, vec3(1.0), head * 0.75 + pow(1.0 - trail, 6.0) * 0.3);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = (0.075 + 0.06 * aRand) * (1.0 - 0.50 * trail) + 0.12 * head;
  gl_PointSize = uSize * sz * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 505);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 06 · Burst Fireworks (particles) ----------
const __m06 = (() => {
// 06 · Burst Fireworks — periodic radial particle bursts with gravity and colour per shell

const meta = {
  num: 6,
  id: 'fireworks',
  name: 'Burst Fireworks',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'fireworks', 'burst', 'celebration', 'points'],
  description: 'Eight independent fireworks shells: each shell picks its own origin, rainbow-free duotone tint and phase; every spark flies a sphere-distributed ballistic arc with gravity and a sparkling fade.',
  params: {
    colorA: { type: 'color', default: '#ff5d8f', label: 'Colour A' },
    colorB: { type: 'color', default: '#5de4ff', label: 'Colour B' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Rate' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    spread: { type: 'float', default: 1.0, min: 0.4, max: 2.0, step: 0.05, label: 'Burst size' },
    gravity: { type: 'float', default: 1.0, min: 0.0, max: 2.5, step: 0.05, label: 'Gravity' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Festival Pop': { colorA: '#ff5d8f', colorB: '#5de4ff', speed: 1.0, spread: 1.0 },
    'Gold Celebration': { colorA: '#ffd166', colorB: '#ff7b00', speed: 0.9, spread: 1.15 },
    'Ice Fountain': { colorA: '#a5f3fc', colorB: '#ffffff', speed: 1.1, spread: 0.95 },
    'Neon Rave': { colorA: '#f472b6', colorB: '#a3e635', speed: 1.35, spread: 1.1 },
  },
  demo: { camera: [0, 0.5, 8.2], lookAt: [0, 0.3, 0], fov: 42, bg: '#05060f', count: 1440 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uSpread;
uniform float uGravity;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float bid = floor(position.x * 8.0);
  float hb = vfxHash11(bid * 3.17 + 0.3);
  float cycle = fract(uTime * uSpeed * 0.26 + hb + bid * 0.13);
  float cosT = 2.0 * position.z - 1.0;
  float sinT = sqrt(max(0.0, 1.0 - cosT * cosT));
  float th = position.y * VFX_TAU;
  vec3 dir = vec3(sinT * cos(th), cosT, sinT * sin(th));
  float spd = (0.9 + 1.9 * aRand) * uSpread;
  vec3 origin = vec3(
    (vfxHash11(bid * 7.7 + 1.0) - 0.5) * 3.4,
    (vfxHash11(bid * 5.3 + 2.0) - 0.5) * 1.5 + 0.55,
    (vfxHash11(bid * 9.1 + 3.0) - 0.5) * 2.2
  );
  vec3 p = origin + dir * spd * cycle * 0.92 + vec3(0.0, -uGravity * cycle * cycle * 1.15, 0.0);
  float flick = 0.55 + 0.45 * sin(uTime * 18.0 + aRand * 44.0);
  vAlpha = vfxSmooth(0.0, 0.05, cycle) * pow(1.0 - cycle, 1.35) * (0.55 + 0.45 * flick);
  vec3 c = mix(colorA, colorB, vfxHash11(bid * 11.1 + 0.7));
  vColor = mix(c, vec3(1.0), pow(1.0 - cycle, 5.0) * 0.85);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.07 + 0.075 * aRand) * (1.0 - 0.30 * cycle) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 606);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 07 · Black Hole Implosion (particles) ----------
const __m07 = (() => {
// 07 · Black Hole Implosion — spiralling accretion particles falling into a glowing core

const meta = {
  num: 7,
  id: 'blackhole',
  name: 'Black Hole Implosion',
  category: 'particles',
  kind: 'points',
  tags: ['gpu particles', 'black hole', 'implosion', 'accretion', 'points'],
  description: 'Particles begin on a flared accretion disc and spiral inward as they accelerate (r shrinks on a power curve, angular speed ramps up), brightening and compressing into a pulsing additive core glow.',
  params: {
    colorA: { type: 'color', default: '#fb923c', label: 'Outer colour' },
    colorB: { type: 'color', default: '#6d28d9', label: 'Inner colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Particle size' },
    spin: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Spiral spin' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Event Horizon': { colorA: '#fb923c', colorB: '#6d28d9', spin: 1.0 },
    'Crimson Collapse': { colorA: '#ef4444', colorB: '#450a0a', spin: 1.2 },
    'Cyan Singularity': { colorA: '#22d3ee', colorB: '#1e3a8a', spin: 0.9 },
    'Void Violet': { colorA: '#c084fc', colorB: '#311042', spin: 1.4 },
  },
  demo: { camera: [0, 0.2, 6.8], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060f', count: 3000 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uSpin;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float cycle = fract(uTime * uSpeed * 0.20 + aRand);
  float r0 = 2.55 * (0.72 + 0.38 * position.y);
  float r = r0 * pow(1.0 - cycle, 1.7) + 0.06;
  float ang = position.x * VFX_TAU + pow(cycle, 1.4) * 7.5 * uSpin;
  float y = (position.z - 0.5) * 1.35 * pow(1.0 - cycle, 1.2) + 0.05 * sin(ang * 2.0);
  vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
  float inner = pow(cycle, 2.0);
  vAlpha = vfxSmooth(0.0, 0.07, cycle) * (0.28 + 0.72 * inner) * (1.0 - vfxSmooth(0.93, 1.0, cycle));
  vec3 c = mix(colorA, colorB, pow(cycle, 1.4));
  vColor = mix(c, vec3(1.0), inner * 0.8);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.05 + 0.055 * aRand) * (0.5 + 1.0 * cycle) * uProj / max(0.1, -mv.z);
}
`;

const CORE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CORE_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
${VFX_GLSL}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float pulse = 0.78 + 0.22 * sin(uTime * uSpeed * 3.2);
  float glow = pow(max(0.0, 1.0 - r), 3.0) * pulse;
  float core = vfxSmooth(0.18, 0.0, r);
  vec3 col = mix(mix(colorA, colorB, r * 0.8), vec3(1.0), core) * (glow * 1.15 + core * 1.6) * uGlow;
  gl_FragColor = vec4(col, clamp(glow * 0.85 + core, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 707);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const coreGeo = new THREE.PlaneGeometry(1.5, 1.5, 1, 1);
  const coreMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CORE_VERT,
    fragmentShader: CORE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);

  const group = new THREE.Group();
  group.add(points);
  group.add(core);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
      coreGeo.dispose();
      coreMat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 08 · Instanced Cube Orbit (instancing) ----------
const __m08 = (() => {
// 08 · Instanced Cube Orbit — 260 GPU-instanced cubes orbiting on four counter-rotating rings

const meta = {
  num: 8,
  id: 'instanced-orbit',
  name: 'Instanced Cube Orbit',
  category: 'instancing',
  kind: 'instanced',
  tags: ['instancing', 'InstancedBufferGeometry', 'orbit', 'cubes', 'data'],
  description: 'One box geometry, 260 instances, zero per-frame CPU matrix updates: every cube computes its ring radius, orbital speed, bob and self-spin in the vertex shader from a single per-instance seed attribute, with a two-light fake shaded fragment.',
  params: {
    colorA: { type: 'color', default: '#1e3a8a', label: 'Base colour' },
    colorB: { type: 'color', default: '#38bdf8', label: 'Highlight' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Orbit speed' },
    spin: { type: 'float', default: 1.0, min: 0.0, max: 2.5, step: 0.05, label: 'Self spin' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Brightness' },
  },
  presets: {
    'Server Blue': { colorA: '#1e3a8a', colorB: '#38bdf8' },
    'Neon Ring': { colorA: '#4c1d95', colorB: '#f472b6' },
    'Monochrome': { colorA: '#1f2937', colorB: '#e2e8f0', speed: 0.8 },
    'Heat Map': { colorA: '#7f1d1d', colorB: '#fb923c', speed: 1.2 },
  },
  demo: { camera: [0, 2.1, 6.8], lookAt: [0, 0.0, 0], fov: 42, bg: '#060911', count: 260 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSpin;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec3 vNormal;
varying float vMix;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float ring = floor(aSeed.x * 4.0);
  float r = 0.82 + ring * 0.44 + aSeed.y * 0.14;
  float dir = mod(ring, 2.0) < 0.5 ? 1.0 : -1.0;
  float ang = aSeed.z * VFX_TAU + uTime * uSpeed * dir * (0.95 / (0.55 + r * 0.55));
  float y = (aSeed.w - 0.5) * 0.30 + sin(uTime * 0.7 + ring) * 0.08;
  vec3 center = vec3(cos(ang) * r, y, sin(ang) * r);
  float spin = uTime * uSpin * (0.6 + aSeed.x * 1.2) + aSeed.z * 6.0;
  vec3 axis = normalize(vec3(0.3, 1.0, 0.2));
  vec3 p = vfxRotAxis(position * (0.65 + 0.55 * aSeed.y), axis, spin);
  vec3 nrm = vfxRotAxis(normal, axis, spin);
  vec4 mv = modelViewMatrix * vec4(center + p, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * nrm);
  vMix = ring / 3.0 * 0.75 + aSeed.y * 0.25;
}
`;

const FRAG = `
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vNormal;
varying float vMix;
void main() {
  vec3 n = normalize(vNormal);
  float l1 = max(dot(n, normalize(vec3(0.45, 0.80, 0.55))), 0.0);
  float l2 = max(dot(n, normalize(vec3(-0.60, -0.20, 0.45))), 0.0);
  float fres = pow(1.0 - abs(n.z), 2.0);
  vec3 base = mix(colorA, colorB, vMix);
  vec3 col = base * (0.30 + 0.85 * l1 + 0.30 * l2) + colorB * fres * 0.9;
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const geometry = makeInstancedGeometry(base, count, 808);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 09 · Meteor Shower Streaks (instancing) ----------
const __m09 = (() => {
// 09 · Meteor Shower Streaks — GPU-instanced elongated shards flying a diagonal rain

const meta = {
  num: 9,
  id: 'instanced-meteor',
  name: 'Meteor Shower Streaks',
  category: 'instancing',
  kind: 'instanced',
  tags: ['instancing', 'meteor', 'rain', 'streaks', 'space'],
  description: '150 instanced cone shards race along a shared diagonal flight vector; each instance owns its lane, phase and speed, stretches along the flight axis (longer = faster) and aligns local +Y to the direction with a basis matrix built in the vertex shader.',
  params: {
    colorA: { type: 'color', default: '#fb923c', label: 'Trail colour' },
    colorB: { type: 'color', default: '#fff7ed', label: 'Head colour' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Streak size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Brightness' },
  },
  presets: {
    'Meteor Shower': { colorA: '#fb923c', colorB: '#fff7ed', speed: 1.0 },
    'Acid Rain': { colorA: '#84cc16', colorB: '#f0fdf4', speed: 1.3 },
    'Starfall': { colorA: '#818cf8', colorB: '#e0e7ff', speed: 0.85 },
    'Ice Storm': { colorA: '#38bdf8', colorB: '#ffffff', speed: 1.15 },
  },
  demo: { camera: [0, 1.2, 7.4], lookAt: [0, 1.0, 0], fov: 42, bg: '#060911', count: 150 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec3 vNormal;
varying float vFade;
varying float vMix;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 dirN = normalize(vec3(-0.82, -0.42, 0.22));
  vec3 side = normalize(cross(dirN, vec3(0.0, 0.0, 1.0)));
  vec3 fwd = cross(side, dirN);
  mat3 align = mat3(side, dirN, fwd);
  float cycle = fract(uTime * uSpeed * (0.30 + 0.50 * aSeed.w) + aSeed.z);
  vec3 start = vec3(mix(-6.5, 5.5, aSeed.x), mix(0.4, 4.6, aSeed.y), mix(-2.2, 1.6, fract(aSeed.x * 7.3)));
  vec3 center = start + dirN * cycle * 15.0;
  float len = (0.55 + 2.6 * aSeed.w * (0.5 + cycle)) * uSize;
  float width = (0.55 + 0.45 * aSeed.y) * uSize;
  vec3 local = align * (position * vec3(width, len, width));
  vec3 nrm = align * normal;
  vec4 mv = modelViewMatrix * vec4(center + local, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * nrm);
  vFade = vfxSmooth(0.0, 0.08, cycle) * (1.0 - vfxSmooth(0.82, 1.0, cycle));
  vMix = aSeed.w;
}
`;

const FRAG = `
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vNormal;
varying float vFade;
varying float vMix;
void main() {
  vec3 n = normalize(vNormal);
  float l1 = max(dot(n, normalize(vec3(0.40, 0.85, 0.50))), 0.0);
  float fres = pow(1.0 - abs(n.z), 2.0);
  vec3 base = mix(colorA, colorB, pow(vMix, 1.5));
  vec3 col = base * (0.35 + 0.95 * l1) + colorB * fres * 0.55;
  col *= vFade * uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.CylinderGeometry(0.0, 0.055, 1.0, 6, 1, false);
  const geometry = makeInstancedGeometry(base, count, 909);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 10 · Confetti Burst (instancing) ----------
const __m10 = (() => {
// 10 · Confetti Burst — GPU-instanced tumbling confetti cards with per-instance colour

const meta = {
  num: 10,
  id: 'instanced-confetti',
  name: 'Confetti Burst',
  category: 'instancing',
  kind: 'instanced',
  tags: ['instancing', 'confetti', 'celebration', 'burst'],
  description: '420 two-sided instanced cards fire from four launchers with ballistic gravity, fluttering x-sway and per-instance three-axis tumbling. Colours come from a per-instance duotone mix with white accents — one draw call.',
  params: {
    colorA: { type: 'color', default: '#f472b6', label: 'Colour A' },
    colorB: { type: 'color', default: '#facc15', label: 'Colour B' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Rate' },
    spread: { type: 'float', default: 1.0, min: 0.5, max: 2.0, step: 0.05, label: 'Launch spread' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Brightness' },
  },
  presets: {
    'Carnival': { colorA: '#f472b6', colorB: '#facc15' },
    'Corporate Blue': { colorA: '#38bdf8', colorB: '#1d4ed8' },
    'Gold Rush': { colorA: '#fbbf24', colorB: '#fff7cc' },
    'Mint Party': { colorA: '#34d399', colorB: '#a7f3d0' },
  },
  demo: { camera: [0, 0.4, 7.4], lookAt: [0, 0.2, 0], fov: 42, bg: '#060911', count: 420 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSpread;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec3 vNormal;
varying vec3 vColor;
varying float vFade;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float eid = floor(aSeed.x * 4.0);
  vec3 origin = vec3((eid - 1.5) * 0.95, -2.0, 0.0);
  float cycle = fract(uTime * uSpeed * 0.24 + aSeed.z);
  vec3 v0 = vec3((aSeed.y - 0.5) * 2.6 * uSpread, (5.2 + aSeed.w * 2.4) * min(uSpread, 1.25), (fract(aSeed.x * 13.7) - 0.5) * 2.4);
  vec3 p = origin + v0 * cycle + vec3(0.0, -0.5 * 6.0 * cycle * cycle, 0.0);
  p.x += sin(cycle * 18.0 + aSeed.w * 20.0) * 0.12;
  float ang = cycle * (6.0 + aSeed.w * 8.0);
  vec3 axis = normalize(vec3(fract(aSeed.x * 5.1) - 0.5, fract(aSeed.y * 7.7) - 0.5, 0.6));
  vec3 lp = vfxRotAxis(position * (0.8 + 0.5 * aSeed.y), axis, ang);
  vec3 ln = vfxRotAxis(normal, axis, ang);
  vec4 mv = modelViewMatrix * vec4(p + lp, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * ln);
  vec3 c = mix(colorA, colorB, fract(aSeed.x * 9.1));
  vColor = mix(c, vec3(0.96), step(0.78, fract(aSeed.y * 11.3)) * 0.85);
  vFade = vfxSmooth(0.0, 0.05, cycle) * (1.0 - vfxSmooth(0.86, 1.0, cycle));
}
`;

const FRAG = `
uniform float uGlow;
varying vec3 vNormal;
varying vec3 vColor;
varying float vFade;
void main() {
  vec3 n = normalize(vNormal);
  float l1 = abs(dot(n, normalize(vec3(0.40, 0.80, 0.60))));
  float l2 = abs(dot(n, normalize(vec3(-0.55, 0.25, 0.50))));
  vec3 col = vColor * (0.42 + 0.60 * l1 + 0.25 * l2);
  col *= vFade * uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.BoxGeometry(0.12, 0.016, 0.07);
  const geometry = makeInstancedGeometry(base, count, 1010);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 11 · Instanced Data Tiles (instancing) ----------
const __m11 = (() => {
// 11 · Instanced Data Tiles — 21×21 GPU-instanced equaliser bars driven by wave + noise

const meta = {
  num: 11,
  id: 'instanced-tiles',
  name: 'Instanced Data Tiles',
  category: 'instancing',
  kind: 'instanced',
  tags: ['instancing', 'data viz', 'equalizer', 'bars', 'grid'],
  description: 'A 21×21 field of instanced bars (441 instances, one box geometry) whose height, colour and glow are evaluated per bar in the vertex shader from radial waves plus 3D noise — a 3D audio/data equaliser with zero CPU updates.',
  params: {
    colorA: { type: 'color', default: '#0ea5e9', label: 'Base colour' },
    colorB: { type: 'color', default: '#f472b6', label: 'Peak colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Wave speed' },
    amp: { type: 'float', default: 1.0, min: 0.3, max: 1.9, step: 0.05, label: 'Height' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Brightness' },
  },
  presets: {
    'Spectrum Bars': { colorA: '#0ea5e9', colorB: '#f472b6' },
    'Heat Wave': { colorA: '#9a3412', colorB: '#fde047' },
    'Cyber Grid': { colorA: '#312e81', colorB: '#22d3ee' },
    'Emerald EQ': { colorA: '#065f46', colorB: '#6ee7b7' },
  },
  demo: { camera: [0, 2.6, 5.6], lookAt: [0, -0.2, 0], fov: 42, bg: '#060911', count: 441 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec3 vNormal;
varying vec3 vColor;
varying float vH;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float gx = floor(aSeed.x * 21.0) - 10.0;
  float gz = floor(aSeed.y * 21.0) - 10.0;
  float t = uTime * uSpeed;
  float d = length(vec2(gx, gz));
  float wave = 0.5 + 0.5 * sin(d * 0.85 - t * 2.6);
  float pulse = 0.5 + 0.5 * sin(d * 1.7 - t * 1.4 + gx * 0.3);
  float n = vfxNoise3(vec3(gx * 0.32, t * 0.85, gz * 0.32));
  float h = clamp((wave * wave * 0.55 + pulse * 0.22 + n * 0.55) * uAmp, 0.04, 1.75);
  vec3 p = position * vec3(1.0, h, 1.0);
  p.x += gx * 0.168;
  p.z += gz * 0.168;
  p.y -= 1.45;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * normal);
  vH = clamp(h / 1.7, 0.0, 1.0);
  vColor = mix(colorA, colorB, aSeed.z);
}
`;

const FRAG = `
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vNormal;
varying vec3 vColor;
varying float vH;
void main() {
  vec3 n = normalize(vNormal);
  float l1 = max(dot(n, normalize(vec3(0.45, 0.80, 0.55))), 0.0);
  float l2 = max(dot(n, normalize(vec3(-0.55, 0.20, 0.45))), 0.0);
  vec3 col = mix(colorA * 0.55, mix(vColor, colorB, 0.55), pow(vH, 1.4)) * (0.40 + 0.70 * l1 + 0.25 * l2);
  col += mix(colorB, vec3(1.0), 0.35) * pow(vH, 5.0) * 0.95;
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.BoxGeometry(0.105, 1.0, 0.105);
  base.translate(0, 0.5, 0);
  const geometry = makeInstancedGeometry(base, count, 1111);
  const rng = vfxRng(1111);
  const seed = geometry.attributes.aSeed.array;
  const rnd = geometry.attributes.aRand.array;
  for (let i = 0; i < count; i++) {
    const gx = i % 21;
    const gz = Math.floor(i / 21);
    seed[i * 4] = (gx + 0.5) / 21;
    seed[i * 4 + 1] = (gz + 0.5) / 21;
    seed[i * 4 + 2] = rng();
    seed[i * 4 + 3] = rng();
    rnd[i] = rng();
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 12 · Instanced Shock Rings (instancing) ----------
const __m12 = (() => {
// 12 · Instanced Shock Rings — 22 expanding additive ring quads bursting from five centres

const meta = {
  num: 12,
  id: 'instanced-rings',
  name: 'Instanced Shock Rings',
  category: 'instancing',
  kind: 'instanced',
  tags: ['instancing', 'shockwave', 'rings', 'impact', 'ground'],
  description: 'Five impact centres fire overlapping expanding ring waves: 22 instanced quads each scale up and thin out on a cycle, while an additive shader draws the ring SDF, an inner haze and a hot white rim — perfect for impacts, sonar pings and EMP pulses.',
  params: {
    colorA: { type: 'color', default: '#22d3ee', label: 'Ring colour' },
    colorB: { type: 'color', default: '#f472b6', label: 'Rim colour' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Expansion speed' },
    size: { type: 'float', default: 1.0, min: 0.5, max: 2.0, step: 0.05, label: 'Reach' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Radar Impact': { colorA: '#22d3ee', colorB: '#f472b6' },
    'EMP Burst': { colorA: '#a855f7', colorB: '#22d3ee' },
    'Sonar': { colorA: '#34d399', colorB: '#a7f3d0' },
    'Plasma Rings': { colorA: '#f97316', colorB: '#fde047' },
  },
  demo: { camera: [0, 2.8, 4.8], lookAt: [0, -0.2, 0], fov: 42, bg: '#060911', count: 22 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec2 vUv;
varying float vCycle;
varying vec3 vColor;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float cid = floor(aSeed.x * 5.0);
  float cx = (vfxHash11(cid * 3.7 + 0.4) - 0.5) * 4.2;
  float cz = (vfxHash11(cid * 5.9 + 1.2) - 0.5) * 3.0;
  float cycle = fract(uTime * uSpeed * 0.42 + aSeed.y);
  float sc = (0.25 + cycle * (1.55 + aSeed.w * 0.8)) * uSize;
  vec3 p = vec3(position.x, 0.0, position.y) * sc + vec3(cx, 0.01 + aSeed.z * 0.02, cz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vUv = uv;
  vCycle = cycle;
  vColor = mix(colorA, colorB, aSeed.z);
}
`;

const FRAG = `
uniform float uGlow;
varying vec2 vUv;
varying float vCycle;
varying vec3 vColor;
${VFX_GLSL}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float w = mix(0.10, 0.025, vCycle);
  float ring = vfxSmooth(w, 0.0, abs(r - 0.80));
  float inner = vfxSmooth(0.80, 0.35, r) * 0.10;
  float fade = pow(1.0 - vCycle, 1.6) * vfxSmooth(1.0, 0.94, r);
  float a = clamp((ring * 1.25 + inner) * fade, 0.0, 1.0);
  vec3 col = mix(vColor, vec3(1.0), ring * 0.55) * (ring * 1.7 + inner) * uGlow;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.PlaneGeometry(2, 2);
  const geometry = makeInstancedGeometry(base, count, 1212);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 13 · Instanced Debris Field (instancing) ----------
const __m13 = (() => {
// 13 · Instanced Debris Field — 220 tumbling polyhedra orbiting in a slow spherical shell

const meta = {
  num: 13,
  id: 'instanced-debris',
  name: 'Instanced Debris Field',
  category: 'instancing',
  kind: 'instanced',
  tags: ['instancing', 'debris', 'asteroids', 'space', 'shell'],
  description: '220 instanced icosahedra drift on tilted orbits in a spherical shell, each with its own scale, tumble axis and speed; fake lambert + rim lighting keeps the one-draw-call field readable against dark backgrounds.',
  params: {
    colorA: { type: 'color', default: '#57534e', label: 'Base colour' },
    colorB: { type: 'color', default: '#f59e0b', label: 'Rim colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Orbit speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Debris size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Brightness' },
  },
  presets: {
    'Asteroid Field': { colorA: '#57534e', colorB: '#f59e0b' },
    'Crystal Shards': { colorA: '#1e3a8a', colorB: '#67e8f9' },
    'Rubble': { colorA: '#4b5563', colorB: '#d1d5db' },
    'Data Blocks': { colorA: '#1e293b', colorB: '#a3e635' },
  },
  demo: { camera: [0, 1.3, 6.8], lookAt: [0, 0.0, 0], fov: 42, bg: '#060911', count: 220 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec3 vNormal;
varying float vMix;
varying float vFres;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float rad = 0.9 + aSeed.z * 1.55;
  float ang = aSeed.w * VFX_TAU + uTime * uSpeed * (0.34 / (0.45 + rad * 0.45));
  float y0 = (aSeed.x - 0.5) * 1.9;
  vec3 center = vec3(cos(ang) * rad, y0, sin(ang) * rad);
  center.yz = vfxRot2(0.35) * center.yz;
  float spin = uTime * uSpeed * (0.4 + 1.0 * aSeed.w) + aSeed.x * 9.0;
  vec3 axis = normalize(vec3(aSeed.y - 0.5, aSeed.w - 0.5, aSeed.x - 0.5) + vec3(0.01));
  float scale = (0.55 + 1.25 * aSeed.y) * uSize;
  vec3 p = vfxRotAxis(position * scale, axis, spin);
  vec3 nrm = vfxRotAxis(normal, axis, spin);
  vec4 mv = modelViewMatrix * vec4(center + p, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * nrm);
  vMix = clamp(aSeed.x * 0.65 + aSeed.z * 0.45, 0.0, 1.0);
  vFres = step(0.72, aSeed.w);
}
`;

const FRAG = `
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vNormal;
varying float vMix;
varying float vFres;
void main() {
  vec3 n = normalize(vNormal);
  float l1 = max(dot(n, normalize(vec3(0.45, 0.75, 0.55))), 0.0);
  float l2 = max(dot(n, normalize(vec3(-0.60, -0.25, 0.40))), 0.0);
  float fres = pow(1.0 - abs(n.z), 2.2);
  vec3 col = mix(colorA, colorB, vMix * 0.45) * (0.28 + 0.80 * l1 + 0.25 * l2);
  col += colorB * fres * (0.55 + 0.55 * vFres);
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.IcosahedronGeometry(0.11, 0);
  const geometry = makeInstancedGeometry(base, count, 1313);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 14 · Volumetric Light Beam (energy) ----------
const __m14 = (() => {
// 14 · Volumetric Light Beam — additive cone shaft with fbm rays and a pulsing ground pool

const meta = {
  num: 14,
  id: 'volumetric-beam',
  name: 'Volumetric Light Beam',
  category: 'energy',
  kind: 'mesh',
  tags: ['volumetric', 'light shaft', 'beam', 'god rays', 'fog'],
  description: 'A tilted additive light cone: the fragment shader layers an fbm ray pattern scrolling up the shaft, a view-angle body falloff (thicker where the cone faces the camera), height falloff and a noise-dusted ground pool.',
  params: {
    colorA: { type: 'color', default: '#93c5fd', label: 'Shaft top colour' },
    colorB: { type: 'color', default: '#fff7cc', label: 'Source colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Shimmer speed' },
    size: { type: 'float', default: 1.0, min: 0.5, max: 1.8, step: 0.05, label: 'Beam width' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Intensity' },
  },
  presets: {
    'Cathedral Light': { colorA: '#93c5fd', colorB: '#fff7cc', size: 1.0 },
    'Neon Beacon': { colorA: '#7c3aed', colorB: '#f472b6', size: 1.1 },
    'UFO Tractor': { colorA: '#065f46', colorB: '#86efac', size: 1.25 },
    'Spotlight': { colorA: '#60a5fa', colorB: '#ffffff', size: 0.85 },
  },
  demo: { camera: [0, 1.9, 7.4], lookAt: [0, 2.0, 0], fov: 42, bg: '#05060d' },
};

const TUBE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec3 p = position;
  float wob = 1.0 + 0.045 * sin(uv.y * 9.0 - uTime * uSpeed * 1.5 + uv.x * 6.2831853);
  p.xz *= wob * uSize;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const TUBE_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${VFX_GLSL}
void main() {
  float h = vUv.y;
  float fall = pow(1.0 - h, 1.7) * vfxSmooth(0.0, 0.02, h);
  float n = vfxFbm(vec3(vUv.x * 6.0, h * 2.6 - uTime * uSpeed * 0.5, uTime * uSpeed * 0.12));
  float rays = 0.28 + 0.72 * vfxSmooth(0.26, 0.86, n);
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float body = 0.20 + 0.80 * pow(1.0 - facing, 1.5);
  float dust = 0.85 + 0.15 * sin(h * 40.0 - uTime * uSpeed * 4.0);
  vec3 c = mix(colorB, colorA, vfxSmooth(0.0, 0.9, h));
  vec3 col = c * (fall * rays * body * dust * 0.85 * uGlow);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const POOL_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const POOL_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
${VFX_GLSL}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float g = pow(max(0.0, 1.0 - r), 2.4);
  float n = 0.68 + 0.32 * vfxNoise3(vec3(vUv.x * 8.0, uTime * uSpeed * 0.4, vUv.y * 8.0));
  float rings = 0.85 + 0.15 * sin(r * 22.0 - uTime * uSpeed * 2.4);
  vec3 col = mix(colorB, vec3(1.0), g * 0.45) * (g * n * rings * 1.05 * uGlow);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  const tubeGeo = new THREE.CylinderGeometry(0.07, 1.15, 4.6, 64, 32, true);
  tubeGeo.translate(0, 2.3, 0);
  const tubeMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: TUBE_VERT,
    fragmentShader: TUBE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  const beam = new THREE.Group();
  beam.rotation.z = 0.24;
  beam.add(tube);
  group.add(beam);

  const poolGeo = new THREE.PlaneGeometry(3.6, 3.6, 1, 1);
  const poolMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.015;
  group.add(pool);

  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      tubeGeo.dispose();
      tubeMat.dispose();
      poolGeo.dispose();
      poolMat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 15 · Ground Shockwave (energy) ----------
const __m15 = (() => {
// 15 · Ground Shockwave — triple expanding ring waves with noise-broken rims and dust

const meta = {
  num: 15,
  id: 'shockwave',
  name: 'Ground Shockwave',
  category: 'energy',
  kind: 'mesh',
  tags: ['shockwave', 'impact', 'ground', 'ring', 'ripple'],
  description: 'A single ground quad whose fragment shader loops three phase-offset shock rings: each ring expands, thins and dims while its rim is broken up by angular noise; a radial noise haze and fracture-like cracks fill the blast area.',
  params: {
    colorA: { type: 'color', default: '#93c5fd', label: 'Wave colour' },
    colorB: { type: 'color', default: '#ffffff', label: 'Hot rim colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Pulse speed' },
    reach: { type: 'float', default: 1.0, min: 0.4, max: 1.6, step: 0.05, label: 'Reach' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Intensity' },
  },
  presets: {
    'Blue Shockwave': { colorA: '#93c5fd', colorB: '#ffffff', reach: 1.0 },
    'Sonic Boom': { colorA: '#f472b6', colorB: '#f8fafc', reach: 1.25 },
    'Water Ripple': { colorA: '#38bdf8', colorB: '#e0f2fe', reach: 0.9 },
    'Quantum Pulse': { colorA: '#a855f7', colorB: '#22d3ee', reach: 1.1 },
  },
  demo: { camera: [0, 2.2, 5.6], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060d' },
};

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uReach;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
${VFX_GLSL}
void main() {
  vec2 q = (vUv - 0.5) * 2.0;
  float r = length(q) * 5.5;
  float ang = atan(q.y, q.x);
  float accum = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float cyc = fract(uTime * uSpeed * 0.30 + fk * 0.3333);
    float R = cyc * 4.9 * uReach;
    float w = mix(0.26, 0.06, cyc) * (0.7 + 0.6 * vfxNoise3(vec3(ang * 4.0, cyc * 3.0, fk)));
    float rd = (r - R) / w;
    float ring = exp(-rd * rd);
    accum += ring * pow(1.0 - cyc, 1.7);
  }
  float dust = vfxNoise3(vec3(q * 6.0, uTime * uSpeed * 0.4)) * exp(-r * 0.6) * 0.35;
  float crack = vfxSmooth(0.58, 0.9, vfxNoise3(vec3(ang * 8.0, r * 1.6, uTime * 0.2))) * exp(-r * 0.9) * 0.30;
  float fade = vfxSmooth(5.6, 3.9, r);
  float lum = (accum * 1.6 + dust + crack) * fade * uGlow;
  vec3 col = mix(colorA, colorB, clamp(accum * 1.2, 0.0, 1.0)) * lum;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const geo = new THREE.PlaneGeometry(11, 11, 1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 16 · Lightning Arc (energy) ----------
const __m16 = (() => {
// 16 · Lightning Arc — three displaced tubes arcing across the frame with flicker

const meta = {
  num: 16,
  id: 'lightning-arc',
  name: 'Lightning Arc',
  category: 'energy',
  kind: 'mesh',
  tags: ['lightning', 'arc', 'electric', 'tube', 'displacement'],
  description: 'Three tube meshes between fixed endpoints are bent every frame in the vertex shader by two octaves of 3D noise (zeroed at both ends so they stay anchored) and flicker-step their brightness; a fresnel fragment turns each tube into a white-hot core with a coloured sheath.',
  params: {
    colorA: { type: 'color', default: '#7dd3fc', label: 'Sheath colour' },
    colorB: { type: 'color', default: '#ffffff', label: 'Core colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Arc speed' },
    amp: { type: 'float', default: 1.0, min: 0.2, max: 2.0, step: 0.05, label: 'Displacement' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Intensity' },
  },
  presets: {
    'Storm Blue': { colorA: '#7dd3fc', colorB: '#ffffff', amp: 1.0 },
    'Crimson Bolt': { colorA: '#f87171', colorB: '#fff1f2', amp: 1.1 },
    'Gold Strike': { colorA: '#fbbf24', colorB: '#fffbeb', amp: 1.25 },
    'Toxic Arc': { colorA: '#a3e635', colorB: '#f0fdf4', amp: 0.9 },
  },
  demo: { camera: [0, 0.1, 6.8], lookAt: [0, 0.1, 0], fov: 42, bg: '#05060d' },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform float uSeed;
varying vec3 vN;
varying vec3 vV;
varying float vAlong;
${VFX_GLSL}
void main() {
  float along = uv.x;
  float tt = uTime * uSpeed;
  float env = sin(VFX_PI * along);
  vec3 d = vec3(
    vfxNoise3(vec3(along * 15.0, tt * 4.0 + uSeed * 13.0, 0.0)),
    vfxNoise3(vec3(along * 15.0 + 5.0, tt * 4.0 + uSeed * 7.0, 2.0)),
    vfxNoise3(vec3(along * 15.0 + 9.0, tt * 4.0 + uSeed * 3.0, 4.0))
  ) - 0.5;
  vec3 d2 = vec3(
    vfxNoise3(vec3(along * 36.0 + 2.0, tt * 7.0 + uSeed * 5.0, 1.0)),
    vfxNoise3(vec3(along * 36.0 + 7.0, tt * 7.0 + uSeed * 9.0, 3.0)),
    vfxNoise3(vec3(along * 36.0 + 11.0, tt * 7.0 + uSeed * 2.0, 5.0))
  ) - 0.5;
  vec3 p = position + (d * 1.75 + d2 * 0.55) * env * uAmp;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vAlong = along;
}
`;

const FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uSeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vN;
varying vec3 vV;
varying float vAlong;
${VFX_GLSL}
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float core = pow(ndv, 1.6);
  float flick = 0.55 + 0.45 * vfxHash11(floor(uTime * 12.0 * uSpeed) + uSeed * 3.0);
  float a = (0.35 + 0.65 * core) * flick;
  vec3 col = mix(colorA, colorB, core) * (0.55 + 1.75 * core) * flick * uGlow * a;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const arcs = [
    [[-2.3, 1.4, 0.2], [2.2, -0.9, -0.3]],
    [[-1.8, -1.1, 0.4], [2.4, 1.2, 0.1]],
    [[-2.2, 0.2, -0.5], [1.9, 0.5, 0.6]],
  ];
  const disposables = [];
  for (let i = 0; i < arcs.length; i++) {
    const a = new THREE.Vector3(arcs[i][0][0], arcs[i][0][1], arcs[i][0][2]);
    const b = new THREE.Vector3(arcs[i][1][0], arcs[i][1][1], arcs[i][1][2]);
    const geo = new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 96, 0.036, 8, false);
    const arcUniforms = Object.assign({}, uniforms, { uSeed: { value: i + 0.37 } });
    const mat = new THREE.ShaderMaterial({
      uniforms: arcUniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    disposables.push(geo, mat);
  }
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 17 · Energy Core (energy) ----------
const __m17 = (() => {
// 17 · Energy Core — boiling plasma sphere, additive fresnel halo and an orbiting spark corona

const meta = {
  num: 17,
  id: 'energy-core',
  name: 'Energy Core',
  category: 'energy',
  kind: 'hybrid',
  tags: ['energy', 'core', 'plasma', 'sphere', 'corona', 'particles'],
  description: 'A reactor/plasma core: the sphere surface is displaced by 3D noise and shaded with layered fbm plasma plus a fresnel corona, wrapped in an additive rim halo and orbited by a GPU spark corona that flickers and sparks in and out.',
  params: {
    colorA: { type: 'color', default: '#f97316', label: 'Deep colour' },
    colorB: { type: 'color', default: '#fde68a', label: 'Hot colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Boil speed' },
    size: { type: 'float', default: 1.0, min: 0.6, max: 1.6, step: 0.05, label: 'Core size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Sparks' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Reactor Core': { colorA: '#f97316', colorB: '#fef08a' },
    'Plasma Ball': { colorA: '#a855f7', colorB: '#22d3ee' },
    'Arc Core': { colorA: '#38bdf8', colorB: '#e0f2fe' },
    'Star Heart': { colorA: '#fb7185', colorB: '#fde68a' },
  },
  demo: { camera: [0, 0.1, 5.6], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060d', count: 1000 },
};

const CORE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vV;
${VFX_GLSL}
void main() {
  vec3 p = position * uSize;
  float n = vfxNoise3(normalize(position) * 2.2 + vec3(0.0, uTime * uSpeed * 0.9, uTime * uSpeed * 0.4));
  p += normal * (n - 0.5) * 0.16 * uSize;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vPos = position;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const CORE_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vV;
${VFX_GLSL}
void main() {
  vec3 nrm = normalize(vPos);
  float t = uTime * uSpeed;
  float n1 = vfxFbm(nrm * 2.6 + vec3(0.0, -t * 0.8, t * 0.3));
  float n2 = vfxNoise3(nrm * 5.5 + vec3(t * 0.6, 0.0, -t * 0.5));
  float ndv = max(dot(normalize(vN), normalize(vV)), 0.0);
  float fres = pow(1.0 - ndv, 2.2);
  vec3 col = mix(colorA * 0.22, colorB, vfxSmooth(0.30, 0.75, n1 + n2 * 0.25));
  col += colorB * fres * 1.5;
  col += vec3(1.0) * pow(max(0.0, n2 - 0.55) * 2.2, 3.0) * 0.9;
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const HALO_VERT = `
uniform float uSize;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 p = position * (0.92 + 0.42 * (uSize - 1.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const HALO_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vN;
varying vec3 vV;
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float rim = pow(1.0 - ndv, 3.0);
  float pulse = 0.75 + 0.25 * sin(uTime * uSpeed * 3.0);
  vec3 col = mix(colorA, colorB, 0.7) * (rim * 1.7 * pulse * uGlow);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const SPARK_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float th = position.x * VFX_TAU + uTime * uSpeed * (0.55 + position.y * 0.9);
  float ph = acos(2.0 * position.z - 1.0);
  float dirs = sin(ph);
  vec3 p = vec3(cos(th) * dirs, cos(ph), sin(th) * dirs) * (0.72 + 0.55 * position.y + 0.05 * sin(uTime * uSpeed * 4.0 + aRand * 30.0));
  p += 0.08 * vec3(sin(uTime * 3.0 + aRand * 20.0), cos(uTime * 2.4 + aRand * 15.0), sin(uTime * 1.8 + aRand * 11.0));
  vAlpha = 0.35 + 0.65 * vfxSmooth(0.2, 0.8, 0.5 + 0.5 * sin(uTime * 5.0 + aRand * 40.0));
  vColor = mix(colorA, colorB, aRand);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.04 + 0.05 * aRand) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  const coreGeo = new THREE.SphereGeometry(0.62, 64, 48);
  const coreMat = new THREE.ShaderMaterial({ uniforms, vertexShader: CORE_VERT, fragmentShader: CORE_FRAG });
  group.add(new THREE.Mesh(coreGeo, coreMat));

  const haloGeo = new THREE.SphereGeometry(0.62, 48, 32);
  const haloMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  group.add(new THREE.Mesh(haloGeo, haloMat));

  const count = meta.demo.count;
  const pGeo = makePointsGeometry(count, 1717);
  const pMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SPARK_VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  group.add(points);

  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      coreGeo.dispose();
      coreMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      pGeo.dispose();
      pMat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 18 · Portal Gate (energy) ----------
const __m18 = (() => {
// 18 · Portal Gate — energy torus, swirling vortex disc and particles spiralling inward

const meta = {
  num: 18,
  id: 'portal',
  name: 'Portal Gate',
  category: 'energy',
  kind: 'hybrid',
  tags: ['portal', 'vortex', 'torus', 'energy', 'particles'],
  description: 'A three-part portal: an energy-banded torus rim with fresnel glow, an additive vortex disc built from polar-warped fbm swirl, and GPU particles spiralling toward the eye — all animated by one time uniform.',
  params: {
    colorA: { type: 'color', default: '#7c3aed', label: 'Void colour' },
    colorB: { type: 'color', default: '#22d3ee', label: 'Rim colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Swirl speed' },
    size: { type: 'float', default: 1.0, min: 0.5, max: 1.6, step: 0.05, label: 'Particle size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Cyber Portal': { colorA: '#7c3aed', colorB: '#22d3ee' },
    'Hell Gate': { colorA: '#b91c1c', colorB: '#f59e0b' },
    'Deep Space': { colorA: '#1e3a8a', colorB: '#a5b4fc' },
    'Faerie Ring': { colorA: '#db2777', colorB: '#a7f3d0' },
  },
  demo: { camera: [0, 0.05, 5.4], lookAt: [0, 0.0, 0], fov: 42, bg: '#05060d', count: 900 },
};

const TORUS_VERT = `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const TORUS_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${VFX_GLSL}
void main() {
  float t = uTime * uSpeed;
  float n = vfxNoise3(vec3(vUv.x * 12.0 - t * 0.8, vUv.y * 4.0, t * 0.2));
  float n2 = vfxNoise3(vec3(vUv.x * 24.0 + t * 1.3, vUv.y * 8.0, 3.0));
  float bands = vfxSmooth(0.35, 0.8, n * 0.7 + n2 * 0.45);
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float core = pow(ndv, 1.5);
  vec3 col = mix(colorA * 0.35, colorB, bands) * (0.5 + 0.9 * core) + colorB * pow(1.0 - core, 2.0) * 0.6;
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const DISC_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DISC_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
${VFX_GLSL}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float a = atan(q.y, q.x);
  float t = uTime * uSpeed;
  float sw = a + r * 3.6 - t * 1.25 + 2.0 * vfxNoise3(vec3(cos(a) * 1.5, sin(a) * 1.5, r * 2.5 - t * 0.4));
  float n = vfxFbm(vec3(cos(sw) * (0.6 + r * 1.6), sin(sw) * (0.6 + r * 1.6), r * 2.2 - t * 0.55));
  float edge = vfxSmooth(1.0, 0.80, r) * vfxSmooth(0.03, 0.22, r);
  float hole = 1.0 - vfxSmooth(0.0, 0.16, r) * 0.85;
  float lum = (0.25 + 1.35 * n * n) * edge * hole * uGlow;
  vec3 col = mix(colorA, colorB, vfxSmooth(0.25, 0.85, n)) * lum;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const POINT_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float ang0 = position.x * VFX_TAU;
  float rr = 0.14 + pow(position.y, 0.8) * 1.0;
  float cyc = fract(position.z + uTime * uSpeed * 0.25);
  float r = rr * (1.0 - cyc * 0.92) + 0.03;
  float ang = ang0 + cyc * 5.0 + uTime * uSpeed * (1.4 / (0.35 + r));
  vec3 p = vec3(cos(ang) * r, sin(ang) * r, 0.06 * sin(ang * 3.0 + aRand * 9.0));
  vAlpha = vfxSmooth(0.0, 0.10, cyc) * (0.3 + 0.7 * cyc) * (1.0 - vfxSmooth(0.9, 1.0, cyc));
  vColor = mix(colorA, colorB, cyc);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.04 + 0.05 * aRand) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  const torusGeo = new THREE.TorusGeometry(1.25, 0.14, 40, 128);
  const torusMat = new THREE.ShaderMaterial({ uniforms, vertexShader: TORUS_VERT, fragmentShader: TORUS_FRAG });
  group.add(new THREE.Mesh(torusGeo, torusMat));

  const discGeo = new THREE.CircleGeometry(1.18, 96);
  const discMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DISC_VERT,
    fragmentShader: DISC_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.z = -0.02;
  group.add(disc);

  const count = meta.demo.count;
  const pGeo = makePointsGeometry(count, 1818);
  const pMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: POINT_VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  group.add(points);

  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      torusGeo.dispose();
      torusMat.dispose();
      discGeo.dispose();
      discMat.dispose();
      pGeo.dispose();
      pMat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 19 · Warp Speed Tunnel (energy) ----------
const __m19 = (() => {
// 19 · Warp Speed Tunnel — point stars rushing toward the camera inside a twisting cylinder

const meta = {
  num: 19,
  id: 'warp-tunnel',
  name: 'Warp Speed Tunnel',
  category: 'energy',
  kind: 'points',
  tags: ['warp', 'tunnel', 'hyperspace', 'stars', 'points'],
  description: 'A first-person hyperspace tunnel: stars are recycled along z with a power-curve approach so they accelerate as they near the camera, grow and whiten with proximity, and twist around the tunnel axis by depth. Put your camera inside and fly.',
  params: {
    colorA: { type: 'color', default: '#3b82f6', label: 'Far colour' },
    colorB: { type: 'color', default: '#a5f3fc', label: 'Near colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Warp speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Star size' },
    twist: { type: 'float', default: 1.0, min: 0.0, max: 2.5, step: 0.05, label: 'Tunnel twist' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Hyperspace': { colorA: '#3b82f6', colorB: '#a5f3fc', twist: 1.0 },
    'Star Streak': { colorA: '#94a3b8', colorB: '#ffffff', twist: 0.2 },
    'Warp Drive': { colorA: '#7c3aed', colorB: '#f472b6', twist: 1.6 },
    'Emerald Jump': { colorA: '#059669', colorB: '#a7f3d0', twist: 0.8 },
  },
  demo: { camera: [0, 0.0, 0.2], lookAt: [0, 0.0, -4], fov: 55, bg: '#05060d', count: 2200 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uTwist;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float rad = 0.12 + pow(position.y, 0.7) * 1.9;
  float zc = fract(position.z + uTime * uSpeed * (0.22 + 0.18 * aRand));
  float z = mix(-18.0, -0.8, pow(zc, 1.6));
  float ang = position.x * VFX_TAU + z * 0.11 * uTwist;
  vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, z);
  float nearness = pow(zc, 3.0);
  vAlpha = vfxSmooth(0.0, 0.12, zc) * (0.35 + 0.65 * nearness) * (1.0 - vfxSmooth(0.86, 1.0, zc));
  vColor = mix(colorA, colorB, nearness);
  vColor = mix(vColor, vec3(1.0), pow(nearness, 3.0) * 0.85);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = uSize * (0.028 + 0.030 * aRand) * (1.0 + nearness * 2.5) * uProj / max(0.05, -mv.z);
  gl_PointSize = min(px, 72.0);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 1919);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 20 · Plasma Tendrils (energy) ----------
const __m20 = (() => {
// 20 · Plasma Tendrils — five twisted plasma tubes rising around a pulsing core

const meta = {
  num: 20,
  id: 'plasma-tendrils',
  name: 'Plasma Tendrils',
  category: 'energy',
  kind: 'mesh',
  tags: ['plasma', 'tendrils', 'tube', 'energy', 'displacement'],
  description: 'Five tube meshes are wrapped into rising helices inside the vertex shader: each sample of the tube is swung around the Y axis with an envelope that pinches at both ends and breathes in radius over time; a fresnel core shader gives them a hot centre and a pulsing base orb glows underneath.',
  params: {
    colorA: { type: 'color', default: '#c084fc', label: 'Sheath colour' },
    colorB: { type: 'color', default: '#22d3ee', label: 'Core colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Tendril speed' },
    twist: { type: 'float', default: 1.0, min: 0.3, max: 2.2, step: 0.05, label: 'Helix twist' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Plasma Violet': { colorA: '#c084fc', colorB: '#22d3ee' },
    'Solar Tendrils': { colorA: '#f97316', colorB: '#fde047' },
    'Bio Green': { colorA: '#22c55e', colorB: '#bbf7d0' },
    'Cryo Blue': { colorA: '#38bdf8', colorB: '#e0f2fe' },
  },
  demo: { camera: [0, 0.4, 5.8], lookAt: [0, 0.15, 0], fov: 42, bg: '#05060d' },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uTwist;
uniform float uSeed;
varying vec3 vN;
varying vec3 vV;
varying float vHeight;
${VFX_GLSL}
void main() {
  float s = uv.x;
  float env = pow(sin(VFX_PI * clamp(s, 0.0, 1.0)), 0.75);
  float ang = s * 7.5 * uTwist + uTime * uSpeed * (0.9 + uSeed * 0.25) + uSeed * VFX_TAU;
  float radius = env * (0.52 + 0.22 * sin(s * 9.0 - uTime * uSpeed * 2.0 + uSeed * 4.0));
  vec3 center = vec3(cos(ang) * radius, s * 2.6 - 1.15, sin(ang) * radius);
  vec3 radial = position - vec3(0.0, 2.6 * s, 0.0);
  vec3 p = center + radial;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vHeight = s;
}
`;

const FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uSeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vN;
varying vec3 vV;
varying float vHeight;
${VFX_GLSL}
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float core = pow(ndv, 1.8);
  float flick = 0.72 + 0.28 * sin(uTime * uSpeed * 6.0 + vHeight * 14.0 + uSeed * 9.0);
  float a = (0.28 + 0.72 * core) * flick;
  vec3 col = mix(colorA, colorB, core) * (0.5 + 1.7 * core) * flick * uGlow * a;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const ORB_VERT = `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const ORB_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vN;
varying vec3 vV;
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float rim = pow(1.0 - ndv, 2.0);
  float pulse = 0.72 + 0.28 * sin(uTime * uSpeed * 3.4);
  vec3 col = mix(colorA, colorB, 0.65) * ((0.35 + rim * 1.9) * pulse * uGlow);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const disposables = [];

  for (let i = 0; i < 5; i++) {
    const geo = new THREE.TubeGeometry(
      new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.6, 0)),
      90,
      0.04,
      8,
      false
    );
    const tu = Object.assign({}, uniforms, { uSeed: { value: i / 5 + 0.13 } });
    const mat = new THREE.ShaderMaterial({
      uniforms: tu,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    disposables.push(geo, mat);
  }

  const orbGeo = new THREE.SphereGeometry(0.42, 40, 28);
  const orbMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ORB_VERT,
    fragmentShader: ORB_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const orb = new THREE.Mesh(orbGeo, orbMat);
  orb.position.y = -1.15;
  group.add(orb);
  disposables.push(orbGeo, orbMat);

  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 21 · Rain Storm (atmosphere) ----------
const __m21 = (() => {
// 21 · Rain Storm — GPU point rain with elongated streak sprites and wind slant

const meta = {
  num: 21,
  id: 'rain-storm',
  name: 'Rain Storm',
  category: 'atmosphere',
  kind: 'points',
  tags: ['atmosphere', 'rain', 'storm', 'streaks', 'weather', 'points'],
  description: 'Thousands of falling drops recycled through a weather volume; each drop is a tall point sprite narrowed in the fragment shader into a rain streak, slanted by a wind parameter, with depth-sized streaks and edge fades so the loop never pops.',
  params: {
    colorA: { type: 'color', default: '#7dd3fc', label: 'Rain colour' },
    colorB: { type: 'color', default: '#e0f2fe', label: 'Streak highlight' },
    speed: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Fall speed' },
    wind: { type: 'float', default: 1.0, min: -1.5, max: 1.5, step: 0.05, label: 'Wind slant' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Streak size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Midnight Rain': { colorA: '#7dd3fc', colorB: '#e0f2fe', wind: 1.0, speed: 1.0 },
    'Acid Rain': { colorA: '#a3e635', colorB: '#ecfccb', wind: 0.8, speed: 1.15 },
    'Monsoon': { colorA: '#60a5fa', colorB: '#dbeafe', wind: 1.4, speed: 1.4 },
    'Light Drizzle': { colorA: '#94a3b8', colorB: '#f8fafc', wind: 0.6, speed: 0.7 },
  },
  demo: { camera: [0, 0.3, 6.8], lookAt: [0, 0.4, 0], fov: 45, bg: '#05080f', count: 3600 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uWind;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float yc = fract(position.z + uTime * uSpeed * (0.85 + 0.5 * aRand));
  float y = yc * 6.8 - 2.8;
  float x = (position.x - 0.5) * 8.5 + y * 0.22 * uWind;
  float z = (position.y - 0.5) * 6.0;
  vec3 p = vec3(x, y, z);
  vAlpha = vfxSmooth(0.0, 0.08, yc) * (1.0 - vfxSmooth(0.92, 1.0, yc)) * (0.45 + 0.55 * aRand);
  vColor = mix(colorA, colorB, aRand * 0.6);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.15 + 0.11 * aRand) * uProj / max(0.1, -mv.z);
}
`;

const FRAG = `
uniform float uGlow;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float w = vfxSmooth(0.11, 0.0, abs(q.x));
  float l = vfxSmooth(0.5, 0.06, abs(q.y));
  float a = w * l;
  vec3 col = mix(vColor, vec3(1.0), 0.25) * (0.65 + 0.85 * a) * uGlow;
  gl_FragColor = vec4(col, clamp(vAlpha * a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 2121);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 22 · Snowfall (atmosphere) ----------
const __m22 = (() => {
// 22 · Snowfall — drifting, swaying soft snowflakes with wind push

const meta = {
  num: 22,
  id: 'snowfall',
  name: 'Snowfall',
  category: 'atmosphere',
  kind: 'points',
  tags: ['atmosphere', 'snow', 'winter', 'weather', 'points'],
  description: 'A soft snowfall field: flakes sink slowly on individual cycles, sway on two sine frequencies with a phase per flake and lean with the wind as they fall; large soft point sprites give them a fluffy glow.',
  params: {
    colorA: { type: 'color', default: '#e0f2fe', label: 'Flake colour' },
    colorB: { type: 'color', default: '#ffffff', label: 'Highlight' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Fall speed' },
    wind: { type: 'float', default: 1.0, min: -1.5, max: 1.5, step: 0.05, label: 'Wind' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Flake size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Soft Snowfall': { colorA: '#e0f2fe', colorB: '#ffffff', speed: 1.0, wind: 1.0 },
    'Blizzard': { colorA: '#cbd5e1', colorB: '#ffffff', speed: 2.0, wind: 1.4 },
    'Blue Hour': { colorA: '#93c5fd', colorB: '#dbeafe', speed: 0.9, wind: 0.8 },
    'Golden Snow': { colorA: '#fde68a', colorB: '#fffbeb', speed: 0.8, wind: 0.6 },
  },
  demo: { camera: [0, 0.2, 6.6], lookAt: [0, 0.2, 0], fov: 45, bg: '#05080f', count: 2600 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uWind;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float tw = uTime * uSpeed;
  float yc = fract(position.z + tw * (0.08 + 0.10 * aRand));
  float y = yc * 5.8 - 2.9;
  float x = (position.x - 0.5) * 8.2 + sin(tw * 0.9 + aRand * 30.0) * 0.35 + sin(tw * 2.1 + position.z * 30.0) * 0.08 + uWind * 0.45 * yc;
  float z = (position.y - 0.5) * 5.2 + cos(tw * 0.7 + aRand * 21.0) * 0.25;
  vec3 p = vec3(x, y, z);
  vAlpha = vfxSmooth(0.0, 0.10, yc) * (1.0 - vfxSmooth(0.92, 1.0, yc)) * (0.50 + 0.50 * sin(uTime * 2.2 + aRand * 44.0));
  vColor = mix(colorA, colorB, aRand * 0.7);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.085 + 0.075 * aRand) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 2222);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 23 · Rising Embers (atmosphere) ----------
const __m23 = (() => {
// 23 · Rising Embers — flickering sparks lifting from a fire bed on swaying paths

const meta = {
  num: 23,
  id: 'embers',
  name: 'Rising Embers',
  category: 'atmosphere',
  kind: 'points',
  tags: ['atmosphere', 'embers', 'fire', 'sparks', 'points'],
  description: 'A campfire ember field: sparks rise from a hot bed, sway wider the higher they climb, bob gently and flicker off and on with per-spark frequencies; each spark cools from yellow-white to deep red as it rises.',
  params: {
    colorA: { type: 'color', default: '#ef4444', label: 'Cool ember' },
    colorB: { type: 'color', default: '#fde047', label: 'Hot ember' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Rise speed' },
    wind: { type: 'float', default: 1.0, min: -1.5, max: 1.5, step: 0.05, label: 'Wind sway' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Spark size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Campfire': { colorA: '#ef4444', colorB: '#fde047', speed: 1.0 },
    'Volcanic': { colorA: '#b91c1c', colorB: '#fb923c', speed: 1.25, wind: 1.2 },
    'Magenta Sparks': { colorA: '#be185d', colorB: '#f9a8d4', speed: 0.9 },
    'Ghost Wisps': { colorA: '#0ea5e9', colorB: '#bae6fd', speed: 0.75, wind: 1.4 },
  },
  demo: { camera: [0, 0.2, 6.6], lookAt: [0, 0.2, 0], fov: 45, bg: '#05080f', count: 1800 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uWind;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float tw = uTime * uSpeed;
  float yc = fract(position.z + tw * (0.12 + 0.14 * aRand));
  float rise = yc * 5.4;
  float y = rise - 2.5 + 0.05 * sin(uTime * 3.0 + aRand * 50.0);
  float x = (position.x - 0.5) * 5.2 + sin(rise * 1.6 + tw * 1.1 + aRand * 40.0) * 0.28 * (0.3 + rise * 0.18) + uWind * rise * 0.22;
  float z = (position.y - 0.5) * 4.2 + cos(rise * 1.3 + tw * 0.9 + aRand * 33.0) * 0.22 * (0.3 + rise * 0.18);
  vec3 p = vec3(x, y, z);
  float flick = vfxSmooth(0.15, 0.6, 0.5 + 0.5 * sin(uTime * (3.0 + aRand * 5.0) + aRand * 60.0));
  vAlpha = vfxSmooth(0.0, 0.10, yc) * (1.0 - vfxSmooth(0.80, 1.0, yc)) * (0.32 + 0.68 * flick);
  vColor = mix(colorB, colorA, vfxSmooth(0.1, 0.85, yc));
  vColor = mix(vColor, vec3(1.0), (1.0 - vfxSmooth(0.0, 0.25, yc)) * 0.7);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.05 + 0.07 * aRand) * (0.85 + 0.55 * yc) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 2323);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 24 · Dust Motes (atmosphere) ----------
const __m24 = (() => {
// 24 · Dust Motes — slow floating dust that glows when it crosses a diagonal light shaft

const meta = {
  num: 24,
  id: 'dust-motes',
  name: 'Dust Motes',
  category: 'atmosphere',
  kind: 'points',
  tags: ['atmosphere', 'dust', 'motes', 'sunbeam', 'interior', 'points'],
  description: 'Slow, weightless dust drifting in a volume; brightness is gated by a diagonal light-shaft falloff so only the motes crossing the beam light up, each with its own twinkle phase — an instant sunlit-room or cleanroom atmosphere.',
  params: {
    colorA: { type: 'color', default: '#fde68a', label: 'Beam colour' },
    colorB: { type: 'color', default: '#ffffff', label: 'Mote colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Drift speed' },
    drift: { type: 'float', default: 1.0, min: 0.2, max: 2.2, step: 0.05, label: 'Drift reach' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Mote size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Sunbeam Dust': { colorA: '#fde68a', colorB: '#ffffff', drift: 1.0 },
    'Cyan Cleanroom': { colorA: '#67e8f9', colorB: '#ecfeff', drift: 0.8 },
    'Attic Gold': { colorA: '#fbbf24', colorB: '#fff7ed', drift: 1.2 },
    'Violet Haze': { colorA: '#c4b5fd', colorB: '#f5f3ff', drift: 1.0 },
  },
  demo: { camera: [0, 0.2, 6.4], lookAt: [0, 0.0, 0], fov: 45, bg: '#05080f', count: 1500 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uDrift;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float t = uTime * uSpeed * 0.25;
  vec3 base = (position - 0.5) * vec3(7.2, 4.6, 4.8);
  vec3 p = base + uDrift * 0.38 * vec3(
    sin(t * 1.1 + aRand * 30.0),
    sin(t * 0.8 + aRand * 21.0),
    cos(t * 0.9 + aRand * 17.0)
  );
  float shaft = exp(-abs(p.x * 0.42 - p.y * 0.75 + 0.25) * 1.25);
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.2 + aRand * 2.5) + aRand * 40.0);
  vAlpha = (0.28 + 0.72 * shaft) * twinkle;
  vColor = mix(colorA, colorB, shaft);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.045 + 0.065 * aRand) * (0.85 + 0.55 * shaft) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 2424);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 25 · Fireflies (atmosphere) ----------
const __m25 = (() => {
// 25 · Fireflies — meandering glowing dots that blink on and off

const meta = {
  num: 25,
  id: 'fireflies',
  name: 'Fireflies',
  category: 'atmosphere',
  kind: 'points',
  tags: ['atmosphere', 'fireflies', 'blink', 'night', 'points'],
  description: 'Each firefly wanders on its own three-axis sine orbit and blinks with a sharp power-curve pulse at an individual frequency; the sprite’s white-hot core makes the lit moment read as a real lamp rather than a flat dot.',
  params: {
    colorA: { type: 'color', default: '#a3e635', label: 'Body colour' },
    colorB: { type: 'color', default: '#fef08a', label: 'Blink colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Speed' },
    wander: { type: 'float', default: 1.0, min: 0.2, max: 2.2, step: 0.05, label: 'Wander reach' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Firefly size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Summer Meadow': { colorA: '#a3e635', colorB: '#fef08a', speed: 1.0 },
    'Fairy Blue': { colorA: '#38bdf8', colorB: '#e0f2fe', speed: 1.2 },
    'Warm Amber': { colorA: '#f59e0b', colorB: '#fef3c7', speed: 0.85 },
    'Lantern Pink': { colorA: '#f472b6', colorB: '#fce7f3', speed: 1.1 },
  },
  demo: { camera: [0, 0.2, 6.4], lookAt: [0, 0.0, 0], fov: 45, bg: '#05080f', count: 700 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uWander;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float t = uTime * uSpeed;
  vec3 p = (position - 0.5) * vec3(6.2, 3.3, 4.0);
  p.x += uWander * (sin(t * 0.55 + aRand * 31.0) * 0.70 + sin(t * 1.30 + position.y * 20.0) * 0.15);
  p.y += uWander * sin(t * 0.72 + position.z * 25.0) * 0.45;
  p.z += uWander * cos(t * 0.47 + position.x * 21.0) * 0.70;
  float blink = pow(0.5 + 0.5 * sin(uTime * (1.0 + aRand * 1.6) * uSpeed + aRand * 55.0), 5.0);
  vAlpha = 0.10 + 0.90 * blink;
  vColor = mix(colorA, colorB, blink * 0.8);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.09 + 0.10 * aRand) * (0.75 + 0.65 * blink) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const geometry = makePointsGeometry(count, 2525);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 26 · Holographic Globe (spatial-ui) ----------
const __m26 = (() => {
// 26 · Holographic Globe — lat/long hologram sphere, landmass dots, city lights and connection arcs

const meta = {
  num: 26,
  id: 'holo-globe',
  name: 'Holographic Globe',
  category: 'spatial-ui',
  kind: 'hybrid',
  tags: ['holo', 'globe', 'data viz', 'arcs', 'spatial UI', 'particles'],
  description: 'A sci-fi holographic globe: additive sphere shader draws lat/long grid lines, fbm landmass dots, a travelling scan band and a fresnel rim; 240 city lights blink on the surface and seven bezier arcs carry pulses between cities. The whole globe turns slowly.',
  params: {
    colorA: { type: 'color', default: '#22d3ee', label: 'Grid colour' },
    colorB: { type: 'color', default: '#a855f7', label: 'Land & arcs' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Spin speed' },
    size: { type: 'float', default: 1.0, min: 0.5, max: 1.8, step: 0.05, label: 'City light size' },
    grid: { type: 'float', default: 1.0, min: 0.5, max: 1.6, step: 0.05, label: 'Grid density' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'City lights' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Earth Ops': { colorA: '#22d3ee', colorB: '#a855f7' },
    'Cyber Globe': { colorA: '#38bdf8', colorB: '#f472b6' },
    'Aurora Lab': { colorA: '#34d399', colorB: '#a3e635' },
    'Amber Command': { colorA: '#f59e0b', colorB: '#fde68a' },
  },
  demo: { camera: [0, 0.25, 5.0], lookAt: [0, 0.0, 0], fov: 42, bg: '#04070e', count: 240 },
};

const GLOBE_VERT = `
varying vec3 vNrm;
varying vec3 vN;
varying vec3 vV;
void main() {
  vNrm = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const GLOBE_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGrid;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vNrm;
varying vec3 vN;
varying vec3 vV;
${VFX_GLSL}
void main() {
  vec3 nrm = normalize(vNrm);
  float t = uTime * uSpeed;
  float lat = asin(clamp(nrm.y, -1.0, 1.0));
  float lon = atan(nrm.z, nrm.x);
  float g = uGrid;
  float latLines = vfxSmooth(0.035, 0.0, abs(fract(lat * g / VFX_PI + 0.5) - 0.5));
  float lonLines = vfxSmooth(0.035, 0.0, abs(fract(lon * g / (2.0 * VFX_PI) + 0.5) - 0.5)) * vfxSmooth(1.45, 1.15, abs(lat));
  float grid = max(latLines, lonLines);
  float land = vfxSmooth(0.52, 0.62, vfxFbm(nrm * 2.6 + 3.0));
  float landDots = land * (0.35 + 0.65 * vfxSmooth(0.4, 0.9, vfxNoise3(nrm * 26.0)));
  float scanY = fract(t * 0.11) * 2.2 - 1.1;
  float scan = vfxSmooth(0.10, 0.0, abs(nrm.y - scanY)) * 0.9;
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
  vec3 col = colorA * (grid * 0.55 + fres * 1.25 + scan * 0.75) + colorB * (landDots * 0.65 + grid * landDots * 0.3);
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const CITY_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float pulse = 0.5 + 0.5 * sin(uTime * uSpeed * (1.4 + aRand * 2.2) + aRand * 60.0);
  vec3 p = normalize(position) * 1.15;
  vAlpha = 0.35 + 0.65 * pulse;
  vColor = mix(colorA, colorB, aRand);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.035 + 0.04 * aRand) * (0.7 + 0.5 * pulse) * uProj / max(0.1, -mv.z);
}
`;

const ARC_VERT = `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
}
`;

const ARC_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform float uSeed;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${VFX_GLSL}
void main() {
  float pulse = pow(0.5 + 0.5 * sin(vUv.x * 10.0 - uTime * uSpeed * 4.0 + uSeed * 5.0), 8.0);
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float a = (0.20 + 0.25 * ndv + 0.95 * pulse);
  vec3 col = mix(colorA, colorB, 0.35 + 0.65 * pulse) * a * uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function spherePoint(rng, radius) {
  const z = rng() * 2 - 1;
  const a = rng() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - z * z));
  return new THREE.Vector3(Math.cos(a) * s * radius, z * radius, Math.sin(a) * s * radius);
}

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const root = new THREE.Group();
  const globe = new THREE.Group();
  root.add(globe);
  const disposables = [];

  const sphereGeo = new THREE.SphereGeometry(1.15, 64, 48);
  const sphereMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: GLOBE_VERT,
    fragmentShader: GLOBE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  globe.add(new THREE.Mesh(sphereGeo, sphereMat));
  disposables.push(sphereGeo, sphereMat);

  // city lights (positions are baked on the unit sphere)
  const count = meta.demo.count;
  const rng = vfxRng(2626);
  const cityGeo = makePointsGeometry(count, 2626);
  const pos = cityGeo.attributes.position.array;
  for (let i = 0; i < count; i++) {
    const v = spherePoint(rng, 1.0);
    pos[i * 3] = v.x;
    pos[i * 3 + 1] = v.y;
    pos[i * 3 + 2] = v.z;
  }
  const cityMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CITY_VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const city = new THREE.Points(cityGeo, cityMat);
  city.frustumCulled = false;
  globe.add(city);
  disposables.push(cityGeo, cityMat);

  // connection arcs between random surface points
  for (let i = 0; i < 7; i++) {
    const a = spherePoint(rng, 1.15);
    const b = spherePoint(rng, 1.15);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const lift = 1.15 + 0.35 + a.distanceTo(b) * 0.22;
    if (mid.lengthSq() < 1e-4) mid.set(0, 1, 0);
    mid.normalize().multiplyScalar(lift);
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const geo = new THREE.TubeGeometry(curve, 48, 0.012, 5, false);
    const au = Object.assign({}, uniforms, { uSeed: { value: i * 0.77 + 0.2 } });
    const mat = new THREE.ShaderMaterial({
      uniforms: au,
      vertexShader: ARC_VERT,
      fragmentShader: ARC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    globe.add(mesh);
    disposables.push(geo, mat);
  }

  return {
    object3D: root,
    uniforms,
    update(t) {
      globe.rotation.y = t * 0.22;
      globe.rotation.x = 0.12;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 27 · HUD Scanner Rings (spatial-ui) ----------
const __m27 = (() => {
// 27 · HUD Scanner Rings — full procedural sci-fi HUD dial in one additive fragment shader

const meta = {
  num: 27,
  id: 'hud-rings',
  name: 'HUD Scanner Rings',
  category: 'spatial-ui',
  kind: 'mesh',
  tags: ['HUD', 'spatial UI', 'scanner', 'rings', 'sci-fi', 'reticle'],
  description: 'A complete heads-up-display dial drawn by one fragment shader on a single quad: rotating segmented outer ring, 72-tick bezel, counter-rotating dashed ring, bracket arcs, a growing progress arc, centre crosshair, dot and an outward pulse ring — all coloured with a two-tone palette.',
  params: {
    colorA: { type: 'color', default: '#22d3ee', label: 'Primary' },
    colorB: { type: 'color', default: '#f472b6', label: 'Accent' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Pulse speed' },
    spin: { type: 'float', default: 1.0, min: 0.0, max: 2.5, step: 0.05, label: 'Ring spin' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Intensity' },
  },
  presets: {
    'Tactical HUD': { colorA: '#22d3ee', colorB: '#f472b6' },
    'Iron Core': { colorA: '#f97316', colorB: '#fde047' },
    'Sonar Cyan': { colorA: '#2dd4bf', colorB: '#a7f3d0' },
    'Target Crimson': { colorA: '#ef4444', colorB: '#fecaca' },
  },
  demo: { camera: [0, 0.0, 4.3], lookAt: [0, 0.0, 0], fov: 42, bg: '#04070e' },
};

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uSpin;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
${VFX_GLSL}
float vfxArc(float a, float seg, float rot, float fill) {
  float u = fract(a * seg + rot);
  return vfxSmooth(0.0, 0.03, u) * (1.0 - vfxSmooth(fill, fill + 0.03, u));
}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float a = atan(q.y, q.x) / VFX_TAU + 0.5;
  float t = uTime * uSpeed;
  float ts = t * uSpin;
  float px = 0.006;

  float ringA = vfxSmooth(px * 1.3, 0.0, abs(r - 0.90)) * vfxArc(a, 3.0, ts * 0.45, 0.72);
  float ringAin = vfxSmooth(px * 0.8, 0.0, abs(r - 0.855)) * vfxArc(a, 3.0, ts * 0.45, 0.72) * 0.6;

  float k = a * 72.0 - ts * 0.15;
  float tk = abs(fract(k) - 0.5) / 0.5;
  float tick = vfxSmooth(0.16, 0.0, tk) * vfxSmooth(0.80, 0.815, r) * (1.0 - vfxSmooth(0.855, 0.87, r));
  float kM = a * 12.0 - ts * 0.15;
  float tkM = abs(fract(kM) - 0.5) / 0.5;
  float tickM = vfxSmooth(0.20, 0.0, tkM) * vfxSmooth(0.76, 0.79, r) * (1.0 - vfxSmooth(0.855, 0.87, r));

  float ringB = vfxSmooth(px * 0.9, 0.0, abs(r - 0.68)) * vfxArc(a, 24.0, -ts * 0.30, 0.55);
  float ringC = vfxSmooth(px * 1.5, 0.0, abs(r - 0.46)) * vfxArc(a, 2.0, -ts * 0.55, 0.30);

  float prog = 0.25 + 0.65 * (0.5 + 0.5 * sin(t * 1.6));
  float ringD = vfxSmooth(px * 1.9, 0.0, abs(r - 0.575)) * step(fract(a - t * 0.20), prog) * 0.9;

  float cross1 = vfxSmooth(0.006, 0.0, abs(q.x)) * vfxSmooth(0.16, 0.0, abs(q.y));
  float cross2 = vfxSmooth(0.006, 0.0, abs(q.y)) * vfxSmooth(0.16, 0.0, abs(q.x));
  float dotc = vfxSmooth(0.032, 0.016, r);
  float cyc = fract(t * 0.35);
  float pulse = vfxSmooth(0.022, 0.0, abs(r - cyc * 0.92)) * (1.0 - cyc) * 0.85;

  float line = ringA + ringAin + tick * 0.85 + tickM + ringB * 0.85 + ringC + ringD + (cross1 + cross2) * 0.8 + dotc * 1.2 + pulse;
  float accent = clamp(ringD + dotc + pulse * 0.7 + tickM * 0.25, 0.0, 1.0);
  vec3 col = mix(colorA, colorB, accent) * line * uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const geo = new THREE.PlaneGeometry(2.8, 2.8, 1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 28 · Radar Sweep (spatial-ui) ----------
const __m28 = (() => {
// 28 · Radar Sweep — rotating radar scope with range rings, ticks, trailing sweep and blips

const meta = {
  num: 28,
  id: 'radar-sweep',
  name: 'Radar Sweep',
  category: 'spatial-ui',
  kind: 'mesh',
  tags: ['radar', 'spatial UI', 'data viz', 'sweep', 'scope'],
  description: 'A top-down radar scope in one additive fragment shader: range rings, bearing ticks, a square graticule, a sweeping beam with an exponential trailing comet tail and three blips that flare as the sweep passes over their bearing.',
  params: {
    colorA: { type: 'color', default: '#22c55e', label: 'Scope colour' },
    colorB: { type: 'color', default: '#dcfce7', label: 'Sweep highlight' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Sweep speed' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Intensity' },
  },
  presets: {
    'Green CRT': { colorA: '#22c55e', colorB: '#dcfce7' },
    'Naval Blue': { colorA: '#38bdf8', colorB: '#e0f2fe' },
    'Amber Scope': { colorA: '#f59e0b', colorB: '#fef3c7' },
    'Crimson Sonar': { colorA: '#ef4444', colorB: '#fee2e2' },
  },
  demo: { camera: [0, 2.9, 3.9], lookAt: [0, 0.0, 0], fov: 42, bg: '#04070e' },
};

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec2 vUv;
${VFX_GLSL}
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float a = atan(q.y, q.x);
  float t = uTime * uSpeed;
  float inside = vfxSmooth(1.0, 0.985, r);

  float rings = vfxSmooth(0.008, 0.0, abs(r - 0.33)) + vfxSmooth(0.008, 0.0, abs(r - 0.66)) + vfxSmooth(0.011, 0.0, abs(r - 1.0));
  float axes = (vfxSmooth(0.006, 0.0, abs(q.x)) + vfxSmooth(0.006, 0.0, abs(q.y))) * vfxSmooth(1.0, 0.95, r) * 0.55;
  float tk = abs(fract((a / VFX_TAU + 0.5) * 48.0) - 0.5) / 0.5;
  float ticks = vfxSmooth(0.5, 0.0, tk) * vfxSmooth(0.90, 0.93, r) * vfxSmooth(1.0, 0.97, r) * 0.8;

  float sw = mod(a - t * 1.5, VFX_TAU);
  float trail = pow(max(0.0, 1.0 - sw / 1.5), 2.5) * step(r, 1.0);
  float edge = exp(-sw * 22.0) * step(r, 1.0);

  vec2 b1 = vec2(0.55, 0.40);
  vec2 b2 = vec2(-0.35, 0.62);
  vec2 b3 = vec2(0.15, -0.70);
  float a1 = atan(b1.y, b1.x);
  float a2 = atan(b2.y, b2.x);
  float a3 = atan(b3.y, b3.x);
  float blips = 0.0;
  blips += vfxSmooth(0.050, 0.0, length(q - b1)) * (0.22 + 0.78 * pow(0.5 + 0.5 * cos(t * 1.5 - a1), 8.0));
  blips += vfxSmooth(0.045, 0.0, length(q - b2)) * (0.22 + 0.78 * pow(0.5 + 0.5 * cos(t * 1.5 - a2), 8.0));
  blips += vfxSmooth(0.055, 0.0, length(q - b3)) * (0.22 + 0.78 * pow(0.5 + 0.5 * cos(t * 1.5 - a3), 8.0));
  blips += vfxSmooth(0.10, 0.0, length(q - b1)) * 0.25 * pow(0.5 + 0.5 * cos(t * 1.5 - a1), 8.0);

  vec2 gg = abs(fract(q * 5.0) - 0.5);
  float grid = vfxSmooth(0.03, 0.0, min(gg.x, gg.y)) * 0.10;

  float lum = (rings * 0.75 + axes * 0.6 + ticks + trail * 0.78 + edge * 1.4 + blips * 1.3 + grid) * inside * uGlow;
  vec3 col = mix(colorA, colorB, clamp(edge + blips + trail * 0.5, 0.0, 1.0)) * lum;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const geo = new THREE.PlaneGeometry(3.4, 3.4, 1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 29 · 3D Node Graph (spatial-ui) ----------
const __m29 = (() => {
// 29 · 3D Node Graph — floating nodes, nearest-neighbour links and package pulses along edges

const meta = {
  num: 29,
  id: 'node-graph',
  name: '3D Node Graph',
  category: 'spatial-ui',
  kind: 'hybrid',
  tags: ['data viz', 'graph', 'network', 'nodes', 'edges', 'spatial UI'],
  description: 'A data-network graph: 26 seeded nodes in a sphere are linked to their two nearest neighbours with additive lines, while three packet particles per edge race along the link and fade at both ends. Nodes pulse on their own phase; the whole graph turns slowly.',
  params: {
    colorA: { type: 'color', default: '#38bdf8', label: 'Node & link colour' },
    colorB: { type: 'color', default: '#f472b6', label: 'Packet colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Packet speed' },
    size: { type: 'float', default: 1.0, min: 0.4, max: 2.5, step: 0.05, label: 'Node size' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Glow' },
  },
  presets: {
    'Neural Network': { colorA: '#38bdf8', colorB: '#f472b6' },
    'Cloud Topology': { colorA: '#60a5fa', colorB: '#34d399' },
    'Blockchain': { colorA: '#f59e0b', colorB: '#fde68a' },
    'Social Graph': { colorA: '#c084fc', colorB: '#f9a8d4' },
  },
  demo: { camera: [0, 1.0, 5.0], lookAt: [0, 0.0, 0], fov: 42, bg: '#04070e' },
};

const NODE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float pulse = 0.5 + 0.5 * sin(uTime * uSpeed * (1.2 + aRand) + aRand * 40.0);
  vAlpha = 0.55 + 0.45 * pulse;
  vColor = mix(colorA, vec3(1.0), 0.5 * pulse);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.115 + 0.06 * aRand) * (0.8 + 0.4 * pulse) * uProj / max(0.1, -mv.z);
}
`;

const PACKET_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uDensity;
uniform float uProj;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec3 aStart;
attribute vec3 aEnd;
attribute float aPhase;
attribute float aRand;
varying vec3 vColor;
varying float vAlpha;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float s = fract(uTime * uSpeed * 0.45 + aPhase);
  vec3 p = mix(aStart, aEnd, s);
  float env = sin(VFX_PI * s);
  vAlpha = env;
  vColor = mix(colorA, colorB, 0.75);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.105 + 0.04 * aRand) * (0.6 + 0.4 * env) * uProj / max(0.1, -mv.z);
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const root = new THREE.Group();
  const graph = new THREE.Group();
  graph.rotation.x = 0.22;
  root.add(graph);

  const rng = vfxRng(2929);
  const N = 26;
  const nodes = [];
  for (let i = 0; i < N; i++) {
    const z = rng() * 2 - 1;
    const a = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    const r = 0.65 + rng() * 1.1;
    nodes.push(new THREE.Vector3(Math.cos(a) * s * r, z * r * 0.85, Math.sin(a) * s * r));
  }
  const edgeSet = new Set();
  const edges = [];
  for (let i = 0; i < N; i++) {
    const dists = [];
    for (let j = 0; j < N; j++) if (j !== i) dists.push([nodes[i].distanceTo(nodes[j]), j]);
    dists.sort((p, q) => p[0] - q[0]);
    for (let k = 0; k < 2; k++) {
      const j = dists[k][1];
      const key = i < j ? i + '-' + j : j + '-' + i;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push([Math.min(i, j), Math.max(i, j)]);
      }
    }
  }

  // --- node points ---
  const nodePos = new Float32Array(N * 3);
  const nodeRand = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    nodePos[i * 3] = nodes[i].x;
    nodePos[i * 3 + 1] = nodes[i].y;
    nodePos[i * 3 + 2] = nodes[i].z;
    nodeRand[i] = rng();
  }
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
  nodeGeo.setAttribute('aRand', new THREE.BufferAttribute(nodeRand, 1));
  const nodeMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: NODE_VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const nodePts = new THREE.Points(nodeGeo, nodeMat);
  nodePts.frustumCulled = false;
  graph.add(nodePts);

  // --- edge lines ---
  const linePos = new Float32Array(edges.length * 6);
  for (let e = 0; e < edges.length; e++) {
    const a = nodes[edges[e][0]];
    const b = nodes[edges[e][1]];
    linePos.set([a.x, a.y, a.z, b.x, b.y, b.z], e * 6);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(params.colorA),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  graph.add(lines);

  // --- packets: 3 per edge ---
  const P = edges.length * 3;
  const pPos = new Float32Array(P * 3);
  const pStart = new Float32Array(P * 3);
  const pEnd = new Float32Array(P * 3);
  const pPhase = new Float32Array(P);
  const pRand = new Float32Array(P);
  let pi = 0;
  for (let e = 0; e < edges.length; e++) {
    const a = nodes[edges[e][0]];
    const b = nodes[edges[e][1]];
    for (let k = 0; k < 3; k++) {
      pPos[pi * 3] = a.x;
      pPos[pi * 3 + 1] = a.y;
      pPos[pi * 3 + 2] = a.z;
      pStart[pi * 3] = a.x;
      pStart[pi * 3 + 1] = a.y;
      pStart[pi * 3 + 2] = a.z;
      pEnd[pi * 3] = b.x;
      pEnd[pi * 3 + 1] = b.y;
      pEnd[pi * 3 + 2] = b.z;
      pPhase[pi] = k / 3 + rng() * 0.12;
      pRand[pi] = rng();
      pi++;
    }
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('aStart', new THREE.BufferAttribute(pStart, 3));
  pGeo.setAttribute('aEnd', new THREE.BufferAttribute(pEnd, 3));
  pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
  pGeo.setAttribute('aRand', new THREE.BufferAttribute(pRand, 1));
  const pMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: PACKET_VERT,
    fragmentShader: VFX_DOT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const packets = new THREE.Points(pGeo, pMat);
  packets.frustumCulled = false;
  graph.add(packets);

  return {
    object3D: root,
    uniforms,
    update(t) {
      graph.rotation.y = t * 0.18;
    },
    set(key, value) {
      if (key === 'colorA') lineMat.color.set(value);
    },
    dispose() {
      nodeGeo.dispose();
      nodeMat.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      pGeo.dispose();
      pMat.dispose();
    },
  };
}

return { meta, create };
})();

// ---------- 30 · Instanced Data Bars (spatial-ui) ----------
const __m30 = (() => {
// 30 · Instanced Data Bars — 9×9 GPU-instanced 3D bar chart with stepped data jumps and glowing caps

const meta = {
  num: 30,
  id: 'data-bars',
  name: 'Instanced Data Bars',
  category: 'spatial-ui',
  kind: 'instanced',
  tags: ['instancing', 'data viz', 'bar chart', 'equalizer', 'spatial UI'],
  description: 'An 81-bar 3D data chart (one instanced box geometry): each bar’s height blends a smooth travelling wave with a quantised “data packet” step function that jumps between hash values over time, capped with an emissive tip and two-light shading.',
  params: {
    colorA: { type: 'color', default: '#0ea5e9', label: 'Base colour' },
    colorB: { type: 'color', default: '#f472b6', label: 'Peak colour' },
    speed: { type: 'float', default: 1.0, min: 0.1, max: 2.5, step: 0.05, label: 'Data speed' },
    amp: { type: 'float', default: 1.0, min: 0.3, max: 1.8, step: 0.05, label: 'Bar height' },
    density: { type: 'float', default: 1.0, min: 0.05, max: 1.0, step: 0.05, label: 'Density' },
    glow: { type: 'float', default: 1.0, min: 0.2, max: 2.5, step: 0.05, label: 'Brightness' },
  },
  presets: {
    'Spectrum Bars': { colorA: '#0ea5e9', colorB: '#f472b6' },
    'Heat Map': { colorA: '#7c2d12', colorB: '#fbbf24' },
    'Cyber Grid': { colorA: '#312e81', colorB: '#22d3ee' },
    'Emerald EQ': { colorA: '#065f46', colorB: '#6ee7b7' },
  },
  demo: { camera: [0, 2.0, 4.3], lookAt: [0, -0.15, 0], fov: 42, bg: '#04070e', count: 81 },
};

const VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform float uDensity;
uniform vec3 colorA;
uniform vec3 colorB;
attribute vec4 aSeed;
attribute float aRand;
varying vec3 vNormal;
varying vec3 vColor;
varying float vH;
${VFX_GLSL}
void main() {
  if (aRand > uDensity) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float gx = floor(aSeed.x * 9.0) - 4.0;
  float gz = floor(aSeed.y * 9.0) - 4.0;
  float t = uTime * uSpeed;
  float wave = 0.35 + 0.30 * sin(gx * 0.9 + t * 1.8) * cos(gz * 0.8 - t * 1.1);
  float stepHash = floor(t * 1.5 + vfxHash11(gx + gz * 7.0) * 4.0);
  float stepv = vfxHash11(gx * 17.3 + gz * 31.7 + stepHash * 3.1);
  float h = clamp((wave + stepv * 0.85) * uAmp, 0.08, 1.9);
  vec3 p = position * vec3(1.0, h, 1.0);
  p.x += gx * 0.24;
  p.z += gz * 0.24;
  p.y -= 0.95;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(normalMatrix * normal);
  vH = position.y;
  vColor = mix(colorA, colorB, aSeed.z);
}
`;

const FRAG = `
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
varying vec3 vNormal;
varying vec3 vColor;
varying float vH;
${VFX_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  float l1 = max(dot(n, normalize(vec3(0.45, 0.80, 0.55))), 0.0);
  float l2 = max(dot(n, normalize(vec3(-0.55, 0.20, 0.45))), 0.0);
  vec3 col = mix(colorA * 0.45, mix(vColor, colorB, 0.5), pow(vH, 1.5)) * (0.35 + 0.75 * l1 + 0.25 * l2);
  col += mix(colorB, vec3(1.0), 0.5) * vfxSmooth(0.93, 1.0, vH) * 1.1;
  col *= uGlow;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const count = meta.demo.count;
  const base = new THREE.BoxGeometry(0.16, 1.0, 0.16);
  base.translate(0, 0.5, 0);
  const geometry = makeInstancedGeometry(base, count, 3030);
  const rng = vfxRng(3030);
  const seed = geometry.attributes.aSeed.array;
  const rnd = geometry.attributes.aRand.array;
  for (let i = 0; i < count; i++) {
    const gx = i % 9;
    const gz = Math.floor(i / 9);
    seed[i * 4] = (gx + 0.5) / 9;
    seed[i * 4 + 1] = (gz + 0.5) / 9;
    seed[i * 4 + 2] = rng();
    seed[i * 4 + 3] = rng();
    rnd[i] = rng();
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

return { meta, create };
})();

// ---------------------------------------------------------------------------------------------
// Registry & public API
// ---------------------------------------------------------------------------------------------
const __MODULES = [__m01, __m02, __m03, __m04, __m05, __m06, __m07, __m08, __m09, __m10, __m11, __m12, __m13, __m14, __m15, __m16, __m17, __m18, __m19, __m20, __m21, __m22, __m23, __m24, __m25, __m26, __m27, __m28, __m29, __m30];

const VFX = __MODULES.map(function (m) { return m.meta; }).sort(function (a, b) { return a.num - b.num; });
const __BY_ID = {};
for (const m of __MODULES) __BY_ID[m.meta.id] = m;

function getMeta(id) {
  return __BY_ID[id] ? __BY_ID[id].meta : null;
}

function defaultParams(meta) {
  const out = {};
  const specs = meta.params || {};
  for (const k of Object.keys(specs)) out[k] = specs[k].default;
  return out;
}

function resolveParams(meta, params) {
  const out = defaultParams(meta);
  if (typeof params === 'string') {
    return { values: Object.assign(out, (meta.presets && meta.presets[params]) || {}), preset: params };
  }
  if (params && typeof params === 'object') {
    let preset = null;
    let over = params;
    if (params.preset && meta.presets && meta.presets[params.preset]) {
      preset = params.preset;
      over = Object.assign({}, meta.presets[preset], params);
      delete over.preset;
    }
    return { values: Object.assign(out, over), preset: preset };
  }
  return { values: out, preset: null };
}

/**
 * Create a VFX instance.
 *   const fx = createVFX('fountain', 'Lava Fountain');         // preset name
 *   const fx = createVFX('fountain', { speed: 1.4, colorA: '#4ade80' });
 *   scene.add(fx.object3D);
 *   fx.setTime(t);  fx.setUniform('size', 1.2);  fx.applyPreset('Ice Shards');
 */
function createVFX(id, params) {
  const mod = __BY_ID[id];
  if (!mod) throw new Error('[Miren VFX] Unknown effect id "' + id + '". Available: ' + Object.keys(__BY_ID).join(', '));
  const meta = mod.meta;
  const res = resolveParams(meta, params);
  const inst = mod.create(res.values);
  const state = {
    meta: meta,
    params: Object.assign({}, res.values),
    activePreset: res.preset,
    time: 0,
  };
  const handle = {
    id: id,
    meta: meta,
    object3D: inst.object3D,
    uniforms: inst.uniforms,
    vfx: state,
    setTime: function (t) { return setTime(handle, t); },
    setUniform: function (key, value) { return setUniform(handle, key, value); },
    applyPreset: function (name) { return applyPreset(handle, name); },
    setView: function (heightPx) { return setViewHeight(handle, heightPx); },
    dispose: function () { return disposeVFX(handle); },
  };
  handle._inst = inst;
  return handle;
}

function setTime(target, t) {
  if (!target || !target._inst) return target;
  target.vfx.time = t;
  target.uniforms.uTime.value = t;
  if (target._inst.update) target._inst.update(t);
  return target;
}

function setUniform(target, key, value) {
  if (!target || !target._inst) return target;
  if (setUniformValue(target.uniforms, key, value)) {
    target.vfx.params[key] = value;
    if (target._inst.set) target._inst.set(key, value);
  }
  return target;
}

function applyPreset(target, name) {
  if (!target || !target._inst) return target;
  const meta = target.meta;
  const p = meta.presets && meta.presets[name];
  if (!p) throw new Error('[Miren VFX] Unknown preset "' + name + '" for "' + meta.id + '". Available: ' + Object.keys(meta.presets || {}).join(', '));
  for (const k of Object.keys(p)) setUniform(target, k, p[k]);
  target.vfx.activePreset = name;
  if (target._inst.onPreset) target._inst.onPreset(name);
  return target;
}

/** Rescale point-sprite sizes to the renderer viewport height (default baseline is 512 px). */
function setViewHeight(target, heightPx) {
  if (!target || !target._inst) return target;
  const fov = (target.meta.demo && target.meta.demo.fov) || 42;
  target.uniforms.uProj.value = heightPx / (2 * Math.tan((fov * Math.PI) / 360));
  return target;
}

function disposeVFX(target) {
  if (!target) return;
  const inst = target._inst;
  if (inst && inst.dispose) inst.dispose();
  else if (target.object3D) disposeTree(target.object3D);
  target._inst = null;
}

function stateOf(target) {
  return target && target.vfx ? target.vfx : null;
}

export {
  VFX,
  createVFX,
  setTime,
  setUniform,
  applyPreset,
  setViewHeight,
  disposeVFX,
  stateOf,
  getMeta,
  defaultParams,
  VFX_PACK_VERSION,
};
