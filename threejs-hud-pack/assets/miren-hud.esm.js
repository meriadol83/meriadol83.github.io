// Miren Three.js HUD & Data-Viz Pack — single-file ESM bundle v1.0.0 (2026-12-23)
// 30 interactive 3D charts, HUD reticles, audio visualizers and loaders for Three.js (WebGLRenderer).
// Peer import: 'three' (npm three >= 0.160; tested on r170). License: MIT + commercial-use grant (see LICENSE.txt).
// Author: Miren Studio (Dogyun Kim).
import * as THREE from 'three';

// Miren Three.js HUD & Data-Viz Pack — shared core (three r170, WebGLRenderer)
// Plain ESM that is valid TypeScript; full typings ship in types/index.d.ts.

const HUD_PACK_VERSION = '1.0.0';

/** Deterministic PRNG (mulberry32) used to bake seeds, positions and sample data. */
function hudRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shared GLSL library for the 30 HUD / data-viz widgets: hashes, noise, smooth guard, rotations. */
const HUD_GLSL = `
#define HUD_PI 3.141592653589793
#define HUD_TAU 6.283185307179586

// GLSL smoothstep() is undefined when edge0 >= edge1 (returns 0 on ANGLE/SwiftShader).
// hudSmooth() accepts edges in either order and behaves identically for ascending edges.
float hudSmooth(float e0, float e1, float x) {
  float lo = min(e0, e1);
  float hi = max(e0, e1);
  float t = clamp((x - lo) / max(1e-6, hi - lo), 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  return (e0 <= e1) ? t : 1.0 - t;
}
mat2 hudRot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hudHash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hudHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hudNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hudHash21(i);
  float b = hudHash21(i + vec2(1.0, 0.0));
  float c = hudHash21(i + vec2(0.0, 1.0));
  float d = hudHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float hudFbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * hudNoise2(p); p = p * 2.03 + vec2(11.3, 7.1); a *= 0.5; }
  return s;
}
`;

/** Standard HUD vertex shader for 3D meshes (supports InstancedMesh via USE_INSTANCING). */
const HUD_VERT = `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying vec3 vPos;
void main() {
  vUv = uv;
  vec4 lp = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
  #endif
  vec4 mv = modelViewMatrix * lp;
  vec3 n = normal;
  #ifdef USE_INSTANCING
    n = mat3(instanceMatrix) * n;
  #endif
  vN = normalize(normalMatrix * n);
  vV = normalize(-mv.xyz);
  vPos = position;
  gl_Position = projectionMatrix * mv;
}
`;

/** Shared solid HUD surface shader: dark body + fresnel rim in colorA/colorB/colorC + glow. */
const HUD_SURF_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float f = pow(1.0 - ndv, 2.4);
  vec3 col = mix(colorB * 0.35, colorA * 0.82, ndv * ndv * 0.8 + 0.2);
  col += colorC * f * 0.55;
  vec3 outc = col * max(uGlow, 0.05);
  gl_FragColor = vec4(outc, uOpacity);
  #include <colorspace_fragment>
}
`;

/** Dark glass slab shader for backgrounds (bodies, plates, tracks): tinted body + thin rim highlight. */
const HUD_GLASS_FRAG = `
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float f = pow(1.0 - ndv, 2.2);
  vec3 col = colorB * (0.22 + 0.35 * ndv);
  col += colorC * f * 0.30;
  gl_FragColor = vec4(col * max(uGlow, 0.05), uOpacity);
  #include <colorspace_fragment>
}
`;

/** Flat emissive HUD material (for ticks, markers, brackets — thin parts that should read as pure light). */
const HUD_FLAT_FRAG = `
uniform vec3 colorA;
uniform vec3 colorC;
uniform float uGlow;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  vec3 col = mix(colorA, colorC, 1.0 - ndv * 0.85) * max(uGlow, 0.05);
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}
`;

/** Build the uniform object for a widget instance from its param spec. */
function makeUniforms(meta, params) {
  const u = { uTime: { value: 0 }, uOpacity: { value: 1 } };
  const specs = meta.params || {};
  for (const k of Object.keys(specs)) {
    const spec = specs[k];
    const v = params[k];
    if (spec.type === 'color') u[k] = { value: new THREE.Color(v) };
    else if (spec.type === 'vec2') u[k] = { value: new THREE.Vector2(v[0], v[1]) };
    else if (spec.type === 'vec3') u[k] = { value: new THREE.Vector3(v[0], v[1], v[2]) };
    else u[k] = { value: typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) };
    // GLSL convention alias: param 'glow' is also exposed as uniform 'uGlow'
    const ukey = 'u' + k.charAt(0).toUpperCase() + k.slice(1);
    if (!u[ukey]) u[ukey] = u[k];
  }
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

/** Shared fresnel-surface material (every widget's main solid material). */
function makeSolid(uniforms, opts) {
  const o = opts || {};
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HUD_VERT,
    fragmentShader: o.glass ? HUD_GLASS_FRAG : (o.frag || HUD_SURF_FRAG),
    transparent: o.transparent !== false,
    depthWrite: o.depthWrite !== undefined ? o.depthWrite : false,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.side !== undefined ? o.side : THREE.FrontSide,
    wireframe: !!o.wireframe,
  });
}

/** Flat emissive material (ticks, brackets, LED strips). */
function makeFlat(uniforms, opts) {
  const o = opts || {};
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HUD_VERT,
    fragmentShader: HUD_FLAT_FRAG,
    transparent: o.transparent !== false,
    depthWrite: o.depthWrite !== undefined ? o.depthWrite : false,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.side !== undefined ? o.side : THREE.FrontSide,
    wireframe: !!o.wireframe,
  });
}

/** Dispose a subtree's geometries and materials. */
function disposeTree(root) {
  root.traverse(function (o) {
    if (o.geometry && o.geometry.dispose) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.dispose) m.dispose();
    }
  });
}

/** Build a CircleGeometry sector (thetaStart/thetaLength) for pie/wipe/radial widgets. */
function sectorGeometry(innerR, outerR, thetaStart, thetaLength, seg) {
  const shape = new THREE.Shape();
  const n = seg || 24;
  shape.absarc(0, 0, outerR, thetaStart, thetaStart + thetaLength, false);
  if (innerR > 0) {
    shape.absarc(0, 0, innerR, thetaStart + thetaLength, thetaStart, true);
  } else {
    shape.lineTo(0, 0);
  }
  return new THREE.ShapeGeometry(shape, n);
}

/** Build a ribbon strip (2 vertices per sample) along a point/side function; returns BufferGeometry. */
function ribbonGeometry(samples, build, uvs) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const b = build(u);
    pos.push(b[0], b[1], b[2], b[3], b[4], b[5]);
    uv.push(u, 0, u, 1);
    if (i < samples) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}


// ---------- 01 · Radial Progress Ring (charts) ----------
const __m01 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 01 · Radial Progress Ring · 3D Charts & Metrics

const meta = {
  "num": 1,
  "id": "radial-progress-ring",
  "name": "Radial Progress Ring",
  "category": "charts",
  "kind": "mesh",
  "tags": ["chart", "progress", "radial", "gauge", "percentage", "data viz", "hero"],
  "description": "A layered 3D radial progress gauge: a full track torus, a glowing value arc masked by uv around the ring, a counter-rotating inner arc, a 64-tick bezel and a bright leading-edge orb — drive it with setData(0.72) or the value param. Zero textures.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Arc colour" },
    "colorB": { "type": "color", "default": "#0e3a4a", "label": "Track colour" },
    "colorC": { "type": "color", "default": "#a5f3fc", "label": "Highlight" },
    "value": { "type": "float", "default": 0.72, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Progress (0–1)" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Spin speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Cyan Core": { "colorA": "#22d3ee", "colorB": "#0e3a4a", "colorC": "#a5f3fc" },
    "Solar Flare": { "colorA": "#fb923c", "colorB": "#4a1d0e", "colorC": "#fde68a" },
    "Violet Pulse": { "colorA": "#a78bfa", "colorB": "#2e1065", "colorC": "#e9d5ff" },
    "Mint Progress": { "colorA": "#34d399", "colorB": "#064e3b", "colorC": "#a7f3d0" }
  },
  "demo": { "camera": [0, 0.55, 5.5], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const ARC_FRAG = `
uniform float uTime;
uniform float uValue;
uniform float uArcMul;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
${HUD_GLSL}
void main() {
  float h = vUv.x;
  float lim = clamp(uValue * uArcMul, 0.0, 1.0);
  if (h > lim) discard;
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float fres = pow(1.0 - ndv, 1.6);
  float lead = hudSmooth(lim - 0.10, lim, h);
  float pulse = 0.86 + 0.14 * sin(uTime * 3.0 + h * 20.0);
  vec3 col = mix(colorA * 0.75, colorA, ndv) * pulse;
  col += colorC * (lead * 0.9 + fres * 0.8);
  col = mix(col, colorB, step(lim, 0.0001));
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  // Track torus
  const trackGeo = new THREE.TorusGeometry(1.28, 0.045, 10, 128);
  const track = new THREE.Mesh(trackGeo, makeSolid(uniforms, { glass: true }));
  group.add(track);

  // Progress arc (masked via uv.x in the fragment shader)
  const uArc = Object.assign({}, uniforms, {
    uArcMul: { value: 1.0 },
    colorA: uniforms.colorA,
    colorB: uniforms.colorB,
    colorC: uniforms.colorC,
    uGlow: uniforms.uGlow,
  });
  const arcGeo = new THREE.TorusGeometry(1.28, 0.105, 18, 192);
  const arcMat = new THREE.ShaderMaterial({
    uniforms: uArc,
    vertexShader: HUD_VERT,
    fragmentShader: ARC_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const arc = new THREE.Mesh(arcGeo, arcMat);
  arc.rotation.z = Math.PI / 2;
  group.add(arc);

  // Counter-rotating inner arc
  const uInner = Object.assign({}, uniforms, {
    uArcMul: { value: 0.62 },
    colorA: uniforms.colorC,
    colorC: uniforms.colorA,
  });
  const innerGeo = new THREE.TorusGeometry(0.86, 0.05, 12, 160);
  const innerMat = arcMat.clone();
  innerMat.uniforms = uInner;
  const inner = new THREE.Mesh(innerGeo, innerMat);
  inner.rotation.z = -Math.PI / 2;
  group.add(inner);

  // Tick bezel (64 instanced ticks)
  const tickGroup = new THREE.Group();
  const tickGeo = new THREE.BoxGeometry(0.028, 0.13, 0.04);
  const tickMat = makeFlat(uniforms);
  const N = 64;
  const ticks = new THREE.InstancedMesh(tickGeo, tickMat, N);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    p.set(Math.cos(a) * 1.56, Math.sin(a) * 1.56, 0);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    const big = i % 4 === 0 ? 1.5 : 0.85;
    s.set(1, big, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  tickGroup.add(ticks);
  group.add(tickGroup);

  // Cardinal markers
  const cardGeo = new THREE.BoxGeometry(0.09, 0.09, 0.1);
  const cardMat = makeFlat(uniforms);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const m = new THREE.Mesh(cardGeo, cardMat);
    m.position.set(Math.cos(a) * 1.86, Math.sin(a) * 1.86, 0);
    m.rotation.z = a;
    group.add(m);
  }

  // Core + halo
  const coreGeo = new THREE.IcosahedronGeometry(0.3, 2);
  const core = new THREE.Mesh(coreGeo, makeSolid(uniforms));
  group.add(core);
  const haloGeo = new THREE.SphereGeometry(0.44, 24, 16);
  const haloMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.32 } }), { additive: true });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  group.add(halo);

  // Leading-edge orb
  const orbGeo = new THREE.SphereGeometry(0.11, 16, 12);
  const orb = new THREE.Mesh(orbGeo, makeFlat(uniforms, { additive: true }));
  group.add(orb);

  let tLast = 0;
  return {
    object3D: group,
    uniforms,
    update(t) {
      tLast = t;
      const sp = uniforms.speed.value;
      tickGroup.rotation.z = t * sp * 0.16;
      inner.rotation.z = -Math.PI / 2 - t * sp * 0.55;
      const v = Math.max(0, Math.min(1, uniforms.value.value));
      const ang = Math.PI / 2 - v * Math.PI * 2;
      orb.position.set(Math.cos(ang) * 1.28, Math.sin(ang) * 1.28, 0);
      const sc = 1 + 0.18 * Math.sin(t * 4.0);
      orb.scale.setScalar(sc);
      core.rotation.y = t * sp * 0.6;
      core.rotation.x = t * sp * 0.25;
      halo.scale.setScalar(1 + 0.08 * Math.sin(t * 2.2));
    },
    dispose() {
      [trackGeo, arcGeo, innerGeo, tickGeo, cardGeo, coreGeo, haloGeo, orbGeo].forEach((g) => g.dispose());
      [track.material, arcMat, innerMat, tickMat, cardMat, core.material, haloMat, orb.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 02 · 3D Bar Histogram (charts) ----------
const __m02 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 02 · 3D Bar Histogram · 3D Charts & Metrics

const meta = {
  "num": 2,
  "id": "bar-histogram-3d",
  "name": "3D Bar Histogram",
  "category": "charts",
  "kind": "instanced",
  "tags": ["chart", "histogram", "bar", "instancing", "data viz"],
  "description": "A 24-bar 3D histogram (one instanced box geometry): each bar's height follows a travelling wave plus quantised data-packet jumps, shaded from base to peak with an emissive cap, standing on a glowing graded base plate with a wireframe back grid.",
  "params": {
    "colorA": { "type": "color", "default": "#38bdf8", "label": "Peak colour" },
    "colorB": { "type": "color", "default": "#1e3a8a", "label": "Base colour" },
    "colorC": { "type": "color", "default": "#e0f2fe", "label": "Cap glow" },
    "amp": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Bar height" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Data speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Sky Data": { "colorA": "#38bdf8", "colorB": "#1e3a8a", "colorC": "#e0f2fe" },
    "Amber Market": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Neon Pink": { "colorA": "#f472b6", "colorB": "#4c1d95", "colorC": "#fce7f3" },
    "Terminal Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#dcfce7" }
  },
  "demo": { "camera": [0, 2.35, 5.7], "lookAt": [0, 0.55, 0], "fov": 42, "bg": "#04070e" }
};

const BAR_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
attribute float aSeed;
varying float vH;
varying vec3 vN;
varying vec3 vV;
varying float vIdx;
${HUD_GLSL}
void main() {
  float idx = aSeed * 24.0;
  float t = uTime * uSpeed;
  float wave = 0.32 + 0.42 * pow(0.5 + 0.5 * sin(idx * 0.52 + t * 1.7), 2.2);
  float packet = 0.30 * hudHash11(floor(t * 1.4) * 3.7 + idx * 7.3);
  float h = clamp((wave + packet) * uAmp, 0.06, 1.55);
  vec3 p = position * vec3(1.0, h, 1.0);
  vec4 lp = instanceMatrix * vec4(p, 1.0);
  vec4 mv = modelViewMatrix * lp;
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vH = position.y;
  vIdx = aSeed;
  gl_Position = projectionMatrix * mv;
}
`;

const BAR_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vH;
varying vec3 vN;
varying vec3 vV;
varying float vIdx;
${HUD_GLSL}
void main() {
  vec3 n = normalize(vN);
  float side = 1.0 - abs(n.z);
  float lit = 0.55 + 0.45 * abs(dot(n, normalize(vec3(0.35, 0.85, 0.4))));
  vec3 col = mix(colorB, colorA, pow(vH, 0.8)) * lit;
  col += colorC * hudSmooth(0.90, 1.0, vH) * 1.35;
  col += colorA * pow(vH, 3.0) * 0.35;
  col *= 0.85 + 0.25 * sin(vIdx * 38.0);
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  const N = 24;
  const base = new THREE.BoxGeometry(0.15, 1.0, 0.3);
  base.translate(0, 0.5, 0);
  const barGeo = base.clone();
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) seeds[i] = (i + 0.5) / N;
  barGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));

  const barMat = new THREE.ShaderMaterial({ uniforms, vertexShader: BAR_VERT, fragmentShader: BAR_FRAG });
  const bars = new THREE.InstancedMesh(barGeo, barMat, N);
  bars.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const x = (i - (N - 1) / 2) * 0.185;
    m4.makeTranslation(x, -0.72, 0);
    bars.setMatrixAt(i, m4);
  }
  bars.instanceMatrix.needsUpdate = true;
  group.add(bars);

  // Base plate
  const plateGeo = new THREE.BoxGeometry(4.75, 0.08, 1.5);
  const plate = new THREE.Mesh(plateGeo, makeSolid(uniforms, { glass: true }));
  plate.position.set(0, -0.76, 0);
  group.add(plate);

  // Back grid: 9 horizontal + 13 vertical hairline bars
  const gridMat = makeFlat(uniforms);
  const gridParts = [];
  for (let i = 0; i < 9; i++) {
    const g = new THREE.BoxGeometry(4.4, 0.012, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(0, -0.7 + i * 0.2, -1.05);
    group.add(m);
    gridParts.push(g);
  }
  for (let i = 0; i < 13; i++) {
    const g = new THREE.BoxGeometry(0.012, 1.6, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(-2.2 + i * 0.366, 0.1, -1.05);
    group.add(m);
    gridParts.push(g);
  }
  // Floor edge rails
  const railGeo = new THREE.BoxGeometry(4.75, 0.03, 0.05);
  for (const z of [-0.75, 0.75]) {
    const m = new THREE.Mesh(railGeo, gridMat);
    m.position.set(0, -0.71, z);
    group.add(m);
  }

  return {
    object3D: group,
    uniforms,
    update(t) {},
    dispose() {
      [barGeo, base, plateGeo, railGeo].concat(gridParts).forEach((g) => g && g.dispose());
      [barMat, plate.material, gridMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 03 · Ribbon Line Graph (charts) ----------
const __m03 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 03 · Ribbon Line Graph · 3D Charts & Metrics

const meta = {
  "num": 3,
  "id": "ribbon-line-graph",
  "name": "Ribbon Line Graph",
  "category": "charts",
  "kind": "mesh",
  "tags": ["chart", "line graph", "ribbon", "area chart", "signal", "data viz"],
  "description": "A live 3D ribbon line graph: a 128-segment glowing ribbon and a soft additive area fill whose heights are displaced in the vertex shader by three summed harmonics, floating in front of a wireframe graticule with a leading data-point orb.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Line colour" },
    "colorB": { "type": "color", "default": "#6366f1", "label": "Start colour" },
    "colorC": { "type": "color", "default": "#ecfeff", "label": "Highlight" },
    "amp": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Amplitude" },
    "freq": { "type": "float", "default": 1.0, "min": 0.4, "max": 2.0, "step": 0.05, "label": "Frequency" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Signal speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Aqua Ribbon": { "colorA": "#22d3ee", "colorB": "#6366f1", "colorC": "#ecfeff" },
    "Emerald Signal": { "colorA": "#4ade80", "colorB": "#0f766e", "colorC": "#ecfdf5" },
    "Magenta Trend": { "colorA": "#f472b6", "colorB": "#7c3aed", "colorC": "#fdf2f8" },
    "Amber Chart": { "colorA": "#fbbf24", "colorB": "#b45309", "colorC": "#fffbeb" }
  },
  "demo": { "camera": [0, 0.9, 5.9], "lookAt": [0, 0.05, 0], "fov": 42, "bg": "#04070e" }
};

const SIG = `
float sig(float u, float t, float f) {
  return 0.60 * sin(u * 6.5 * f + t * 1.5)
       + 0.30 * sin(u * 13.0 * f - t * 2.1)
       + 0.16 * sin(u * 24.0 * f + t * 3.4);
}
`;

const RIBBON_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform float uFreq;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
${SIG}
void main() {
  vUv = uv;
  float t = uTime * uSpeed;
  float s = sig(uv.x, t, uFreq) * 0.55 * uAmp;
  vec3 p = position;
  p.y = s + (uv.y - 0.5) * 0.11;
  p.z = (uv.y - 0.5) * 0.02;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const RIBBON_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = pow(1.0 - d, 2.0);
  vec3 base = mix(colorB, colorA, vUv.x);
  vec3 col = base * (0.55 + 1.35 * core);
  col += colorC * pow(1.0 - d, 5.0) * 1.1;
  float scan = exp(-abs(vUv.x - fract(uTime * uSpeed * 0.11)) * 26.0);
  col += colorC * scan * 0.55;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

const FILL_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform float uFreq;
varying vec2 vUv;
${HUD_GLSL}
${SIG}
void main() {
  vUv = uv;
  float t = uTime * uSpeed;
  float s = sig(uv.x, t, uFreq) * 0.55 * uAmp;
  vec3 p = position;
  p.y = mix(-0.72, s, uv.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const FILL_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform float uGlow;
varying vec2 vUv;
void main() {
  float a = pow(vUv.y, 2.4) * 0.42;
  vec3 col = mix(colorB, colorA, vUv.y) * a;
  gl_FragColor = vec4(col * max(uGlow, 0.05), a);
  #include <colorspace_fragment>
}
`;

function sigJS(u, t, f) {
  return 0.60 * Math.sin(u * 6.5 * f + t * 1.5) + 0.30 * Math.sin(u * 13.0 * f - t * 2.1) + 0.16 * Math.sin(u * 24.0 * f + t * 3.4);
}

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  const ribbonGeo = new THREE.PlaneGeometry(4.3, 1, 128, 1);
  const ribbonMat = new THREE.ShaderMaterial({ uniforms, vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  group.add(ribbon);

  const fillGeo = new THREE.PlaneGeometry(4.3, 1, 128, 8);
  const fillMat = new THREE.ShaderMaterial({ uniforms, vertexShader: FILL_VERT, fragmentShader: FILL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.position.z = -0.02;
  group.add(fill);

  // Graticule behind the graph
  const gridMat = makeFlat(uniforms);
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BoxGeometry(4.4, 0.012, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(0, -0.72 + i * 0.24, -0.32);
    group.add(m);
    parts.push(g);
  }
  for (let i = 0; i < 13; i++) {
    const g = new THREE.BoxGeometry(0.012, 1.5, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(-2.16 + i * 0.36, 0, -0.32);
    group.add(m);
    parts.push(g);
  }
  // Baselines
  const baseGeo = new THREE.BoxGeometry(4.5, 0.05, 0.06);
  const baseLine = new THREE.Mesh(baseGeo, gridMat);
  baseLine.position.set(0, -0.74, -0.3);
  group.add(baseLine);
  // Vertical tick ticks along the bottom
  for (let i = 0; i < 22; i++) {
    const g = new THREE.BoxGeometry(0.025, 0.12, 0.03);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(-2.1 + i * 0.2, -0.78, -0.3);
    group.add(m);
    parts.push(g);
  }

  // Leading point orb
  const orbGeo = new THREE.SphereGeometry(0.085, 16, 12);
  const orb = new THREE.Mesh(orbGeo, makeFlat(uniforms, { additive: true }));
  group.add(orb);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const tt = t * uniforms.speed.value;
      const s = sigJS(1.0, tt, uniforms.freq.value) * 0.55 * uniforms.amp.value;
      orb.position.set(4.3 / 2 - 0.02, s, 0.02);
      orb.scale.setScalar(1 + 0.22 * Math.sin(t * 5.0));
    },
    dispose() {
      [ribbonGeo, fillGeo, baseGeo, orbGeo].concat(parts).forEach((g) => g && g.dispose());
      [ribbonMat, fillMat, gridMat, baseLine.material, orb.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 04 · Heatmap Matrix Grid (charts) ----------
const __m04 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 04 · Heatmap Matrix Grid · 3D Charts & Metrics

const meta = {
  "num": 4,
  "id": "heatmap-matrix-grid",
  "name": "Heatmap Matrix Grid",
  "category": "charts",
  "kind": "instanced",
  "tags": ["chart", "heatmap", "matrix", "instancing", "data viz"],
  "description": "A 12×12 GPU-instanced 3D heatmap: every cell is an extruded tile whose height and colour follow a live noise-plus-hotspot heat field, sweeping across the grid, framed by an emissive bezel on a dark plate.",
  "params": {
    "colorA": { "type": "color", "default": "#fb7185", "label": "Mid heat" },
    "colorB": { "type": "color", "default": "#1e3a8a", "label": "Cold" },
    "colorC": { "type": "color", "default": "#fde047", "label": "Hot" },
    "amp": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Cell height" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Field speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Thermal": { "colorA": "#fb7185", "colorB": "#1e3a8a", "colorC": "#fde047" },
    "Ice Map": { "colorA": "#38bdf8", "colorB": "#0c1a3a", "colorC": "#f0f9ff" },
    "Plasma": { "colorA": "#c084fc", "colorB": "#2e1065", "colorC": "#f0abfc" },
    "Emerald": { "colorA": "#34d399", "colorB": "#064e3b", "colorC": "#fef08a" }
  },
  "demo": { "camera": [0, 3.6, 4.3], "lookAt": [0, 0.0, 0], "fov": 42, "bg": "#04070e" }
};

const CELL_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec2 aCell;
varying float vHeat;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
float heatAt(vec2 p, float t) {
  float n = 0.5 + 0.5 * sin(p.x * 9.0 + t * 1.2) * cos(p.y * 9.0 - t * 0.9);
  float f = hudFbm2(p * 4.5 + vec2(t * 0.55, t * 0.32));
  float hx = 0.5 + 0.32 * sin(t * 1.1);
  float hy = 0.5 + 0.32 * cos(t * 0.8);
  float hotspot = exp(-14.0 * dot(p - vec2(hx, hy), p - vec2(hx, hy)));
  return clamp(n * 0.34 + f * 0.55 + hotspot * 0.75, 0.02, 1.0);
}
void main() {
  float t = uTime * uSpeed;
  float heat = heatAt(aCell, t);
  float h = (0.06 + heat * 0.62) * uAmp;
  vec3 p = position * vec3(1.0, h, 1.0);
  vec4 lp = instanceMatrix * vec4(p, 1.0);
  vec4 mv = modelViewMatrix * lp;
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vHeat = heat;
  gl_Position = projectionMatrix * mv;
}
`;

const CELL_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vHeat;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  vec3 n = normalize(vN);
  float top = abs(n.y);
  vec3 col = mix(colorB, colorA, hudSmooth(0.12, 0.62, vHeat));
  col = mix(col, colorC, hudSmooth(0.62, 1.0, vHeat));
  float lit = 0.45 + 0.75 * top + 0.25 * abs(n.z);
  vec3 outc = col * lit + colorC * hudSmooth(0.78, 1.0, vHeat) * 0.55;
  gl_FragColor = vec4(outc * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const N = 12;
  const count = N * N;
  const base = new THREE.BoxGeometry(0.27, 1.0, 0.27);
  base.translate(0, 0.5, 0);
  const geo = base.clone();
  const cell = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const cx = i % N;
    const cy = Math.floor(i / N);
    cell[i * 2] = (cx + 0.5) / N;
    cell[i * 2 + 1] = (cy + 0.5) / N;
  }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: CELL_VERT, fragmentShader: CELL_FRAG });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const cx = i % N;
    const cy = Math.floor(i / N);
    m4.makeTranslation((cx - (N - 1) / 2) * 0.3, 0, (cy - (N - 1) / 2) * 0.3);
    mesh.setMatrixAt(i, m4);
  }
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);

  // Bezel frame
  const fMat = makeFlat(uniforms);
  const L = N * 0.3 + 0.14;
  const f1 = new THREE.BoxGeometry(L, 0.07, 0.07);
  const f2 = new THREE.BoxGeometry(0.07, 0.07, L);
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(f1, fMat); a.position.set(0, 0.02, s * L / 2); group.add(a);
    const b = new THREE.Mesh(f2, fMat); b.position.set(s * L / 2, 0.02, 0); group.add(b);
  }
  // Plate
  const plateGeo = new THREE.BoxGeometry(L + 0.2, 0.05, L + 0.2);
  const plate = new THREE.Mesh(plateGeo, makeSolid(uniforms, { glass: true }));
  plate.position.y = -0.06;
  group.add(plate);

  return {
    object3D: group,
    uniforms,
    update(t) {
      mesh.rotation.y = Math.sin(t * 0.25) * 0.05;
    },
    dispose() {
      [base, geo, f1, f2, plateGeo].forEach((g) => g && g.dispose());
      [mat, fMat, plate.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 05 · Stacked Donut Gauge (charts) ----------
const __m05 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 05 · Stacked Donut Gauge · 3D Charts & Metrics

const meta = {
  "num": 5,
  "id": "stacked-donut-gauge",
  "name": "Stacked Donut Gauge",
  "category": "charts",
  "kind": "mesh",
  "tags": ["chart", "donut", "gauge", "stacked", "data viz"],
  "description": "Three stacked 3D donut rings — thick torus arcs masked around the ring by uv — with dark tracks, a glowing leading edge, a central glass pillar and a 32-tick bezel. One value drives all three layers.",
  "params": {
    "colorA": { "type": "color", "default": "#f472b6", "label": "Ring 1" },
    "colorB": { "type": "color", "default": "#312e81", "label": "Track" },
    "colorC": { "type": "color", "default": "#fdf2f8", "label": "Highlight" },
    "value": { "type": "float", "default": 0.68, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Value (0–1)" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Spin speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Aurora Layers": { "colorA": "#34d399", "colorB": "#1e1b4b", "colorC": "#d1fae5" },
    "Sunset Stack": { "colorA": "#fb923c", "colorB": "#3b1d1d", "colorC": "#ffedd5" },
    "Cyber Teal": { "colorA": "#22d3ee", "colorB": "#134e4a", "colorC": "#cffafe" },
    "Rose Quartz": { "colorA": "#f472b6", "colorB": "#312e81", "colorC": "#fdf2f8" }
  },
  "demo": { "camera": [0, 2.9, 5.1], "lookAt": [0, 0.1, 0], "fov": 42, "bg": "#04070e" }
};

const ARC_FRAG = `
uniform float uValue;
uniform float uArcMul;
uniform float uArcAdd;
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
${HUD_GLSL}
void main() {
  float h = vUv.x;
  float lim = clamp(uValue * uArcMul + uArcAdd, 0.0, 1.0);
  if (h > lim) discard;
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 1.8);
  float lead = hudSmooth(lim - 0.07, lim, h);
  vec3 col = mix(colorA * 0.55, colorA, ndv) * (0.9 + 0.1 * sin(uTime * uSpeed * 3.0 + h * 30.0));
  col += colorC * (lead * 0.55 + fres * 0.45);
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.rotation.x = 0.36;
  group.add(tilt);

  const ringDefs = [
    { r: 1.28, tube: 0.15, y: 0.0, mul: 1.0, add: 0.0 },
    { r: 0.92, tube: 0.12, y: 0.34, mul: 0.55, add: 0.12 },
    { r: 1.60, tube: 0.10, y: -0.3, mul: -0.6, add: 0.95 },
  ];
  const mats = [];
  const geos = [];
  for (const d of ringDefs) {
    const tg = new THREE.TorusGeometry(d.r, 0.045, 10, 128);
    const trMat = makeSolid(uniforms, { glass: true });
    const track = new THREE.Mesh(tg, trMat);
    track.rotation.x = -Math.PI / 2;
    track.position.y = d.y;
    tilt.add(track);
    geos.push(tg);
    mats.push(trMat);

    const ug = new THREE.TorusGeometry(d.r, d.tube, 18, 160);
    const u = Object.assign({}, uniforms, {
      uArcMul: { value: d.mul },
      uArcAdd: { value: d.add },
    });
    if (d.mul < 0) {
      // reverse-direction ring starts from the top and runs clockwise
      u.colorA = uniforms.colorC;
    }
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: HUD_VERT, fragmentShader: ARC_FRAG, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(ug, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = d.y;
    tilt.add(mesh);
    mats.push(m);
    geos.push(ug);
  }

  // Center pillar + cap
  const pillGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.9, 24, 1, false);
  const pillar = new THREE.Mesh(pillGeo, makeSolid(uniforms, { glass: true }));
  pillar.position.y = 0.08;
  tilt.add(pillar);
  const capGeo = new THREE.SphereGeometry(0.17, 20, 14);
  const cap = new THREE.Mesh(capGeo, makeFlat(uniforms, { additive: true }));
  cap.position.y = 0.55;
  tilt.add(cap);

  // Base disc
  const discGeo = new THREE.CylinderGeometry(1.9, 1.95, 0.06, 64);
  const disc = new THREE.Mesh(discGeo, makeSolid(uniforms, { glass: true }));
  disc.position.y = -0.48;
  tilt.add(disc);

  // 32 rim ticks
  const tickGeo = new THREE.BoxGeometry(0.025, 0.03, 0.15);
  const tickMat = makeFlat(uniforms);
  const ticks = new THREE.InstancedMesh(tickGeo, tickMat, 36);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    p.set(Math.cos(a) * 1.86, -0.42, Math.sin(a) * 1.86);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    s.set(1, 1, i % 3 === 0 ? 1.5 : 0.8);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  tilt.add(ticks);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      group.rotation.y = t * sp * 0.22;
      tilt.rotation.z = Math.sin(t * sp * 0.4) * 0.03;
      cap.position.y = 0.55 + Math.sin(t * 2.6) * 0.05;
      cap.scale.setScalar(1 + 0.12 * Math.sin(t * 3.2));
      ticks.rotation.y = -t * sp * 0.14;
    },
    dispose() {
      geos.concat([pillGeo, capGeo, discGeo, tickGeo]).forEach((g) => g && g.dispose());
      mats.concat([pillar.material, cap.material, disc.material, tickMat]).forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 06 · Scatter Point Cloud (charts) ----------
const __m06 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 06 · Scatter Point Cloud · 3D Charts & Metrics

const meta = {
  "num": 6,
  "id": "scatter-point-cloud",
  "name": "Scatter Point Cloud",
  "category": "charts",
  "kind": "points",
  "tags": ["chart", "scatter", "point cloud", "3d plot", "data viz"],
  "description": "A 1,600-point 3D scatter plot inside a wireframe bounding cube: each point is a soft-glow sprite shimmering on a drifting orbit, coloured by depth, with three pulsing cluster centroids and a datascreen floor grid.",
  "params": {
    "colorA": { "type": "color", "default": "#818cf8", "label": "Point colour" },
    "colorB": { "type": "color", "default": "#1e1b4b", "label": "Frame colour" },
    "colorC": { "type": "color", "default": "#e0f2fe", "label": "Hot points" },
    "size": { "type": "float", "default": 1.0, "min": 0.4, "max": 2.2, "step": 0.05, "label": "Point size" },
    "spread": { "type": "float", "default": 1.0, "min": 0.5, "max": 1.4, "step": 0.02, "label": "Spread" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Drift speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Nebula Dots": { "colorA": "#818cf8", "colorB": "#1e1b4b", "colorC": "#e0f2fe" },
    "Amber Scatter": { "colorA": "#fbbf24", "colorB": "#451a03", "colorC": "#fef9c3" },
    "Ice Cluster": { "colorA": "#38bdf8", "colorB": "#0c4a6e", "colorC": "#f0f9ff" },
    "Neon Pop": { "colorA": "#f472b6", "colorB": "#3b0764", "colorC": "#fdf2f8" }
  },
  "demo": { "camera": [0.4, 1.7, 5.7], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const PT_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform float uSpread;
uniform vec3 colorA;
uniform vec3 colorC;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
${HUD_GLSL}
void main() {
  vec3 base = aSeed.xyz * uSpread * 1.35;
  float t = uTime * uSpeed;
  vec3 p = base;
  p.x += 0.10 * sin(t * 1.3 + aSeed.w * 31.0);
  p.y += 0.10 * cos(t * 1.1 + aSeed.w * 17.0);
  p.z += 0.10 * sin(t * 0.9 + aSeed.w * 23.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((2.2 + 4.6 * aSeed.w) * uSize * (4.5 / max(1.0, -mv.z)), 1.0, 26.0);
  vColor = mix(colorA, colorC, pow(aSeed.w, 3.2));
  vAlpha = 0.55 + 0.45 * sin(t * 2.0 + aSeed.w * 40.0);
}
`;

const PT_FRAG = `
uniform float uGlow;
varying vec3 vColor;
varying float vAlpha;
${HUD_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;
  float core = 1.0 - hudSmooth(0.0, 0.5, d);
  float a = pow(core, 2.2);
  vec3 col = vColor * (a * 1.15 + pow(core, 7.0) * 0.45) * uGlow;
  gl_FragColor = vec4(col * (0.5 + 0.5 * vAlpha), 1.0);
  #include <colorspace_fragment>
}
`;

function gauss(rng) {
  const u = Math.max(1e-6, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * 0.42;
}

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const rng = hudRng(606);
  const N = 1600;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N * 4);
  const centers = [[-0.75, 0.35, 0.1], [0.7, -0.25, -0.2], [0.05, 0.6, 0.5]];
  for (let i = 0; i < N; i++) {
    const c = centers[i % 3];
    let x = c[0] + gauss(rng);
    let y = c[1] + gauss(rng);
    let z = c[2] + gauss(rng);
    x = Math.max(-1, Math.min(1, x));
    y = Math.max(-1, Math.min(1, y));
    z = Math.max(-1, Math.min(1, z));
    pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = 0;
    seed[i * 4] = x; seed[i * 4 + 1] = y; seed[i * 4 + 2] = z; seed[i * 4 + 3] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: PT_VERT, fragmentShader: PT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  // Bounding cube edges (12 thin bars)
  const edgeMat = makeFlat(uniforms);
  const H = 1.4;
  const eGeoX = new THREE.BoxGeometry(H * 2, 0.015, 0.015);
  const eGeoY = new THREE.BoxGeometry(0.015, H * 2, 0.015);
  const eGeoZ = new THREE.BoxGeometry(0.015, 0.015, H * 2);
  const edgeGeos = [];
  for (const a of [-H, H]) {
    for (const b of [-H, H]) {
      let m = new THREE.Mesh(eGeoX, edgeMat); m.position.set(0, a, b); group.add(m);
      m = new THREE.Mesh(eGeoY, edgeMat); m.position.set(a, 0, b); group.add(m);
      m = new THREE.Mesh(eGeoZ, edgeMat); m.position.set(a, b, 0); group.add(m);
    }
  }
  edgeGeos.push(eGeoX, eGeoY, eGeoZ);

  // Cluster centroids
  const cGeo = new THREE.SphereGeometry(0.06, 14, 10);
  const centMat = makeFlat(uniforms, { additive: true });
  const cents = centers.map((c, i) => {
    const m = new THREE.Mesh(cGeo, centMat);
    m.position.set(c[0], c[1], c[2]);
    group.add(m);
    return m;
  });

  // Floor grid (axis plane at y = -H)
  const gridGeos = [];
  for (let i = 0; i < 9; i++) {
    const gx = new THREE.BoxGeometry(H * 2, 0.01, 0.01);
    const gz = new THREE.BoxGeometry(0.01, 0.01, H * 2);
    const a = new THREE.Mesh(gx, edgeMat); a.position.set(0, -H, -H + i * (H * 2 / 8)); group.add(a);
    const b = new THREE.Mesh(gz, edgeMat); b.position.set(-H + i * (H * 2 / 8), -H, 0); group.add(b);
    gridGeos.push(gx, gz);
  }

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      points.rotation.y = t * sp * 0.18;
      cents.forEach((c, i) => c.scale.setScalar(1 + 0.55 * Math.sin(t * 2.4 + i * 2.1)));
    },
    dispose() {
      [geo, cGeo].concat(edgeGeos, gridGeos).forEach((g) => g && g.dispose());
      [mat, edgeMat, centMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 07 · Globe Arc Network (charts) ----------
const __m07 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 07 · Globe Arc Network · 3D Charts & Metrics

const meta = {
  "num": 7,
  "id": "globe-arc-network",
  "name": "Globe Arc Network",
  "category": "charts",
  "kind": "mesh",
  "tags": ["chart", "globe", "network", "arcs", "data viz"],
  "description": "A wireframe 3D globe wrapped in 12 great-circle data arcs (tube geometry on quadratic Bezier paths), each with a travelling light pulse, glowing endpoint markers, an additive atmosphere shell and an orbiting telemetry ring.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Globe wire" },
    "colorB": { "type": "color", "default": "#0e7490", "label": "Arc base" },
    "colorC": { "type": "color", "default": "#fef9c3", "label": "Pulse / nodes" },
    "lift": { "type": "float", "default": 1.0, "min": 0.2, "max": 1.8, "step": 0.05, "label": "Arc altitude" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Pulse speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Orbital Cyan": { "colorA": "#22d3ee", "colorB": "#0e7490", "colorC": "#fef9c3" },
    "Amber Skies": { "colorA": "#fbbf24", "colorB": "#92400e", "colorC": "#fffbeb" },
    "Violet Link": { "colorA": "#a78bfa", "colorB": "#5b21b6", "colorC": "#f5f3ff" },
    "Mint Network": { "colorA": "#34d399", "colorB": "#065f46", "colorC": "#ecfdf5" }
  },
  "demo": { "camera": [0, 0.9, 4.7], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const ARC_VERT = `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
attribute float aOffset;
varying float vOffset;
void main() {
  vUv = uv;
  vOffset = aOffset;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const ARC_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
varying float vOffset;
${HUD_GLSL}
void main() {
  float ph = fract(vUv.x - uTime * uSpeed * 0.22 + vOffset);
  float head = exp(-ph * 16.0) + exp(-(1.0 - ph) * 16.0);
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  vec3 col = colorB * (0.65 + 0.55 * ndv) + colorC * head * 1.25;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function sphPoint(theta, phi, r) {
  return new THREE.Vector3(Math.sin(theta) * Math.cos(phi) * r, Math.cos(theta) * r, Math.sin(theta) * Math.sin(phi) * r);
}

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const globe = new THREE.Group();
  group.add(globe);

  const R = 1.12;

  // Solid dark body + wireframe shell + additive atmosphere
  const bodyGeo = new THREE.SphereGeometry(R, 32, 20);
  const bodyMat = makeSolid(uniforms, { glass: true });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  globe.add(body);

  const wireGeo = new THREE.SphereGeometry(R * 1.003, 24, 14);
  const wireMat = makeFlat(uniforms, { wireframe: true });
  const wire = new THREE.Mesh(wireGeo, wireMat);
  globe.add(wire);

  const atmGeo = new THREE.SphereGeometry(R * 1.14, 32, 20);
  const atmMat = makeFlat(uniforms, { additive: true, transparent: true });
  atmMat.uniforms = Object.assign({}, uniforms, { uOpacity: { value: 0.07 } });
  const atm = new THREE.Mesh(atmGeo, atmMat);
  globe.add(atm);

  // Arcs
  const rng = hudRng(707);
  const arcGeos = [];
  const arcMeshes = [];
  const nodeGeo = new THREE.SphereGeometry(0.055, 12, 8);
  const nodeMat = makeFlat(uniforms, { additive: true });
  const nodePositions = [];
  for (let i = 0; i < 12; i++) {
    const t1 = Math.acos(2 * rng() - 1);
    const p1 = sphPoint(t1, rng() * Math.PI * 2, R);
    const t2 = Math.acos(2 * rng() - 1);
    const p2 = sphPoint(t2, rng() * Math.PI * 2, R);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const d = p1.distanceTo(p2);
    const lift = 1.0 + (0.25 + d * 0.32) * uniforms.lift.value;
    const ctrl = mid.normalize().multiplyScalar(R * lift + 0.12);
    const curve = new THREE.QuadraticBezierCurve3(p1, ctrl, p2);
    const g = new THREE.TubeGeometry(curve, 32, 0.02, 5, false);
    const off = new Float32Array(g.attributes.position.count).fill(rng());
    g.setAttribute('aOffset', new THREE.BufferAttribute(off, 1));
    const m = new THREE.ShaderMaterial({ uniforms, vertexShader: ARC_VERT, fragmentShader: ARC_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(g, m);
    globe.add(mesh);
    arcGeos.push(g);
    arcMeshes.push(m);
    nodePositions.push(p1, p2);
  }
  for (const p of nodePositions) {
    const n = new THREE.Mesh(nodeGeo, nodeMat);
    n.position.copy(p).multiplyScalar(1.02);
    globe.add(n);
  }

  // Orbiting telemetry ring
  const ringGeo = new THREE.TorusGeometry(R * 1.55, 0.022, 8, 120);
  const ring = new THREE.Mesh(ringGeo, makeFlat(uniforms, { additive: true }));
  ring.rotation.x = Math.PI / 2.3;
  ring.rotation.z = 0.5;
  group.add(ring);
  const ring2Geo = new THREE.TorusGeometry(R * 1.32, 0.014, 8, 120);
  const ring2 = new THREE.Mesh(ring2Geo, makeFlat(uniforms));
  ring2.rotation.x = Math.PI / 1.7;
  ring2.rotation.z = -0.4;
  group.add(ring2);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      globe.rotation.y = t * sp * 0.32;
      globe.rotation.x = Math.sin(t * sp * 0.22) * 0.12;
      ring.rotation.y = t * sp * 0.5;
      ring2.rotation.y = -t * sp * 0.35;
    },
    dispose() {
      [bodyGeo, wireGeo, atmGeo, nodeGeo, ringGeo, ring2Geo].concat(arcGeos).forEach((g) => g && g.dispose());
      [bodyMat, wireMat, atmMat, nodeMat, ring.material, ring2.material].concat(arcMeshes).forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 08 · KPI Glass Counter Card (charts) ----------
const __m08 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 08 · KPI Glass Counter Card · 3D Charts & Metrics

const meta = {
  "num": 8,
  "id": "kpi-glass-counter-card",
  "name": "KPI Glass Counter Card",
  "category": "charts",
  "kind": "mesh",
  "tags": ["chart", "kpi", "counter", "glassmorphism", "7-segment", "data viz"],
  "description": "A floating glass KPI card: a 5-digit 7-segment LED counter built from 35 emitter bars live-counts a value, above a 12-bar mini sparkline and a progress rail, inside a fresnel glass slab with a glowing bezel.",
  "params": {
    "colorA": { "type": "color", "default": "#7dd3fc", "label": "Digits" },
    "colorB": { "type": "color", "default": "#0c4a6e", "label": "Glass tint" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Highlight" },
    "value": { "type": "float", "default": 0.64, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Counter value" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Tick speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Glass Cyan": { "colorA": "#7dd3fc", "colorB": "#0c4a6e", "colorC": "#f0f9ff" },
    "Gold Ledger": { "colorA": "#fcd34d", "colorB": "#451a03", "colorC": "#fffbeb" },
    "Pink Glass": { "colorA": "#f9a8d4", "colorB": "#500724", "colorC": "#fdf2f8" },
    "Green Terminal": { "colorA": "#86efac", "colorB": "#052e16", "colorC": "#f0fdf4" }
  },
  "demo": { "camera": [0.7, 0.5, 5.2], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

// 7-segment map: [a,b,c,d,e,f,g]
const SEG = {
  0: [1, 1, 1, 1, 1, 1, 0], 1: [0, 1, 1, 0, 0, 0, 0], 2: [1, 1, 0, 1, 1, 0, 1], 3: [1, 1, 1, 1, 0, 0, 1],
  4: [0, 1, 1, 0, 0, 1, 1], 5: [1, 0, 1, 1, 0, 1, 1], 6: [1, 0, 1, 1, 1, 1, 1], 7: [1, 1, 1, 0, 0, 0, 0],
  8: [1, 1, 1, 1, 1, 1, 1], 9: [1, 1, 1, 1, 0, 1, 1],
};

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const card = new THREE.Group();
  group.add(card);

  // Glass slab + bezel
  const slabGeo = new THREE.BoxGeometry(3.5, 2.0, 0.1);
  const slab = new THREE.Mesh(slabGeo, makeSolid(uniforms, { glass: true }));
  card.add(slab);
  const bezelMat = makeFlat(uniforms);
  const bH = new THREE.BoxGeometry(3.56, 0.045, 0.05);
  const bV = new THREE.BoxGeometry(0.045, 2.06, 0.05);
  for (const sy of [-1, 1]) {
    const m = new THREE.Mesh(bH, bezelMat); m.position.set(0, sy * 1.0, 0.08); card.add(m);
  }
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(bV, bezelMat); m.position.set(sx * 1.75, 0, 0.08); card.add(m);
  }

  // 5-digit 7-segment counter
  const segH = new THREE.BoxGeometry(0.21, 0.052, 0.04);
  const segV = new THREE.BoxGeometry(0.052, 0.2, 0.04);
  const segMat = makeFlat(uniforms, { additive: true });
  const digits = [];
  const digitW = 0.34;
  const ox = -0.78;
  for (let d = 0; d < 5; d++) {
    const cx = ox + d * digitW;
    const cxOff = cx - (0 + 0.0);
    // segments centred per digit around (cx, 0.42)
    const cy = 0.42;
    const segs = [];
    const defs = [
      [segH, 0, 0.27], [segV, 0.115, 0.14], [segV, 0.115, -0.14], [segH, 0, -0.27],
      [segV, -0.115, -0.14], [segV, -0.115, 0.14], [segH, 0, 0],
    ];
    for (let s = 0; s < 7; s++) {
      const m = new THREE.Mesh(defs[s][0], segMat);
      m.position.set(cx + defs[s][1] + 0.55, cy + defs[s][2], 0.11);
      card.add(m);
      segs.push(m);
    }
    digits.push(segs);
  }
  // colon dot pair
  const colonGeo = new THREE.BoxGeometry(0.05, 0.05, 0.04);
  for (const yy of [0.52, 0.32]) {
    const c = new THREE.Mesh(colonGeo, segMat);
    c.position.set(0.42, yy, 0.11);
    card.add(c);
  }

  // Mini sparkline: 12 bars along the bottom
  const sparkGeo = new THREE.BoxGeometry(0.16, 1.0, 0.05);
  sparkGeo.translate(0, 0.5, 0);
  const sparkMat = makeFlat(uniforms);
  const bars = [];
  for (let i = 0; i < 12; i++) {
    const b = new THREE.Mesh(sparkGeo, sparkMat);
    b.position.set(-1.52 + i * 0.2 + 0.35, -0.82, 0.1);
    b.scale.y = 0.15;
    card.add(b);
    bars.push(b);
  }
  // Progress rail under the digits
  const railGeo = new THREE.BoxGeometry(2.5, 0.035, 0.04);
  const rail = new THREE.Mesh(railGeo, bezelMat);
  rail.position.set(0.05, -0.08, 0.1);
  card.add(rail);
  const railFillGeo = new THREE.BoxGeometry(1.0, 0.09, 0.05);
  railFillGeo.translate(0.5, 0, 0);
  const railFill = new THREE.Mesh(railFillGeo, segMat);
  railFill.position.set(-1.2, -0.08, 0.11);
  card.add(railFill);

  let lastShown = -1;
  let lastT = 0;
  function showNumber(n) {
    const s = String(Math.max(0, Math.min(99999, n))).padStart(5, '0');
    for (let d = 0; d < 5; d++) {
      const map = SEG[s.charCodeAt(d) - 48] || SEG[0];
      for (let k = 0; k < 7; k++) digits[d][k].visible = !!map[k];
    }
  }
  showNumber(0);

  return {
    object3D: group,
    uniforms,
    update(t) {
      lastT = t;
      const sp = uniforms.speed.value;
      const v = Math.max(0, Math.min(1, uniforms.value.value));
      const wobble = 0.88 + 0.12 * (0.5 + 0.5 * Math.sin(t * sp * 1.15));
      const n = Math.round(v * 99999 * wobble);
      if (n !== lastShown) {
        lastShown = n;
        showNumber(n);
      }
      for (let i = 0; i < bars.length; i++) {
        const h = 0.1 + 0.34 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.85 + t * sp * 1.6) * Math.cos(i * 0.4 - t * sp * 0.9), 2.0);
        bars[i].scale.y = h;
      }
      railFill.scale.x = Math.max(0.001, v * 2.5);
      card.rotation.y = Math.sin(t * sp * 0.42) * 0.16;
      card.rotation.x = Math.sin(t * sp * 0.31) * 0.05;
      card.position.y = Math.sin(t * sp * 0.8) * 0.05;
    },
    dispose() {
      [slabGeo, bH, bV, segH, segV, colonGeo, sparkGeo, railGeo, railFillGeo].forEach((g) => g && g.dispose());
      [slab.material, bezelMat, segMat, sparkMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 09 · Radar Sweep Scanner (hud) ----------
const __m09 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 09 · Radar Sweep Scanner · Sci-Fi HUD & Reticles

const meta = {
  "num": 9,
  "id": "radar-sweep-scanner",
  "name": "Radar Sweep Scanner",
  "category": "hud",
  "kind": "mesh",
  "tags": ["hud", "radar", "scanner", "sweep", "reticle", "sci-fi"],
  "description": "A 3D radar scope on a glass dish: concentric range rings, 48 rim ticks, cross-hair rails, a rotating sector sweep whose trailing falloff is computed from polar angle in the fragment shader, and five blips that flare as the beam passes their bearing.",
  "params": {
    "colorA": { "type": "color", "default": "#22c55e", "label": "Sweep colour" },
    "colorB": { "type": "color", "default": "#14532d", "label": "Rings / dish" },
    "colorC": { "type": "color", "default": "#dcfce7", "label": "Blips" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Sweep speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Green CRT": { "colorA": "#22c55e", "colorB": "#14532d", "colorC": "#dcfce7" },
    "Naval Blue": { "colorA": "#38bdf8", "colorB": "#0c4a6e", "colorC": "#e0f2fe" },
    "Amber Scope": { "colorA": "#f59e0b", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Crimson Sonar": { "colorA": "#ef4444", "colorB": "#7f1d1d", "colorC": "#fee2e2" }
  },
  "demo": { "camera": [0, 2.3, 4.7], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const SWEEP_FRAG = `
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorC;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying vec3 vPos;
${HUD_GLSL}
void main() {
  float a = atan(vPos.y, vPos.x);          // sector spans [-1.3, 0], leading edge at 0
  float trail = exp(a * 2.3);
  float r = length(vPos.xy) / 1.5;
  float edge = exp(a * 30.0);
  vec3 col = colorA * (trail * (0.75 - 0.35 * r) + edge * 0.9) + colorC * edge * 0.5;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const scope = new THREE.Group();
  scope.rotation.x = -0.62;
  group.add(scope);

  // Glass dish
  const dishGeo = new THREE.CylinderGeometry(1.56, 1.56, 0.06, 64);
  const dishMat = makeSolid(uniforms, { glass: true });
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.rotation.x = Math.PI / 2;
  dish.position.z = -0.06;
  scope.add(dish);

  // Range rings
  const ringGeos = [];
  const ringMat = makeFlat(uniforms);
  for (const r of [0.5, 1.0, 1.5]) {
    const g = new THREE.TorusGeometry(r, r === 1.5 ? 0.045 : 0.018, 8, 96);
    const m = new THREE.Mesh(g, ringMat);
    scope.add(m);
    ringGeos.push(g);
  }
  // Cross-hair rails
  const railGeo = new THREE.BoxGeometry(3.0, 0.016, 0.016);
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(railGeo, ringMat);
    m.rotation.z = (i * Math.PI) / 2;
    scope.add(m);
  }

  // Sweep sector (leading edge at local +X, trailing behind to -1.3 rad)
  const sweepGeo = sectorGeometry(0.05, 1.5, -1.3, 1.3, 32);
  const sweepMat = new THREE.ShaderMaterial({ uniforms, vertexShader: HUD_VERT, fragmentShader: SWEEP_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const sweep = new THREE.Mesh(sweepGeo, sweepMat);
  sweep.position.z = 0.02;
  sweep.renderOrder = 5;
  scope.add(sweep);

  // Rim ticks
  const tickGeo = new THREE.BoxGeometry(0.03, 0.14, 0.03);
  const ticks = new THREE.InstancedMesh(tickGeo, ringMat, 48);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    p.set(Math.cos(a) * 1.68, Math.sin(a) * 1.68, 0);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    s.set(1, i % 4 === 0 ? 1.6 : 0.8, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  scope.add(ticks);

  // Blips
  const rng = hudRng(909);
  const blipGeo = new THREE.SphereGeometry(0.065, 14, 10);
  const blipMat = makeFlat(uniforms, { additive: true });
  const blips = [];
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.35 + rng() * 1.05;
    const m = new THREE.Mesh(blipGeo, blipMat);
    m.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.05);
    m.renderOrder = 6;
    scope.add(m);
    blips.push({ mesh: m, angle: a });
  }

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      const sw = t * sp * 1.5;
      sweep.rotation.z = sw;
      for (let i = 0; i < blips.length; i++) {
        const b = blips[i];
        const d = Math.cos(sw - b.angle);
        const hit = Math.pow(Math.max(0, d), 10);
        b.mesh.scale.setScalar(0.7 + 1.5 * hit);
      }
    },
    dispose() {
      [dishGeo, railGeo, sweepGeo, tickGeo, blipGeo].concat(ringGeos).forEach((g) => g && g.dispose());
      [dishMat, ringMat, sweepMat, blipMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 10 · Tactical Crosshair (hud) ----------
const __m10 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 10 · Tactical Crosshair · Sci-Fi HUD & Reticles

const meta = {
  "num": 10,
  "id": "tactical-crosshair",
  "name": "Tactical Crosshair",
  "category": "hud",
  "kind": "mesh",
  "tags": ["hud", "reticle", "crosshair", "brackets", "sci-fi"],
  "description": "A 3D tactical reticle: four L-shaped corner brackets that breathe in and out with the spread param, a rotating 36-tick outer dial, four range ticks, a counter-rotating diamond and a bright centre pip — all emissive bars, zero textures.",
  "params": {
    "colorA": { "type": "color", "default": "#7dd3fc", "label": "Reticle colour" },
    "colorB": { "type": "color", "default": "#0c4a6e", "label": "Dim parts" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Centre pip" },
    "spread": { "type": "float", "default": 1.0, "min": 0.4, "max": 1.6, "step": 0.02, "label": "Bracket spread" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Dial speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Sky Reticle": { "colorA": "#7dd3fc", "colorB": "#0c4a6e", "colorC": "#f0f9ff" },
    "Amber Ops": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Crimson Lock": { "colorA": "#fb7185", "colorB": "#7f1d1d", "colorC": "#ffe4e6" },
    "Ghost Mint": { "colorA": "#6ee7b7", "colorB": "#064e3b", "colorC": "#ecfdf5" }
  },
  "demo": { "camera": [0, 0.35, 5.6], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const mainMat = makeFlat(uniforms);
  const dimMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.55 } }));
  const pipMat = makeFlat(uniforms, { additive: true });

  // Corner brackets (4 L shapes = 8 bars), positioned by JS each frame
  const armL = new THREE.BoxGeometry(0.52, 0.055, 0.06);
  const armH = new THREE.BoxGeometry(0.055, 0.52, 0.06);
  const brackets = [];
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      const g = new THREE.Group();
      const a = new THREE.Mesh(armL, mainMat);
      a.position.set(-sx * 0.26, 0, 0);
      const b = new THREE.Mesh(armH, mainMat);
      b.position.set(0, -sy * 0.26, 0);
      g.add(a, b);
      group.add(g);
      brackets.push({ g, sx, sy });
    }
  }

  // Outer tick dial (36 ticks)
  const dial = new THREE.Group();
  const tickGeo = new THREE.BoxGeometry(0.024, 0.12, 0.04);
  const ticks = new THREE.InstancedMesh(tickGeo, dimMat, 36);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    p.set(Math.cos(a) * 1.36, Math.sin(a) * 1.36, -0.02);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    s.set(1, i % 3 === 0 ? 1.7 : 0.8, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  dial.add(ticks);
  group.add(dial);

  // Outer dial ring
  const ringGeo = new THREE.TorusGeometry(1.52, 0.018, 6, 96);
  const ring = new THREE.Mesh(ringGeo, dimMat);
  group.add(ring);

  // Range ticks along axes
  const rtickGeo = new THREE.BoxGeometry(0.03, 0.16, 0.04);
  for (let i = 0; i < 4; i++) {
    for (const r of [0.62, 0.86]) {
      const t = i * (Math.PI / 2);
      const m = new THREE.Mesh(rtickGeo, mainMat);
      m.position.set(Math.cos(t) * r, Math.sin(t) * r, 0);
      m.rotation.z = t - Math.PI / 2;
      group.add(m);
    }
  }
  // Axis dashes (4 long) — crosshair lines leaving a centre gap
  const dashGeo = new THREE.BoxGeometry(0.5, 0.03, 0.04);
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2);
    const m = new THREE.Mesh(dashGeo, dimMat);
    m.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0);
    m.rotation.z = a;
    group.add(m);
  }

  // Diamond that counter-rotates
  const diamond = new THREE.Group();
  const dmGeo = new THREE.BoxGeometry(0.62, 0.045, 0.05);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(dmGeo, mainMat);
    const a = i * (Math.PI / 2) + Math.PI / 4;
    m.position.set(Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0.02);
    m.rotation.z = a + Math.PI / 2;
    diamond.add(m);
  }
  group.add(diamond);

  // Centre ring + pip
  const cRingGeo = new THREE.TorusGeometry(0.14, 0.025, 8, 48);
  const cRing = new THREE.Mesh(cRingGeo, mainMat);
  group.add(cRing);
  const pipGeo = new THREE.SphereGeometry(0.055, 14, 10);
  const pip = new THREE.Mesh(pipGeo, pipMat);
  group.add(pip);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      const spread = 1.35 * uniforms.spread.value * (1 + 0.045 * Math.sin(t * sp * 1.8));
      for (const b of brackets) b.g.position.set(b.sx * spread, b.sy * spread, 0);
      dial.rotation.z = t * sp * 0.28;
      diamond.rotation.z = -t * sp * 0.9;
      cRing.rotation.z = t * sp * 0.5;
      pip.scale.setScalar(1 + 0.25 * Math.sin(t * sp * 5.0));
    },
    dispose() {
      [armL, armH, tickGeo, ringGeo, rtickGeo, dashGeo, dmGeo, cRingGeo, pipGeo].forEach((g) => g && g.dispose());
      [mainMat, dimMat, pipMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 11 · Orbital Telemetry Ring (hud) ----------
const __m11 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 11 · Orbital Telemetry Ring · Sci-Fi HUD & Reticles

const meta = {
  "num": 11,
  "id": "orbital-telemetry-ring",
  "name": "Orbital Telemetry Ring",
  "category": "hud",
  "kind": "mesh",
  "tags": ["hud", "orbit", "telemetry", "satellite", "sci-fi"],
  "description": "Three tilted orbital rings around a wireframe telemetry core: each ring carries a satellite sphere moving at its own angular rate, with a 40-tick outer compass ring, a glowing planet core and slowly precessing orbital planes.",
  "params": {
    "colorA": { "type": "color", "default": "#38bdf8", "label": "Orbit colour" },
    "colorB": { "type": "color", "default": "#1e3a8a", "label": "Core / dim" },
    "colorC": { "type": "color", "default": "#fef9c3", "label": "Satellites" },
    "tilt": { "type": "float", "default": 1.0, "min": 0.2, "max": 1.8, "step": 0.05, "label": "Orbital tilt" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Orbit speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Orbital Blue": { "colorA": "#38bdf8", "colorB": "#1e3a8a", "colorC": "#fef9c3" },
    "Solar Amber": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fffbeb" },
    "Alien Violet": { "colorA": "#c084fc", "colorB": "#3b0764", "colorC": "#f5f3ff" },
    "Ion Teal": { "colorA": "#2dd4bf", "colorB": "#134e4a", "colorC": "#f0fdfa" }
  },
  "demo": { "camera": [0, 1.2, 5.2], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const sys = new THREE.Group();
  group.add(sys);

  // Core: glass sphere + wireframe shell
  const coreGeo = new THREE.SphereGeometry(0.36, 24, 16);
  const core = new THREE.Mesh(coreGeo, makeSolid(uniforms, { glass: true }));
  sys.add(core);
  const wireGeo = new THREE.SphereGeometry(0.4, 16, 10);
  const wire = new THREE.Mesh(wireGeo, makeFlat(uniforms, { wireframe: true }));
  sys.add(wire);
  const glowGeo = new THREE.SphereGeometry(0.2, 14, 10);
  const glowMat = makeFlat(uniforms, { additive: true });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  sys.add(glow);

  // Orbits
  const defs = [
    { r: 1.05, rx: 1.15, rz: 0.3, rate: 1.3, tube: 0.022 },
    { r: 1.34, rx: -0.7, rz: 0.75, rate: -0.95, tube: 0.02 },
    { r: 1.62, rx: 0.35, rz: -1.0, rate: 0.7, tube: 0.018 },
  ];
  const orbitRingMat = makeFlat(uniforms);
  const satGeo = new THREE.SphereGeometry(0.075, 14, 10);
  const satMat = makeFlat(uniforms, { additive: true });
  const orbits = [];
  const geos = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const pivot = new THREE.Group();
    pivot.rotation.x = d.rx;
    pivot.rotation.z = d.rz;
    sys.add(pivot);
    const tg = new THREE.TorusGeometry(d.r, d.tube, 6, 96);
    const ring = new THREE.Mesh(tg, orbitRingMat);
    pivot.add(ring);
    geos.push(tg);
    // Tick markers on the ring (4 per orbit)
    const markGeo = new THREE.BoxGeometry(0.05, 0.13, 0.04);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const m = new THREE.Mesh(markGeo, orbitRingMat);
      m.position.set(Math.cos(a) * d.r, Math.sin(a) * d.r, 0);
      m.rotation.z = a - Math.PI / 2;
      pivot.add(m);
    }
    const sat = new THREE.Mesh(satGeo, satMat);
    pivot.add(sat);
    orbits.push({ pivot, sat, d, phase: i * 2.1 });
  }

  // Outer compass dial
  const dial = new THREE.Group();
  const tickGeo = new THREE.BoxGeometry(0.025, 0.13, 0.035);
  const dialMat = makeFlat(uniforms);
  const ticks = new THREE.InstancedMesh(tickGeo, dialMat, 40);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    p.set(Math.cos(a) * 2.05, Math.sin(a) * 2.05, 0);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    s.set(1, i % 5 === 0 ? 1.8 : 0.8, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  dial.add(ticks);
  sys.add(dial);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      for (const o of orbits) {
        const a = t * sp * o.d.rate + o.phase;
        o.sat.position.set(Math.cos(a) * o.d.r, Math.sin(a) * o.d.r, 0);
        o.sat.scale.setScalar(1 + 0.2 * Math.sin(t * 4 + o.phase));
      }
      sys.rotation.y = Math.sin(t * sp * 0.3) * 0.28;
      for (let i = 0; i < orbits.length; i++) {
        orbits[i].pivot.rotation.x = defs[i].rx + Math.sin(t * sp * 0.4 + i) * 0.18 * uniforms.tilt.value;
      }
      dial.rotation.z = -t * sp * 0.2;
      wire.rotation.y = t * sp * 0.3;
      glow.scale.setScalar(1 + 0.25 * Math.sin(t * 3.0));
    },
    dispose() {
      [coreGeo, wireGeo, glowGeo, satGeo, tickGeo].concat(geos).forEach((g) => g && g.dispose());
      [core.material, wire.material, glowMat, orbitRingMat, satMat, dialMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 12 · Hex Shield Status (hud) ----------
const __m12 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 12 · Hex Shield Status · Sci-Fi HUD & Reticles

const meta = {
  "num": 12,
  "id": "hex-shield-status",
  "name": "Hex Shield Status",
  "category": "hud",
  "kind": "instanced",
  "tags": ["hud", "shield", "hex", "instancing", "sci-fi", "status"],
  "description": "A hexagonal energy shield built from 37 instanced hex cells (radius-3 hex grid): a ripple pulse travels outward from the centre, the charge param sets how much of the plate stays lit, and a 6-sided emissive rim frames the shield.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Shield colour" },
    "colorB": { "type": "color", "default": "#0e3a5a", "label": "Cell base" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Ripple highlight" },
    "charge": { "type": "float", "default": 0.82, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Shield charge" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Ripple speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Cyan Shield": { "colorA": "#22d3ee", "colorB": "#0e3a5a", "colorC": "#f0f9ff" },
    "Amber Barrier": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Violet Ward": { "colorA": "#a78bfa", "colorB": "#312e81", "colorC": "#f5f3ff" },
    "Emerald Guard": { "colorA": "#34d399", "colorB": "#065f46", "colorC": "#ecfdf5" }
  },
  "demo": { "camera": [0, 0.9, 5.4], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const HEX_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uCharge;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec2 aCell;   // xy position
attribute float aDist;  // radial distance 0..1
varying float vDist;
varying float vLit;
varying float vRipple;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float t = uTime * uSpeed;
  float ripple = fract(t * 0.35);
  float wave = exp(-pow((aDist - ripple) * 5.5, 2.0));
  float lit = step(aDist, uCharge * 1.02 + 0.02);
  float h = 0.05 + 0.22 * wave * lit + 0.10 * lit;
  vec3 p = position * vec3(1.0, 1.0, 1.0);
  p.z *= h / 0.05;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vDist = aDist;
  vLit = lit;
  vRipple = wave * lit;
  gl_Position = projectionMatrix * mv;
}
`;

const HEX_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vDist;
varying float vLit;
varying float vRipple;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 1.8);
  vec3 base = mix(colorB * 0.8, colorA, 0.20 + 0.22 * ndv);
  vec3 col = mix(colorB * 0.22, base, vLit);
  col += colorA * fres * 0.30 * vLit;
  col += colorC * vRipple * 0.32;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const plate = new THREE.Group();
  plate.rotation.x = -0.12;
  group.add(plate);

  // Build hex grid axial coordinates within radius 3
  const cells = [];
  const R = 3;
  for (let q = -R; q <= R; q++) {
    for (let r = -R; r <= R; r++) {
      if (Math.abs(q + r) > R) continue;
      cells.push([q, r]);
    }
  }
  const N = cells.length;
  const size = 0.34;         // centre-to-centre spacing
  const rad = 0.19;          // cell radius
  const baseGeo = new THREE.CylinderGeometry(rad, rad, 0.05, 6, 1, false);
  baseGeo.rotateX(Math.PI / 2);
  baseGeo.translate(0, 0, 0.025);
  const geo = baseGeo.clone();
  const aCell = new Float32Array(N * 2);
  const aDist = new Float32Array(N);
  const maxD = R * size * 1.75;
  const matrices = [];
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const q = cells[i][0], r = cells[i][1];
    const x = size * (q + r / 2) * 1.0;
    const y = size * r * 0.866 * 1.0;
    aCell[i * 2] = x; aCell[i * 2 + 1] = y;
    const d = Math.sqrt(x * x + y * y) / maxD;
    aDist[i] = Math.min(1, d);
    m4.makeTranslation(x, y, 0);
    matrices.push(m4.clone());
  }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(aCell, 2));
  geo.setAttribute('aDist', new THREE.InstancedBufferAttribute(aDist, 1));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: HEX_VERT, fragmentShader: HEX_FRAG });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false;
  for (let i = 0; i < N; i++) mesh.setMatrixAt(i, matrices[i]);
  mesh.instanceMatrix.needsUpdate = true;
  plate.add(mesh);

  // Hex rim (6-sided ring) + glass backing
  const rimGeo = new THREE.RingGeometry(1.72, 1.84, 6, 1);
  const rim = new THREE.Mesh(rimGeo, makeFlat(uniforms));
  rim.rotation.z = Math.PI / 6;
  rim.position.z = -0.02;
  rim.renderOrder = 3;
  plate.add(rim);
  const backGeo = new THREE.CylinderGeometry(1.7, 1.7, 0.05, 6, 1);
  backGeo.rotateX(Math.PI / 2);
  const back = new THREE.Mesh(backGeo, makeSolid(uniforms, { glass: true }));
  back.rotation.z = Math.PI / 6;
  back.position.z = -0.08;
  plate.add(back);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      group.rotation.y = Math.sin(t * sp * 0.35) * 0.22;
      group.rotation.x = Math.sin(t * sp * 0.27) * 0.06;
    },
    dispose() {
      [baseGeo, geo, rimGeo, backGeo].forEach((g) => g && g.dispose());
      [mat, rim.material, back.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 13 · Target Lock Brackets (hud) ----------
const __m13 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 13 · Target Lock Brackets · Sci-Fi HUD & Reticles

const meta = {
  "num": 13,
  "id": "target-lock-brackets",
  "name": "Target Lock Brackets",
  "category": "hud",
  "kind": "mesh",
  "tags": ["hud", "target", "lock", "brackets", "reticle", "sci-fi"],
  "description": "A 3D target-lock reticle: four chunky corner brackets close in on the target as the lock param rises, a diamond frame rotates around the centre, a dashed bearing ring spins, and the centre pip flashes as the lock completes.",
  "params": {
    "colorA": { "type": "color", "default": "#fb923c", "label": "Bracket colour" },
    "colorB": { "type": "color", "default": "#7c2d12", "label": "Dim parts" },
    "colorC": { "type": "color", "default": "#fffbeb", "label": "Lock flash" },
    "lock": { "type": "float", "default": 0.72, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Lock progress" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Acquire speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Amber Lock": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#fffbeb" },
    "Cyan Target": { "colorA": "#22d3ee", "colorB": "#0e3a5a", "colorC": "#ecfeff" },
    "Red Alert": { "colorA": "#f43f5e", "colorB": "#7f1d1d", "colorC": "#fff1f2" },
    "Lime Scan": { "colorA": "#a3e635", "colorB": "#365314", "colorC": "#f7fee7" }
  },
  "demo": { "camera": [0, 0.45, 5.5], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const mainMat = makeFlat(uniforms);
  const dimMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.5 } }));
  const flashMat = makeFlat(uniforms, { additive: true });

  // Corner brackets
  const armGeo = new THREE.BoxGeometry(0.55, 0.085, 0.07);
  const brackets = [];
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      const g = new THREE.Group();
      const a = new THREE.Mesh(armGeo, mainMat);
      a.position.set(-sx * 0.275, 0, 0);
      const b = new THREE.Mesh(armGeo, mainMat);
      b.rotation.z = Math.PI / 2;
      b.position.set(0, -sy * 0.275, 0);
      g.add(a, b);
      group.add(g);
      brackets.push({ g, sx, sy });
    }
  }

  // Rotating diamond frame
  const diamond = new THREE.Group();
  const dmGeo = new THREE.BoxGeometry(1.15, 0.03, 0.04);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(dmGeo, dimMat);
    const a = i * (Math.PI / 2) + Math.PI / 4;
    m.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.01);
    m.rotation.z = a + Math.PI / 2;
    diamond.add(m);
  }
  group.add(diamond);

  // Dashed bearing ring
  const dial = new THREE.Group();
  const tickGeo = new THREE.BoxGeometry(0.025, 0.16, 0.035);
  const ticks = new THREE.InstancedMesh(tickGeo, dimMat, 24);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    p.set(Math.cos(a) * 1.32, Math.sin(a) * 1.32, -0.02);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    s.set(1, i % 6 === 0 ? 1.8 : 0.9, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  dial.add(ticks);
  group.add(dial);

  // Lock ring + pip
  const lockRingGeo = new THREE.TorusGeometry(0.4, 0.03, 8, 48);
  const lockRing = new THREE.Mesh(lockRingGeo, mainMat);
  group.add(lockRing);
  const pipGeo = new THREE.SphereGeometry(0.07, 14, 10);
  const pip = new THREE.Mesh(pipGeo, flashMat);
  group.add(pip);
  const glowGeo = new THREE.SphereGeometry(0.22, 14, 10);
  const glow = new THREE.Mesh(glowGeo, makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.28 } }), { additive: true }));
  group.add(glow);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      const lock = Math.max(0, Math.min(1, uniforms.lock.value));
      const pulse = 0.5 + 0.5 * Math.sin(t * sp * 2.0);
      const r = 1.5 - 0.78 * lock * (0.72 + 0.28 * pulse);
      for (const b of brackets) b.g.position.set(b.sx * r, b.sy * r, 0);
      diamond.rotation.z = t * sp * 0.5;
      diamond.scale.setScalar(0.78 + 0.3 * lock);
      dial.rotation.z = -t * sp * 0.3;
      lockRing.scale.setScalar(0.8 + 0.45 * pulse + 0.3 * lock);
      lockRing.rotation.z = t * sp * 0.7;
      const hit = Math.pow(lock, 6) * (0.5 + 0.5 * Math.sin(t * sp * 7.0));
      pip.scale.setScalar(0.9 + 0.9 * hit);
      glow.scale.setScalar(0.6 + 0.9 * hit + 0.1 * Math.sin(t * 5.0));
    },
    dispose() {
      [armGeo, dmGeo, tickGeo, lockRingGeo, pipGeo, glowGeo].forEach((g) => g && g.dispose());
      [mainMat, dimMat, flashMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 14 · Energy Capacitor Bar (hud) ----------
const __m14 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 14 · Energy Capacitor Bar · Sci-Fi HUD & Reticles

const meta = {
  "num": 14,
  "id": "energy-capacitor-bar",
  "name": "Energy Capacitor Bar",
  "category": "hud",
  "kind": "instanced",
  "tags": ["hud", "energy", "capacitor", "bar", "level", "sci-fi"],
  "description": "A vertical 3D energy capacitor: 14 instanced energy cells inside a glass tube that light up to the level param with a travelling plasma wave, framed by four corner rails and a top/bottom cap, with an emissive charge line on the side.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Energy colour" },
    "colorB": { "type": "color", "default": "#0c4a6e", "label": "Empty cell" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Wave highlight" },
    "level": { "type": "float", "default": 0.72, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Charge level" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Plasma speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Plasma Cell": { "colorA": "#22d3ee", "colorB": "#0c4a6e", "colorC": "#f0f9ff" },
    "Ion Blue": { "colorA": "#818cf8", "colorB": "#1e1b4b", "colorC": "#eef2ff" },
    "Solar Cell": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#fff7ed" },
    "Toxic Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#f0fdf4" }
  },
  "demo": { "camera": [0.9, 0.5, 5.1], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const CELL_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uLevel;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute float aIdx;   // 0..1 from bottom to top
varying float vIdx;
varying float vLit;
varying float vWave;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float t = uTime * uSpeed;
  float lit = step(vIdx, uLevel);
  float edge = exp(-abs(vIdx - uLevel) * 22.0);
  float wave = 0.5 + 0.5 * sin(vIdx * 24.0 - t * 5.0);
  vec3 p = position * vec3(1.0 + 0.05 * lit, 1.0, 1.0 + 0.05 * lit);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vIdx = aIdx;
  vLit = lit;
  vWave = wave * lit + edge;
  gl_Position = projectionMatrix * mv;
}
`;

const CELL_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vIdx;
varying float vLit;
varying float vWave;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 1.8);
  vec3 litCol = mix(colorA, colorC, 0.05 + 0.28 * vWave) * (0.68 + 0.28 * ndv);
  vec3 col = mix(colorB * (0.35 + 0.3 * ndv), litCol, vLit);
  col += colorC * fres * (0.18 * vLit + 0.2 * vWave);
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const N = 14;
  const cellH = 0.13;
  const gap = 0.035;
  const totalH = N * cellH + (N - 1) * gap;
  const baseGeo = new THREE.BoxGeometry(0.62, cellH, 0.62);
  const geo = baseGeo.clone();
  const idx = new Float32Array(N);
  for (let i = 0; i < N; i++) idx[i] = (i + 0.5) / N;
  geo.setAttribute('aIdx', new THREE.InstancedBufferAttribute(idx, 1));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: CELL_VERT, fragmentShader: CELL_FRAG });
  const cells = new THREE.InstancedMesh(geo, mat, N);
  cells.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    m4.makeTranslation(0, -totalH / 2 + cellH / 2 + i * (cellH + gap), 0);
    cells.setMatrixAt(i, m4);
  }
  cells.instanceMatrix.needsUpdate = true;
  group.add(cells);

  // Inner back plate (behind the cells)
  const tubeGeo = new THREE.BoxGeometry(0.78, totalH + 0.1, 0.08);
  const tube = new THREE.Mesh(tubeGeo, makeSolid(uniforms, { glass: true }));
  tube.position.z = -0.36;
  group.add(tube);
  // Caps
  const capMat = makeFlat(uniforms);
  const capGeo = new THREE.BoxGeometry(0.94, 0.07, 0.94);
  for (const sy of [-1, 1]) {
    const c = new THREE.Mesh(capGeo, capMat);
    c.position.y = sy * (totalH / 2 + 0.13);
    group.add(c);
  }
  // Corner rails
  const railGeo = new THREE.BoxGeometry(0.045, totalH + 0.3, 0.045);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const r = new THREE.Mesh(railGeo, capMat);
    r.position.set(sx * 0.42, 0, sz * 0.42);
    group.add(r);
  }
  // Side level gauge: 26 ticks + fill bar
  const gauge = new THREE.Group();
  gauge.position.x = 0.72;
  const tickGeo = new THREE.BoxGeometry(0.16, 0.02, 0.03);
  for (let i = 0; i < 13; i++) {
    const tk = new THREE.Mesh(tickGeo, capMat);
    tk.position.set(0, -totalH / 2 + (i / 12) * totalH, 0);
    gauge.add(tk);
  }
  const fillGeo = new THREE.BoxGeometry(0.07, 1.0, 0.04);
  fillGeo.translate(0, 0.5, 0);
  const fill = new THREE.Mesh(fillGeo, makeFlat(uniforms, { additive: true }));
  fill.position.set(0.16, -totalH / 2, 0);
  gauge.add(fill);
  group.add(gauge);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      const lv = Math.max(0, Math.min(1, uniforms.level.value));
      fill.scale.y = Math.max(0.001, lv * totalH);
      group.rotation.y = Math.sin(t * sp * 0.5) * 0.42;
      group.rotation.x = Math.sin(t * sp * 0.37) * 0.06;
    },
    dispose() {
      [baseGeo, geo, tubeGeo, capGeo, railGeo, tickGeo, fillGeo].forEach((g) => g && g.dispose());
      [mat, tube.material, capMat, fill.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 15 · Flight Pitch Ladder (hud) ----------
const __m15 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 15 · Flight Pitch Ladder · Sci-Fi HUD & Reticles

const meta = {
  "num": 15,
  "id": "flight-pitch-ladder",
  "name": "Flight Pitch Ladder",
  "category": "hud",
  "kind": "mesh",
  "tags": ["hud", "flight", "pitch", "ladder", "horizon", "sci-fi"],
  "description": "A 3D aircraft head-up display pitch ladder: eleven split rungs that scroll vertically with the pitch param, a wider horizon rung, a fixed V-shaped aircraft chevron, a rolling 21-tick bank scale at the top and twin side rails.",
  "params": {
    "colorA": { "type": "color", "default": "#5eead4", "label": "Ladder colour" },
    "colorB": { "type": "color", "default": "#115e59", "label": "Dim parts" },
    "colorC": { "type": "color", "default": "#f0fdfa", "label": "Chevron / horizon" },
    "pitch": { "type": "float", "default": 0.15, "min": -1.0, "max": 1.0, "step": 0.01, "label": "Pitch trim" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Bank speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "HUD Teal": { "colorA": "#5eead4", "colorB": "#115e59", "colorC": "#f0fdfa" },
    "Jet Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#dcfce7" },
    "Strike Amber": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Night Violet": { "colorA": "#a78bfa", "colorB": "#312e81", "colorC": "#f5f3ff" }
  },
  "demo": { "camera": [0.5, 0.35, 5.3], "lookAt": [0, 0.05, 0], "fov": 42, "bg": "#04070e" }
};

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const mainMat = makeFlat(uniforms);
  const dimMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.5 } }));
  const hotMat = makeFlat(uniforms, { additive: true });

  // Ladder (scrolls vertically)
  const ladder = new THREE.Group();
  const rungGeo = new THREE.BoxGeometry(0.72, 0.045, 0.05);
  const horizonGeo = new THREE.BoxGeometry(1.15, 0.07, 0.06);
  const rungs = [];
  for (let i = -5; i <= 5; i++) {
    if (i === 0) continue;
    const y = i * 0.26;
    const g = new THREE.Group();
    const l = new THREE.Mesh(i % 2 === 0 ? rungGeo : rungGeo, dimMat);
    l.position.x = -0.56;
    const r = new THREE.Mesh(rungGeo, dimMat);
    r.position.x = 0.56;
    g.add(l, r);
    // end ticks
    const tickG = new THREE.BoxGeometry(0.04, 0.14, 0.05);
    const tl = new THREE.Mesh(tickG, dimMat); tl.position.set(-0.92, 0, 0);
    const tr = new THREE.Mesh(tickG, dimMat); tr.position.set(0.92, 0, 0);
    g.add(tl, tr);
    g.position.y = y;
    ladder.add(g);
    rungs.push(g);
  }
  // Horizon rung (i = 0)
  const horizon = new THREE.Group();
  const hl = new THREE.Mesh(horizonGeo, mainMat); hl.position.x = -0.85;
  const hr = new THREE.Mesh(horizonGeo, mainMat); hr.position.x = 0.85;
  horizon.add(hl, hr);
  ladder.add(horizon);
  group.add(ladder);

  // Fixed aircraft chevron (V) + centre pip
  const chevGeo = new THREE.BoxGeometry(0.42, 0.06, 0.06);
  const chL = new THREE.Mesh(chevGeo, hotMat); chL.position.set(-0.17, -0.04, 0.02); chL.rotation.z = -0.45;
  const chR = new THREE.Mesh(chevGeo, hotMat); chR.position.set(0.17, -0.04, 0.02); chR.rotation.z = 0.45;
  group.add(chL, chR);
  const pipGeo = new THREE.SphereGeometry(0.045, 12, 8);
  const pip = new THREE.Mesh(pipGeo, hotMat);
  pip.position.z = 0.03;
  group.add(pip);
  const ringGeo = new THREE.TorusGeometry(0.13, 0.02, 8, 40);
  const ring = new THREE.Mesh(ringGeo, mainMat);
  ring.position.z = 0.02;
  group.add(ring);

  // Bank scale arc at the top (rolls)
  const bank = new THREE.Group();
  bank.position.y = 0.95;
  const tickGeo = new THREE.BoxGeometry(0.028, 0.12, 0.035);
  const ticks = new THREE.InstancedMesh(tickGeo, mainMat, 21);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 21; i++) {
    const a = (-58 + (i * 116) / 20) * Math.PI / 180;
    p.set(Math.sin(a) * 0.55, Math.cos(a) * 0.55, 0);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -a);
    s.set(1, i === 10 ? 2.0 : i % 5 === 0 ? 1.4 : 0.8, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  bank.add(ticks);
  const bankRingGeo = new THREE.TorusGeometry(0.66, 0.02, 6, 64, 2.0);
  const bankRing = new THREE.Mesh(bankRingGeo, dimMat);
  bankRing.rotation.z = Math.PI / 2 - 1.0;
  bank.add(bankRing);
  group.add(bank);
  const bankPivot = new THREE.Group();
  bankPivot.position.y = -1.42;
  const carGeo = new THREE.BoxGeometry(0.05, 0.18, 0.04);
  const car = new THREE.Mesh(carGeo, mainMat);
  bankPivot.add(car);
  bankPivot.rotation.z = 0; // rotates with roll
  bankPivot.position.y = -1.42;
  group.add(bankPivot);

  // Side rails
  const railGeo = new THREE.BoxGeometry(0.04, 1.1, 0.04);
  for (const sx of [-1.55, 1.55]) for (const sy of [-0.62, 0.62]) {
    const rmesh = new THREE.Mesh(railGeo, dimMat);
    rmesh.position.set(sx, sy, 0);
    group.add(rmesh);
  }

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      const roll = Math.sin(t * sp * 0.7) * 0.5;
      const pitch = uniforms.pitch.value + Math.sin(t * sp * 0.45) * 0.22;
      ladder.position.y = pitch * 0.85;
      // shift rung spacing with pitch for a perspective feel
      for (let i = 0; i < rungs.length; i++) {
        rungs[i].scale.x = 1 - Math.min(0.35, Math.abs(rungs[i].position.y + ladder.position.y) * 0.12);
      }
      ladder.rotation.z = roll * 0.25;
      bank.rotation.z = roll;
      bankPivot.rotation.z = -roll * 0.85;
      pip.scale.setScalar(1 + 0.2 * Math.sin(t * 4.0));
      group.rotation.y = Math.sin(t * sp * 0.3) * 0.14;
    },
    dispose() {
      [rungGeo, horizonGeo, chevGeo, pipGeo, ringGeo, tickGeo, bankRingGeo, carGeo, railGeo].forEach((g) => g && g.dispose());
      [mainMat, dimMat, hotMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 16 · Biometric Waveform Panel (hud) ----------
const __m16 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 16 · Biometric Waveform Panel · Sci-Fi HUD & Reticles

const meta = {
  "num": 16,
  "id": "biometric-waveform-panel",
  "name": "Biometric Waveform Panel",
  "category": "hud",
  "kind": "mesh",
  "tags": ["hud", "biometric", "ecg", "waveform", "monitor", "sci-fi"],
  "description": "A glass biometric monitor: a 160-segment ECG ribbon scrolls across a graticule inside a fresnel glass slab, with a bpm-driven heartbeat pulse orb, progress rail and emissive bezel — the ECG shape is computed in the vertex shader from Gaussian beats.",
  "params": {
    "colorA": { "type": "color", "default": "#34d399", "label": "Waveform colour" },
    "colorB": { "type": "color", "default": "#064e3b", "label": "Glass tint" },
    "colorC": { "type": "color", "default": "#ecfdf5", "label": "Beat highlight" },
    "bpm": { "type": "float", "default": 72, "min": 30, "max": 180, "step": 1, "label": "Heart rate (BPM)" },
    "amp": { "type": "float", "default": 1.0, "min": 0.4, "max": 1.6, "step": 0.05, "label": "Amplitude" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Vital Green": { "colorA": "#34d399", "colorB": "#064e3b", "colorC": "#ecfdf5" },
    "Code Red": { "colorA": "#fb7185", "colorB": "#7f1d1d", "colorC": "#fff1f2" },
    "Pulse Blue": { "colorA": "#38bdf8", "colorB": "#0c4a6e", "colorC": "#e0f2fe" },
    "Amber Vital": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fffbeb" }
  },
  "demo": { "camera": [0.55, 0.35, 5.2], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const ECG_GLSL = `
float ecgG(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }
float ecgShape(float c) {
  return 0.16 * ecgG(c, 0.15, 0.045)
       - 0.16 * ecgG(c, 0.33, 0.020)
       + 1.00 * ecgG(c, 0.365, 0.013)
       - 0.42 * ecgG(c, 0.398, 0.018)
       + 0.26 * ecgG(c, 0.58, 0.070)
       - 0.05 * ecgG(c, 0.88, 0.080);
}
`;

const WAVE_VERT = `
uniform float uTime;
uniform float uBpm;
uniform float uAmp;
varying vec2 vUv;
${HUD_GLSL}
${ECG_GLSL}
void main() {
  vUv = uv;
  float c = fract(uv.x * 2.1 - uTime * (uBpm / 60.0) * 0.42);
  float s = ecgShape(c) * 0.52 * uAmp;
  vec3 p = position;
  p.y = s + (uv.y - 0.5) * 0.075;
  p.z = uv.y * 0.012;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const WAVE_FRAG = `
uniform vec3 colorA;
uniform vec3 colorC;
uniform float uGlow;
varying vec2 vUv;
${HUD_GLSL}
void main() {
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = pow(1.0 - d, 2.0);
  vec3 col = colorA * (0.55 + 1.25 * core) + colorC * pow(1.0 - d, 5.0) * 0.95;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const card = new THREE.Group();
  group.add(card);

  // Glass slab + bezel
  const slabGeo = new THREE.BoxGeometry(3.6, 2.0, 0.1);
  const slabMat = makeSolid(uniforms, { glass: true });
  const slab = new THREE.Mesh(slabGeo, slabMat);
  card.add(slab);
  const bezelMat = makeFlat(uniforms);
  const bH = new THREE.BoxGeometry(3.66, 0.045, 0.05);
  const bV = new THREE.BoxGeometry(0.045, 2.06, 0.05);
  for (const sy of [-1, 1]) {
    const m = new THREE.Mesh(bH, bezelMat); m.position.set(0, sy * 1.0, 0.075); card.add(m);
  }
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(bV, bezelMat); m.position.set(sx * 1.8, 0, 0.075); card.add(m);
  }

  // Graticule
  const gridMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.45 } }));
  const gridGeos = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.BoxGeometry(3.3, 0.012, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(0, -0.62 + i * 0.31, 0.07);
    card.add(m);
    gridGeos.push(g);
  }
  for (let i = 0; i < 13; i++) {
    const g = new THREE.BoxGeometry(0.012, 1.3, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(-1.65 + i * 0.275, 0.0, 0.07);
    card.add(m);
    gridGeos.push(g);
  }

  // ECG ribbon
  const waveGeo = new THREE.PlaneGeometry(3.3, 1.0, 160, 1);
  const waveMat = new THREE.ShaderMaterial({ uniforms, vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const wave = new THREE.Mesh(waveGeo, waveMat);
  wave.position.z = 0.09;
  card.add(wave);

  // Heartbeat pulse orb + ring (left side)
  const orbGeo = new THREE.SphereGeometry(0.11, 16, 12);
  const orbMat = makeFlat(uniforms, { additive: true });
  const orb = new THREE.Mesh(orbGeo, orbMat);
  orb.position.set(-1.42, 0.72, 0.11);
  card.add(orb);
  const ringGeo = new THREE.TorusGeometry(0.2, 0.03, 8, 40);
  const pulseRing = new THREE.Mesh(ringGeo, bezelMat);
  pulseRing.position.set(-1.42, 0.72, 0.1);
  card.add(pulseRing);

  // Progress rail (bottom)
  const railGeo = new THREE.BoxGeometry(3.3, 0.035, 0.04);
  const rail = new THREE.Mesh(railGeo, bezelMat);
  rail.position.set(0, -0.84, 0.08);
  card.add(rail);
  const railFillGeo = new THREE.BoxGeometry(1.0, 0.085, 0.05);
  railFillGeo.translate(0.5, 0, 0);
  const railFill = new THREE.Mesh(railFillGeo, makeFlat(uniforms, { additive: true }));
  railFill.position.set(-1.65, -0.84, 0.09);
  card.add(railFill);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const bpm = Math.max(20, uniforms.bpm.value);
      const beat = (t * bpm) / 60.0;
      const ph = beat - Math.floor(beat);
      const hit = Math.exp(-ph * 7.0);
      orb.scale.setScalar(0.85 + 0.95 * hit);
      pulseRing.scale.setScalar(0.8 + 0.9 * (1 - hit));
      railFill.scale.x = 0.08 + 3.22 * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 0.6)));
      card.rotation.y = Math.sin(t * 0.42) * 0.14;
      card.rotation.x = Math.sin(t * 0.31) * 0.045;
      card.position.y = Math.sin(t * 0.8) * 0.04;
    },
    dispose() {
      [slabGeo, bH, bV, waveGeo, orbGeo, ringGeo, railGeo, railFillGeo].concat(gridGeos).forEach((g) => g && g.dispose());
      [slabMat, bezelMat, gridMat, waveMat, orbMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 17 · Circular Spectrum Ring (audio) ----------
const __m17 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 17 · Circular Spectrum Ring · Audio & Signal Visualizers

const meta = {
  "num": 17,
  "id": "circular-spectrum-ring",
  "name": "Circular Spectrum Ring",
  "category": "audio",
  "kind": "instanced",
  "tags": ["audio", "spectrum", "visualizer", "circular", "music", "instancing"],
  "description": "A 64-bin circular audio spectrum: an instanced ring of radial bars whose heights follow a synthetic frequency spectrum (two travelling harmonics plus a stepped noise floor), driven outward from a glass core ring with gain and speed controls.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Bar colour" },
    "colorB": { "type": "color", "default": "#1e3a8a", "label": "Core / ring" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Peaks" },
    "gain": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Spectrum gain" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Beat speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Neon Aqua": { "colorA": "#22d3ee", "colorB": "#1e3a8a", "colorC": "#f0f9ff" },
    "Sunset EQ": { "colorA": "#fb7185", "colorB": "#7c2d12", "colorC": "#fff7ed" },
    "Violet Beat": { "colorA": "#a78bfa", "colorB": "#312e81", "colorC": "#f5f3ff" },
    "Lime Mix": { "colorA": "#a3e635", "colorB": "#365314", "colorC": "#f7fee7" }
  },
  "demo": { "camera": [0, 1.05, 5.6], "lookAt": [0, 0.25, 0], "fov": 42, "bg": "#04070e" }
};

const BAR_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uGain;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute float aSeed;
varying float vH;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
float specAt(float idx, float t) {
  float a = 0.5 + 0.5 * sin(idx * 0.55 - t * 2.4);
  float b = 0.5 + 0.5 * sin(idx * 1.37 + t * 1.3 + 1.7);
  float c = hudHash11(idx * 7.3 + floor(t * 4.0) * 5.1);
  return clamp(0.22 + 0.65 * a * a * b + 0.18 * c, 0.0, 1.0);
}
void main() {
  float idx = aSeed * 64.0;
  float t = uTime * uSpeed;
  float h = (0.12 + specAt(idx, t) * uGain * 0.95);
  vec3 p = position * vec3(1.0, h, 1.0);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vH = clamp(specAt(idx, t) * uGain, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const BAR_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vH;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  vec3 col = mix(colorB, colorA, 0.35 + 0.65 * vH) * (0.55 + 0.6 * ndv);
  col += colorC * hudSmooth(0.72, 1.0, vH) * 0.85;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const ring = new THREE.Group();
  group.add(ring);
  const N = 64;
  const base = new THREE.BoxGeometry(0.055, 1.0, 0.055);
  base.translate(0, 0.5, 0);
  const geo = base.clone();
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) seeds[i] = (i + 0.5) / N;
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: BAR_VERT, fragmentShader: BAR_FRAG });
  const bars = new THREE.InstancedMesh(geo, mat, N);
  bars.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    p.set(Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0);
    q.setFromAxisAngle(zAxis, a - Math.PI / 2);
    m4.compose(p, q, s);
    bars.setMatrixAt(i, m4);
  }
  bars.instanceMatrix.needsUpdate = true;
  ring.add(bars);

  // Glass core disc + inner ring + outer rim
  const coreGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.08, 64);
  const core = new THREE.Mesh(coreGeo, makeSolid(uniforms, { glass: true }));
  core.rotation.x = Math.PI / 2;
  ring.add(core);
  const rimMat = makeFlat(uniforms);
  const rimGeo = new THREE.TorusGeometry(1.0, 0.03, 8, 96);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  ring.add(rim);
  const rim2Geo = new THREE.TorusGeometry(1.1, 0.022, 8, 96);
  const rim2 = new THREE.Mesh(rim2Geo, rimMat);
  ring.add(rim2);
  const outerGeo = new THREE.TorusGeometry(2.2, 0.018, 6, 120);
  const outer = new THREE.Mesh(outerGeo, rimMat);
  ring.add(outer);
  // Centre orb + halo
  const orbGeo = new THREE.SphereGeometry(0.2, 20, 14);
  const orb = new THREE.Mesh(orbGeo, makeFlat(uniforms, { additive: true }));
  ring.add(orb);
  const haloGeo = new THREE.SphereGeometry(0.42, 20, 14);
  const halo = new THREE.Mesh(haloGeo, makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.22 } }), { additive: true }));
  ring.add(halo);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      ring.rotation.z = t * sp * 0.08;
      orb.scale.setScalar(1 + 0.3 * Math.pow(0.5 + 0.5 * Math.sin(t * sp * 4.0), 4.0));
      halo.scale.setScalar(1 + 0.18 * Math.sin(t * sp * 4.0));
    },
    dispose() {
      [base, geo, coreGeo, rimGeo, rim2Geo, outerGeo, orbGeo, haloGeo].forEach((g) => g && g.dispose());
      [mat, core.material, rimMat, orb.material, halo.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 18 · Equalizer Tower Array (audio) ----------
const __m18 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 18 · Equalizer Tower Array · Audio & Signal Visualizers

const meta = {
  "num": 18,
  "id": "equalizer-tower-array",
  "name": "Equalizer Tower Array",
  "category": "audio",
  "kind": "instanced",
  "tags": ["audio", "equalizer", "spectrum", "bars", "music", "instancing"],
  "description": "A 16-tower 3D equalizer on a glass stage: every tower is one instanced box whose height follows a bass-heavy synthetic spectrum, shaded with 10 LED-stripe bands and an emissive top cap, with a pixel-grid back wall.",
  "params": {
    "colorA": { "type": "color", "default": "#f472b6", "label": "Tower colour" },
    "colorB": { "type": "color", "default": "#4c1d95", "label": "Base colour" },
    "colorC": { "type": "color", "default": "#fce7f3", "label": "LED caps" },
    "gain": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Gain" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Beat speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Neon Pink": { "colorA": "#f472b6", "colorB": "#4c1d95", "colorC": "#fce7f3" },
    "Club Amber": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Cryo Blue": { "colorA": "#38bdf8", "colorB": "#0c4a6e", "colorC": "#e0f2fe" },
    "Acid Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#dcfce7" }
  },
  "demo": { "camera": [0, 1.95, 5.8], "lookAt": [0, 0.45, 0], "fov": 42, "bg": "#04070e" }
};

const TOWER_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uGain;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute float aSeed;
varying float vH;   // local height 0..1
varying float vAmp; // tower amplitude 0..1
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
float ampAt(float idx, float t) {
  float bass = exp(-idx * 1.15);
  float a = 0.5 + 0.5 * sin(idx * 0.9 + t * 2.6);
  float b = 0.5 + 0.5 * sin(idx * 2.3 - t * 3.4 + 1.2);
  float c = hudHash11(idx * 13.1 + floor(t * 5.0) * 7.3);
  return clamp((0.30 + 0.70 * bass) * (0.35 + 0.5 * a * b + 0.25 * c), 0.0, 1.0);
}
void main() {
  float idx = aSeed * 16.0;
  float t = uTime * uSpeed;
  float a = clamp(ampAt(idx, t) * uGain, 0.06, 1.0);
  float h = 0.14 + a * 1.35;
  vec3 p = position * vec3(1.0, h, 1.0);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vH = position.y;
  vAmp = a;
  gl_Position = projectionMatrix * mv;
}
`;

const TOWER_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vH;
varying float vAmp;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  vec3 n = normalize(vN);
  float ndv = abs(dot(n, normalize(vV)));
  float band = fract(vH * 10.0);
  float led = 1.0 - hudSmooth(0.72, 0.86, band);         // dark seams between LED cells
  vec3 col = mix(colorB, colorA, pow(vH, 0.8)) * (0.55 + 0.55 * ndv) * (0.25 + 0.75 * led);
  col += colorC * hudSmooth(0.90, 1.0, vH) * (0.55 + 0.65 * vAmp);
  col += colorA * pow(vH, 2.0) * 0.18;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const N = 16;
  const base = new THREE.BoxGeometry(0.2, 1.0, 0.28);
  base.translate(0, 0.5, 0);
  const geo = base.clone();
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) seeds[i] = (i + 0.5) / N;
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: TOWER_VERT, fragmentShader: TOWER_FRAG });
  const towers = new THREE.InstancedMesh(geo, mat, N);
  towers.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const x = (i - (N - 1) / 2) * 0.27;
    m4.makeTranslation(x, -0.72, 0);
    towers.setMatrixAt(i, m4);
  }
  towers.instanceMatrix.needsUpdate = true;
  group.add(towers);

  // Glass stage
  const stageGeo = new THREE.BoxGeometry(4.7, 0.08, 1.1);
  const stage = new THREE.Mesh(stageGeo, makeSolid(uniforms, { glass: true }));
  stage.position.y = -0.76;
  group.add(stage);
  // Back wall grid
  const wallMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.4 } }));
  const wallGeos = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BoxGeometry(4.4, 0.012, 0.02);
    const m = new THREE.Mesh(g, wallMat);
    m.position.set(0, -0.7 + i * 0.22, -0.62);
    group.add(m);
    wallGeos.push(g);
  }
  for (let i = 0; i < 17; i++) {
    const g = new THREE.BoxGeometry(0.012, 1.36, 0.02);
    const m = new THREE.Mesh(g, wallMat);
    m.position.set(-2.12 + i * 0.265, 0, -0.62);
    group.add(m);
    wallGeos.push(g);
  }
  // Floor rails
  const railGeo = new THREE.BoxGeometry(4.7, 0.03, 0.04);
  const rail = new THREE.Mesh(railGeo, makeFlat(uniforms));
  rail.position.set(0, -0.71, 0.55);
  group.add(rail);

  return {
    object3D: group,
    uniforms,
    update(t) {
      group.rotation.y = Math.sin(t * 0.3) * 0.07;
    },
    dispose() {
      [base, geo, stageGeo, railGeo].concat(wallGeos).forEach((g) => g && g.dispose());
      [mat, stage.material, wallMat, rail.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 19 · Oscilloscope Ribbon (audio) ----------
const __m19 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 19 · Oscilloscope Ribbon · Audio & Signal Visualizers

const meta = {
  "num": 19,
  "id": "oscilloscope-ribbon",
  "name": "Oscilloscope Ribbon",
  "category": "audio",
  "kind": "mesh",
  "tags": ["audio", "oscilloscope", "waveform", "ribbon", "signal", "scope"],
  "description": "A 3D oscilloscope screen: a 160-segment glowing signal ribbon (three summed harmonics, displaced in the vertex shader) sweeps across a wireframe graticule inside an emissive bezel, with an additive area fill and a moving scan glow.",
  "params": {
    "colorA": { "type": "color", "default": "#4ade80", "label": "Trace colour" },
    "colorB": { "type": "color", "default": "#14532d", "label": "Graticule" },
    "colorC": { "type": "color", "default": "#dcfce7", "label": "Highlight" },
    "freq": { "type": "float", "default": 1.0, "min": 0.4, "max": 2.2, "step": 0.05, "label": "Frequency" },
    "amp": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Amplitude" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Sweep speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Scope Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#dcfce7" },
    "Cyan Trace": { "colorA": "#22d3ee", "colorB": "#0e3a5a", "colorC": "#ecfeff" },
    "Amber Scope": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Magenta CRT": { "colorA": "#f472b6", "colorB": "#500724", "colorC": "#fdf2f8" }
  },
  "demo": { "camera": [0.45, 0.55, 5.4], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const TRACE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform float uFreq;
varying vec2 vUv;
${HUD_GLSL}
void main() {
  vUv = uv;
  float x = uv.x;
  float t = uTime * uSpeed;
  float s = 0.62 * sin(x * 11.0 * uFreq + t * 2.4)
          + 0.28 * sin(x * 26.0 * uFreq - t * 3.7)
          + 0.12 * sin(x * 47.0 * uFreq + t * 5.1);
  vec3 p = position;
  p.y = s * 0.44 * uAmp + (uv.y - 0.5) * 0.085;
  p.z = 0.02 + 0.06 * sin(x * 6.0 + t * 1.2);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const TRACE_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorC;
varying vec2 vUv;
${HUD_GLSL}
void main() {
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = pow(1.0 - d, 2.0);
  vec3 col = colorA * (0.5 + 1.3 * core) + colorC * pow(1.0 - d, 6.0) * 1.0;
  float scan = exp(-pow((fract(vUv.x - uTime * uSpeed * 0.12) - 0.5) * 9.0, 2.0));
  col *= 0.8 + 0.5 * scan;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const screen = new THREE.Group();
  group.add(screen);

  // Screen glass slab
  const slabGeo = new THREE.BoxGeometry(4.3, 2.4, 0.08);
  const slab = new THREE.Mesh(slabGeo, makeSolid(uniforms, { glass: true }));
  screen.add(slab);

  // Graticule
  const gridMat = makeFlat(uniforms);
  const gridGeos = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BoxGeometry(4.0, 0.012, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(0, -0.9 + i * 0.3, 0.055);
    screen.add(m);
    gridGeos.push(g);
  }
  for (let i = 0; i < 13; i++) {
    const g = new THREE.BoxGeometry(0.012, 1.8, 0.02);
    const m = new THREE.Mesh(g, gridMat);
    m.position.set(-2.0 + i * 0.333, 0, 0.055);
    screen.add(m);
    gridGeos.push(g);
  }
  // Bezel
  const bMat = makeFlat(uniforms);
  const bH = new THREE.BoxGeometry(4.42, 0.055, 0.06);
  const bV = new THREE.BoxGeometry(0.055, 2.52, 0.06);
  for (const sy of [-1, 1]) {
    const m = new THREE.Mesh(bH, bMat); m.position.set(0, sy * 1.2, 0.065); screen.add(m);
  }
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(bV, bMat); m.position.set(sx * 2.15, 0, 0.065); screen.add(m);
  }

  // Trace ribbon + additive glow copy slightly behind
  const traceGeo = new THREE.PlaneGeometry(4.0, 1.5, 160, 1);
  const traceMat = new THREE.ShaderMaterial({ uniforms, vertexShader: TRACE_VERT, fragmentShader: TRACE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const trace = new THREE.Mesh(traceGeo, traceMat);
  trace.position.z = 0.085;
  trace.renderOrder = 4;
  screen.add(trace);

  // Centre graticule cross
  const crossGeo = new THREE.BoxGeometry(4.0, 0.02, 0.025);
  const cross = new THREE.Mesh(crossGeo, gridMat);
  cross.position.z = 0.06;
  screen.add(cross);

  return {
    object3D: group,
    uniforms,
    update(t) {
      screen.rotation.y = Math.sin(t * 0.4) * 0.12;
      screen.rotation.x = Math.sin(t * 0.31) * 0.045;
      screen.position.y = Math.sin(t * 0.75) * 0.035;
    },
    dispose() {
      [slabGeo, bH, bV, traceGeo, crossGeo].concat(gridGeos).forEach((g) => g && g.dispose());
      [slab.material, gridMat, bMat, traceMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 20 · Bass Pulse Sphere (audio) ----------
const __m20 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 20 · Bass Pulse Sphere · Audio & Signal Visualizers

const meta = {
  "num": 20,
  "id": "bass-pulse-sphere",
  "name": "Bass Pulse Sphere",
  "category": "audio",
  "kind": "mesh",
  "tags": ["audio", "bass", "pulse", "sphere", "beat", "visualizer"],
  "description": "A bass-reactive sphere: a wireframe shell over a glass core that kicks on every beat (bpm-driven), surrounded by three wobbling sound rings and a 420-point additive particle halo.",
  "params": {
    "colorA": { "type": "color", "default": "#f472b6", "label": "Shell colour" },
    "colorB": { "type": "color", "default": "#312e81", "label": "Core colour" },
    "colorC": { "type": "color", "default": "#fce7f3", "label": "Beat flash" },
    "bpm": { "type": "float", "default": 120, "min": 40, "max": 200, "step": 1, "label": "BPM" },
    "pulse": { "type": "float", "default": 1.0, "min": 0.2, "max": 1.8, "step": 0.05, "label": "Pulse depth" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Club Pink": { "colorA": "#f472b6", "colorB": "#312e81", "colorC": "#fce7f3" },
    "Bass Cyan": { "colorA": "#22d3ee", "colorB": "#0c4a6e", "colorC": "#ecfeff" },
    "Sub Amber": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#fff7ed" },
    "Techno Lime": { "colorA": "#a3e635", "colorB": "#365314", "colorC": "#f7fee7" }
  },
  "demo": { "camera": [0, 0.8, 5.0], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const PT_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorC;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vAlpha;
${HUD_GLSL}
void main() {
  float r = 1.05 + 0.45 * aSeed.w;
  vec3 dir = normalize(aSeed.xyz);
  vec3 p = dir * r;
  p *= 1.0 + 0.06 * sin(uTime * uSpeed * 3.0 + aSeed.w * 30.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((2.0 + 4.0 * aSeed.w) * (4.2 / max(1.0, -mv.z)), 1.0, 22.0);
  vColor = mix(colorA, colorC, pow(aSeed.w, 2.5));
  vAlpha = 0.5 + 0.5 * sin(uTime * uSpeed * 4.0 + aSeed.w * 20.0);
}
`;

const PT_FRAG = `
uniform float uGlow;
varying vec3 vColor;
varying float vAlpha;
${HUD_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;
  float core = 1.0 - hudSmooth(0.0, 0.5, d);
  float a = pow(core, 2.2);
  vec3 col = vColor * (a * 1.1 + pow(core, 7.0) * 0.4) * uGlow * (0.5 + 0.5 * vAlpha);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const ball = new THREE.Group();
  group.add(ball);

  // Glass core + wire shell
  const coreGeo = new THREE.IcosahedronGeometry(0.86, 3);
  const core = new THREE.Mesh(coreGeo, makeSolid(uniforms, { glass: true }));
  ball.add(core);
  const wireGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const wireMat = makeFlat(uniforms, { wireframe: true, additive: true });
  const wire = new THREE.Mesh(wireGeo, wireMat);
  ball.add(wire);
  // Beat glow sphere
  const glowGeo = new THREE.SphereGeometry(0.5, 20, 14);
  const glowMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.35 } }), { additive: true });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  ball.add(glow);

  // Sound rings
  const ringMat = makeFlat(uniforms);
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.TorusGeometry(1.5 + i * 0.32, 0.022, 8, 96);
    const m = new THREE.Mesh(g, ringMat);
    m.rotation.x = Math.PI / 2;
    m.rotation.z = 0;
    ball.add(m);
    rings.push({ mesh: m, geo: g, base: 1.5 + i * 0.32, phase: i * 2.0 });
  }

  // Particle halo
  const rng = hudRng(2020);
  const N = 420;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const th = Math.acos(2 * rng() - 1);
    const ph = rng() * Math.PI * 2;
    seed[i * 4] = Math.sin(th) * Math.cos(ph);
    seed[i * 4 + 1] = Math.cos(th);
    seed[i * 4 + 2] = Math.sin(th) * Math.sin(ph);
    seed[i * 4 + 3] = rng();
  }
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pgeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const hmat = new THREE.ShaderMaterial({ uniforms, vertexShader: PT_VERT, fragmentShader: PT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Points(pgeo, hmat);
  halo.frustumCulled = false;
  group.add(halo);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const bpm = Math.max(20, uniforms.bpm.value);
      const beat = (t * bpm) / 60.0;
      const ph = beat - Math.floor(beat);
      const hit = Math.exp(-ph * 6.0);
      const p = uniforms.pulse.value;
      const s = 1 + 0.16 * p * hit;
      ball.scale.setScalar(s);
      wire.rotation.y = t * 0.35;
      wire.rotation.x = Math.sin(t * 0.3) * 0.2;
      core.rotation.y = -t * 0.2;
      glow.scale.setScalar(0.6 + 0.75 * hit);
      for (const r of rings) {
        r.mesh.scale.setScalar(1 + 0.12 * p * hit + 0.03 * Math.sin(t * 2.0 + r.phase));
        r.mesh.rotation.x = Math.PI / 2 + Math.sin(t * 0.7 + r.phase) * 0.35;
        r.mesh.rotation.y = Math.cos(t * 0.5 + r.phase) * 0.25;
      }
      halo.scale.setScalar(1 + 0.1 * p * hit);
    },
    dispose() {
      [coreGeo, wireGeo, glowGeo, pgeo].concat(rings.map((r) => r.geo)).forEach((g) => g && g.dispose());
      [core.material, wireMat, glowMat, ringMat, hmat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 21 · Waterfall Spectrogram (audio) ----------
const __m21 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 21 · Waterfall Spectrogram · Audio & Signal Visualizers

const meta = {
  "num": 21,
  "id": "waterfall-spectrogram",
  "name": "Waterfall Spectrogram",
  "category": "audio",
  "kind": "mesh",
  "tags": ["audio", "spectrogram", "waterfall", "3d surface", "frequency", "data viz"],
  "description": "A 72×72-segment 3D waterfall spectrogram: rolling frequency ridges travel toward the viewer across a height field computed per-vertex from a warped sine band plus fbm texture, coloured from cold troughs to hot peaks, on a glass tray with rails.",
  "params": {
    "colorA": { "type": "color", "default": "#38bdf8", "label": "Mid frequencies" },
    "colorB": { "type": "color", "default": "#1e1b4b", "label": "Troughs" },
    "colorC": { "type": "color", "default": "#fbbf24", "label": "Peaks" },
    "amp": { "type": "float", "default": 1.0, "min": 0.3, "max": 1.8, "step": 0.05, "label": "Ridge height" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Waterfall speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Aqua Ridge": { "colorA": "#38bdf8", "colorB": "#1e1b4b", "colorC": "#fbbf24" },
    "Ember Freq": { "colorA": "#fb923c", "colorB": "#431407", "colorC": "#fde68a" },
    "Violet Waterfall": { "colorA": "#a78bfa", "colorB": "#1e1b4b", "colorC": "#f0abfc" },
    "Toxic Trough": { "colorA": "#4ade80", "colorB": "#052e16", "colorC": "#fef08a" }
  },
  "demo": { "camera": [0, 2.75, 4.5], "lookAt": [0, 0.1, -0.25], "fov": 42, "bg": "#04070e" }
};

const SURF_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAmp;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying float vH;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
float heightAt(vec2 uv, float t) {
  vec2 p = vec2(uv.x * 4.0, uv.y * 9.0 - t * 1.5);
  float warp = sin(p.x * 2.6 + t * 0.7) * 1.5 + sin(p.y * 1.3) * 0.6;
  float ridge = 0.5 + 0.5 * sin(p.y * 2.2 + warp);
  float env = 0.35 + 0.65 * hudFbm2(vec2(p.x * 1.3, p.y * 0.45 + t * 0.15));
  float amp = pow(ridge, 3.0) * env;
  return amp;
}
void main() {
  vec2 uv = uv;
  float t = uTime * uSpeed;
  float h = heightAt(uv, t);
  vec3 p = position;
  p.z = 0.04 + h * 0.95 * uAmp;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vH = clamp(h * uAmp, 0.0, 1.0);
  vUv = uv;
  gl_Position = projectionMatrix * mv;
}
`;

const SURF_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vH;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  vec3 n = normalize(vN);
  float ndv = clamp(dot(n, normalize(vV)), 0.0, 1.0);
  vec3 col = mix(colorB, colorA, hudSmooth(0.08, 0.55, vH));
  col = mix(col, colorC, hudSmooth(0.55, 0.95, vH));
  col *= 0.55 + 0.6 * ndv + 0.25 * abs(n.y);
  col += colorC * hudSmooth(0.75, 1.0, vH) * 0.35;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const surfGeo = new THREE.PlaneGeometry(3.8, 3.0, 72, 72);
  const surfMat = new THREE.ShaderMaterial({ uniforms, vertexShader: SURF_VERT, fragmentShader: SURF_FRAG, side: THREE.DoubleSide });
  const surf = new THREE.Mesh(surfGeo, surfMat);
  surf.rotation.x = -Math.PI / 2;
  group.add(surf);

  // Glass tray
  const trayGeo = new THREE.BoxGeometry(4.1, 0.08, 3.3);
  const tray = new THREE.Mesh(trayGeo, makeSolid(uniforms, { glass: true }));
  tray.position.y = -0.08;
  group.add(tray);

  // Frame rails
  const railMat = makeFlat(uniforms);
  const rx = new THREE.BoxGeometry(4.15, 0.05, 0.05);
  const rz = new THREE.BoxGeometry(0.05, 0.05, 3.35);
  for (const sz of [-1, 1]) {
    const m = new THREE.Mesh(rx, railMat); m.position.set(0, 0.0, sz * 1.65); group.add(m);
  }
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(rz, railMat); m.position.set(sx * 2.05, 0.0, 0); group.add(m);
  }
  // Frequency scale ticks on the left rail
  const tickGeo = new THREE.BoxGeometry(0.16, 0.03, 0.03);
  for (let i = 0; i < 11; i++) {
    const m = new THREE.Mesh(tickGeo, railMat);
    m.position.set(-2.2, 0.02, -1.5 + i * 0.3);
    group.add(m);
  }
  // Back glow bar
  const backGeo = new THREE.BoxGeometry(3.8, 0.04, 0.04);
  const back = new THREE.Mesh(backGeo, railMat);
  back.position.set(0, 0.55, -1.52);
  group.add(back);

  return {
    object3D: group,
    uniforms,
    update(t) {
      group.rotation.y = Math.sin(t * 0.25) * 0.05;
    },
    dispose() {
      [surfGeo, trayGeo, rx, rz, tickGeo, backGeo].forEach((g) => g && g.dispose());
      [surfMat, tray.material, railMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 22 · Stereo Lissajous Scope (audio) ----------
const __m22 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 22 · Stereo Lissajous Scope · Audio & Signal Visualizers

const meta = {
  "num": 22,
  "id": "stereo-lissajous-scope",
  "name": "Stereo Lissajous Scope",
  "category": "audio",
  "kind": "mesh",
  "tags": ["audio", "lissajous", "scope", "stereo", "x-y", "signal"],
  "description": "A 3D Lissajous X-Y stereo scope: a 240-segment glowing ribbon traces the 3:4 figure — rotated in 3D with a phase-shifted depth component — inside a wireframe cube with axis ticks, coloured along its length.",
  "params": {
    "colorA": { "type": "color", "default": "#38bdf8", "label": "Trace start" },
    "colorB": { "type": "color", "default": "#818cf8", "label": "Trace mid" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Trace end" },
    "phase": { "type": "float", "default": 0.0, "min": 0.0, "max": 3.14, "step": 0.02, "label": "X-Y phase" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Drive speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Scope Cyan": { "colorA": "#38bdf8", "colorB": "#818cf8", "colorC": "#f0f9ff" },
    "Hot Pink": { "colorA": "#f472b6", "colorB": "#a855f7", "colorC": "#fdf2f8" },
    "Amber Loop": { "colorA": "#fbbf24", "colorB": "#fb7185", "colorC": "#fffbeb" },
    "Acid Trace": { "colorA": "#a3e635", "colorB": "#2dd4bf", "colorC": "#f7fee7" }
  },
  "demo": { "camera": [0.7, 0.9, 5.3], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const RIB_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uPhase;
varying vec2 vUv;
${HUD_GLSL}
vec3 liss(float u, float t) {
  float a = u * HUD_TAU;
  return vec3(
    sin(a * 3.0 + t) * 1.05,
    sin(a * 4.0 + uPhase) * 0.92 + 0.16 * sin(a * 2.0 + t * 0.6),
    0.42 * sin(a * 2.0 + t * 0.5)
  );
}
void main() {
  vUv = uv;
  float t = uTime * uSpeed;
  float du = 0.0025;
  vec3 p0 = liss(uv.x, t);
  vec3 p1 = liss(uv.x + du, t);
  vec3 pn = liss(uv.x - du, t);
  vec3 tang = normalize(p1 - pn);
  vec3 side = normalize(cross(tang, vec3(0.0, 0.0, 1.0)));
  if (length(side) < 0.01) side = vec3(0.0, 1.0, 0.0);
  vec3 p = p0 + side * (uv.y - 0.5) * 0.09;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RIB_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying vec2 vUv;
${HUD_GLSL}
void main() {
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = pow(1.0 - d, 2.0);
  vec3 base = mix(colorA, colorB, 0.5 + 0.5 * sin(vUv.x * HUD_TAU * 2.0));
  base = mix(base, colorC, 0.5 + 0.5 * sin(vUv.x * HUD_TAU * 3.0 + 1.5));
  vec3 col = base * (0.6 + 1.2 * core) + colorC * pow(1.0 - d, 6.0) * 0.5;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const scope = new THREE.Group();
  group.add(scope);

  // Wireframe cube frame
  const frameMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.6 } }));
  const H = 1.4;
  const eX = new THREE.BoxGeometry(H * 2, 0.018, 0.018);
  const eY = new THREE.BoxGeometry(0.018, H * 2, 0.018);
  const eZ = new THREE.BoxGeometry(0.018, 0.018, H * 2);
  const frameGeos = [eX, eY, eZ];
  for (const a of [-H, H]) {
    for (const b of [-H, H]) {
      let m = new THREE.Mesh(eX, frameMat); m.position.set(0, a, b); scope.add(m);
      m = new THREE.Mesh(eY, frameMat); m.position.set(a, 0, b); scope.add(m);
      m = new THREE.Mesh(eZ, frameMat); m.position.set(a, b, 0); scope.add(m);
    }
  }
  // Axes lines + ticks
  const axisMat = makeFlat(uniforms);
  const ax = new THREE.BoxGeometry(H * 2, 0.03, 0.03);
  const ay = new THREE.BoxGeometry(0.03, H * 2, 0.03);
  const az = new THREE.BoxGeometry(0.03, 0.03, H * 2);
  const a1 = new THREE.Mesh(ax, axisMat); scope.add(a1);
  const a2 = new THREE.Mesh(ay, axisMat); scope.add(a2);
  const a3 = new THREE.Mesh(az, axisMat); scope.add(a3);
  const tickGeo = new THREE.BoxGeometry(0.03, 0.16, 0.03);
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const m = new THREE.Mesh(tickGeo, axisMat);
    m.position.set(i * 0.4, 0, 0);
    scope.add(m);
  }
  // Glass back plate
  const backGeo = new THREE.BoxGeometry(H * 2, H * 2, 0.06);
  const back = new THREE.Mesh(backGeo, makeSolid(uniforms, { glass: true }));
  back.position.z = -H - 0.05;
  scope.add(back);

  // Lissajous ribbon
  const ribGeo = new THREE.PlaneGeometry(1, 1, 240, 1);
  const ribMat = new THREE.ShaderMaterial({ uniforms, vertexShader: RIB_VERT, fragmentShader: RIB_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const rib = new THREE.Mesh(ribGeo, ribMat);
  rib.frustumCulled = false;
  rib.renderOrder = 5;
  scope.add(rib);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      scope.rotation.y = Math.sin(t * sp * 0.35) * 0.4 + 0.25;
      scope.rotation.x = Math.sin(t * sp * 0.27) * 0.16;
      scope.rotation.z = Math.sin(t * sp * 0.2) * 0.08;
    },
    dispose() {
      [eX, eY, eZ, ax, ay, az, tickGeo, backGeo, ribGeo].forEach((g) => g && g.dispose());
      [frameMat, axisMat, back.material, ribMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 23 · Beat Matrix Floor (audio) ----------
const __m23 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 23 · Beat Matrix Floor · Audio & Signal Visualizers

const meta = {
  "num": 23,
  "id": "beat-matrix-floor",
  "name": "Beat Matrix Floor",
  "category": "audio",
  "kind": "instanced",
  "tags": ["audio", "beat", "matrix", "floor", "instancing", "visualizer"],
  "description": "A 12×12 instanced beat-matrix floor: tiles pop up and light up on a ring wave that expands from the centre on every beat (bpm-driven), with a checker wave secondary pulse, framed by emissive rails and corner posts.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Wave colour" },
    "colorB": { "type": "color", "default": "#0c4a6e", "label": "Tile base" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Beat crest" },
    "bpm": { "type": "float", "default": 120, "min": 40, "max": 200, "step": 1, "label": "BPM" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Wave speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Neon Floor": { "colorA": "#22d3ee", "colorB": "#0c4a6e", "colorC": "#f0f9ff" },
    "Disco Pink": { "colorA": "#f472b6", "colorB": "#500724", "colorC": "#fdf2f8" },
    "Amber Grid": { "colorA": "#fbbf24", "colorB": "#78350f", "colorC": "#fef3c7" },
    "Acid Beat": { "colorA": "#a3e635", "colorB": "#365314", "colorC": "#f7fee7" }
  },
  "demo": { "camera": [0, 3.3, 4.6], "lookAt": [0, 0.05, 0], "fov": 42, "bg": "#04070e" }
};

const TILE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uBpm;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec2 aCell;
varying float vWave;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float beat = fract(uTime * uSpeed * uBpm / 60.0);
  float d = length((aCell - 0.5) * 2.0);
  float ring = exp(-pow((d - beat * 1.5) * 3.0, 2.0)) * (1.0 - beat * 0.55);
  float ripple = 0.5 + 0.5 * sin(d * 14.0 - uTime * uSpeed * 6.0);
  float wave = clamp(ring + ripple * 0.18, 0.0, 1.0);
  float h = 0.06 + wave * 0.34;
  vec3 p = position * vec3(1.0, h / 0.06, 1.0);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  vWave = wave;
  gl_Position = projectionMatrix * mv;
}
`;

const TILE_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vWave;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  vec3 n = normalize(vN);
  float ndv = abs(dot(n, normalize(vV)));
  float top = abs(n.y);
  vec3 col = mix(colorB * (0.5 + 0.4 * ndv), colorA, hudSmooth(0.15, 0.75, vWave));
  col += colorC * hudSmooth(0.70, 1.0, vWave) * 0.75;
  col *= 0.6 + 0.45 * top;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const N = 12;
  const count = N * N;
  const base = new THREE.BoxGeometry(0.32, 0.06, 0.32);
  base.translate(0, 0.03, 0);
  const geo = base.clone();
  const cell = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const cx = i % N;
    const cz = Math.floor(i / N);
    cell[i * 2] = (cx + 0.5) / N;
    cell[i * 2 + 1] = (cz + 0.5) / N;
  }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: TILE_VERT, fragmentShader: TILE_FRAG });
  const tiles = new THREE.InstancedMesh(geo, mat, count);
  tiles.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const cx = i % N;
    const cz = Math.floor(i / N);
    m4.makeTranslation((cx - (N - 1) / 2) * 0.36, 0, (cz - (N - 1) / 2) * 0.36);
    tiles.setMatrixAt(i, m4);
  }
  tiles.instanceMatrix.needsUpdate = true;
  group.add(tiles);

  // Glass stage under tiles
  const L = N * 0.36 + 0.3;
  const stageGeo = new THREE.BoxGeometry(L, 0.08, L);
  const stage = new THREE.Mesh(stageGeo, makeSolid(uniforms, { glass: true }));
  stage.position.y = -0.06;
  group.add(stage);

  // Rails + corner posts
  const railMat = makeFlat(uniforms);
  const rx = new THREE.BoxGeometry(L + 0.1, 0.05, 0.05);
  const rz = new THREE.BoxGeometry(0.05, 0.05, L + 0.1);
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(rx, railMat); a.position.set(0, 0.02, s * (L / 2)); group.add(a);
    const b = new THREE.Mesh(rz, railMat); b.position.set(s * (L / 2), 0.02, 0); group.add(b);
  }
  const postGeo = new THREE.BoxGeometry(0.05, 0.34, 0.05);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Mesh(postGeo, railMat);
    c.position.set(sx * (L / 2), 0.16, sz * (L / 2));
    group.add(c);
  }

  return {
    object3D: group,
    uniforms,
    update(t) {
      group.rotation.y = Math.sin(t * uniforms.speed.value * 0.25) * 0.14;
    },
    dispose() {
      [base, geo, stageGeo, rx, rz, postGeo].forEach((g) => g && g.dispose());
      [mat, stage.material, railMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 24 · Morphing Poly Spinner (loaders) ----------
const __m24 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 24 · Morphing Poly Spinner · 3D Loaders & Transitions

const meta = {
  "num": 24,
  "id": "morphing-poly-spinner",
  "name": "Morphing Poly Spinner",
  "category": "loaders",
  "kind": "mesh",
  "tags": ["loader", "spinner", "morph", "polyhedron", "wireframe", "loading"],
  "description": "A morphing 3D polyhedron loader: a subdivided icosahedron whose vertices are pushed into spikes and back by a radial noise field in the vertex shader, drawn twice — a fresnel solid shell and a wider additive wireframe — spinning on two axes.",
  "params": {
    "colorA": { "type": "color", "default": "#818cf8", "label": "Shell colour" },
    "colorB": { "type": "color", "default": "#312e81", "label": "Deep colour" },
    "colorC": { "type": "color", "default": "#e0e7ff", "label": "Wire / rim" },
    "morph": { "type": "float", "default": 1.0, "min": 0.0, "max": 1.8, "step": 0.05, "label": "Morph depth" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Spin speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Indigo Morph": { "colorA": "#818cf8", "colorB": "#312e81", "colorC": "#e0e7ff" },
    "Cyan Poly": { "colorA": "#22d3ee", "colorB": "#0c4a6e", "colorC": "#ecfeff" },
    "Magma Poly": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#fff7ed" },
    "Toxic Poly": { "colorA": "#a3e635", "colorB": "#365314", "colorC": "#f7fee7" }
  },
  "demo": { "camera": [0.6, 0.8, 4.7], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const DISP = `
vec3 morphPos(vec3 p, float t, float depth) {
  vec3 d = normalize(p);
  float n = sin(d.x * 3.1 + t * 1.7) * sin(d.y * 2.7 - t * 1.3) * sin(d.z * 3.3 + t * 1.1);
  float spike = sin(d.x * 7.0 + t * 2.1) * sin(d.y * 7.0 - t * 1.7) * sin(d.z * 7.0 + t * 1.9);
  float r = 0.92 + depth * (0.16 + 0.30 * n + 0.20 * spike) + 0.03 * sin(t * 4.0);
  return d * r;
}
`;

const SHELL_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uMorph;
varying vec3 vN;
varying vec3 vV;
varying float vR;
${HUD_GLSL}
${DISP}
void main() {
  float t = uTime * uSpeed;
  vec3 mp = morphPos(position, t, uMorph);
  vec3 dn = normalize(position);
  vec4 mv = modelViewMatrix * vec4(mp, 1.0);
  vN = normalize(normalMatrix * dn);
  vV = normalize(-mv.xyz);
  vR = length(mp);
  gl_Position = projectionMatrix * mv;
}
`;

const SHELL_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec3 vN;
varying vec3 vV;
varying float vR;
${HUD_GLSL}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.2);
  float band = 0.5 + 0.5 * sin(vR * 26.0 - uTime * uSpeed * 4.0);
  vec3 col = mix(colorB * 0.55, colorA, ndv * 0.7 + 0.15 * band);
  col += colorC * fres * 0.85;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 0.92);
  #include <colorspace_fragment>
}
`;

const WIRE_FRAG = `
uniform float uGlow;
uniform vec3 colorC;
uniform vec3 colorA;
varying float vR;
void main() {
  vec3 col = mix(colorA, colorC, clamp((vR - 0.9) * 1.8, 0.0, 1.0));
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const shellMat = new THREE.ShaderMaterial({ uniforms, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, transparent: true, depthWrite: false, side: THREE.FrontSide });
  const shell = new THREE.Mesh(geo, shellMat);
  group.add(shell);
  const wireGeo = new THREE.IcosahedronGeometry(1.055, 2);
  const wireMat = new THREE.ShaderMaterial({ uniforms, vertexShader: SHELL_VERT, fragmentShader: WIRE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, wireframe: true });
  const wire = new THREE.Mesh(wireGeo, wireMat);
  wire.renderOrder = 3;
  group.add(wire);

  // Orbit tick ring
  const ringMat = makeFlat(uniforms);
  const rings = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.TorusGeometry(1.75 + i * 0.14, 0.02, 6, 80, Math.PI * (0.55 + i * 0.2));
    const m = new THREE.Mesh(g, ringMat);
    m.rotation.x = Math.PI / 2 + i * 0.5;
    group.add(m);
    rings.push(m);
  }
  // Core halo
  const haloGeo = new THREE.SphereGeometry(0.32, 16, 12);
  const haloMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.35 } }), { additive: true });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  group.add(halo);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      shell.rotation.y = t * sp * 0.7;
      shell.rotation.x = t * sp * 0.45;
      wire.rotation.y = t * sp * 0.7;
      wire.rotation.x = t * sp * 0.45;
      rings[0].rotation.z = t * sp * 0.9;
      rings[1].rotation.z = -t * sp * 0.7;
      halo.scale.setScalar(1 + 0.2 * Math.sin(t * 4.0));
    },
    dispose() {
      [geo, wireGeo, haloGeo].concat(rings.map((r) => r.geometry)).forEach((g) => g && g.dispose());
      [shellMat, wireMat, ringMat, haloMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 25 · Orbiting Particle Ring (loaders) ----------
const __m25 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 25 · Orbiting Particle Ring · 3D Loaders & Transitions

const meta = {
  "num": 25,
  "id": "orbiting-particle-ring",
  "name": "Orbiting Particle Ring",
  "category": "loaders",
  "kind": "points",
  "tags": ["loader", "particles", "orbit", "ring", "loading", "points"],
  "description": "A particle-orbit loader: 720 additive glow sprites ride three concentric rings at different speeds and heights, computed entirely in the vertex shader from per-particle seeds, around a pulsing core with three wire guide rings.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Outer particles" },
    "colorB": { "type": "color", "default": "#6366f1", "label": "Inner particles" },
    "colorC": { "type": "color", "default": "#ecfeff", "label": "Hot core" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Orbit speed" },
    "size": { "type": "float", "default": 1.0, "min": 0.4, "max": 2.2, "step": 0.05, "label": "Particle size" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Ion Orbit": { "colorA": "#22d3ee", "colorB": "#6366f1", "colorC": "#ecfeff" },
    "Solar Ring": { "colorA": "#fbbf24", "colorB": "#fb7185", "colorC": "#fffbeb" },
    "Violet Ring": { "colorA": "#a78bfa", "colorB": "#f472b6", "colorC": "#f5f3ff" },
    "Mint Ring": { "colorA": "#34d399", "colorB": "#2dd4bf", "colorC": "#ecfdf5" }
  },
  "demo": { "camera": [1.0, 1.7, 5.0], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const PT_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uSize;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec4 aSeed;   // x: angle, y: ring 0..1, z: radial jitter, w: rand
varying vec3 vColor;
varying float vAlpha;
${HUD_GLSL}
void main() {
  float t = uTime * uSpeed;
  float ring = aSeed.y;
  float rate = mix(1.15, 0.55, ring);
  float ang = aSeed.x + t * rate;
  float rad = mix(0.62, 1.5, ring) + (aSeed.z - 0.5) * 0.14;
  float y = (0.5 - ring) * 0.34 + 0.1 * sin(ang * 2.0 + t * 1.4);
  vec3 p = vec3(cos(ang) * rad, y, sin(ang) * rad);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((2.4 + 4.6 * aSeed.w) * uSize * (4.4 / max(1.0, -mv.z)), 1.0, 26.0);
  vColor = mix(colorB, colorA, ring);
  vColor = mix(vColor, colorC, pow(aSeed.w, 3.5));
  vAlpha = 0.55 + 0.45 * sin(t * 3.0 + aSeed.x * 9.0);
}
`;

const PT_FRAG = `
uniform float uGlow;
varying vec3 vColor;
varying float vAlpha;
${HUD_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;
  float core = 1.0 - hudSmooth(0.0, 0.5, d);
  float a = pow(core, 2.2);
  vec3 col = vColor * (a * 1.25 + pow(core, 6.0) * 0.55) * uGlow;
  gl_FragColor = vec4(col * (0.55 + 0.45 * vAlpha), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const rng = hudRng(2525);
  const N = 720;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const ringIdx = i % 3;
    seed[i * 4] = rng() * Math.PI * 2;
    seed[i * 4 + 1] = ringIdx / 2;
    seed[i * 4 + 2] = rng();
    seed[i * 4 + 3] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: PT_VERT, fragmentShader: PT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  // Guide rings
  const ringMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.55 } }));
  const ringGeos = [];
  for (const r of [0.62, 1.06, 1.5]) {
    const g = new THREE.TorusGeometry(r, 0.012, 6, 96);
    const m = new THREE.Mesh(g, ringMat);
    m.rotation.x = Math.PI / 2;
    group.add(m);
    ringGeos.push(g);
  }
  // Core
  const coreGeo = new THREE.SphereGeometry(0.2, 20, 14);
  const core = new THREE.Mesh(coreGeo, makeFlat(uniforms, { additive: true }));
  group.add(core);
  const haloGeo = new THREE.SphereGeometry(0.42, 20, 14);
  const halo = new THREE.Mesh(haloGeo, makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.25 } }), { additive: true }));
  group.add(halo);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      group.rotation.x = 0.35 + Math.sin(t * sp * 0.3) * 0.12;
      group.rotation.y = t * sp * 0.14;
      core.scale.setScalar(1 + 0.25 * Math.sin(t * sp * 4.0));
      halo.scale.setScalar(1 + 0.15 * Math.sin(t * sp * 4.0));
    },
    dispose() {
      [geo, coreGeo, haloGeo].concat(ringGeos).forEach((g) => g && g.dispose());
      [mat, ringMat, core.material, halo.material].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 26 · DNA Helix Loader (loaders) ----------
const __m26 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 26 · DNA Helix Loader · 3D Loaders & Transitions

const meta = {
  "num": 26,
  "id": "dna-helix-loader",
  "name": "DNA Helix Loader",
  "category": "loaders",
  "kind": "instanced",
  "tags": ["loader", "dna", "helix", "spinner", "instancing", "loading"],
  "description": "A rotating DNA double-helix loader: 96 instanced nucleotide spheres spiral along two strands and 24 instanced rungs span between them — all positions computed in the vertex shader from per-instance seeds — with end rings and a travelling bright pulse.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Strand A" },
    "colorB": { "type": "color", "default": "#a78bfa", "label": "Strand B" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Rungs / pulse" },
    "turns": { "type": "float", "default": 2.5, "min": 1.0, "max": 4.0, "step": 0.1, "label": "Helix turns" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Spin speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Bio Cyan": { "colorA": "#22d3ee", "colorB": "#a78bfa", "colorC": "#f0f9ff" },
    "Helix Pink": { "colorA": "#f472b6", "colorB": "#38bdf8", "colorC": "#fdf2f8" },
    "Gene Green": { "colorA": "#4ade80", "colorB": "#fbbf24", "colorC": "#f0fdf4" },
    "RNA Amber": { "colorA": "#fbbf24", "colorB": "#fb7185", "colorC": "#fffbeb" }
  },
  "demo": { "camera": [0.4, 0.7, 5.6], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const NODE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uTurns;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec3 aSeed;  // x: k 0..1, y: strand 0/1, z: rand
varying vec3 vColor;
varying float vPulse;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float k = aSeed.x;
  float strand = aSeed.y;
  float ang = k * uTurns * HUD_TAU + strand * HUD_PI + uTime * uSpeed * 1.6;
  float y = (k - 0.5) * 3.0;
  vec3 center = vec3(cos(ang) * 0.52, y, sin(ang) * 0.52);
  float sz = 0.9 + 0.3 * aSeed.z;
  vec3 p = center + position * sz;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  float ph = fract(k * 1.0 - uTime * uSpeed * 0.35);
  vPulse = exp(-ph * 14.0) + exp(-(1.0 - ph) * 14.0);
  vColor = mix(mix(colorA, colorB, strand), colorC, vPulse * 0.7);
  gl_Position = projectionMatrix * mv;
}
`;

const NODE_FRAG = `
uniform float uGlow;
varying vec3 vColor;
varying float vPulse;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 1.6);
  vec3 col = vColor * (0.55 + 0.55 * ndv) + vColor * fres * 0.6 + vec3(1.0) * vPulse * 0.35;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

const RUNG_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uTurns;
uniform vec3 colorC;
attribute vec2 aSeed;  // x: k 0..1, y: rand
varying vec3 vN;
varying vec3 vV;
varying float vPulse;
${HUD_GLSL}
void main() {
  float k = aSeed.x;
  float ang = k * uTurns * HUD_TAU + uTime * uSpeed * 1.6;
  float y = (k - 0.5) * 3.0;
  vec3 local = position;                       // box spans x in [-0.52, 0.52]
  vec3 rot = vec3(local.x * cos(ang), local.y, -local.x * sin(ang));
  vec3 p = rot + vec3(0.0, y, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 n = vec3(normal.x * cos(ang), normal.y, -normal.x * sin(ang));
  vN = normalize(normalMatrix * n);
  vV = normalize(-mv.xyz);
  float ph = fract(k - uTime * uSpeed * 0.35);
  vPulse = exp(-ph * 14.0) + exp(-(1.0 - ph) * 14.0);
  gl_Position = projectionMatrix * mv;
}
`;

const RUNG_FRAG = `
uniform vec3 colorC;
uniform float uGlow;
varying vec3 vN;
varying vec3 vV;
varying float vPulse;
void main() {
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  vec3 col = colorC * (0.35 + 0.55 * ndv + 0.6 * vPulse);
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();

  // 96 nucleotide spheres (48 per strand)
  const N = 96;
  const nodeGeo = new THREE.SphereGeometry(0.085, 14, 10);
  const nSeed = new Float32Array(N * 3);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const strand = i % 2;
    const k = Math.floor(i / 2) / 47;
    nSeed[i * 3] = k;
    nSeed[i * 3 + 1] = strand;
    nSeed[i * 3 + 2] = (i * 0.618) % 1;
  }
  nodeGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(nSeed, 3));
  const nodeMat = new THREE.ShaderMaterial({ uniforms, vertexShader: NODE_VERT, fragmentShader: NODE_FRAG });
  const nodes = new THREE.InstancedMesh(nodeGeo, nodeMat, N);
  nodes.frustumCulled = false;
  for (let i = 0; i < N; i++) nodes.setMatrixAt(i, m4.identity());
  nodes.instanceMatrix.needsUpdate = true;
  group.add(nodes);

  // 24 rungs
  const R = 24;
  const rungBase = new THREE.BoxGeometry(1.04, 0.028, 0.028);
  const rSeed = new Float32Array(R * 2);
  for (let i = 0; i < R; i++) {
    rSeed[i * 2] = (i + 0.5) / R;
    rSeed[i * 2 + 1] = (i * 0.37) % 1;
  }
  rungBase.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rSeed, 2));
  const rungMat = new THREE.ShaderMaterial({ uniforms, vertexShader: RUNG_VERT, fragmentShader: RUNG_FRAG });
  const rungs = new THREE.InstancedMesh(rungBase, rungMat, R);
  rungs.frustumCulled = false;
  for (let i = 0; i < R; i++) rungs.setMatrixAt(i, m4.identity());
  rungs.instanceMatrix.needsUpdate = true;
  group.add(rungs);

  // End rings
  const ringMat = makeFlat(uniforms);
  const ringGeos = [];
  for (const sy of [-1, 1]) {
    const g = new THREE.TorusGeometry(0.62, 0.025, 8, 64);
    const m = new THREE.Mesh(g, ringMat);
    m.rotation.x = Math.PI / 2;
    m.position.y = sy * 1.55;
    group.add(m);
    ringGeos.push(g);
  }

  return {
    object3D: group,
    uniforms,
    update(t) {
      group.rotation.y = t * uniforms.speed.value * 0.25;
      group.rotation.x = 0.12 + Math.sin(t * uniforms.speed.value * 0.3) * 0.06;
    },
    dispose() {
      [nodeGeo, rungBase].concat(ringGeos).forEach((g) => g && g.dispose());
      [nodeMat, rungMat, ringMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 27 · Liquid Fill Orb (loaders) ----------
const __m27 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 27 · Liquid Fill Orb · 3D Loaders & Transitions

const meta = {
  "num": 27,
  "id": "liquid-fill-orb",
  "name": "Liquid Fill Orb",
  "category": "loaders",
  "kind": "mesh",
  "tags": ["loader", "liquid", "orb", "progress", "bubbles", "loading"],
  "description": "A liquid-fill progress orb: a fresnel glass sphere holding a liquid volume that rises with the level param — its wavy surface is computed per-fragment in local sphere coordinates — plus 120 rising bubble sprites and a ring base.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Liquid colour" },
    "colorB": { "type": "color", "default": "#0e3a5a", "label": "Deep liquid" },
    "colorC": { "type": "color", "default": "#ecfeff", "label": "Surface / glass" },
    "level": { "type": "float", "default": 0.62, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Fill level" },
    "wave": { "type": "float", "default": 1.0, "min": 0.0, "max": 2.0, "step": 0.05, "label": "Wave height" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Bubble speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Aqua Orb": { "colorA": "#22d3ee", "colorB": "#0e3a5a", "colorC": "#ecfeff" },
    "Mana Purple": { "colorA": "#a78bfa", "colorB": "#312e81", "colorC": "#f5f3ff" },
    "Lava Orb": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#fff7ed" },
    "Potion Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#f0fdf4" }
  },
  "demo": { "camera": [0, 0.5, 5.0], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const LIQ_VERT = `
varying vec3 vPos;
varying vec3 vN;
varying vec3 vV;
void main() {
  vPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const LIQ_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uLevel;
uniform float uWave;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
float surfY(vec2 p, float t) {
  return -0.95 + uLevel * 1.9
       + uWave * (0.045 * sin(p.x * 6.0 + t * 2.2) + 0.035 * sin(p.y * 7.0 - t * 1.7));
}
void main() {
  float t = uTime * uSpeed;
  float surf = surfY(vPos.xz, t);
  float below = hudSmooth(surf + 0.025, surf - 0.025, vPos.y);
  if (below < 0.01) discard;
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float depth = clamp((surf - vPos.y) * 0.65, 0.0, 1.0);
  vec3 col = mix(colorA, colorB, depth) * (0.55 + 0.55 * ndv);
  float band = exp(-abs(vPos.y - surf) * 34.0);
  col += colorC * band * 1.25;
  col += colorC * pow(1.0 - ndv, 3.0) * 0.35;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 0.94 * below);
  #include <colorspace_fragment>
}
`;

const GLASS_FRAG = `
uniform float uGlow;
uniform vec3 colorC;
varying vec3 vN;
varying vec3 vV;
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float f = pow(1.0 - ndv, 2.6);
  vec3 col = colorC * (f * 0.85 + 0.07) * uGlow;
  gl_FragColor = vec4(col, 0.9);
  #include <colorspace_fragment>
}
`;

const BUB_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uLevel;
uniform float uWave;
uniform float uGlow;
uniform vec3 colorC;
attribute vec4 aSeed;
varying float vA;
varying float vY;
varying float vSurf;
${HUD_GLSL}
void main() {
  float t = uTime * uSpeed;
  float y = fract(aSeed.y + t * 0.12 * (0.5 + aSeed.w)) * 1.8 - 0.9;
  float rad = sqrt(max(0.0, 1.0 - y * y * 0.92)) * 0.86 * aSeed.z;
  float ang = aSeed.x + t * 0.4;
  vec3 p = vec3(cos(ang) * rad, y, sin(ang) * rad);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((1.6 + 3.2 * aSeed.w) * (4.2 / max(1.0, -mv.z)), 1.0, 18.0);
  vSurf = -0.95 + uLevel * 1.9 + uWave * (0.045 * sin(p.x * 6.0 + t * 2.2) + 0.035 * sin(p.z * 7.0 - t * 1.7));
  vY = y;
  vA = step(y, vSurf) * (0.4 + 0.6 * aSeed.w);
}
`;

const BUB_FRAG = `
uniform vec3 colorC;
uniform float uGlow;
varying float vA;
void main() {
  if (vA <= 0.01) discard;
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;
  float ring = 1.0 - smoothstep(0.16, 0.5, abs(d - 0.32));
  vec3 col = colorC * ring * 1.4 * uGlow * vA;
  gl_FragColor = vec4(col, 0.9);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const orb = new THREE.Group();
  group.add(orb);

  // Liquid core
  const liqGeo = new THREE.SphereGeometry(0.95, 40, 28);
  const liqMat = new THREE.ShaderMaterial({ uniforms, vertexShader: LIQ_VERT, fragmentShader: LIQ_FRAG, transparent: true, depthWrite: false });
  const liquid = new THREE.Mesh(liqGeo, liqMat);
  liquid.renderOrder = 1;
  orb.add(liquid);

  // Glass shell
  const glassGeo = new THREE.SphereGeometry(1.0, 36, 24);
  const glassMat = new THREE.ShaderMaterial({ uniforms, vertexShader: LIQ_VERT, fragmentShader: GLASS_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.renderOrder = 3;
  orb.add(glass);

  // Bubbles
  const rng = hudRng(2727);
  const N = 120;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    seed[i * 4] = rng() * Math.PI * 2;
    seed[i * 4 + 1] = rng();
    seed[i * 4 + 2] = 0.25 + rng() * 0.75;
    seed[i * 4 + 3] = rng();
  }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  bGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const bMat = new THREE.ShaderMaterial({ uniforms, vertexShader: BUB_VERT, fragmentShader: BUB_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const bubbles = new THREE.Points(bGeo, bMat);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 2;
  orb.add(bubbles);

  // Base ring + neck ring
  const ringMat = makeFlat(uniforms);
  const baseGeo = new THREE.TorusGeometry(0.78, 0.035, 8, 64);
  const base = new THREE.Mesh(baseGeo, ringMat);
  base.rotation.x = Math.PI / 2;
  base.position.y = -1.02;
  group.add(base);
  const topGeo = new THREE.TorusGeometry(0.55, 0.022, 8, 48);
  const top = new THREE.Mesh(topGeo, ringMat);
  top.rotation.x = Math.PI / 2;
  top.position.y = 1.1;
  group.add(top);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      orb.rotation.y = t * sp * 0.25;
      group.rotation.x = Math.sin(t * sp * 0.35) * 0.06;
      top.position.y = 1.1 + Math.sin(t * 2.0) * 0.03;
    },
    dispose() {
      [liqGeo, glassGeo, bGeo, baseGeo, topGeo].forEach((g) => g && g.dispose());
      [liqMat, glassMat, bMat, ringMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 28 · Portal Wipe Ring (loaders) ----------
const __m28 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 28 · Portal Wipe Ring · 3D Loaders & Transitions

const meta = {
  "num": 28,
  "id": "portal-wipe-ring",
  "name": "Portal Wipe Ring",
  "category": "loaders",
  "kind": "mesh",
  "tags": ["loader", "portal", "wipe", "transition", "progress", "ring"],
  "description": "A portal-wipe transition ring: a swirling additive portal disc at the centre, a thick progress wipe ring that fills clockwise to the progress param (angle-masked in the fragment shader with a bright leading edge), two outer torus rings and a 48-tick rim.",
  "params": {
    "colorA": { "type": "color", "default": "#a78bfa", "label": "Portal swirl" },
    "colorB": { "type": "color", "default": "#4c1d95", "label": "Portal deep" },
    "colorC": { "type": "color", "default": "#f5f3ff", "label": "Wipe / edge" },
    "progress": { "type": "float", "default": 0.68, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Wipe progress" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Swirl speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Void Violet": { "colorA": "#a78bfa", "colorB": "#4c1d95", "colorC": "#f5f3ff" },
    "Portal Cyan": { "colorA": "#22d3ee", "colorB": "#0e3a5a", "colorC": "#ecfeff" },
    "Ember Gate": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#fff7ed" },
    "Fey Green": { "colorA": "#34d399", "colorB": "#064e3b", "colorC": "#ecfdf5" }
  },
  "demo": { "camera": [0, 0.45, 5.5], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const PORTAL_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying vec3 vPos;
${HUD_GLSL}
void main() {
  float r = length(vPos.xy) / 1.0;
  float a = atan(vPos.y, vPos.x);
  float t = uTime * uSpeed;
  float swirl = 0.5 + 0.5 * sin(a * 3.0 + r * 10.0 - t * 3.2);
  float swirl2 = 0.5 + 0.5 * sin(a * 5.0 - r * 6.0 + t * 2.1);
  float arms = pow(swirl * swirl2, 1.6);
  float fall = hudSmooth(1.0, 0.15, r);
  vec3 col = mix(colorB * 0.8, colorA, arms * 0.9 + 0.1) * (0.25 + 0.95 * arms) * (0.35 + 0.65 * fall);
  col += colorC * pow(arms, 4.0) * 0.55 * fall;
  col += colorC * hudSmooth(0.94, 1.0, r) * 0.55;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

const WIPE_FRAG = `
uniform float uProgress;
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying vec2 vUv;
varying vec3 vPos;
${HUD_GLSL}
void main() {
  // angle from the top, clockwise
  float a = atan(vPos.x, vPos.y);
  float n = fract(a / HUD_TAU + 1.0);
  if (n > uProgress) discard;
  float lead = hudSmooth(uProgress - 0.05, uProgress, n);
  float pulse = 0.85 + 0.15 * sin(uTime * uSpeed * 3.0 + n * 24.0);
  vec3 col = mix(colorB, colorA, 0.35 + 0.65 * n) * pulse;
  col += colorC * (lead * 0.95 + 0.12);
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const ring = new THREE.Group();
  group.add(ring);

  // Portal disc
  const discGeo = new THREE.CircleGeometry(1.0, 64);
  const discMat = new THREE.ShaderMaterial({ uniforms, vertexShader: HUD_VERT, fragmentShader: PORTAL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.renderOrder = 1;
  ring.add(disc);

  // Wipe ring (RingGeometry uv.x is radial, so polar angle comes from vPos)
  const wipeGeo = new THREE.RingGeometry(1.04, 1.24, 128, 1);
  const wipeMat = new THREE.ShaderMaterial({ uniforms, vertexShader: HUD_VERT, fragmentShader: WIPE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const wipe = new THREE.Mesh(wipeGeo, wipeMat);
  wipe.position.z = 0.03;
  wipe.renderOrder = 4;
  ring.add(wipe);

  // Outer rings + ticks
  const rimMat = makeFlat(uniforms);
  const rimGeos = [];
  for (const r of [1.36, 1.52]) {
    const g = new THREE.TorusGeometry(r, 0.022, 8, 96);
    const m = new THREE.Mesh(g, rimMat);
    ring.add(m);
    rimGeos.push(g);
  }
  const tickGeo = new THREE.BoxGeometry(0.026, 0.12, 0.03);
  const ticks = new THREE.InstancedMesh(tickGeo, rimMat, 48);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    p.set(Math.cos(a) * 1.74, Math.sin(a) * 1.74, 0);
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    s.set(1, i % 4 === 0 ? 1.7 : 0.8, 1);
    m4.compose(p, q, s);
    ticks.setMatrixAt(i, m4);
  }
  ticks.instanceMatrix.needsUpdate = true;
  ring.add(ticks);

  // Centre core
  const coreGeo = new THREE.SphereGeometry(0.14, 16, 12);
  const core = new THREE.Mesh(coreGeo, makeFlat(uniforms, { additive: true }));
  core.position.z = 0.05;
  core.renderOrder = 5;
  ring.add(core);
  const haloGeo = new THREE.SphereGeometry(0.3, 16, 12);
  const halo = new THREE.Mesh(haloGeo, makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.3 } }), { additive: true }));
  halo.position.z = 0.04;
  halo.renderOrder = 4;
  ring.add(halo);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      ring.rotation.z = t * sp * 0.25;
      core.scale.setScalar(1 + 0.3 * Math.sin(t * sp * 4.0));
      halo.scale.setScalar(1 + 0.2 * Math.sin(t * sp * 4.0));
      group.rotation.y = Math.sin(t * sp * 0.32) * 0.18;
    },
    dispose() {
      [discGeo, wipeGeo, tickGeo, coreGeo, haloGeo].concat(rimGeos).forEach((g) => g && g.dispose());
      [discMat, wipeMat, rimMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 29 · Glitch Cube Assemble (loaders) ----------
const __m29 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 29 · Glitch Cube Assemble · 3D Loaders & Transitions

const meta = {
  "num": 29,
  "id": "glitch-cube-assemble",
  "name": "Glitch Cube Assemble",
  "category": "loaders",
  "kind": "instanced",
  "tags": ["loader", "glitch", "cube", "assemble", "instancing", "transition"],
  "description": "A 3×3×3 cube-assembly transition: 27 instanced cubes fly in from a scattered shell to their grid slots as the assemble param rises, with hash-timed glitch jumps and per-cube colour flicker — all computed in the vertex shader, framed by an emissive bounding box.",
  "params": {
    "colorA": { "type": "color", "default": "#22d3ee", "label": "Cube colour" },
    "colorB": { "type": "color", "default": "#1e3a8a", "label": "Deep colour" },
    "colorC": { "type": "color", "default": "#f0f9ff", "label": "Glitch flash" },
    "assemble": { "type": "float", "default": 0.82, "min": 0.0, "max": 1.0, "step": 0.01, "label": "Assembly (0–1)" },
    "glitch": { "type": "float", "default": 1.0, "min": 0.0, "max": 2.0, "step": 0.05, "label": "Glitch amount" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Glitch rate" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Cyber Cyan": { "colorA": "#22d3ee", "colorB": "#1e3a8a", "colorC": "#f0f9ff" },
    "Glitch Pink": { "colorA": "#f472b6", "colorB": "#4c1d95", "colorC": "#fce7f3" },
    "Amber Crash": { "colorA": "#fbbf24", "colorB": "#7c2d12", "colorC": "#fef3c7" },
    "Terminal Green": { "colorA": "#4ade80", "colorB": "#14532d", "colorC": "#dcfce7" }
  },
  "demo": { "camera": [1.2, 1.15, 5.0], "lookAt": [0, 0, 0], "fov": 42, "bg": "#04070e" }
};

const CUBE_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uAssemble;
uniform float uGlitch;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec4 aSeed;   // xyz: grid -1..1, w: rand
varying float vRand;
varying float vGlitch;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float t = uTime * uSpeed;
  float k = clamp(uAssemble + 0.10 * sin(t * 0.9) * smoothstep(0.0, 0.2, uAssemble), 0.0, 1.0);
  vec3 target = aSeed.xyz * 0.54;
  vec3 scatter = (vec3(
    hudHash11(aSeed.w * 17.3 + 1.7),
    hudHash11(aSeed.w * 29.1 + 4.3),
    hudHash11(aSeed.w * 41.7 + 8.9)
  ) - 0.5) * 3.4;
  float e = smoothstep(0.0, 1.0, k);
  vec3 pos = mix(scatter, target, e);
  // glitch jump: random cubes teleport a little on hash-timed frames
  float tick = floor(t * 9.0);
  float g = step(0.86, hudHash11(tick * 3.3 + aSeed.w * 51.0)) * uGlitch;
  vec3 jit = (vec3(
    hudHash11(tick + aSeed.w * 7.1),
    hudHash11(tick * 1.7 + aSeed.w * 13.3),
    hudHash11(tick * 2.3 + aSeed.w * 19.7)
  ) - 0.5) * 0.5;
  pos += jit * g;
  float sc = mix(0.55, 1.0, e) * (1.0 + 0.18 * g);
  vec3 p = position * sc + pos;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vRand = aSeed.w;
  vGlitch = g;
  gl_Position = projectionMatrix * mv;
}
`;

const CUBE_FRAG = `
uniform float uTime;
uniform float uSpeed;
uniform float uGlow;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
varying float vRand;
varying float vGlitch;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.0);
  vec3 base = mix(colorB, colorA, 0.35 + 0.65 * vRand);
  vec3 col = base * (0.5 + 0.65 * ndv) + colorA * fres * 0.7;
  col += colorC * vGlitch * (0.5 + 0.5 * sin(uTime * uSpeed * 40.0 + vRand * 30.0));
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const N = 27;
  const base = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  const geo = base.clone();
  const seed = new Float32Array(N * 4);
  let i = 0;
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        seed[i * 4] = x; seed[i * 4 + 1] = y; seed[i * 4 + 2] = z;
        seed[i * 4 + 3] = ((i * 0.6180339) % 1 + 0.13) % 1;
        i++;
      }
    }
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: CUBE_VERT, fragmentShader: CUBE_FRAG });
  const cubes = new THREE.InstancedMesh(geo, mat, N);
  cubes.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let k = 0; k < N; k++) cubes.setMatrixAt(k, m4.identity());
  cubes.instanceMatrix.needsUpdate = true;
  group.add(cubes);

  // Bounding wire cube
  const frameMat = makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.6 } }));
  const H = 1.05;
  const eX = new THREE.BoxGeometry(H * 2, 0.018, 0.018);
  const eY = new THREE.BoxGeometry(0.018, H * 2, 0.018);
  const eZ = new THREE.BoxGeometry(0.018, 0.018, H * 2);
  const fgeos = [eX, eY, eZ];
  for (const a of [-H, H]) for (const b of [-H, H]) {
    let m = new THREE.Mesh(eX, frameMat); m.position.set(0, a, b); group.add(m);
    m = new THREE.Mesh(eY, frameMat); m.position.set(a, 0, b); group.add(m);
    m = new THREE.Mesh(eZ, frameMat); m.position.set(a, b, 0); group.add(m);
  }
  // Corner highlight blocks
  const cnGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const cnMat = makeFlat(uniforms, { additive: true });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Mesh(cnGeo, cnMat);
    c.position.set(sx * H, sy * H, sz * H);
    group.add(c);
  }

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      group.rotation.y = t * sp * 0.22;
      group.rotation.x = Math.sin(t * sp * 0.3) * 0.12;
    },
    dispose() {
      [base, geo, cnGeo].concat(fgeos).forEach((g) => g && g.dispose());
      [mat, frameMat, cnMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------- 30 · Magnetic Dot Wave (loaders) ----------
const __m30 = (() => {
// Miren Three.js HUD & Data-Viz Pack — 30 · Magnetic Dot Wave · 3D Loaders & Transitions

const meta = {
  "num": 30,
  "id": "magnetic-dot-wave",
  "name": "Magnetic Dot Wave",
  "category": "loaders",
  "kind": "instanced",
  "tags": ["loader", "magnetic", "dots", "wave", "instancing", "loading"],
  "description": "A 14×14 magnetic dot-field loader: instanced spheres ride a radial wave that swells and decays from a pulsing centre magnet while the whole grid is pulled inward on a slow breathing cycle, over a glass tray with magnet rings.",
  "params": {
    "colorA": { "type": "color", "default": "#38bdf8", "label": "Wave colour" },
    "colorB": { "type": "color", "default": "#1e3a8a", "label": "Base dots" },
    "colorC": { "type": "color", "default": "#fef9c3", "label": "Crests" },
    "wave": { "type": "float", "default": 1.0, "min": 0.2, "max": 1.8, "step": 0.05, "label": "Wave height" },
    "speed": { "type": "float", "default": 1.0, "min": 0.1, "max": 2.5, "step": 0.05, "label": "Wave speed" },
    "glow": { "type": "float", "default": 1.0, "min": 0.2, "max": 2.5, "step": 0.05, "label": "Intensity" }
  },
  "presets": {
    "Magnet Blue": { "colorA": "#38bdf8", "colorB": "#1e3a8a", "colorC": "#fef9c3" },
    "Crimson Field": { "colorA": "#fb7185", "colorB": "#4c0519", "colorC": "#ffe4e6" },
    "Violet Pull": { "colorA": "#a78bfa", "colorB": "#312e81", "colorC": "#f5f3ff" },
    "Copper Coil": { "colorA": "#fb923c", "colorB": "#7c2d12", "colorC": "#ffedd5" }
  },
  "demo": { "camera": [0, 2.6, 4.7], "lookAt": [0, -0.05, 0], "fov": 42, "bg": "#04070e" }
};

const DOT_VERT = `
uniform float uTime;
uniform float uSpeed;
uniform float uWave;
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
attribute vec2 aCell;
varying float vW;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  vec2 g = (aCell - 0.5) * 2.0;
  float d = length(g);
  float t = uTime * uSpeed;
  float radial = 0.30 * sin(d * 7.0 - t * 2.6) * exp(-d * 0.9);
  float crossw = 0.12 * sin(g.x * 4.0 + t * 1.3) * cos(g.y * 4.0 - t * 1.1);
  float w = (radial + crossw) * uWave;
  float pull = 1.0 - 0.20 * exp(-d * 2.2) * (0.55 + 0.45 * sin(t * 1.6));
  float sc = 1.0 + 0.75 * exp(-d * 3.0) * (0.55 + 0.45 * sin(t * 2.4));
  vec3 p = vec3(g.x * 1.55 * pull, w, g.y * 1.55 * pull) + position * sc;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vW = clamp(w * 1.2 + 0.5, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const DOT_FRAG = `
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float uGlow;
varying float vW;
varying vec3 vN;
varying vec3 vV;
${HUD_GLSL}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  vec3 col = mix(colorB, colorA, hudSmooth(0.15, 0.62, vW));
  col = mix(col, colorC, hudSmooth(0.62, 0.95, vW));
  col *= 0.5 + 0.65 * ndv;
  col += colorC * hudSmooth(0.80, 1.0, vW) * 0.35;
  gl_FragColor = vec4(col * max(uGlow, 0.05), 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  const group = new THREE.Group();
  const N = 14;
  const count = N * N;
  const base = new THREE.SphereGeometry(0.07, 12, 8);
  const geo = base.clone();
  const cell = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    cell[i * 2] = (i % N + 0.5) / N;
    cell[i * 2 + 1] = (Math.floor(i / N) + 0.5) / N;
  }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: DOT_VERT, fragmentShader: DOT_FRAG });
  const dots = new THREE.InstancedMesh(geo, mat, count);
  dots.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < count; i++) dots.setMatrixAt(i, m4.identity());
  dots.instanceMatrix.needsUpdate = true;
  group.add(dots);

  // Glass tray below
  const trayGeo = new THREE.CylinderGeometry(1.95, 1.95, 0.06, 64);
  const tray = new THREE.Mesh(trayGeo, makeSolid(uniforms, { glass: true }));
  tray.position.y = -0.55;
  group.add(tray);
  // Magnet rings
  const ringMat = makeFlat(uniforms);
  const ringGeos = [];
  for (const r of [0.42, 1.72]) {
    const g = new THREE.TorusGeometry(r, r < 1 ? 0.04 : 0.02, 8, 72);
    const m = new THREE.Mesh(g, ringMat);
    m.rotation.x = Math.PI / 2;
    m.position.y = -0.49;
    group.add(m);
    ringGeos.push(g);
  }
  const coreGeo = new THREE.SphereGeometry(0.16, 18, 12);
  const core = new THREE.Mesh(coreGeo, makeFlat(uniforms, { additive: true }));
  core.position.y = -0.3;
  group.add(core);
  const haloGeo = new THREE.SphereGeometry(0.36, 18, 12);
  const halo = new THREE.Mesh(haloGeo, makeFlat(Object.assign({}, uniforms, { uOpacity: { value: 0.3 } }), { additive: true }));
  halo.position.y = -0.3;
  group.add(halo);

  return {
    object3D: group,
    uniforms,
    update(t) {
      const sp = uniforms.speed.value;
      group.rotation.y = Math.sin(t * sp * 0.28) * 0.16;
      const beat = 0.5 + 0.5 * Math.sin(t * sp * 1.6);
      core.scale.setScalar(0.85 + 0.5 * beat);
      halo.scale.setScalar(0.8 + 0.5 * beat);
    },
    dispose() {
      [base, geo, trayGeo, coreGeo, haloGeo].concat(ringGeos).forEach((g) => g && g.dispose());
      [mat, tray.material, ringMat].forEach((m) => m && m.dispose());
    },
  };
}

return { meta, create };
})();

// ---------------------------------------------------------------------------------------------
// Registry & public API
// ---------------------------------------------------------------------------------------------
const __MODULES = [__m01, __m02, __m03, __m04, __m05, __m06, __m07, __m08, __m09, __m10, __m11, __m12, __m13, __m14, __m15, __m16, __m17, __m18, __m19, __m20, __m21, __m22, __m23, __m24, __m25, __m26, __m27, __m28, __m29, __m30];

const HUDS = __MODULES.map(function (m) { return m.meta; }).sort(function (a, b) { return a.num - b.num; });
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
 * Create a HUD / data-viz widget instance.
 *   const hud = createHud('radial-progress-ring', 'Cyan Core');   // preset name
 *   const hud = createHud('radial-progress-ring', { value: 0.72 });
 *   scene.add(hud.object3D);
 *   hud.setTime(t);  hud.setUniform('value', 0.8);  hud.applyPreset('Solar Flare');
 */
function createHud(id, params) {
  const mod = __BY_ID[id];
  if (!mod) throw new Error('[Miren HUD] Unknown widget id "' + id + '". Available: ' + Object.keys(__BY_ID).join(', '));
  const meta = mod.meta;
  const res = resolveParams(meta, params);
  const inst = mod.create(res.values);
  const state = {
    meta: meta,
    params: Object.assign({}, res.values),
    activePreset: res.preset,
    time: 0,
    data: null,
  };
  const handle = {
    id: id,
    meta: meta,
    object3D: inst.object3D,
    uniforms: inst.uniforms,
    hud: state,
    setTime: function (t) { return setTime(handle, t); },
    setUniform: function (key, value) { return setUniform(handle, key, value); },
    applyPreset: function (name) { return applyPreset(handle, name); },
    setData: function (data) { return setData(handle, data); },
    setView: function (heightPx) { return setViewHeight(handle, heightPx); },
    dispose: function () { return disposeHud(handle); },
  };
  handle._inst = inst;
  return handle;
}

function setTime(target, t) {
  if (!target || !target._inst) return target;
  target.hud.time = t;
  target.uniforms.uTime.value = t;
  if (target._inst.update) target._inst.update(t);
  return target;
}

function setUniform(target, key, value) {
  if (!target || !target._inst) return target;
  if (setUniformValue(target.uniforms, key, value)) {
    target.hud.params[key] = value;
    if (target._inst.set) target._inst.set(key, value);
  }
  return target;
}

function applyPreset(target, name) {
  if (!target || !target._inst) return target;
  const meta = target.meta;
  const p = meta.presets && meta.presets[name];
  if (!p) throw new Error('[Miren HUD] Unknown preset "' + name + '" for "' + meta.id + '". Available: ' + Object.keys(meta.presets || {}).join(', '));
  for (const k of Object.keys(p)) setUniform(target, k, p[k]);
  target.hud.activePreset = name;
  if (target._inst.onPreset) target._inst.onPreset(name);
  return target;
}

/**
 * Feed live data to a widget.
 *   number        -> sets the 'value' param (progress / level / charge)
 *   object        -> sets each key as a param uniform
 *   array / any   -> stored on handle.hud.data and passed to the widget's setData hook
 */
function setData(target, data) {
  if (!target || !target._inst) return target;
  target.hud.data = data;
  if (typeof data === 'number') {
    setUniform(target, 'value', data);
  } else if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const k of Object.keys(data)) {
      if (target.uniforms[k]) setUniform(target, k, data[k]);
    }
  }
  if (target._inst.setData) target._inst.setData(data);
  return target;
}

/** Kept for API parity with the other Miren packs (widgets are resolution independent). */
function setViewHeight(target, heightPx) {
  if (!target || !target._inst) return target;
  if (target.uniforms.uProj) {
    const fov = (target.meta.demo && target.meta.demo.fov) || 45;
    target.uniforms.uProj.value = heightPx / (2 * Math.tan((fov * Math.PI) / 360));
  }
  return target;
}

function disposeHud(target) {
  if (!target) return;
  const inst = target._inst;
  if (inst && inst.dispose) inst.dispose();
  else if (target.object3D) disposeTree(target.object3D);
  target._inst = null;
}

function stateOf(target) {
  return target && target.hud ? target.hud : null;
}

export {
  HUDS,
  createHud,
  setTime,
  setUniform,
  applyPreset,
  setData,
  setViewHeight,
  disposeHud,
  stateOf,
  getMeta,
  defaultParams,
  HUD_PACK_VERSION,
};
