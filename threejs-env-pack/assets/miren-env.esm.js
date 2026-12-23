// Miren Three.js Environments Pack — single-file ESM bundle v1.0.0 (2026-12-23)
// 30 procedural oceans, terrains, skies, atmospheres and worlds for Three.js (WebGLRenderer).
// Peer import: 'three' (npm three >= 0.160; tested on r170). License: MIT + commercial-use grant (see LICENSE.txt).
// Author: Miren Studio (Dogyun Kim).
import * as THREE from 'three';

// Miren Three.js Environments Pack — shared core (three r170, WebGLRenderer)
// Plain ESM that is valid TypeScript; full typings ship in types/index.d.ts.

const ENV_PACK_VERSION = '1.0.0';

/** Deterministic PRNG (mulberry32) — kept for parity with the rest of the Miren packs. */
function envRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Shared GLSL library for all 30 procedural environments:
 * hashes, 2D/3D value noise, fbm, ridged fbm, worley, caustics, sky/sun/stars/cloud helpers.
 * Every scene is computed inside a camera-centred sky dome from the view ray only
 * (textures = 0, models = 0, HDRIs = 0).
 */
const ENV_GLSL = `
#define ENV_PI 3.141592653589793
#define ENV_TAU 6.283185307179586

float envSaturate(float x) { return clamp(x, 0.0, 1.0); }

// GLSL smoothstep() is undefined when edge0 >= edge1 (returns 0 on ANGLE/SwiftShader).
// envSmooth() accepts edges in either order and behaves identically for ascending edges.
float envSmooth(float e0, float e1, float x) {
  float lo = min(e0, e1);
  float hi = max(e0, e1);
  float t = clamp((x - lo) / max(1e-6, hi - lo), 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  return (e0 <= e1) ? t : 1.0 - t;
}
mat2 envRot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float envHash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float envHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 envHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float envHash31(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 envHash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float envNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = envHash21(i);
  float b = envHash21(i + vec2(1.0, 0.0));
  float c = envHash21(i + vec2(0.0, 1.0));
  float d = envHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float envNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = envHash31(i);
  float b = envHash31(i + vec3(1.0, 0.0, 0.0));
  float c = envHash31(i + vec3(0.0, 1.0, 0.0));
  float d = envHash31(i + vec3(1.0, 1.0, 0.0));
  float e = envHash31(i + vec3(0.0, 0.0, 1.0));
  float g = envHash31(i + vec3(1.0, 0.0, 1.0));
  float h = envHash31(i + vec3(0.0, 1.0, 1.0));
  float k = envHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(a, b, f.x), mix(c, d, f.x), f.y),
    mix(mix(e, g, f.x), mix(h, k, f.x), f.y),
    f.z
  );
}

float envFbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * envNoise2(p); p = p * 2.03 + vec2(11.3, 7.1); a *= 0.5; }
  return s;
}
float envFbm2L(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * envNoise2(p); p = p * 2.03 + vec2(11.3, 7.1); a *= 0.5; }
  return s;
}
float envFbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * envNoise3(p); p = p * 2.03 + 11.3; a *= 0.5; }
  return s;
}
float envFbm3L(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * envNoise3(p); p = p * 2.03 + 11.3; a *= 0.5; }
  return s;
}
// Ridged multifractal (0..~1) — sharp mountain crests.
float envRidge2(vec2 p) {
  float s = 0.0, a = 0.5, prev = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(envNoise2(p) * 2.0 - 1.0);
    n = n * n;
    s += a * n * prev;
    prev = n;
    p = p * 2.07 + vec2(5.1, 9.2);
    a *= 0.5;
  }
  return s;
}
// Worley F1 / F2 distances (cell noise).
vec2 envWorley2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = envHash22(i + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return sqrt(vec2(d1, d2));
}

// Water caustic pattern (0..~2), animated with t.
float envCaustics(vec2 p, float t) {
  vec2 w1 = p + 0.42 * vec2(envNoise2(p * 1.3 + vec2(t * 0.31, 0.0)), envNoise2(p * 1.3 + vec2(5.2, t * 0.27)));
  vec2 w2 = p + 0.42 * vec2(envNoise2(p * 1.1 + vec2(7.0 - t * 0.24, 1.3)), envNoise2(p * 1.1 + vec2(3.3, 9.1 + t * 0.22)));
  vec2 a = envWorley2(w1 * 1.45);
  vec2 b = envWorley2(w2 * 1.65 + 4.7);
  float c1 = 1.0 - envSmooth(0.0, 0.16, a.y - a.x);
  float c2 = 1.0 - envSmooth(0.0, 0.14, b.y - b.x);
  return c1 * c1 * 1.6 + c2 * c2 * 1.6;
}

vec3 envAces(vec3 x) {
  x = max(x, vec3(0.0));
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// Vertical sky gradient: ground -> horizon -> zenith.
vec3 envSkyGrad(vec3 rd, vec3 zen, vec3 hor, vec3 gnd, float tight) {
  float y = rd.y;
  vec3 c = mix(hor, zen, pow(clamp(y, 0.0, 1.0), tight));
  return mix(c, gnd, envSmooth(0.0, -0.30, y));
}

// Sun / moon disc with halo. size = angular radius in radians (e.g. 0.03), glow = halo tightness.
vec3 envSun(vec3 rd, vec3 sunDir, vec3 col, float size, float glow) {
  float c = max(dot(normalize(rd), normalize(sunDir)), 0.0);
  float disk = envSmooth(cos(size), cos(size * 0.80), c);
  float halo = pow(c, glow);
  float corona = pow(c, glow * 5.0);
  return col * (disk * 4.0 + halo * 0.55 + corona * 0.7);
}

// Procedural 3D cell star field along a unit direction (scale ~ 70..160).
vec3 envStars(vec3 rd, float scale) {
  vec3 p = rd * scale;
  vec3 i = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 o = (envHash33(i) - 0.5) * 0.72;
  float d = length(f - o);
  float h = envHash31(i + 7.7);
  float s = step(0.935, h) * envSmooth(0.22, 0.0, d) * (0.35 + 0.9 * envHash11(h * 91.7));
  vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.70), envHash31(i + 3.1));
  return tint * s;
}

// Drifting fbm cloud layer in 0..1 for a planar uv.
float envCloud2(vec2 uv, float t, float scale, float cover, float warp) {
  vec2 q = uv * scale + vec2(t * 0.035, t * 0.012);
  float w = envNoise2(q * 0.6 + vec2(t * 0.02, 3.7)) * warp;
  float f = envFbm2(q + vec2(w, w * 0.6));
  return envSaturate((f - (1.0 - cover)) / max(0.05, cover * 0.45));
}

// Thin drifting fog bank along the horizon.
float envHorizonMist(vec3 rd, float t, float y0, float thick) {
  float az = atan(rd.x, -rd.z);
  float band = exp(-abs(rd.y - y0) / max(0.001, thick));
  float n = 0.55 + 0.45 * envFbm2(vec2(az * 2.4 + t * 0.02, y0 * 6.0));
  return clamp(band * n, 0.0, 1.0);
}

mat2 envRot2Use(float a) { return envRot2(a); }

// One directional sine wave: accumulates height h and gradient g (for analytic normals).
void envWaveAdd(inout float h, inout vec2 g, vec2 p, vec2 dir, float k, float amp, float spd, float phase, float t) {
  vec2 d = normalize(dir);
  float f = dot(p, d) * k + t * spd + phase;
  h += amp * sin(f);
  g += d * (amp * k * cos(f));
}

// Simple ray/plane intersection helper: returns t or -1.0.
float envPlaneY(vec3 ro, vec3 rd, float y) {
  if (abs(rd.y) < 1e-4) return -1.0;
  float t = (y - ro.y) / rd.y;
  return t > 0.0 ? t : -1.0;
}

// Ray/sphere intersection: returns nearest positive t or -1.0.
float envSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float cc = dot(oc, oc) - r * r;
  float h = b * b - cc;
  if (h < 0.0) return -1.0;
  h = sqrt(h);
  float t = -b - h;
  if (t < 0.0) t = -b + h;
  return t > 0.0 ? t : -1.0;
}
`;

/** Sky-dome vertex shader: passes the world-space view ray (camera -> vertex). */
const ENV_VERT = `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/** Build the uniform object for an environment instance from its param spec. */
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
  u.uProj = { value: 512 / (2 * Math.tan((((meta.demo && meta.demo.fov) || 45) * Math.PI) / 360)) };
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

/** Build the procedural sky-dome mesh: an inside-out sphere (r = 90) with the environment's fragment shader. */
function makeDome(uniforms, frag) {
  const geometry = new THREE.SphereGeometry(90, 48, 32);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ENV_VERT,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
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


// ---------- 01 · Gerstner Ocean (oceans) ----------
const __m01 = (() => {
// Miren Three.js Environments Pack — 01 · Gerstner Ocean · Oceans & Water


const meta = {
  "num": 1,
  "id": "gerstner-ocean",
  "name": "Gerstner Ocean",
  "category": "oceans",
  "kind": "water",
  "tags": [
    "ocean",
    "waves",
    "gerstner",
    "water",
    "fresnel",
    "sunset",
    "hero"
  ],
  "description": "Open-sea swell built from five analytic wave trains with fresnel sky reflection, sun glint, crest subsurface tint, wind-streak foam and distance haze. Fully procedural — no textures, no displacement buffers.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#0a3a5a",
      "label": "Deep water"
    },
    "colB": {
      "type": "color",
      "default": "#4d9fd8",
      "label": "Horizon sky"
    },
    "colC": {
      "type": "color",
      "default": "#ffe7b0",
      "label": "Sun"
    },
    "colD": {
      "type": "color",
      "default": "#0b3e78",
      "label": "Zenith sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "wave": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 2.0,
      "step": 0.05,
      "label": "Wave height"
    },
    "chop": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 2.2,
      "step": 0.05,
      "label": "Choppiness"
    },
    "sunEl": {
      "type": "float",
      "default": 0.35,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "foam": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Foam"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Sea haze"
    }
  },
  "presets": {
    "Tropical Noon": {
      "colA": "#0a6f8c",
      "colB": "#58b6ea",
      "colC": "#fff4d0",
      "colD": "#1668b8",
      "wave": 0.8,
      "chop": 0.85,
      "sunEl": 0.9,
      "foam": 0.85,
      "haze": 0.8
    },
    "Sunset Swell": {
      "colA": "#122f4a",
      "colB": "#e07a48",
      "colC": "#ffcf7a",
      "colD": "#3a2a5c",
      "wave": 1.3,
      "chop": 1.1,
      "sunEl": 0.1,
      "foam": 1.15,
      "haze": 1.25
    },
    "Storm Swell": {
      "colA": "#16242c",
      "colB": "#4f606c",
      "colC": "#b8c6d2",
      "colD": "#1f2e3a",
      "wave": 1.7,
      "chop": 1.35,
      "sunEl": 0.45,
      "foam": 1.7,
      "haze": 1.7
    },
    "Emerald Dawn": {
      "colA": "#0c3f3a",
      "colB": "#7fc4a8",
      "colC": "#ffe2a8",
      "colD": "#1b525e",
      "wave": 1.0,
      "chop": 0.95,
      "sunEl": 0.2,
      "foam": 0.95,
      "haze": 1.35
    }
  },
  "demo": {
    "camera": [
      0,
      2.4,
      7.5
    ],
    "lookAt": [
      0,
      0.9,
      -6
    ],
    "fov": 52,
    "bg": "#0a1a2a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uWave;
uniform float uChop;
uniform float uSunEl;
uniform float uFoam;
uniform float uHaze;
` + `
vec3 oceanSky(vec3 rd, vec3 sunDir, float t) {
  vec3 zen = mix(uColD, uColB, 0.1);
  vec3 col = envSkyGrad(rd, zen, uColB, uColA * 0.65, 0.65);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.7, 0.42, 0.55);
  col = mix(col, mix(uColB, vec3(1.0), 0.45) * (0.8 + 0.2 * uHaze), cl * 0.18 * envSmooth(0.01, 0.15, rd.y));
  col += envSun(rd, sunDir, uColC, 0.022, 70.0) * 0.55;
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.28, 0.03 + 0.34 * uSunEl, -1.0));
  vec3 sky = oceanSky(rd, sunDir, t);
  float tp = envPlaneY(ro, rd, 0.0);
  if (tp < 0.0) return sky;
  vec2 p = ro.xz + rd.xz * tp;
  float h = 0.0; vec2 g = vec2(0.0);
  envWaveAdd(h, g, p, vec2(1.0, 0.35), 0.55, 0.58, 0.85, 0.0, t);
  envWaveAdd(h, g, p, vec2(0.7, -0.6), 0.95, 0.30, 1.15, 1.7, t);
  envWaveAdd(h, g, p, vec2(-0.4, 0.9), 1.55, 0.17, 1.55, 4.1, t);
  envWaveAdd(h, g, p, vec2(0.9, 0.2), 2.45, 0.09, 2.05, 2.3, t);
  envWaveAdd(h, g, p, vec2(-0.8, 0.5), 3.70, 0.045, 2.55, 5.2, t);
  h *= uWave; g *= uWave * uChop;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(ro - vec3(p.x, 0.0, p.y));
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.80 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02;
  vec3 refl = oceanSky(normalize(R), sunDir, t) * 0.72;
  float hn = h / max(0.05, uWave);
  float crest = envSmooth(0.15, 1.0, hn);
  vec3 water = mix(uColA * 0.35, uColA * 1.05 + uColB * 0.06, crest);
  water += uColD * 0.14 * pow(max(0.0, 1.0 - ndv), 2.0) * (0.3 + 0.7 * crest);
  vec3 col = mix(water, refl, fres);
  vec3 Hh = normalize(sunDir + V);
  col += uColC * pow(max(dot(N, Hh), 0.0), 220.0) * 2.2;
  float streak = envFbm2(p * 2.3 + vec2(t * 0.4, 0.0));
  float lace = envNoise2(p * 7.0 + vec2(t * 0.7, 0.0));
  float foam = envSmooth(1.06, 1.36, hn + (streak - 0.5) * 0.5) * uFoam * (0.55 + 0.45 * lace);
  col = mix(col, vec3(0.92, 0.96, 1.0), clamp(foam, 0.0, 1.0) * 0.9);
  float fog = 1.0 - exp(-tp * 0.010 * uHaze);
  vec3 hazeCol = envSkyGrad(normalize(vec3(rd.x, 0.03, rd.z)), mix(uColD, uColB, 0.1), uColB, uColA, 0.65) * 0.85;
  col = mix(col, hazeCol, fog);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 02 · Stylized Toon Waves (oceans) ----------
const __m02 = (() => {
// Miren Three.js Environments Pack — 02 · Stylized Toon Waves · Oceans & Water


const meta = {
  "num": 2,
  "id": "toon-waves",
  "name": "Stylized Toon Waves",
  "category": "oceans",
  "kind": "water",
  "tags": [
    "toon",
    "cel shaded",
    "stylized",
    "anime",
    "ocean",
    "waves"
  ],
  "description": "Cel-shaded anime ocean: banded wave-height colour steps, hard-stepped foam caps, flat-lit facets and chunky painterly clouds with a bold sun disc — a hand-painted look from pure GLSL.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#0f48c0",
      "label": "Deep sea"
    },
    "colB": {
      "type": "color",
      "default": "#38cfef",
      "label": "Light sea"
    },
    "colC": {
      "type": "color",
      "default": "#fff3c8",
      "label": "Sun / cloud"
    },
    "colD": {
      "type": "color",
      "default": "#2f8cf0",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "wave": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 2.0,
      "step": 0.05,
      "label": "Wave height"
    },
    "bands": {
      "type": "float",
      "default": 3.0,
      "min": 2.0,
      "max": 6.0,
      "step": 1.0,
      "label": "Colour bands"
    },
    "sunEl": {
      "type": "float",
      "default": 0.7,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "foam": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Foam"
    }
  },
  "presets": {
    "Anime Azure": {
      "colA": "#1554c8",
      "colB": "#4fd6f7",
      "colC": "#fff6d5",
      "colD": "#3f9bff",
      "wave": 1.0,
      "bands": 3.0,
      "sunEl": 0.7,
      "foam": 1.0
    },
    "Peach Dusk": {
      "colA": "#6a3c9e",
      "colB": "#ff8fb1",
      "colC": "#ffe2a8",
      "colD": "#ff9c6e",
      "wave": 1.1,
      "bands": 3.0,
      "sunEl": 0.12,
      "foam": 1.0
    },
    "Sakura Sea": {
      "colA": "#7b4bc9",
      "colB": "#ffb7d5",
      "colC": "#fff0f6",
      "colD": "#ffc4e1",
      "wave": 0.9,
      "bands": 4.0,
      "sunEl": 0.4,
      "foam": 1.2
    },
    "Arctic Toon": {
      "colA": "#1d4f8a",
      "colB": "#bfe9ff",
      "colC": "#ffffff",
      "colD": "#7fc7ff",
      "wave": 1.2,
      "bands": 3.0,
      "sunEl": 0.25,
      "foam": 1.4
    }
  },
  "demo": {
    "camera": [
      0,
      2.2,
      7.5
    ],
    "lookAt": [
      0,
      0.8,
      -6
    ],
    "fov": 50,
    "bg": "#4aa8ff"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uWave;
uniform float uBands;
uniform float uSunEl;
uniform float uFoam;
` + `
vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(0.42, 0.08 + 0.42 * uSunEl, -1.0));
  vec3 sky = mix(uColD * 0.62, uColD, envSmooth(-0.02, 0.6, rd.y));
  sky += envSun(rd, sunDir, uColC, 0.05, 16.0) * 0.55;
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.07);
  float cl = envCloud2(cuv, t, 0.55, 0.5, 0.5);
  sky = mix(sky, mix(uColC, vec3(1.0), 0.7), step(0.46, cl) * 0.95);
  sky = mix(sky, uColB * 0.85, step(0.74, cl) * 0.5 * envSmooth(0.02, 0.16, rd.y));
  float tp = envPlaneY(ro, rd, 0.0);
  if (tp < 0.0) return sky;
  vec2 p = ro.xz + rd.xz * tp;
  float h = 0.0; vec2 g = vec2(0.0);
  envWaveAdd(h, g, p, vec2(1.0, 0.3), 0.55, 0.5, 1.1, 0.0, t);
  envWaveAdd(h, g, p, vec2(-0.5, 0.8), 0.95, 0.24, 1.5, 2.0, t);
  envWaveAdd(h, g, p, vec2(0.8, -0.5), 1.7, 0.10, 2.1, 4.0, t);
  h *= uWave;
  float hn = clamp(h / max(0.1, 0.84 * uWave) * 0.5 + 0.5, 0.0, 1.0);
  float bands = max(2.0, floor(uBands + 0.5));
  float b = floor(hn * bands) / max(1.0, bands - 1.0);
  vec3 sea = mix(uColA, uColB, clamp(b, 0.0, 1.0));
  vec3 N = normalize(vec3(-g.x * 0.9 * uWave, 1.0, -g.y * 0.9 * uWave));
  float lit = floor(clamp(dot(N, sunDir) * 1.5 + 0.5, 0.0, 1.0) * 3.0) / 3.0;
  sea *= 0.72 + 0.38 * lit;
  float foam = step(0.8, hn + 0.12 * envNoise2(p * 2.4 + t * 0.5)) * uFoam;
  sea = mix(sea, vec3(0.97, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.9);
  float fog = envSmooth(18.0, 70.0, tp);
  sea = mix(sea, uColB * 0.95, fog * 0.75);
  return sea;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 03 · Calm Lake Reflections (oceans) ----------
const __m03 = (() => {
// Miren Three.js Environments Pack — 03 · Calm Lake Reflections · Oceans & Water


const meta = {
  "num": 3,
  "id": "calm-lake",
  "name": "Calm Lake Reflections",
  "category": "oceans",
  "kind": "water",
  "tags": [
    "lake",
    "reflection",
    "mirror",
    "mountains",
    "mist",
    "night"
  ],
  "description": "Glass-calm alpine lake mirroring a procedural mountain ring, drifting clouds and sun or moon, with ripples that softly bend the reflection, shoreline mist and optional starfield.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#1f4257",
      "label": "Lake deep"
    },
    "colB": {
      "type": "color",
      "default": "#d9efff",
      "label": "Horizon"
    },
    "colC": {
      "type": "color",
      "default": "#fff3d6",
      "label": "Sun / moon"
    },
    "colD": {
      "type": "color",
      "default": "#4a86c9",
      "label": "Sky / mountains"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "ripple": {
      "type": "float",
      "default": 0.45,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Ripple"
    },
    "sunEl": {
      "type": "float",
      "default": 0.35,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "mist": {
      "type": "float",
      "default": 1.2,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Shore mist"
    },
    "night": {
      "type": "float",
      "default": 0.0,
      "min": 0.0,
      "max": 1.0,
      "step": 0.05,
      "label": "Stars"
    }
  },
  "presets": {
    "Mirror Morning": {
      "colA": "#1f4257",
      "colB": "#d9efff",
      "colC": "#fff3d6",
      "colD": "#4a86c9",
      "ripple": 0.45,
      "sunEl": 0.35,
      "mist": 1.2,
      "night": 0.0
    },
    "Alpine Dusk": {
      "colA": "#2a2440",
      "colB": "#ff9a7a",
      "colC": "#ffcf8f",
      "colD": "#5b4a8c",
      "ripple": 0.9,
      "sunEl": 0.1,
      "mist": 1.0,
      "night": 0.1
    },
    "Misty Autumn": {
      "colA": "#3a3a22",
      "colB": "#e8d9b0",
      "colC": "#ffe9c2",
      "colD": "#7a8a5a",
      "ripple": 0.8,
      "sunEl": 0.22,
      "mist": 1.8,
      "night": 0.0
    },
    "Moonlit Calm": {
      "colA": "#0a1424",
      "colB": "#2a4a7a",
      "colC": "#dfe9ff",
      "colD": "#12234a",
      "ripple": 0.7,
      "sunEl": 0.55,
      "mist": 1.0,
      "night": 1.0
    }
  },
  "demo": {
    "camera": [
      0,
      1.4,
      6.5
    ],
    "lookAt": [
      0,
      0.8,
      -8
    ],
    "fov": 50,
    "bg": "#9fc6e8"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uRipple;
uniform float uSunEl;
uniform float uMist;
uniform float uNight;
` + `
vec3 lakeSky(vec3 rd, vec3 sunDir, float t) {
  vec3 zen = mix(uColD, uColB, 0.2);
  vec3 col = envSkyGrad(rd, zen, uColB, uColA * 0.7, 0.5);
  float az = atan(rd.x, -rd.z);
  float r1 = 0.02 + 0.13 * envFbm2(vec2(az * 2.1, 0.0)) + 0.06 * envFbm2(vec2(az * 5.5, 3.1));
  float r2 = 0.008 + 0.075 * envFbm2(vec2(az * 3.3 + 4.0, 1.0));
  vec3 mount = mix(uColA * 0.30, uColD * 0.42, 0.4 + 0.35 * envFbm2(vec2(az * 6.0, 2.0)));
  float m1 = envSmooth(r1, r1 - 0.012, rd.y) * step(rd.y, 0.4);
  col = mix(col, mount, m1);
  float m2 = envSmooth(r2, r2 - 0.008, rd.y) * step(rd.y, 0.4);
  col = mix(col, uColD * 0.20, m2 * 0.9);
  vec2 cuv = rd.xz / (max(0.06, rd.y) + 0.22);
  float cl = envCloud2(cuv, t, 0.45, 0.46, 0.55);
  col = mix(col, mix(uColB, vec3(1.0), 0.55), cl * 0.5 * envSmooth(0.02, 0.2, rd.y));
  col += envSun(rd, sunDir, uColC, 0.03 + 0.02 * uNight, 14.0);
  col += envStars(rd, 90.0) * uNight * envSmooth(0.0, 0.2, rd.y) * 1.6;
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.25, 0.10 + 0.75 * uSunEl, -1.0));
  float tp = envPlaneY(ro, rd, 0.0);
  if (tp < 0.0) return lakeSky(rd, sunDir, t);
  vec2 p = ro.xz + rd.xz * tp;
  vec2 rip = vec2(envNoise2(p * 1.6 + vec2(t * 0.25, 0.0)) - 0.5, envNoise2(p * 1.6 + vec2(3.1, t * 0.21)) - 0.5);
  rip += 0.5 * vec2(envNoise2(p * 4.1 + vec2(0.0, -t * 0.35)) - 0.5, envNoise2(p * 4.1 + vec2(8.2, t * 0.30)) - 0.5);
  vec3 N = normalize(vec3(rip.x * 0.16 * uRipple, 1.0, rip.y * 0.16 * uRipple));
  vec3 R = reflect(rd, N); R.y = abs(R.y);
  vec3 refl = lakeSky(normalize(R), sunDir, t);
  float ndv = max(dot(N, -rd), 0.0);
  float fres = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);
  vec3 deep = uColA * 0.55 + uColD * 0.10;
  vec3 col = mix(deep, refl, clamp(fres + 0.25, 0.0, 1.0));
  vec3 Hh = normalize(sunDir - rd);
  col += uColC * pow(max(dot(N, Hh), 0.0), 400.0) * 1.5;
  float mist = envHorizonMist(rd, t, 0.0, 0.045) * 0.45 * uMist;
  col = mix(col, mix(uColB, vec3(1.0), 0.35), mist * envSmooth(4.0, 30.0, tp));
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 04 · Tropical Lagoon (oceans) ----------
const __m04 = (() => {
// Miren Three.js Environments Pack — 04 · Tropical Lagoon · Oceans & Water


const meta = {
  "num": 4,
  "id": "tropical-lagoon",
  "name": "Tropical Lagoon",
  "category": "oceans",
  "kind": "water",
  "tags": [
    "lagoon",
    "tropical",
    "shallow water",
    "caustics",
    "sandbar",
    "turquoise"
  ],
  "description": "Shallow turquoise lagoon with depth-graded water absorption, sunlit sandbars, animated sea-bed caustics, shoreline foam and sky reflection — the water colour comes from Beer-Lambert style absorption, not a flat tint.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#39d6c8",
      "label": "Shallow water"
    },
    "colB": {
      "type": "color",
      "default": "#0a4f8f",
      "label": "Deep water"
    },
    "colC": {
      "type": "color",
      "default": "#e6c98a",
      "label": "Sand"
    },
    "colD": {
      "type": "color",
      "default": "#4aa6e0",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "depth": {
      "type": "float",
      "default": 1.0,
      "min": 0.4,
      "max": 2.2,
      "step": 0.05,
      "label": "Depth"
    },
    "sunEl": {
      "type": "float",
      "default": 0.75,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "caustic": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Caustics"
    }
  },
  "presets": {
    "Bora Bora": {
      "colA": "#39d6c8",
      "colB": "#0a4f8f",
      "colC": "#e6c98a",
      "colD": "#4aa6e0",
      "depth": 1.0,
      "sunEl": 0.75,
      "caustic": 1.0
    },
    "Maldives Sunset": {
      "colA": "#4fcfb8",
      "colB": "#3a4080",
      "colC": "#f0cf98",
      "colD": "#e88f6a",
      "depth": 0.9,
      "sunEl": 0.15,
      "caustic": 0.8
    },
    "Caribbean Teal": {
      "colA": "#2fd6cc",
      "colB": "#0a6a9c",
      "colC": "#edd9a8",
      "colD": "#4096d8",
      "depth": 1.1,
      "sunEl": 0.85,
      "caustic": 1.2
    },
    "Hidden Cove": {
      "colA": "#58c8a8",
      "colB": "#10405e",
      "colC": "#c8b488",
      "colD": "#7fa8b8",
      "depth": 1.3,
      "sunEl": 0.45,
      "caustic": 1.0
    }
  },
  "demo": {
    "camera": [
      0,
      3.2,
      8.0
    ],
    "lookAt": [
      0,
      0.4,
      -4
    ],
    "fov": 55,
    "bg": "#7fd6ff"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uDepth;
uniform float uSunEl;
uniform float uCaustic;
` + `
vec3 lagoonSky(vec3 rd, vec3 sunDir, float t) {
  vec3 hor = mix(uColD, vec3(1.0), 0.12);
  vec3 col = envSkyGrad(rd, uColD * 0.72, hor, uColB, 0.7);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.5, 0.45, 0.6);
  col = mix(col, vec3(0.95), cl * 0.45 * envSmooth(0.02, 0.16, rd.y));
  col += envSun(rd, sunDir, mix(uColD, vec3(1.0), 0.55), 0.03, 50.0) * 0.5;
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(0.3, 0.35 + 0.7 * uSunEl, -1.0));
  vec3 sky = lagoonSky(rd, sunDir, t);
  float tp = envPlaneY(ro, rd, 0.0);
  if (tp < 0.0) return sky;
  vec2 p = ro.xz + rd.xz * tp;
  float depth = 0.25 + uDepth * (1.2 * envSmooth(4.0, 34.0, tp) + 0.55 * envFbm2(p * 0.22 + 3.0));
  depth = max(0.12, depth);
  float h = 0.0; vec2 g = vec2(0.0);
  envWaveAdd(h, g, p, vec2(1.0, 0.4), 0.9, 0.05, 1.3, 0.0, t);
  envWaveAdd(h, g, p, vec2(-0.3, 0.9), 1.7, 0.025, 1.9, 2.0, t);
  vec3 N = normalize(vec3(-g.x * 2.0, 1.0, -g.y * 2.0));
  vec3 V = normalize(ro - vec3(p.x, 0.0, p.y));
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  float ca = envCaustics(p * 0.8, t) * uCaustic * envSmooth(1.5, 0.25, depth);
  float sandRip = 0.5 + 0.5 * sin(p.x * 2.6 + envNoise2(p * 0.9) * 5.0);
  vec3 sand = uColC * (0.36 + 0.14 * sandRip + 0.40 * min(ca, 1.4));
  float absorb = 1.0 - exp(-depth * 1.9);
  vec3 water = mix(uColA * 0.80, uColB * 0.75, envSmooth(0.1, 1.0, absorb));
  vec3 under = mix(sand, water, clamp(absorb, 0.0, 1.0));
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.03;
  vec3 refl = lagoonSky(normalize(R), sunDir, t);
  vec3 col = mix(under, refl * 0.8, fres * 0.5);
  vec3 Hh = normalize(sunDir + V);
  col += mix(uColD, vec3(1.0), 0.6) * pow(max(dot(N, Hh), 0.0), 200.0) * 0.9;
  float shore = envSmooth(0.34, 0.12, depth) * (0.55 + 0.45 * envNoise2(p * 3.0 - t * 0.6));
  col = mix(col, vec3(1.0), clamp(shore, 0.0, 1.0) * 0.7);
  float fog = 1.0 - exp(-tp * 0.007);
  col = mix(col, mix(uColD, vec3(1.0), 0.15) * 0.8, fog * 0.55);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 05 · Abyssal Deep Sea (oceans) ----------
const __m05 = (() => {
// Miren Three.js Environments Pack — 05 · Abyssal Deep Sea · Oceans & Water


const meta = {
  "num": 5,
  "id": "abyssal-deep",
  "name": "Abyssal Deep Sea",
  "category": "oceans",
  "kind": "water",
  "tags": [
    "ocean",
    "night",
    "bioluminescence",
    "deep sea",
    "moonlight",
    "dark"
  ],
  "description": "Midnight open ocean: near-black swell with long moonlit reflections, bioluminescent crest ribbons and glowing plankton specks, plus volumetric light shafts and cold sea mist.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#03101c",
      "label": "Deep water"
    },
    "colB": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Bioluminescence"
    },
    "colC": {
      "type": "color",
      "default": "#0b1a2e",
      "label": "Night sky"
    },
    "colD": {
      "type": "color",
      "default": "#173c52",
      "label": "Mist"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "wave": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 2.0,
      "step": 0.05,
      "label": "Wave height"
    },
    "glow": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Bioluminescence glow"
    },
    "shafts": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Light shafts"
    },
    "mist": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Sea mist"
    }
  },
  "presets": {
    "Midnight Trench": {
      "colA": "#03101c",
      "colB": "#22d3ee",
      "colC": "#0b1a2e",
      "colD": "#173c52",
      "wave": 1.0,
      "glow": 1.0,
      "shafts": 1.0,
      "mist": 1.0
    },
    "Bioluminescent Bloom": {
      "colA": "#04140f",
      "colB": "#4ade80",
      "colC": "#0a1f1a",
      "colD": "#14504a",
      "wave": 0.9,
      "glow": 1.8,
      "shafts": 0.8,
      "mist": 1.1
    },
    "Kraken Wake": {
      "colA": "#070b1c",
      "colB": "#a78bfa",
      "colC": "#0c102a",
      "colD": "#2a2a5a",
      "wave": 1.5,
      "glow": 1.2,
      "shafts": 1.4,
      "mist": 1.3
    },
    "Polar Abyss": {
      "colA": "#03141e",
      "colB": "#7dd3fc",
      "colC": "#0a1c2c",
      "colD": "#2a4a66",
      "wave": 1.1,
      "glow": 1.1,
      "shafts": 1.3,
      "mist": 1.5
    }
  },
  "demo": {
    "camera": [
      0,
      3.4,
      8.5
    ],
    "lookAt": [
      0,
      0.4,
      -6
    ],
    "fov": 55,
    "bg": "#050c16"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uWave;
uniform float uGlow;
uniform float uShafts;
uniform float uMist;
` + `
vec3 abyssSky(vec3 rd, vec3 moonDir) {
  vec3 sky = mix(uColC * 0.9, uColC * 0.35, envSmooth(0.0, 0.55, rd.y));
  sky += envStars(rd, 110.0) * 0.9 * envSmooth(-0.02, 0.12, rd.y);
  sky += envSun(rd, moonDir, vec3(0.55, 0.68, 0.9), 0.035, 20.0) * 0.7;
  return sky;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 moonDir = normalize(vec3(0.2, 0.5, -1.0));
  vec3 sky = abyssSky(rd, moonDir);
  float tp = envPlaneY(ro, rd, 0.0);
  if (tp < 0.0) return sky;
  vec2 p = ro.xz + rd.xz * tp;
  float h = 0.0; vec2 g = vec2(0.0);
  envWaveAdd(h, g, p, vec2(0.9, 0.4), 0.42, 0.9, 0.55, 0.0, t);
  envWaveAdd(h, g, p, vec2(-0.5, 0.8), 0.77, 0.42, 0.85, 1.3, t);
  envWaveAdd(h, g, p, vec2(0.3, -0.9), 1.31, 0.22, 1.25, 3.5, t);
  envWaveAdd(h, g, p, vec2(0.7, 0.6), 2.3, 0.10, 1.75, 0.7, t);
  h *= uWave; g *= uWave;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(ro - vec3(p.x, 0.0, p.y));
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 4.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02;
  vec3 refl = abyssSky(normalize(R), moonDir);
  vec3 deep = uColA * 0.8;
  vec3 col = mix(deep, refl, fres);
  float crestN = envSmooth(0.78, 1.04, h / max(0.1, uWave) + 0.22 * (envNoise2(p * 1.7 + t * 0.3) - 0.5));
  crestN *= 0.55 + 0.45 * envNoise2(p * 3.1 - t * 0.45);
  float speck = pow(envNoise2(p * 6.0 + vec2(t * 0.4, 0.0)), 10.0);
  vec3 glow = uColB * (crestN * 1.8 * uGlow + speck * 2.6 * uGlow);
  col += glow * (0.4 + 0.6 * fres);
  vec3 Hh = normalize(moonDir + V);
  col += vec3(0.6, 0.75, 1.0) * pow(max(dot(N, Hh), 0.0), 320.0) * 1.4;
  float az = atan(rd.x, -rd.z);
  float shafts = pow(max(0.0, envNoise2(vec2(az * 7.0 + t * 0.1, 0.0)) - 0.35), 2.0) * uShafts;
  vec3 shaftCol = mix(uColD, uColB, 0.4) * shafts * 0.55 * envSmooth(0.0, 0.35, rd.y) * exp(-tp * 0.02);
  col += shaftCol;
  float fog = 1.0 - exp(-tp * 0.022 * uMist);
  col = mix(col, uColD * 0.55, fog * 0.85);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 06 · River Rapids (oceans) ----------
const __m06 = (() => {
// Miren Three.js Environments Pack — 06 · River Rapids · Oceans & Water


const meta = {
  "num": 6,
  "id": "river-rapids",
  "name": "River Rapids",
  "category": "oceans",
  "kind": "raymarch",
  "tags": [
    "river",
    "rapids",
    "whitewater",
    "rocks",
    "flow",
    "terrain"
  ],
  "description": "A fast mountain river carved through grassy banks: ray-marched channel with protruding boulders, flow-stretched normal ripples, whitewater streaks, sun glints and river mist.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#1e6b7a",
      "label": "Water"
    },
    "colB": {
      "type": "color",
      "default": "#eef7ff",
      "label": "Whitewater"
    },
    "colC": {
      "type": "color",
      "default": "#3f6b26",
      "label": "Bank grass"
    },
    "colD": {
      "type": "color",
      "default": "#6f8aa0",
      "label": "Rock / sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "flow": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Flow speed"
    },
    "foam": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Whitewater"
    },
    "sunEl": {
      "type": "float",
      "default": 0.7,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    }
  },
  "presets": {
    "Mountain Rapids": {
      "colA": "#165e70",
      "colB": "#eef7ff",
      "colC": "#3f6b26",
      "colD": "#6f8aa0",
      "flow": 1.0,
      "foam": 1.0,
      "sunEl": 0.7
    },
    "Golden Autumn River": {
      "colA": "#1e5f70",
      "colB": "#fff4e0",
      "colC": "#c47a22",
      "colD": "#b09078",
      "flow": 0.9,
      "foam": 0.9,
      "sunEl": 0.35
    },
    "Glacial Melt": {
      "colA": "#2470a0",
      "colB": "#ffffff",
      "colC": "#b8d6e2",
      "colD": "#98b2c4",
      "flow": 1.3,
      "foam": 1.3,
      "sunEl": 0.6
    },
    "Canyon Torrent": {
      "colA": "#2e4c5a",
      "colB": "#fff1e0",
      "colC": "#a8461f",
      "colD": "#b87850",
      "flow": 1.25,
      "foam": 1.2,
      "sunEl": 0.5
    }
  },
  "demo": {
    "camera": [
      0.4,
      2.4,
      8.5
    ],
    "lookAt": [
      0,
      0.4,
      -6
    ],
    "fov": 55,
    "bg": "#6f8aa0"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uFlow;
uniform float uFoam;
uniform float uSunEl;
` + `
float riverChannel(vec2 p) {
  return abs(p.x + 0.9 * sin(p.y * 0.22) + 0.2 * sin(p.y * 0.5 + 1.0));
}

float riverSurface(vec2 p, out float isRock) {
  float ch = riverChannel(p);
  float bank = envSmooth(1.6, 6.0, ch);
  float bh = bank * (0.9 + 2.2 * envFbm2L(p * 0.3 + 2.0)) + bank * 0.3 * envFbm2L(p * 1.3);
  float h = bank * bh;
  isRock = 0.0;
  if (bank < 0.08) {
    float baseZ = floor((p.y + 100.0) / 5.5);
    float rk = 0.0;
    for (int k = -1; k <= 1; k++) {
      float ci = baseZ + float(k);
      vec2 hh = envHash22(vec2(ci, 7.0));
      float R = 0.45 + 0.45 * hh.x;
      vec2 rc = vec2((hh.y - 0.5) * 1.9, (ci + 0.5) * 5.5 - 100.0);
      float dd = length(p - rc);
      rk = max(rk, sqrt(max(0.0, R * R - dd * dd)) * 1.1);
    }
    if (rk > 0.03) { isRock = 1.0; h = rk; }
  }
  return h;
}

vec3 riverSky(vec3 rd, vec3 sunDir, float t) {
  vec3 hor = mix(uColD, vec3(1.0), 0.30);
  vec3 col = envSkyGrad(rd, uColD * 0.55, hor, uColC * 0.35, 0.7);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.55, 0.45, 0.6);
  col = mix(col, vec3(0.95), cl * 0.45 * envSmooth(0.02, 0.16, rd.y));
  col += envSun(rd, sunDir, vec3(1.0, 0.95, 0.85), 0.028, 50.0) * 0.5;
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(0.25, 0.55 + 0.5 * uSunEl, -0.8));
  vec3 sky = riverSky(rd, sunDir, t);
  float isRock = 0.0;
  float th = -1.0;
  float tt = 0.6;
  float ttPrev = 0.6;
  for (int i = 0; i < 44; i++) {
    vec3 q = ro + rd * tt;
    float dummy;
    float h = riverSurface(q.xz, dummy);
    float dh = q.y - h;
    if (dh < 0.01) { th = tt; break; }
    ttPrev = tt;
    tt += clamp(dh * 0.4, 0.10 + tt * 0.018, 1.6);
    if (tt > 72.0) break;
  }
  if (th < 0.0) return sky;
  float lo = ttPrev, hi = th;
  for (int k = 0; k < 5; k++) {
    float mid = 0.5 * (lo + hi);
    vec3 qm = ro + rd * mid;
    float dm;
    float hm = riverSurface(qm.xz, dm);
    if (qm.y - hm < 0.01) hi = mid; else lo = mid;
  }
  th = hi;
  vec3 p = ro + rd * th;
  float dummyR;
  riverSurface(p.xz, dummyR);
  isRock = dummyR;
  float ch = riverChannel(p.xz);
  float isWater = (1.0 - isRock) * envSmooth(1.5, 0.9, ch);
  vec3 col;
  if (isWater > 0.55) {
    float t2 = t * uFlow * 3.0;
    vec2 fp = vec2(p.x, p.z - t2);
    float n1 = envNoise2(vec2(fp.x * 2.2, fp.y * 0.55));
    float n2 = envNoise2(vec2(fp.x * 4.8 + 5.0, fp.y * 1.3));
    vec3 Nw = normalize(vec3((n1 - 0.5) * 1.1, 1.0, (n2 - 0.5) * 0.7));
    vec3 V = normalize(ro - p);
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(Nw, V), 0.0), 4.0);
    vec3 R = reflect(-V, Nw); R.y = abs(R.y) + 0.05;
    vec3 refl = riverSky(normalize(R), sunDir, t);
    vec3 wcol = mix(uColA * 0.72, refl * 0.72, fres * 0.85);
    float streak = envFbm2(vec2(fp.x * 2.1, fp.y * 0.75) + 10.0);
    float foam = envSmooth(0.66, 0.86, streak) * uFoam * 0.8;
    wcol = mix(wcol, uColB, clamp(foam, 0.0, 1.0) * 0.9);
    wcol += vec3(1.0, 0.96, 0.88) * pow(max(dot(Nw, normalize(sunDir + V)), 0.0), 120.0) * 1.0;
    float fog = 1.0 - exp(-th * 0.012);
    col = mix(wcol, mix(uColD, vec3(1.0), 0.30) * 0.9, fog * 0.7);
    return col;
  }
  float e = 0.06;
  float d0;
  float hx1 = riverSurface(p.xz + vec2(e, 0.0), d0);
  float hx0 = riverSurface(p.xz - vec2(e, 0.0), d0);
  float hz1 = riverSurface(p.xz + vec2(0.0, e), d0);
  float hz0 = riverSurface(p.xz - vec2(0.0, e), d0);
  vec3 N = normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
  float ndl = max(dot(N, sunDir), 0.0);
  vec3 rockCol = uColD * (0.35 + 0.45 * envFbm2L(p.xz * 2.2));
  vec3 grassCol = uColC * (0.55 + 0.55 * envNoise2(p.xz * 0.9));
  float grassy = envSmooth(0.55, 0.85, N.y) * (1.0 - isRock);
  vec3 base = mix(rockCol, grassCol, grassy);
  col = base * (0.20 + 0.95 * ndl) + uColD * 0.06 * (0.5 + 0.5 * N.y);
  float fog = 1.0 - exp(-th * 0.012);
  col = mix(col, mix(uColD, vec3(1.0), 0.30) * 0.9, fog * 0.7);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 07 · Alpine Mountains (terrains) ----------
const __m07 = (() => {
// Miren Three.js Environments Pack — 07 · Alpine Mountains · Terrains & Biomes


const meta = {
  "num": 7,
  "id": "alpine-mountains",
  "name": "Alpine Mountains",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "mountains",
    "alps",
    "snow",
    "terrain",
    "heightfield",
    "hero"
  ],
  "description": "Ray-marched alpine ridge line from ridged multifractal noise: snow caps above a movable snow line, stratified rock, grassy valleys, drifting cloud layer and aerial haze.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#f2f6ff",
      "label": "Snow"
    },
    "colB": {
      "type": "color",
      "default": "#5a5f6b",
      "label": "Rock"
    },
    "colC": {
      "type": "color",
      "default": "#6ba6de",
      "label": "Sky"
    },
    "colD": {
      "type": "color",
      "default": "#fff0d0",
      "label": "Sun"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.5,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "snow": {
      "type": "float",
      "default": 0.55,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Snow line"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Haze"
    }
  },
  "presets": {
    "Swiss Dawn": {
      "colA": "#ffeef0",
      "colB": "#5a5668",
      "colC": "#e8a58f",
      "colD": "#ffd2a0",
      "sunEl": 0.12,
      "snow": 0.55,
      "haze": 1.2
    },
    "Snowbound Peaks": {
      "colA": "#f4f9ff",
      "colB": "#4a5464",
      "colC": "#5fa0e0",
      "colD": "#fff8e0",
      "sunEl": 0.8,
      "snow": 0.9,
      "haze": 0.8
    },
    "Summer Valley": {
      "colA": "#f2f6ff",
      "colB": "#6c6458",
      "colC": "#5ea6e8",
      "colD": "#fff6d8",
      "sunEl": 0.65,
      "snow": 0.15,
      "haze": 1.0
    },
    "Tibetan High Pass": {
      "colA": "#f6f2ff",
      "colB": "#7a6a5c",
      "colC": "#8fa8d8",
      "colD": "#ffe8c0",
      "sunEl": 0.45,
      "snow": 0.7,
      "haze": 1.4
    }
  },
  "demo": {
    "camera": [
      0,
      5.0,
      16
    ],
    "lookAt": [
      0,
      4.0,
      -12
    ],
    "fov": 55,
    "bg": "#6ba6de"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uSnow;
uniform float uHaze;
` + `
float terrainH(vec2 p) {
  float r = envRidge2(p * 0.055 + vec2(2.0, 1.0));
  return pow(r, 1.7) * 15.0 + envFbm2L(p * 0.19) * 2.4 - 2.0;
}

vec3 terrainNormal(vec2 p, float e) {
  float hx1 = terrainH(p + vec2(e, 0.0));
  float hx0 = terrainH(p - vec2(e, 0.0));
  float hz1 = terrainH(p + vec2(0.0, e));
  float hz0 = terrainH(p - vec2(0.0, e));
  return normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 56; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.02 + t * 0.0012) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.42, 0.12 + t * 0.025, 3.5);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.35, 0.16 + 0.6 * uSunEl, -0.7));
  vec3 skyCol = envSkyGrad(rd, uColC * 0.62, mix(uColC, vec3(1.0), 0.35), uColC * 0.4, 0.55);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.55, 0.45, 0.55);
  skyCol = mix(skyCol, vec3(0.92), cl * 0.55 * envSmooth(0.02, 0.18, rd.y));
  skyCol += envSun(rd, sunDir, uColD, 0.022, 60.0) * 0.55;
  float th = marchTerrain(ro, rd, 95.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 N = terrainNormal(p.xz, 0.12 + th * 0.004);
  float ndl = max(dot(N, sunDir), 0.0);
  float alt = p.y;
  float snowLine = 1.0 + 7.5 * (1.0 - uSnow);
  float snow = envSmooth(snowLine - 1.2, snowLine + 1.5, alt + (N.y - 0.6) * 6.0 + 1.6 * (envNoise2(p.xz * 0.6) - 0.5));
  vec3 rock = uColB * (0.55 + 0.5 * envFbm2L(p.xz * 0.8 + vec2(0.0, alt * 0.3)));
  rock *= 0.85 + 0.15 * sin(alt * 2.4);
  vec3 grass = vec3(0.08, 0.15, 0.05) * (0.7 + 0.6 * envNoise2(p.xz * 0.3));
  float grassMask = envSmooth(snowLine * 0.5, snowLine * 0.1, alt) * envSmooth(0.45, 0.8, N.y);
  vec3 base = mix(rock, grass, grassMask * 0.8);
  base = mix(base, uColA, snow);
  vec3 col = base * (0.16 + 1.05 * ndl) + uColC * 0.05 * (0.4 + 0.6 * N.y);
  float fog = 1.0 - exp(-th * 0.0075 * uHaze);
  vec3 haze = mix(uColC, vec3(1.0), 0.3) * 0.82;
  col = mix(col, haze, fog * 0.85);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 08 · Desert Dunes (terrains) ----------
const __m08 = (() => {
// Miren Three.js Environments Pack — 08 · Desert Dunes · Terrains & Biomes


const meta = {
  "num": 8,
  "id": "desert-dunes",
  "name": "Desert Dunes",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "desert",
    "dunes",
    "sand",
    "terrain",
    "sun",
    "warm"
  ],
  "description": "Endless wind-sculpted sand dunes: rotated sine swells with fine sand ripples, warm lit / cool shadow sand tones, crest glow and shimmering horizon haze under a blazing sky.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#e8b878",
      "label": "Lit sand"
    },
    "colB": {
      "type": "color",
      "default": "#8a5a3a",
      "label": "Shadow sand"
    },
    "colC": {
      "type": "color",
      "default": "#7fb8e8",
      "label": "Sky"
    },
    "colD": {
      "type": "color",
      "default": "#fff2d0",
      "label": "Sun"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.7,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "scale": {
      "type": "float",
      "default": 1.0,
      "min": 0.5,
      "max": 1.8,
      "step": 0.05,
      "label": "Dune size"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Haze"
    }
  },
  "presets": {
    "Sahara Noon": {
      "colA": "#f0c484",
      "colB": "#9a6a44",
      "colC": "#6fb0e8",
      "colD": "#fff8e0",
      "sunEl": 0.9,
      "scale": 1.0,
      "haze": 0.8
    },
    "Sunset Erg": {
      "colA": "#ff9a50",
      "colB": "#7a3a2a",
      "colC": "#c86a5a",
      "colD": "#ffd08a",
      "sunEl": 0.1,
      "scale": 1.15,
      "haze": 1.3
    },
    "Namib Twilight": {
      "colA": "#c88a70",
      "colB": "#4a3a5a",
      "colC": "#5a5a8a",
      "colD": "#ffb8a8",
      "sunEl": 0.25,
      "scale": 1.0,
      "haze": 1.6
    },
    "White Sands": {
      "colA": "#faf4ea",
      "colB": "#b0a8b8",
      "colC": "#8fc4f0",
      "colD": "#ffffff",
      "sunEl": 0.75,
      "scale": 0.85,
      "haze": 1.0
    }
  },
  "demo": {
    "camera": [
      0,
      4.2,
      15
    ],
    "lookAt": [
      0,
      2.0,
      -12
    ],
    "fov": 55,
    "bg": "#7fb8e8"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uScale;
uniform float uHaze;
` + `
float terrainH(vec2 p) {
  vec2 q = envRot2(0.35) * p / max(0.4, uScale);
  float d1 = sin(q.x * 0.21 + 1.8 * sin(q.y * 0.09 + 0.7));
  float d2 = sin(q.y * 0.17 + q.x * 0.05 + 2.2);
  float ripple = 0.10 * sin(q.x * 5.5 + 3.0 * envNoise2(q * 0.4));
  return (3.2 * d1 + 2.2 * d2) * uScale + ripple + 1.6 * envFbm2L(p * 0.08) - 2.5;
}

vec3 terrainNormal(vec2 p, float e) {
  float hx1 = terrainH(p + vec2(e, 0.0));
  float hx0 = terrainH(p - vec2(e, 0.0));
  float hz1 = terrainH(p + vec2(0.0, e));
  float hz0 = terrainH(p - vec2(0.0, e));
  return normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 48; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.02 + t * 0.0012) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.45, 0.15 + t * 0.03, 3.5);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(0.3, 0.18 + 0.75 * uSunEl, -0.7));
  vec3 skyCol = envSkyGrad(rd, uColC * 0.75, mix(uColC, uColA, 0.35), uColB, 0.55);
  skyCol += envSun(rd, sunDir, uColD, 0.03, 36.0) * 0.75;
  float th = marchTerrain(ro, rd, 88.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 N = terrainNormal(p.xz, 0.1 + th * 0.003);
  float ndl = max(dot(N, sunDir), 0.0);
  float rip = 0.5 + 0.5 * sin(p.x * 6.0 + p.z * 2.0 + envNoise2(p.xz * 0.5) * 4.0);
  vec3 sand = mix(uColB * 0.55, uColA, clamp(ndl * 1.15, 0.0, 1.0));
  sand *= 0.88 + 0.12 * rip;
  float crest = envSmooth(3.2, 6.2, p.y);
  sand += uColA * crest * 0.22;
  float fog = 1.0 - exp(-th * 0.010 * uHaze);
  vec3 haze = mix(uColC, uColA, 0.45) * 0.95;
  vec3 col = mix(sand, haze, fog * 0.85);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 09 · Volcanic Lava Ridge (terrains) ----------
const __m09 = (() => {
// Miren Three.js Environments Pack — 09 · Volcanic Lava Ridge · Terrains & Biomes


const meta = {
  "num": 9,
  "id": "volcanic-lava",
  "name": "Volcanic Lava Ridge",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "volcano",
    "lava",
    "basalt",
    "embers",
    "dark",
    "glow",
    "hero"
  ],
  "description": "Black basalt ridges surrounding a flowing lava valley: ray-marched terrain with a glowing molten lake, animated crust cracks, rim glow on nearby rock and drifting ash embers.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#3a1206",
      "label": "Lava crust"
    },
    "colB": {
      "type": "color",
      "default": "#ff7a18",
      "label": "Lava hot"
    },
    "colC": {
      "type": "color",
      "default": "#ffd166",
      "label": "Lava core"
    },
    "colD": {
      "type": "color",
      "default": "#4a3030",
      "label": "Ash sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "lava": {
      "type": "float",
      "default": -1.2,
      "min": -2.6,
      "max": 0.2,
      "step": 0.05,
      "label": "Lava level"
    },
    "glow": {
      "type": "float",
      "default": 1.2,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Glow"
    },
    "smoke": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Smoke"
    }
  },
  "presets": {
    "Iceland Fissure": {
      "colA": "#3a1206",
      "colB": "#ff7a18",
      "colC": "#ffd166",
      "colD": "#4a3030",
      "lava": -1.2,
      "glow": 1.2,
      "smoke": 1.0
    },
    "Eruption at Night": {
      "colA": "#2a0a04",
      "colB": "#ff4a10",
      "colC": "#ffe08a",
      "colD": "#1a1418",
      "lava": -0.8,
      "glow": 1.7,
      "smoke": 1.3
    },
    "Obsidian Caldera": {
      "colA": "#281018",
      "colB": "#ff5e2a",
      "colC": "#f2c14e",
      "colD": "#382830",
      "lava": -1.6,
      "glow": 1.0,
      "smoke": 0.8
    },
    "Ashen Dawn": {
      "colA": "#3a1c10",
      "colB": "#ff8a3a",
      "colC": "#ffe9b0",
      "colD": "#6a5a58",
      "lava": -1.4,
      "glow": 0.9,
      "smoke": 1.5
    }
  },
  "demo": {
    "camera": [
      0,
      3.4,
      12
    ],
    "lookAt": [
      0,
      0.5,
      -8
    ],
    "fov": 55,
    "bg": "#2a1818"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uLava;
uniform float uGlow;
uniform float uSmoke;
` + `
float rockH(vec2 p) {
  float r = envRidge2(p * 0.07 + vec2(4.0, 2.0));
  float h = pow(r, 1.5) * 9.0 - 2.2 + 1.4 * envFbm2L(p * 0.25);
  h -= 2.8 * envSmooth(7.0, 0.0, abs(p.x + 2.0 * sin(p.y * 0.15)));
  return h;
}

float surfH(vec2 p) { return max(rockH(p), uLava); }

float marchLava(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 56; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - surfH(q.xz);
    if (dh < 0.02 + t * 0.0012) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - surfH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.42, 0.12 + t * 0.025, 3.2);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.2, 0.45, -0.8));
  vec3 skyCol = envSkyGrad(rd, uColD * 0.55, mix(uColD, uColB, 0.28), uColD * 0.3, 0.6);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.1);
  float sm = envCloud2(cuv, t, 0.5, 0.55, 0.7);
  skyCol = mix(skyCol, uColD * 0.55, sm * 0.65 * uSmoke * envSmooth(0.0, 0.3, rd.y));
  float az = atan(rd.x, -rd.z);
  float ember = pow(envNoise2(vec2(az * 70.0, rd.y * 46.0 + t * 1.2)), 18.0) * 9.0 * envSmooth(0.0, 0.3, rd.y);
  skyCol += uColB * ember * uGlow * 0.55;
  float th = marchLava(ro, rd, 80.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  float rh = rockH(p.xz);
  if (rh < uLava + 0.06) {
    // molten lava surface
    vec2 fp = p.xz - vec2(0.0, t * 0.5);
    float f = envFbm2(fp * 1.3 + 3.0);
    float crack = envRidge2(fp * 0.5 + vec2(0.0, -t * 0.25));
    float hot = envSmooth(0.35, 0.8, f + 0.35 * (crack - 0.5));
    vec3 lava = mix(uColA * 0.6, uColB, hot);
    lava += uColC * pow(envSmooth(0.55, 0.95, crack), 2.0) * 1.3 * uGlow;
    lava += uColC * hot * hot * 0.35 * uGlow;
    float fog = 1.0 - exp(-th * 0.012);
    return mix(lava, mix(uColD, uColB, 0.3) * 0.8, fog * 0.5);
  }
  float e = 0.12;
  float hx1 = rockH(p.xz + vec2(e, 0.0));
  float hx0 = rockH(p.xz - vec2(e, 0.0));
  float hz1 = rockH(p.xz + vec2(0.0, e));
  float hz0 = rockH(p.xz - vec2(0.0, e));
  vec3 N = normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
  float ndl = max(dot(N, sunDir), 0.0);
  vec3 rock = vec3(0.055, 0.045, 0.045) * (0.6 + 0.7 * envFbm2L(p.xz * 1.1));
  rock *= 0.4 + 0.8 * ndl;
  // rim glow from the lava below
  float nearLava = envSmooth(3.2, 0.0, rh - uLava);
  float pulse = 0.65 + 0.35 * sin(t * 1.7 + rh * 2.0);
  rock += uColB * nearLava * nearLava * 0.55 * uGlow * pulse * (0.4 + 0.6 * max(0.0, N.y));
  rock += uColC * nearLava * nearLava * nearLava * 0.25 * uGlow;
  float fog = 1.0 - exp(-th * 0.012);
  vec3 col = mix(rock, mix(uColD, uColB, 0.3) * 0.8, fog * 0.6);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 10 · Arctic Ice Tundra (terrains) ----------
const __m10 = (() => {
// Miren Three.js Environments Pack — 10 · Arctic Ice Tundra · Terrains & Biomes


const meta = {
  "num": 10,
  "id": "arctic-ice",
  "name": "Arctic Ice Tundra",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "arctic",
    "ice",
    "snow",
    "tundra",
    "polar",
    "cold"
  ],
  "description": "Polar ice plain: smooth snowfields cut by crevasse fields and blue ice ridges, low sun with a soft halo, and a thick horizon haze that can white out into a snowstorm.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#eaf2fb",
      "label": "Snow"
    },
    "colB": {
      "type": "color",
      "default": "#57a8d8",
      "label": "Ice"
    },
    "colC": {
      "type": "color",
      "default": "#9cc4e8",
      "label": "Sky"
    },
    "colD": {
      "type": "color",
      "default": "#ffe2b0",
      "label": "Sun"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.35,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 3.0,
      "step": 0.05,
      "label": "Snow haze"
    }
  },
  "presets": {
    "Polar Day": {
      "colA": "#eef4fb",
      "colB": "#4f9ed4",
      "colC": "#8fc0ec",
      "colD": "#fff6e0",
      "sunEl": 0.5,
      "haze": 0.8
    },
    "Blue Hour Ice": {
      "colA": "#c8d8f0",
      "colB": "#2a5a9c",
      "colC": "#3a5a9c",
      "colD": "#ff9a6a",
      "sunEl": 0.08,
      "haze": 1.3
    },
    "Frozen Fjord": {
      "colA": "#e0ecf8",
      "colB": "#3a78b0",
      "colC": "#7fb0d8",
      "colD": "#ffe8c8",
      "sunEl": 0.3,
      "haze": 1.2
    },
    "Whiteout": {
      "colA": "#f4f7fa",
      "colB": "#8aa4b8",
      "colC": "#c8d4de",
      "colD": "#ffffff",
      "sunEl": 0.55,
      "haze": 2.8
    }
  },
  "demo": {
    "camera": [
      0,
      4.2,
      15
    ],
    "lookAt": [
      0,
      2.4,
      -12
    ],
    "fov": 55,
    "bg": "#9cc4e8"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uHaze;
` + `
float terrainH(vec2 p) {
  float base = envFbm2L(p * 0.11) * 3.2;
  float ridge = envRidge2(p * 0.085 + 5.0);
  float ice = envSmooth(0.55, 0.85, ridge) * 4.8;
  float crev = envSmooth(0.84, 0.99, envRidge2(p * 0.42 + 2.0)) * -1.6;
  return base + ice + crev - 1.6;
}

vec3 terrainNormal(vec2 p, float e) {
  float hx1 = terrainH(p + vec2(e, 0.0));
  float hx0 = terrainH(p - vec2(e, 0.0));
  float hz1 = terrainH(p + vec2(0.0, e));
  float hz0 = terrainH(p - vec2(0.0, e));
  return normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 52; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.02 + t * 0.0012) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.42, 0.12 + t * 0.025, 3.2);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.42, 0.14 + 0.5 * uSunEl, -0.8));
  vec3 skyCol = envSkyGrad(rd, uColC * 0.85, mix(uColC, vec3(1.0), 0.5), uColC * 0.7, 0.5);
  skyCol += envSun(rd, sunDir, uColD, 0.028, 40.0) * 0.7;
  float th = marchTerrain(ro, rd, 85.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 N = terrainNormal(p.xz, 0.11 + th * 0.003);
  float ndl = max(dot(N, sunDir), 0.0);
  float crev = envSmooth(0.62, 0.95, envRidge2(p.xz * 0.42 + 2.0));
  float iceMask = clamp(envSmooth(0.72, 0.45, N.y) * 0.8 + crev * 0.9, 0.0, 1.0);
  vec3 snow = uColA * (0.72 + 0.28 * envNoise2(p.xz * 0.35));
  vec3 ice = uColB * (0.55 + 0.5 * envNoise2(p.xz * 1.2 + p.y * 0.6));
  vec3 base = mix(snow, ice, iceMask);
  vec3 col = base * (0.34 + 0.78 * ndl) + uColC * 0.10 * (0.3 + 0.7 * N.y);
  // snow sparkle
  float sp = pow(envHash21(floor(p.xz * 14.0)), 30.0) * 2.5;
  col += uColD * sp * ndl;
  float fog = 1.0 - exp(-th * 0.014 * uHaze);
  vec3 haze = mix(uColC, vec3(1.0), 0.55) * 0.95;
  col = mix(col, haze, fog * 0.92);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 11 · Canyon Mesas (terrains) ----------
const __m11 = (() => {
// Miren Three.js Environments Pack — 11 · Canyon Mesas · Terrains & Biomes


const meta = {
  "num": 11,
  "id": "canyon-mesas",
  "name": "Canyon Mesas",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "canyon",
    "mesa",
    "desert",
    "strata",
    "sunset",
    "terrain"
  ],
  "description": "Terraced sandstone mesas with flat tops, steep cliff faces, horizontal strata colour bands and a winding canyon floor, lit by warm low sun with deep distance haze.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#b04a26",
      "label": "Red rock"
    },
    "colB": {
      "type": "color",
      "default": "#e89a50",
      "label": "Light strata"
    },
    "colC": {
      "type": "color",
      "default": "#5f93d0",
      "label": "Sky"
    },
    "colD": {
      "type": "color",
      "default": "#ffd8a8",
      "label": "Sun"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.6,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "terrace": {
      "type": "float",
      "default": 3.0,
      "min": 1.4,
      "max": 4.5,
      "step": 0.1,
      "label": "Terrace height"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Haze"
    }
  },
  "presets": {
    "Monument Valley": {
      "colA": "#c25a30",
      "colB": "#e8a25a",
      "colC": "#6fa8e0",
      "colD": "#fff0d0",
      "sunEl": 0.75,
      "terrace": 2.6,
      "haze": 0.9
    },
    "Grand Canyon Dusk": {
      "colA": "#8a3a2a",
      "colB": "#d8783a",
      "colC": "#a85a6a",
      "colD": "#ff9a5a",
      "sunEl": 0.12,
      "terrace": 2.8,
      "haze": 1.4
    },
    "Red Rock Sunrise": {
      "colA": "#b84a2a",
      "colB": "#f0a85a",
      "colC": "#e8a88a",
      "colD": "#ffd08a",
      "sunEl": 0.2,
      "terrace": 2.2,
      "haze": 1.2
    },
    "Desert Twilight": {
      "colA": "#6a3a4a",
      "colB": "#9a5a5a",
      "colC": "#4a4a8a",
      "colD": "#ffb8a0",
      "sunEl": 0.3,
      "terrace": 3.0,
      "haze": 1.5
    }
  },
  "demo": {
    "camera": [
      0,
      11.0,
      18
    ],
    "lookAt": [
      0,
      7.0,
      -12
    ],
    "fov": 55,
    "bg": "#5f93d0"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uTerrace;
uniform float uHaze;
` + `
float terrainH(vec2 p) {
  float f = envFbm2L(p * 0.05 + vec2(3.0, 7.0)) + 0.35 * envFbm2L(p * 0.13);
  float h = f * 15.0 - 5.0;
  float stepH = max(1.2, uTerrace);
  float q = h / stepH;
  float fq = floor(q);
  float fr = fract(q);
  float ter = (fq + envSmooth(0.64, 0.92, fr)) * stepH;
  ter -= 3.2 * envSmooth(6.0, 0.0, abs(p.x + 3.0 * sin(p.y * 0.08)));
  return ter;
}

vec3 terrainNormal(vec2 p, float e) {
  float hx1 = terrainH(p + vec2(e, 0.0));
  float hx0 = terrainH(p - vec2(e, 0.0));
  float hz1 = terrainH(p + vec2(0.0, e));
  float hz0 = terrainH(p - vec2(0.0, e));
  return normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 56; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.025 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 5; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.38, 0.10 + t * 0.02, 2.6);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.4, 0.12 + 0.62 * uSunEl, -0.75));
  vec3 skyCol = envSkyGrad(rd, uColC * 0.72, mix(uColC, uColB, 0.3), uColA * 0.5, 0.55);
  skyCol += envSun(rd, sunDir, uColD, 0.024, 50.0) * 0.6;
  float th = marchTerrain(ro, rd, 80.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 N = terrainNormal(p.xz, 0.09 + th * 0.0025);
  float ndl = max(dot(N, sunDir), 0.0);
  // horizontal strata bands + per-band hash tint
  float band = floor((p.y + 14.0) / 1.25);
  float bt = envHash11(band * 3.71 + 1.3);
  vec3 rock = mix(uColA, uColB, 0.25 + 0.65 * bt);
  rock *= 0.82 + 0.18 * envNoise2(p.xz * 0.7 + vec2(p.y * 0.35, 0.0));
  float cliff = envSmooth(0.75, 0.45, N.y);
  rock *= 1.0 - 0.28 * cliff;
  // sun-facing warm boost
  vec3 col = rock * (0.16 + 1.0 * ndl) + uColD * 0.06 * pow(max(dot(N, sunDir), 0.0), 4.0);
  float fog = 1.0 - exp(-th * 0.0065 * uHaze);
  vec3 haze = mix(uColC, uColB, 0.4) * 0.85;
  col = mix(col, haze, fog * 0.85);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 12 · Alien Crater World (terrains) ----------
const __m12 = (() => {
// Miren Three.js Environments Pack — 12 · Alien Crater World · Terrains & Biomes


const meta = {
  "num": 12,
  "id": "alien-crater",
  "name": "Alien Crater World",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "alien",
    "crater",
    "space",
    "moons",
    "purple",
    "scifi"
  ],
  "description": "An exoplanet surface pocked with overlapping impact craters (rims + bowls from a hashed cell grid), glowing mineral veins in the cracks, twin moons and a drifting spore haze under an alien sky.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#5a3a8a",
      "label": "Ground"
    },
    "colB": {
      "type": "color",
      "default": "#c06ad8",
      "label": "Crater rim"
    },
    "colC": {
      "type": "color",
      "default": "#38f0d0",
      "label": "Vein glow"
    },
    "colD": {
      "type": "color",
      "default": "#1a5a7a",
      "label": "Alien sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "glow": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Vein glow"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Haze"
    }
  },
  "presets": {
    "Xen Prime": {
      "colA": "#5a3a8a",
      "colB": "#c06ad8",
      "colC": "#38f0d0",
      "colD": "#1a5a7a",
      "glow": 1.0,
      "haze": 1.0
    },
    "Twin Moons": {
      "colA": "#4a3a7a",
      "colB": "#9a7ae8",
      "colC": "#7af0ff",
      "colD": "#2a2a6a",
      "glow": 1.3,
      "haze": 0.9
    },
    "Toxic Horizon": {
      "colA": "#3a5a2a",
      "colB": "#a8d83a",
      "colC": "#f0e03a",
      "colD": "#5a6a2a",
      "glow": 1.5,
      "haze": 1.4
    },
    "Crystal Dust": {
      "colA": "#7a5a9a",
      "colB": "#f0a0c8",
      "colC": "#ffffff",
      "colD": "#4a2a7a",
      "glow": 1.8,
      "haze": 1.2
    }
  },
  "demo": {
    "camera": [
      0,
      4.6,
      15
    ],
    "lookAt": [
      0,
      2.2,
      -12
    ],
    "fov": 55,
    "bg": "#1a5a7a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uGlow;
uniform float uHaze;
` + `
float terrainH(vec2 p) {
  float base = envFbm2L(p * 0.07 + vec2(1.0, 5.0)) * 4.0 - 1.5;
  float cr = 0.0;
  vec2 cell = floor(p / 9.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 ci = cell + vec2(float(x), float(y));
      vec2 h = envHash22(ci + 17.0);
      vec2 c = (ci + 0.2 + 0.6 * h) * 9.0;
      float R = 1.8 + 2.8 * envHash21(ci + 3.0);
      float d = length(p - c) / R;
      float t1 = (d - 1.0) * 4.5;
      float rim = exp(-t1 * t1) * 1.2;
      float bowl = envSmooth(1.0, 0.0, d) * -1.7;
      cr += (rim + bowl) * R * 0.28;
    }
  }
  return base + cr;
}

vec3 terrainNormal(vec2 p, float e) {
  float hx1 = terrainH(p + vec2(e, 0.0));
  float hx0 = terrainH(p - vec2(e, 0.0));
  float hz1 = terrainH(p + vec2(0.0, e));
  float hz0 = terrainH(p - vec2(0.0, e));
  return normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 56; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.03 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.4, 0.14 + t * 0.025, 3.2);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 moon1 = normalize(vec3(0.45, 0.42, -0.8));
  vec3 moon2 = normalize(vec3(-0.3, 0.22, -0.9));
  vec3 sunDir = moon1;
  vec3 skyCol = envSkyGrad(rd, uColD * 0.35, uColD * 0.9, uColA * 0.4, 0.55);
  skyCol += envStars(rd, 100.0) * 0.5 * envSmooth(0.0, 0.2, rd.y);
  skyCol += envSun(rd, moon1, mix(uColB, vec3(1.0), 0.4), 0.06, 22.0) * 0.9;
  skyCol += envSun(rd, moon2, uColC, 0.04, 26.0) * 0.7;
  // lingering moons visible in the sky
  float th = marchTerrain(ro, rd, 85.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 N = terrainNormal(p.xz, 0.12 + th * 0.003);
  float ndl = max(dot(N, sunDir), 0.0);
  float rimNoise = envNoise2(p.xz * 0.6);
  vec3 ground = mix(uColA * 0.6, uColB * 0.75, envSmooth(0.35, 0.9, rimNoise));
  ground *= 0.55 + 0.55 * envNoise2(p.xz * 1.7);
  // glowing mineral veins: thin ridged lines
  float vein = envRidge2(p.xz * 0.22 + 9.0);
  float line = envSmooth(0.80, 0.97, vein);
  vec3 col = ground * (0.24 + 0.9 * ndl);
  col += uColC * line * uGlow * (0.6 + 0.4 * sin(t * 1.4 + p.x * 0.3));
  // drifting spores
  float az = atan(rd.x, -rd.z);
  float spore = pow(envNoise2(vec2(az * 26.0, rd.y * 18.0 + t * 0.5)), 14.0) * 4.0;
  col += uColC * spore * uGlow * 0.5;
  float fog = 1.0 - exp(-th * 0.012 * uHaze);
  vec3 haze = mix(uColD, uColB, 0.35) * 0.85;
  col = mix(col, haze, fog * 0.8);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 13 · Floating Islands (terrains) ----------
const __m13 = (() => {
// Miren Three.js Environments Pack — 13 · Floating Islands · Terrains & Biomes


const meta = {
  "num": 13,
  "id": "floating-islands",
  "name": "Floating Islands",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "floating islands",
    "sky",
    "clouds",
    "fantasy",
    "archipelago",
    "sky islands"
  ],
  "description": "A sky archipelago: six grass-topped rock islands with conical undersides drifting above a puffy cloud sea, lit by a high sun under a drifting cloud layer.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#5fae4a",
      "label": "Island grass"
    },
    "colB": {
      "type": "color",
      "default": "#6e5642",
      "label": "Island rock"
    },
    "colC": {
      "type": "color",
      "default": "#f4f8ff",
      "label": "Cloud sea"
    },
    "colD": {
      "type": "color",
      "default": "#4f8fd8",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.55,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "drift": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Cloud drift"
    }
  },
  "presets": {
    "Skylark Morning": {
      "colA": "#5fae4a",
      "colB": "#8a7058",
      "colC": "#f4f8ff",
      "colD": "#4f8fd8",
      "sunEl": 0.55,
      "drift": 1.0
    },
    "Sunset Isles": {
      "colA": "#7a9a3a",
      "colB": "#9a5a48",
      "colC": "#ffd8b0",
      "colD": "#a85a7a",
      "sunEl": 0.14,
      "drift": 1.2
    },
    "Misty Highlands": {
      "colA": "#4f8a5a",
      "colB": "#6a6a72",
      "colC": "#d8e4ec",
      "colD": "#7a90b0",
      "sunEl": 0.35,
      "drift": 1.5
    },
    "Ether Drift": {
      "colA": "#8a6ac8",
      "colB": "#5a4a8a",
      "colC": "#e8d8ff",
      "colD": "#2a2a6a",
      "sunEl": 0.3,
      "drift": 2.0
    }
  },
  "demo": {
    "camera": [
      0,
      5.5,
      17
    ],
    "lookAt": [
      0,
      5.0,
      -8
    ],
    "fov": 55,
    "bg": "#4f8fd8"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uDrift;
` + `
// Island list: xyz = centre, w = radius (top dome height 0.35R, conical rock underside 1.1R)
float islandInside(vec3 p, vec4 isl, float t) {
  vec3 c = isl.xyz;
  c.y += 0.35 * sin(t * 0.35 + c.x);
  float R = isl.w;
  vec2 dxz = p.xz - c.xz;
  float d = length(dxz) / R;
  if (d > 1.0) return 0.0;
  float top = c.y + (1.0 - d * d) * R * 0.42;
  float bot = c.y - (1.0 - d) * R * 1.15 - 0.15 * R;
  return (p.y < top && p.y > bot) ? 1.0 : 0.0;
}

float islandField(vec3 p, float t) {
  float f = 0.0;
  f = max(f, islandInside(p, vec4(-6.5, 6.5, -8.0, 4.4), t));
  f = max(f, islandInside(p, vec4(5.5, 8.5, -16.0, 5.4), t));
  f = max(f, islandInside(p, vec4(0.5, 4.2, -23.0, 7.0), t));
  f = max(f, islandInside(p, vec4(10.5, 4.4, -7.0, 2.4), t));
  f = max(f, islandInside(p, vec4(-12.5, 9.0, -20.0, 3.2), t));
  return f;
}

vec3 islandNormal(vec3 p, float t) {
  float e = 0.12;
  float f0 = islandField(p + vec3(e, 0.0, 0.0), t) - islandField(p - vec3(e, 0.0, 0.0), t);
  float f1 = islandField(p + vec3(0.0, e, 0.0), t) - islandField(p - vec3(0.0, e, 0.0), t);
  float f2 = islandField(p + vec3(0.0, 0.0, e), t) - islandField(p - vec3(0.0, 0.0, e), t);
  vec3 g = vec3(f0, f1, f2);
  return length(g) > 1e-5 ? normalize(-g) : vec3(0.0, 1.0, 0.0);
}

vec3 cloudSea(vec2 p, float t, float dist) {
  vec2 uv = p * 0.09 + vec2(t * 0.03 * uDrift, 0.0);
  float f = envFbm2(uv + envFbm2(uv * 0.6) * 0.8);
  float puff = envSmooth(0.35, 0.75, f);
  vec3 c = mix(mix(uColC, uColD, 0.45), uColC, puff);
  c += uColC * 0.15 * puff;
  return mix(c, mix(uColD, uColC, 0.5), envSmooth(20.0, 85.0, dist));
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.3, 0.2 + 0.55 * uSunEl, -0.8));
  vec3 skyCol = envSkyGrad(rd, uColD * 0.72, mix(uColD, vec3(1.0), 0.45), mix(uColD, uColC, 0.6), 0.55);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv + vec2(t * 0.02 * uDrift, 0.0), t, 0.5, 0.45, 0.6);
  skyCol = mix(skyCol, vec3(0.95), cl * 0.7 * envSmooth(0.02, 0.18, rd.y));
  skyCol += envSun(rd, sunDir, vec3(1.0, 0.96, 0.85), 0.026, 50.0) * 0.65;

  // cloud sea plane at y = -3
  float tSea = envPlaneY(ro, rd, -3.0);
  vec3 seaCol = skyCol;
  if (tSea > 0.0) {
    vec3 ps = ro + rd * tSea;
    seaCol = cloudSea(ps.xz, t, tSea);
  }
  float th = -1.0;
  float tt = 0.6;
  float ttPrev = 0.6;
  for (int i = 0; i < 64; i++) {
    vec3 q = ro + rd * tt;
    if (islandField(q, t) > 0.0) { th = tt; break; }
    ttPrev = tt;
    tt += 0.22 + tt * 0.022;
    if (tt > 75.0) break;
  }
  if (th < 0.0) {
    // no island: if sea plane closer than sky, show cloud sea
    if (tSea > 0.0 && rd.y < 0.0) return seaCol;
    return skyCol;
  }
  float lo = ttPrev, hi = th;
  for (int k = 0; k < 5; k++) {
    float m = 0.5 * (lo + hi);
    if (islandField(ro + rd * m, t) > 0.0) hi = m; else lo = m;
  }
  th = hi;
  vec3 p = ro + rd * th;
  vec3 N = islandNormal(p, t);
  float ndl = max(dot(N, sunDir), 0.0);
  float grassy = envSmooth(0.35, 0.7, N.y);
  vec3 grass = uColA * (0.7 + 0.5 * envNoise2(p.xz * 0.9)) ;
  vec3 rock = uColB * (0.45 + 0.75 * envFbm2L(p.xz * 0.9 + p.y * 0.7));
  vec3 base = mix(rock, grass, grassy);
  // under-island rim light from clouds
  vec3 col = base * (0.22 + 0.95 * ndl) + uColC * 0.10 * pow(max(0.0, -N.y), 1.5);
  float fog = 1.0 - exp(-th * 0.012);
  col = mix(col, mix(uColD, uColC, 0.55), fog * 0.75);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 14 · Low-Poly Archipelago (terrains) ----------
const __m14 = (() => {
// Miren Three.js Environments Pack — 14 · Low-Poly Archipelago · Terrains & Biomes


const meta = {
  "num": 14,
  "id": "low-poly-archipelago",
  "name": "Low-Poly Archipelago",
  "category": "terrains",
  "kind": "raymarch",
  "tags": [
    "low poly",
    "islands",
    "archipelago",
    "stylized",
    "faceted",
    "sea"
  ],
  "description": "Stylized low-poly islands with faceted flat-shaded triangles (rebuilt per lattice cell from vertex heights), pastel shoreline sand, grass caps and a calm stylised sea with shore foam.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#2f9ec0",
      "label": "Sea"
    },
    "colB": {
      "type": "color",
      "default": "#f0d8a0",
      "label": "Sand"
    },
    "colC": {
      "type": "color",
      "default": "#56b85e",
      "label": "Grass"
    },
    "colD": {
      "type": "color",
      "default": "#a88a78",
      "label": "Rock"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "relief": {
      "type": "float",
      "default": 1.0,
      "min": 0.5,
      "max": 1.8,
      "step": 0.05,
      "label": "Island size"
    },
    "sunEl": {
      "type": "float",
      "default": 0.7,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    }
  },
  "presets": {
    "Pastel Atoll": {
      "colA": "#3fb8cc",
      "colB": "#f0dcae",
      "colC": "#7ac878",
      "colD": "#a88a78",
      "relief": 1.0,
      "sunEl": 0.7
    },
    "Coral Bay": {
      "colA": "#2faac8",
      "colB": "#f8d4a0",
      "colC": "#5fc06a",
      "colD": "#c87a6a",
      "relief": 1.1,
      "sunEl": 0.75
    },
    "Dusk Chain": {
      "colA": "#3a4a8a",
      "colB": "#c8a0a0",
      "colC": "#5a8a7a",
      "colD": "#7a5a8a",
      "relief": 1.0,
      "sunEl": 0.15
    },
    "Arctic Skerries": {
      "colA": "#3a6a9c",
      "colB": "#e8eef8",
      "colC": "#a8c8d8",
      "colD": "#8aa4b8",
      "relief": 0.9,
      "sunEl": 0.55
    }
  },
  "demo": {
    "camera": [
      0,
      4.2,
      13
    ],
    "lookAt": [
      0,
      1.6,
      -9
    ],
    "fov": 55,
    "bg": "#2f9ec0"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uRelief;
uniform float uSunEl;
` + `
float archH(vec2 p) {
  float h = envFbm2L(p * 0.07 + vec2(3.0, 1.0)) * 14.0 * uRelief;
  h -= envFbm2L(p * 0.21 + 7.0) * 2.6;
  h -= 4.6;
  // carve a channel down the middle so islands read as a chain
  h -= 5.0 * envSmooth(9.0, 2.0, abs(p.x - 2.0 * sin(p.y * 0.08)));
  return h;
}

float surfH(vec2 p) { return max(archH(p), 0.0); }

// low-poly lattice: returns facet normal + facet height for point p
vec3 facetInfo(vec2 p, out float fH, out float fHash) {
  float s = 1.7;
  vec2 g = p / s;
  vec2 ci = floor(g);
  vec2 f = fract(g);
  vec2 a, b, c;
  if (f.x + f.y < 1.0) { a = vec2(0.0, 0.0); b = vec2(1.0, 0.0); c = vec2(0.0, 1.0); }
  else { a = vec2(1.0, 1.0); b = vec2(1.0, 0.0); c = vec2(0.0, 1.0); }
  vec2 va = ci + a, vb = ci + b, vc = ci + c;
  float ha = archH(va * s) + 0.45 * (envHash21(va) - 0.5);
  float hb = archH(vb * s) + 0.45 * (envHash21(vb) - 0.5);
  float hc = archH(vc * s) + 0.45 * (envHash21(vc) - 0.5);
  vec3 pa = vec3(va.x * s, ha, va.y * s);
  vec3 pb = vec3(vb.x * s, hb, vb.y * s);
  vec3 pc = vec3(vc.x * s, hc, vc.y * s);
  vec3 n = normalize(cross(pb - pa, pc - pa));
  if (n.y < 0.0) n = -n;
  fH = (ha + hb + hc) / 3.0;
  fHash = envHash21(ci + 41.0);
  return n;
}

float marchArch(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 48; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - surfH(q.xz);
    if (dh < 0.02 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - surfH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.45, 0.15 + t * 0.03, 3.5);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.35, 0.16 + 0.6 * uSunEl, -0.75));
  vec3 skyCol = envSkyGrad(rd, uColA * 0.55, mix(uColA, vec3(1.0), 0.35), uColA * 0.8, 0.6);
  skyCol += envSun(rd, sunDir, vec3(1.0, 0.97, 0.88), 0.028, 50.0) * 0.6;
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.5, 0.42, 0.55);
  skyCol = mix(skyCol, vec3(0.96), cl * 0.6 * envSmooth(0.02, 0.18, rd.y));
  float th = marchArch(ro, rd, 85.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 col;
  float smoothH = archH(p.xz);
  if (smoothH <= 0.03 && p.y < 0.06) {
    // stylised sea: two-tone depth bands + moving highlight streaks + shore foam
    float dpt = envFbm2L(p.xz * 0.09 + vec2(t * 0.05, 0.0));
    vec3 sea = mix(uColA * 0.82, mix(uColA, vec3(1.0), 0.35), envSmooth(0.45, 0.75, dpt));
    float streak = envSmooth(0.72, 0.9, envFbm2(vec2(p.x * 0.5 + t * 0.3, p.z * 0.12)));
    sea = mix(sea, mix(uColA, vec3(1.0), 0.65), streak * 0.5);
    float fog = 1.0 - exp(-th * 0.008);
    return mix(sea, mix(uColA, vec3(1.0), 0.4), fog * 0.8);
  }
  float fH; float fHash;
  vec3 N = facetInfo(p.xz, fH, fHash);
  // foam ring where land meets sea
  float shore = envSmooth(0.9, 0.0, smoothH) * (0.6 + 0.4 * envNoise2(p.xz * 2.0 + t * 0.4));
  float ndl = max(dot(N, sunDir), 0.0);
  vec3 base;
  if (fH < 0.9) base = uColB;
  else if (fH < 2.6) base = mix(uColB, uColC, envSmooth(0.9, 1.6, fH));
  else base = mix(uColC, uColD, envSmooth(2.6, 4.0, fH) * 0.8 + 0.2 * step(0.7, N.y));
  base *= 0.9 + 0.2 * fHash;
  base = mix(base, vec3(0.97), clamp(shore, 0.0, 1.0) * 0.55);
  col = base * (0.42 + 0.72 * ndl);
  float fog = 1.0 - exp(-th * 0.008);
  col = mix(col, mix(uColA, vec3(1.0), 0.4), fog * 0.8);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 15 · Golden Hour Sunset (skies) ----------
const __m15 = (() => {
// Miren Three.js Environments Pack — 15 · Golden Hour Sunset · Skies & Atmosphere


const meta = {
  "num": 15,
  "id": "golden-sunset",
  "name": "Golden Hour Sunset",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "sunset",
    "golden hour",
    "sun",
    "clouds",
    "sky",
    "sea",
    "hero"
  ],
  "description": "Low sun over a calm sea: layered sunset gradient, glowing sun with halo, under-lit cloud deck drifting overhead and a shimmering sun path on the water — a pure direction shader (no marching).",
  "params": {
    "colA": {
      "type": "color",
      "default": "#ff5a3a",
      "label": "Afterglow"
    },
    "colB": {
      "type": "color",
      "default": "#ffb35a",
      "label": "Horizon"
    },
    "colC": {
      "type": "color",
      "default": "#fff0c0",
      "label": "Sun"
    },
    "colD": {
      "type": "color",
      "default": "#2a2a6a",
      "label": "Zenith"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.28,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun height"
    },
    "cloud": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Clouds"
    },
    "glow": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Sun glow"
    }
  },
  "presets": {
    "Golden Hour": {
      "colA": "#ff5a3a",
      "colB": "#ffb35a",
      "colC": "#fff0c0",
      "colD": "#2a2a6a",
      "sunEl": 0.28,
      "cloud": 1.0,
      "glow": 1.0
    },
    "Crimson Dusk": {
      "colA": "#e03a2a",
      "colB": "#ff7a4a",
      "colC": "#ffd090",
      "colD": "#3a1a4a",
      "sunEl": 0.2,
      "cloud": 1.2,
      "glow": 1.2
    },
    "Amber Horizon": {
      "colA": "#ff8a2a",
      "colB": "#ffc86a",
      "colC": "#fff4c8",
      "colD": "#2a3a7a",
      "sunEl": 0.45,
      "cloud": 0.8,
      "glow": 0.9
    },
    "Afterglow Pink": {
      "colA": "#ff6aa0",
      "colB": "#ffb0c0",
      "colC": "#ffe8e0",
      "colD": "#4a3a8a",
      "sunEl": 0.22,
      "cloud": 1.3,
      "glow": 1.1
    }
  },
  "demo": {
    "camera": [
      0,
      1.6,
      6.0
    ],
    "lookAt": [
      0,
      1.4,
      -6
    ],
    "fov": 55,
    "bg": "#2a2a6a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uCloud;
uniform float uGlow;
` + `
vec3 sunsetSky(vec3 rd, vec3 sunDir, float t) {
  float y = rd.y;
  vec3 col = envSkyGrad(rd, uColD * 0.75, mix(uColB, uColA, 0.35), uColA * 0.25, 0.6);
  float c = max(dot(rd, sunDir), 0.0);
  col += uColC * pow(c, 5.0) * 0.22 * uGlow;
  col += uColC * pow(c, 40.0) * 0.5 * uGlow;
  col += envSun(rd, sunDir, uColC, 0.03, 90.0) * 0.8 * uGlow;
  // cloud deck on a plane: under-lit near the sun
  vec2 cuv = rd.xz / (max(0.02, y) + 0.06);
  float cl = envCloud2(cuv * 0.5, t, 0.8, 0.52, 0.7) * uCloud;
  float lit = 0.25 + 0.75 * pow(c, 2.0);
  vec3 cloudCol = mix(mix(uColD, uColA, 0.45) * 0.8, mix(uColA, uColC, lit), lit);
  cloudCol = mix(cloudCol, uColB * 0.75, 0.25 * envSmooth(0.3, 0.9, cl));
  col = mix(col, cloudCol * 0.92, clamp(cl, 0.0, 1.0) * envSmooth(0.0, 0.06, y));
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.06, 0.015 + 0.22 * uSunEl, -1.0));
  vec3 skyCol = sunsetSky(rd, sunDir, t);
  if (rd.y >= 0.0) return skyCol;
  // sea: dark mirror + shimmering sun path
  float tp = envPlaneY(ro, rd, 0.0);
  vec2 p = ro.xz + rd.xz * tp;
  vec2 sh = normalize(-sunDir.xz);
  vec2 dh = normalize(rd.xz);
  float path = pow(max(dot(sh, dh), 0.0), 28.0);
  float spark = pow(envNoise2(vec2(p.x * 1.2, p.y * 5.0 - t * 1.6)), 3.0);
  vec3 refl = sunsetSky(normalize(vec3(rd.x, abs(rd.y), rd.z)), sunDir, t);
  vec3 sea = mix(uColD * 0.22, refl * 0.55, 0.55);
  sea += uColC * path * spark * 1.6 * uGlow;
  sea = mix(sea, uColB * 0.5, exp(-tp * 0.02) * 0.3);
  return sea;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 16 · Rayleigh Clear Noon (skies) ----------
const __m16 = (() => {
// Miren Three.js Environments Pack — 16 · Rayleigh Clear Noon · Skies & Atmosphere


const meta = {
  "num": 16,
  "id": "rayleigh-noon",
  "name": "Rayleigh Clear Noon",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "sky",
    "noon",
    "blue sky",
    "sun",
    "clouds",
    "hills",
    "clear day"
  ],
  "description": "Clear-day sky built from a Rayleigh-style blue gradient with forward-scatter glow around a white sun, wispy high cloud, a bright horizon haze band and hazy rolling hills on the skyline.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#b4c8b0",
      "label": "Hills / haze"
    },
    "colB": {
      "type": "color",
      "default": "#8fc6f4",
      "label": "Horizon"
    },
    "colC": {
      "type": "color",
      "default": "#fffdf0",
      "label": "Sun"
    },
    "colD": {
      "type": "color",
      "default": "#1648b8",
      "label": "Zenith"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.65,
      "min": 0.1,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "cloud": {
      "type": "float",
      "default": 0.9,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Clouds"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Horizon haze"
    }
  },
  "presets": {
    "Clear Noon": {
      "colA": "#b4c8b0",
      "colB": "#8fc6f4",
      "colC": "#fffdf0",
      "colD": "#1648b8",
      "sunEl": 0.65,
      "cloud": 1.1,
      "haze": 1.0
    },
    "High Altitude": {
      "colA": "#9ab8d8",
      "colB": "#7ab8f0",
      "colC": "#ffffff",
      "colD": "#0f3fb8",
      "sunEl": 0.8,
      "cloud": 0.5,
      "haze": 0.6
    },
    "Tropical Sky": {
      "colA": "#b8e0c0",
      "colB": "#bfe8f8",
      "colC": "#fff8e0",
      "colD": "#1a6ae0",
      "sunEl": 0.85,
      "cloud": 1.3,
      "haze": 1.3
    },
    "Winter Blue": {
      "colA": "#e8e8f0",
      "colB": "#d8e8f8",
      "colC": "#ffffff",
      "colD": "#2a6ad0",
      "sunEl": 0.35,
      "cloud": 0.6,
      "haze": 1.1
    }
  },
  "demo": {
    "camera": [
      0,
      1.6,
      6.0
    ],
    "lookAt": [
      0,
      2.4,
      -6
    ],
    "fov": 55,
    "bg": "#1f5fd8"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uCloud;
uniform float uHaze;
` + `
vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.3, 0.3 + 0.6 * uSunEl, -0.75));
  float mu = max(dot(rd, sunDir), 0.0);
  float y = clamp(rd.y, 0.0, 1.0);
  vec3 skyCol = mix(uColB, uColD * 0.9, pow(y, 0.45));
  // rayleigh-like phase brightening away from the horizon + forward scatter around the sun
  skyCol *= 0.88 + 0.22 * (0.75 * (1.0 + mu * mu));
  skyCol += uColC * pow(mu, 7.0) * 0.28;
  skyCol += envSun(rd, sunDir, uColC, 0.024, 130.0) * 0.9;
  // thin high clouds
  vec2 cuv = rd.xz / (max(0.02, rd.y) + 0.05);
  float cl = envCloud2(cuv * 0.42, t, 0.5, 0.56, 0.85) * uCloud;
  skyCol = mix(skyCol, vec3(0.97), clamp(cl, 0.0, 1.0) * 0.9 * envSmooth(0.015, 0.16, rd.y));
  // horizon haze
  float hz = exp(-y * 12.0) * 0.55 * uHaze;
  skyCol = mix(skyCol, mix(uColB, vec3(1.0), 0.35), clamp(hz, 0.0, 1.0));
  // hazy hills on the skyline
  float az = atan(rd.x, -rd.z);
  float ridge1 = 0.015 + 0.11 * envFbm2(vec2(az * 1.8, 0.7)) + 0.045 * envFbm2(vec2(az * 5.0, 2.0));
  float ridge2 = 0.005 + 0.07 * envFbm2(vec2(az * 2.6 + 4.0, 1.5)) + 0.02 * envFbm2(vec2(az * 8.0, 3.0));
  vec3 farHill = mix(uColD * 0.55, mix(uColB, uColA, 0.55) * 0.9, 0.55 + 0.25 * envNoise2(vec2(az * 4.0, 1.0)));
  vec3 nearHill = mix(uColD * 0.28, uColA * 0.42, 0.65 + 0.2 * envNoise2(vec2(az * 6.0, 2.0)));
  skyCol = mix(skyCol, farHill, envSmooth(ridge1, ridge1 - 0.012, rd.y) * step(rd.y, 0.35));
  skyCol = mix(skyCol, nearHill, envSmooth(ridge2, ridge2 - 0.01, rd.y) * step(rd.y, 0.3));
  skyCol = mix(skyCol, nearHill * 0.8, envSmooth(-0.02, -0.14, rd.y));
  return skyCol;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 17 · Aurora Borealis (skies) ----------
const __m17 = (() => {
// Miren Three.js Environments Pack — 17 · Aurora Borealis · Skies & Atmosphere


const meta = {
  "num": 17,
  "id": "aurora-borealis",
  "name": "Aurora Borealis",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "aurora",
    "northern lights",
    "night",
    "stars",
    "snow",
    "lake",
    "hero"
  ],
  "description": "Two layered aurora curtains made of drifting ray columns in green → cyan → violet, twinkling stars, a snowy mountain ring and a frozen lake that mirrors the lights with ripples.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#22e08a",
      "label": "Aurora low"
    },
    "colB": {
      "type": "color",
      "default": "#38d8ff",
      "label": "Aurora mid"
    },
    "colC": {
      "type": "color",
      "default": "#a060e8",
      "label": "Aurora high"
    },
    "colD": {
      "type": "color",
      "default": "#08142c",
      "label": "Night sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "aurora": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Aurora strength"
    },
    "stars": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Stars"
    }
  },
  "presets": {
    "Iceland Green": {
      "colA": "#22e08a",
      "colB": "#38d8ff",
      "colC": "#a060e8",
      "colD": "#08142c",
      "aurora": 1.0,
      "stars": 1.0
    },
    "Solar Storm": {
      "colA": "#ff4a9a",
      "colB": "#b060e8",
      "colC": "#38d8ff",
      "colD": "#140a2c",
      "aurora": 1.8,
      "stars": 0.8
    },
    "Lapland Night": {
      "colA": "#2ae0a0",
      "colB": "#60f0d0",
      "colC": "#c080f0",
      "colD": "#061020",
      "aurora": 1.2,
      "stars": 1.5
    },
    "Teal Dawn": {
      "colA": "#38e0c0",
      "colB": "#80e8ff",
      "colC": "#e080f0",
      "colD": "#10203c",
      "aurora": 0.9,
      "stars": 0.8
    }
  },
  "demo": {
    "camera": [
      0,
      1.5,
      6.0
    ],
    "lookAt": [
      0,
      1.6,
      -6
    ],
    "fov": 55,
    "bg": "#08142c"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uAurora;
uniform float uStars;
` + `
vec3 auroraSky(vec3 rd, float t) {
  vec3 col = mix(uColD * 1.1, uColD * 0.45, envSmooth(0.0, 0.7, rd.y));
  col += envStars(rd, 130.0) * (0.75 + 0.35 * sin(t * 2.2 + rd.x * 40.0)) * uStars;
  float az = atan(rd.x, -rd.z);
  float y = rd.y;
  // two curtain sheets, each with drifting base height and vertical ray columns
  for (int s = 0; s < 2; s++) {
    float fs = float(s);
    float base = 0.16 + 0.11 * fs + 0.26 * envNoise2(vec2(az * 2.2 + fs * 7.0 + t * 0.05, 1.0 + fs * 3.0));
    float rays = envNoise2(vec2(az * (46.0 + 18.0 * fs) + 6.0 * envNoise2(vec2(az * 5.0 + t * 0.08, 7.0 + fs)), t * 0.35 + fs * 2.0));
    float sheet = envNoise2(vec2(az * 3.0 + t * 0.06, 11.0 + fs));
    float win = envSmooth(base - 0.02, base + 0.04, y) * (1.0 - envSmooth(base + 0.16, base + 0.42, y));
    float inten = win * pow(rays, 2.2) * (0.35 + 0.9 * sheet) * (s == 0 ? 1.0 : 0.65);
    vec3 ac = mix(uColA, uColB, envSmooth(base, base + 0.18, y));
    ac = mix(ac, uColC, envSmooth(base + 0.16, base + 0.4, y) * 0.65);
    col += ac * inten * uAurora * 2.4;
  }
  // snowy mountain ring silhouette
  float ridge = 0.03 + 0.085 * envFbm2(vec2(az * 2.3, 0.0)) + 0.04 * envFbm2(vec2(az * 6.0, 2.0));
  float m = envSmooth(ridge, ridge - 0.01, y) * step(y, 0.32);
  float snowEdge = envSmooth(ridge - 0.02, ridge - 0.003, y);
  vec3 mount = mix(uColD * 0.5, mix(uColB, uColD, 0.55) * 0.5, snowEdge);
  col = mix(col, mount, m);
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  if (rd.y >= 0.0) return auroraSky(rd, t);
  // frozen lake mirroring the aurora
  float tp = envPlaneY(ro, rd, 0.0);
  vec2 p = ro.xz + rd.xz * tp;
  vec2 rip = vec2(envNoise2(p * 1.3 + vec2(t * 0.2, 0.0)) - 0.5, envNoise2(p * 1.3 + vec2(4.1, t * 0.17)) - 0.5);
  vec3 R = normalize(vec3(rd.x + rip.x * 0.05, -rd.y, rd.z + rip.y * 0.03));
  vec3 refl = auroraSky(R, t);
  float fres = 0.35 + 0.6 * pow(1.0 - max(0.0, -rd.y), 4.0);
  vec3 col = mix(uColD * 0.5, refl * 0.9, clamp(fres + 0.3, 0.0, 1.0));
  col = mix(col, mix(uColD, uColB, 0.35) * 0.6, exp(-tp * 0.03) * 0.35);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 18 · Starry Nebula Dome (skies) ----------
const __m18 = (() => {
// Miren Three.js Environments Pack — 18 · Starry Nebula Dome · Skies & Atmosphere


const meta = {
  "num": 18,
  "id": "starry-nebula",
  "name": "Starry Nebula Dome",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "space",
    "stars",
    "nebula",
    "milky way",
    "galaxy",
    "night sky"
  ],
  "description": "Deep-space sky dome: a dust-laned Milky Way band, domain-warped magenta / violet / cyan nebula clouds, two scales of twinkling cell stars and a faint shooting star arc.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#05061a",
      "label": "Deep space"
    },
    "colB": {
      "type": "color",
      "default": "#3a4ac8",
      "label": "Nebula 1"
    },
    "colC": {
      "type": "color",
      "default": "#9a7ae8",
      "label": "Nebula 2"
    },
    "colD": {
      "type": "color",
      "default": "#e8c8a0",
      "label": "Nebula 3"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "density": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Nebula density"
    },
    "stars": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Stars"
    },
    "dust": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 1.6,
      "step": 0.05,
      "label": "Dust lanes"
    }
  },
  "presets": {
    "Milky Way": {
      "colA": "#05061a",
      "colB": "#3a4ac8",
      "colC": "#9a7ae8",
      "colD": "#e8c8a0",
      "density": 1.0,
      "stars": 1.0,
      "dust": 1.0
    },
    "Orion Nebula": {
      "colA": "#050414",
      "colB": "#e05090",
      "colC": "#5a8ae8",
      "colD": "#38d8ff",
      "density": 1.4,
      "stars": 0.9,
      "dust": 0.6
    },
    "Deep Field": {
      "colA": "#02030c",
      "colB": "#2a3a6a",
      "colC": "#5a6a9a",
      "colD": "#c8d0e8",
      "density": 0.6,
      "stars": 1.9,
      "dust": 0.4
    },
    "Magenta Drift": {
      "colA": "#0c0418",
      "colB": "#c038a0",
      "colC": "#ff8ad0",
      "colD": "#6a40e0",
      "density": 1.5,
      "stars": 1.0,
      "dust": 0.8
    }
  },
  "demo": {
    "camera": [
      0,
      0.0,
      0.0
    ],
    "lookAt": [
      0,
      0.35,
      -1.0
    ],
    "fov": 62,
    "bg": "#05061a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uDensity;
uniform float uStars;
uniform float uDust;
` + `
vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 d = normalize(rd);
  vec3 col = uColA * 0.9;
  // galactic band along an inclined great circle
  vec3 bn = normalize(vec3(0.42, 0.72, 0.55));
  float bd = abs(dot(d, bn));
  float band = exp(-bd * bd * 14.0);
  float bandCore = exp(-bd * bd * 90.0);
  // domain-warped nebula clouds
  vec3 q = d * 2.3 + 5.0;
  float n1 = envFbm3(q + vec3(t * 0.006, 0.0, 0.0));
  float n2 = envFbm3(q * 2.2 + vec3(4.7, 1.3, 8.1));
  float w = n1 * 0.75 + n2 * 0.35;
  float neb = envSmooth(0.34, 0.84, w + band * 0.30) * uDensity;
  vec3 nebA = mix(uColB, uColC, envSmooth(0.35, 0.85, n2));
  vec3 nebB = mix(nebA, uColD, envSmooth(0.55, 0.95, n1 * n2 * 4.0) * 0.55);
  col += nebB * neb * (0.22 + 1.15 * band);
  col += uColD * bandCore * 0.35 * envSmooth(0.3, 0.8, n1);
  // dark dust lanes
  float dust = envSmooth(0.42, 0.60, envFbm3(q * 1.7 + vec3(9.1, 2.2, 3.3)));
  col *= 1.0 - 0.8 * dust * band * uDust;
  // stars (two densities) + twinkle
  col += mix(vec3(0.85, 0.9, 1.0), vec3(1.0, 0.9, 0.78), envHash31(floor(d * 90.0))) * envStars(d, 165.0) * 1.5 * uStars;
  col += vec3(0.8, 0.86, 1.0) * envStars(d, 72.0) * (0.5 + 0.7 * band) * 0.8 * uStars;
  col *= 0.94 + 0.06 * sin(t * 3.4 + d.x * 37.0);
  // faint shooting star
  float seg = floor(t * 0.35);
  float st = fract(t * 0.35);
  vec3 sp = normalize(vec3(0.55 - 0.7 * st, 0.62 - 0.28 * st, -0.6));
  float sd = length(d - sp);
  col += vec3(0.9, 0.95, 1.0) * envSmooth(0.012, 0.0, sd) * (1.0 - st) * 1.8;
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 19 · Cyberpunk Rain Sky (skies) ----------
const __m19 = (() => {
// Miren Three.js Environments Pack — 19 · Cyberpunk Rain Sky · Skies & Atmosphere


const meta = {
  "num": 19,
  "id": "cyberpunk-rain",
  "name": "Cyberpunk Rain Sky",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "cyberpunk",
    "city",
    "neon",
    "rain",
    "night",
    "synthwave",
    "skyline"
  ],
  "description": "Rain-soaked neon metropolis: three parallax skyscraper layers with hashed layouts, lit window grids, glowing roof lines and vertical neon signs, magenta / cyan fog and slanted rain streaks.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#0a0a1e",
      "label": "Night"
    },
    "colB": {
      "type": "color",
      "default": "#7a2a8a",
      "label": "Horizon glow"
    },
    "colC": {
      "type": "color",
      "default": "#ff2a8a",
      "label": "Neon A"
    },
    "colD": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Neon B"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "rain": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Rain"
    },
    "neon": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Neon glow"
    }
  },
  "presets": {
    "Neon Tokyo": {
      "colA": "#0a0a1e",
      "colB": "#7a2a8a",
      "colC": "#ff2a8a",
      "colD": "#22d3ee",
      "rain": 1.0,
      "neon": 1.0
    },
    "Synthwave Night": {
      "colA": "#0c0820",
      "colB": "#4a1a8a",
      "colC": "#ff3a9a",
      "colD": "#a040ff",
      "rain": 0.7,
      "neon": 1.3
    },
    "Blade Rain": {
      "colA": "#0a1018",
      "colB": "#2a4a6a",
      "colC": "#ff8a2a",
      "colD": "#38b8e8",
      "rain": 1.7,
      "neon": 1.1
    },
    "Violet Grid": {
      "colA": "#0c0a24",
      "colB": "#4a2a9a",
      "colC": "#b060ff",
      "colD": "#4af0e0",
      "rain": 1.0,
      "neon": 1.2
    }
  },
  "demo": {
    "camera": [
      0,
      3.0,
      8.0
    ],
    "lookAt": [
      0,
      3.6,
      -8
    ],
    "fov": 55,
    "bg": "#0a0a1e"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uRain;
uniform float uNeon;
` + `
vec3 cityLayer(vec3 col, vec3 rd, float az, float scale, float seed, vec3 body, vec3 winCol, vec3 neonA, vec3 neonB, float fogMix) {
  if (rd.y < 0.0) return col;
  float x = az * scale + seed * 3.0;
  float ci = floor(x);
  float fx = fract(x);
  float gapL = envHash11(ci * 2.3 + seed) * 0.16;
  float gapR = envHash11(ci * 2.3 + 1.0 + seed) * 0.16;
  float inX = step(gapL, fx) * step(fx, 1.0 - gapR);
  float bh = 0.04 + 0.30 * pow(envHash11(ci + seed * 3.0 + 0.5), 1.7);
  if (envHash11(ci + seed * 5.0 + 2.0) > 0.84) bh *= 0.32;
  if (inX < 0.5 || rd.y > bh) return col;
  float wx = (fx - gapL) / max(0.05, 1.0 - gapL - gapR);
  vec3 bcol = body * (0.5 + 0.5 * envSmooth(bh, 0.0, rd.y));
  // lit window grid
  float cols = 7.0 + floor(envHash11(ci + 4.4 + seed) * 5.0);
  float colI = floor(wx * cols);
  float rowI = floor(rd.y * 95.0);
  vec2 wid = vec2(ci * 13.1 + colI * 3.7, rowI * 1.9 + seed);
  float lit = step(0.70, envHash21(wid));
  float wmask = step(0.20, fract(wx * cols)) * step(0.35, fract(rd.y * 95.0)) * envSmooth(bh, bh - 0.004, rd.y);
  vec3 wc = mix(winCol, mix(neonA, neonB, envHash21(wid + 3.3)), step(0.80, envHash21(wid + 7.7)));
  bcol += wc * lit * wmask * 0.85 * uNeon;
  // neon roof line + vertical sign strip
  vec3 signCol = mix(neonA, neonB, envHash11(ci + seed));
  float roof = step(0.70, envHash11(ci + 11.0 + seed));
  bcol += signCol * roof * envSmooth(0.006, 0.0, abs(rd.y - bh)) * 2.2 * uNeon;
  float strip = step(0.78, envHash11(ci + 21.0 + seed)) * envSmooth(0.022, 0.0, abs(wx - 0.07)) * envSmooth(bh * 0.9, bh * 0.45, rd.y);
  bcol += signCol * strip * 1.5 * uNeon;
  return mix(bcol, col, fogMix);
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 col = envSkyGrad(rd, uColA * 0.55, mix(uColA, uColB, 0.65), uColA * 0.3, 0.65);
  col += uColB * 0.5 * exp(-max(rd.y, 0.0) * 7.0);
  float az = atan(rd.x, -rd.z);
  if (rd.y < 0.0) {
    vec3 street = uColA * 0.4;
    street += mix(uColB, uColC, 0.5) * exp(rd.y * 11.0) * 0.45;
    col = street;
  }
  col = cityLayer(col, rd, az, 22.0, 1.7, uColA * 0.28 + uColB * 0.10, mix(uColC, uColD, 0.5), uColC, uColD, 0.72);
  col = cityLayer(col, rd, az, 13.0, 4.1, uColA * 0.20 + uColB * 0.04, uColC * 0.9, uColC, uColD, 0.5);
  col = cityLayer(col, rd, az, 7.5, 9.3, uColA * 0.14, mix(uColC, vec3(1.0), 0.4), uColC, uColD, 0.22);
  // slanted rain streaks
  float rn = envNoise2(vec2(az * 120.0 + rd.y * 55.0, rd.y * 7.0 - t * 5.0));
  float rain = envSmooth(0.80, 0.94, rn) * uRain;
  col += vec3(0.65, 0.78, 1.0) * rain * 0.22;
  col += mix(uColC, uColD, 0.5) * rain * 0.10 * uNeon;
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 20 · Storm Front Clouds (skies) ----------
const __m20 = (() => {
// Miren Three.js Environments Pack — 20 · Storm Front Clouds · Skies & Atmosphere


const meta = {
  "num": 20,
  "id": "storm-front",
  "name": "Storm Front Clouds",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "storm",
    "clouds",
    "lightning",
    "thunderstorm",
    "supercell",
    "rain"
  ],
  "description": "Brooding supercell cloud deck built from two warped fbm layers, a tattered rain curtain hanging to the horizon, and intermittent sheet-lightning flicker glowing inside the cloud mass.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#16222a",
      "label": "Storm dark"
    },
    "colB": {
      "type": "color",
      "default": "#4a5c68",
      "label": "Storm grey"
    },
    "colC": {
      "type": "color",
      "default": "#d8e8ff",
      "label": "Lightning"
    },
    "colD": {
      "type": "color",
      "default": "#5a6a5a",
      "label": "Horizon"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "cover": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 1.8,
      "step": 0.05,
      "label": "Cloud cover"
    },
    "flash": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Lightning"
    }
  },
  "presets": {
    "Supercell": {
      "colA": "#16222a",
      "colB": "#4a5c68",
      "colC": "#d8e8ff",
      "colD": "#5a6a5a",
      "cover": 1.0,
      "flash": 1.0
    },
    "Rolling Squall": {
      "colA": "#1a2a3a",
      "colB": "#5a7080",
      "colC": "#c8e0ff",
      "colD": "#4a5a6a",
      "cover": 1.15,
      "flash": 0.8
    },
    "Lightning Veil": {
      "colA": "#101820",
      "colB": "#3a4a5a",
      "colC": "#ffffff",
      "colD": "#3a4a5a",
      "cover": 1.0,
      "flash": 2.2
    },
    "After the Storm": {
      "colA": "#2a3a4a",
      "colB": "#7a8a9a",
      "colC": "#ffe8c0",
      "colD": "#ffb070",
      "cover": 0.62,
      "flash": 0.15
    }
  },
  "demo": {
    "camera": [
      0,
      1.6,
      6.0
    ],
    "lookAt": [
      0,
      2.55,
      -6
    ],
    "fov": 58,
    "bg": "#16222a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uCover;
uniform float uFlash;
` + `
vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  float y = max(rd.y, 0.0);
  vec3 col = envSkyGrad(rd, uColA * 0.9, mix(uColA, uColD, 0.45), uColA * 0.75, 0.45);
  vec2 cuv = rd.xz / (y + 0.06);
  float warp = envFbm2(cuv * 0.22 + vec2(t * 0.02, 0.0));
  float f1 = envFbm2(cuv * 0.38 + vec2(t * 0.03, 0.0) + warp * 0.7);
  float f2 = envFbm2(cuv * 0.95 + 3.0 + vec2(t * 0.05, 0.0));
  float dens = envSmooth(0.30, 0.68, (f1 * 0.75 + f2 * 0.35) * uCover);
  vec3 sunDir = normalize(vec3(0.3, 0.18, -0.85));
  float lit = envSmooth(0.45, 0.9, f2) * (0.45 + 0.55 * envSmooth(0.05, 0.6, dot(rd, sunDir)));
  vec3 cloud = mix(uColA * 0.35, mix(uColB, uColC, 0.45), lit * 0.9);
  cloud += uColB * 0.30 * envSmooth(0.60, 0.95, f1);
  col = mix(col, cloud, clamp(dens, 0.0, 1.0) * envSmooth(0.01, 0.14, rd.y));
  // rain curtain hanging under the deck
  float az = atan(rd.x, -rd.z);
  float curtain = envSmooth(0.48, 0.82, envNoise2(vec2(az * 7.0 + t * 0.08, 1.0)));
  col = mix(col, mix(uColB, uColA, 0.35) * 0.9, curtain * envSmooth(0.18, 0.0, y) * envSmooth(-0.03, 0.02, rd.y) * 0.6);
  // intermittent sheet lightning inside the cloud mass
  float seg = floor(t * 2.4);
  float fl = step(0.84, envHash11(seg * 1.37)) * (0.45 + 0.55 * envHash11(seg + 7.0));
  float boltZone = exp(-pow(dot(cuv - vec2(-1.1, -2.2), cuv - vec2(-1.1, -2.2)) * 0.4, 2.0) * 6.0);
  float bolt = envSmooth(0.55, 0.92, envNoise2(vec2(cuv.x * 3.2, 1.7)));
  col += uColC * uFlash * (fl * bolt * boltZone * 4.0 + fl * dens * 0.45) * envSmooth(0.0, 0.15, rd.y);
  // distant horizon glow + dark land below the horizon
  col += uColD * 0.18 * exp(-y * 9.0);
  if (rd.y < 0.0) col = mix(mix(uColD, uColA, 0.35) * 0.95, uColA * 0.9, envSmooth(-0.02, -0.22, rd.y));
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 21 · Moonlit Fog (skies) ----------
const __m21 = (() => {
// Miren Three.js Environments Pack — 21 · Moonlit Fog · Skies & Atmosphere


const meta = {
  "num": 21,
  "id": "moonlit-fog",
  "name": "Moonlit Fog",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "moon",
    "fog",
    "night",
    "pines",
    "mist",
    "mystery"
  ],
  "description": "Cold moonlit night: a cratered full moon with halo, star field, a procedural conifer tree line in silhouette and drifting fog banks layered along the horizon.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#0a1224",
      "label": "Night"
    },
    "colB": {
      "type": "color",
      "default": "#3a5470",
      "label": "Fog"
    },
    "colC": {
      "type": "color",
      "default": "#e8f0ff",
      "label": "Moon"
    },
    "colD": {
      "type": "color",
      "default": "#1a2438",
      "label": "Tree line"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "fog": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Fog"
    },
    "stars": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Stars"
    },
    "moonEl": {
      "type": "float",
      "default": 0.45,
      "min": 0.1,
      "max": 0.9,
      "step": 0.02,
      "label": "Moon height"
    }
  },
  "presets": {
    "Full Moon Mist": {
      "colA": "#0a1224",
      "colB": "#3a5470",
      "colC": "#e8f0ff",
      "colD": "#141c2c",
      "fog": 1.0,
      "stars": 1.0,
      "moonEl": 0.5
    },
    "Foggy Pines": {
      "colA": "#0c1420",
      "colB": "#4a5a68",
      "colC": "#fff2d0",
      "colD": "#10161e",
      "fog": 1.5,
      "stars": 0.6,
      "moonEl": 0.38
    },
    "Blue Hour Fog": {
      "colA": "#14203a",
      "colB": "#5a7aa0",
      "colC": "#ffffff",
      "colD": "#1a2638",
      "fog": 1.2,
      "stars": 0.8,
      "moonEl": 0.6
    },
    "Witching Hour": {
      "colA": "#060810",
      "colB": "#22304a",
      "colC": "#ffd8a0",
      "colD": "#0a0e18",
      "fog": 1.6,
      "stars": 1.6,
      "moonEl": 0.3
    }
  },
  "demo": {
    "camera": [
      0,
      1.5,
      6.0
    ],
    "lookAt": [
      0,
      1.9,
      -6
    ],
    "fov": 55,
    "bg": "#0a1224"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uFog;
uniform float uStars;
uniform float uMoonEl;
` + `
vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 moonDir = normalize(vec3(0.28, 0.10 + 0.5 * uMoonEl, -0.9));
  vec3 col = envSkyGrad(rd, uColA * 1.2, mix(uColA, uColB, 0.65), uColA * 0.8, 0.6);
  col += envStars(rd, 125.0) * uStars * envSmooth(0.04, 0.45, rd.y) * 0.9;
  float c = max(dot(rd, moonDir), 0.0);
  float disk = envSmooth(cos(0.075), cos(0.060), c);
  float crater = 0.82 + 0.28 * envNoise2(rd.xy * 26.0 + 3.0);
  col += uColC * (disk * 2.4 * crater + pow(c, 26.0) * 0.42 + pow(c, 220.0) * 0.55);
  // passing cloud wisps catch moonlight
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.16);
  float cl = envCloud2(cuv * 0.6, t, 0.45, 0.42, 0.65);
  col = mix(col, mix(uColB, uColC, 0.2) * 0.85, clamp(cl, 0.0, 1.0) * 0.55 * envSmooth(0.02, 0.2, rd.y));
  // conifer tree line silhouette
  float az = atan(rd.x, -rd.z);
  float ridge = 0.015 + 0.045 * envFbm2(vec2(az * 2.0, 0.0));
  float tc = az * 32.0 + 5.0;
  float ti = floor(tc);
  float tx = fract(tc) - 0.5;
  float th = 0.05 + 0.17 * envHash11(ti * 1.7);
  float halfW = 0.30 * (1.0 - clamp(rd.y / max(0.01, th), 0.0, 1.0));
  float inTree = step(abs(tx), halfW) * step(rd.y, ridge + th) * step(rd.y, 0.45);
  float ground = envSmooth(ridge, ridge - 0.01, rd.y) * step(rd.y, 0.3);
  col = mix(col, uColD * 1.6, clamp(max(ground, inTree), 0.0, 1.0));
  // two drifting fog banks near the horizon
  float fog1 = envHorizonMist(rd, t * 0.6, 0.012, 0.045) * 0.75;
  float fog2 = envHorizonMist(rd, t * 0.3 + 20.0, -0.008, 0.08) * 0.6;
  float fogAmt = clamp((fog1 + fog2) * uFog, 0.0, 1.0);
  col = mix(col, mix(uColB, uColC, 0.22) * 0.8, fogAmt * 0.8);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 22 · Solar Eclipse (skies) ----------
const __m22 = (() => {
// Miren Three.js Environments Pack — 22 · Solar Eclipse · Skies & Atmosphere


const meta = {
  "num": 22,
  "id": "solar-eclipse",
  "name": "Solar Eclipse",
  "category": "skies",
  "kind": "sky",
  "tags": [
    "eclipse",
    "corona",
    "sun",
    "moon",
    "space",
    "dark",
    "hero"
  ],
  "description": "Total / annular solar eclipse: black moon disc with noisily streaming white corona, Baily's beads along the limb, a diamond-ring option, stars in the darkened sky and a 360-degree twilight horizon.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#0a1020",
      "label": "Dark sky"
    },
    "colB": {
      "type": "color",
      "default": "#ff7a4a",
      "label": "Twilight"
    },
    "colC": {
      "type": "color",
      "default": "#ffb070",
      "label": "Horizon glow"
    },
    "colD": {
      "type": "color",
      "default": "#fff2e0",
      "label": "Corona"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "ring": {
      "type": "float",
      "default": 0.057,
      "min": 0.04,
      "max": 0.075,
      "step": 0.001,
      "label": "Moon / sun ratio"
    },
    "corona": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Corona"
    },
    "beads": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Baily's beads"
    }
  },
  "presets": {
    "Total Eclipse": {
      "colA": "#0a1020",
      "colB": "#ff7a4a",
      "colC": "#ffb070",
      "colD": "#fff2e0",
      "ring": 0.057,
      "corona": 1.0,
      "beads": 1.0
    },
    "Diamond Ring": {
      "colA": "#0c1226",
      "colB": "#ff9a5a",
      "colC": "#ffd0a0",
      "colD": "#ffffff",
      "ring": 0.053,
      "corona": 1.4,
      "beads": 1.8
    },
    "Annular Ring": {
      "colA": "#1a2438",
      "colB": "#ff8a4a",
      "colC": "#ffc07a",
      "colD": "#fff0c8",
      "ring": 0.042,
      "corona": 0.45,
      "beads": 0.15
    },
    "Corona Storm": {
      "colA": "#0a0c1e",
      "colB": "#ff5a8a",
      "colC": "#ff9ac0",
      "colD": "#ffd8f0",
      "ring": 0.058,
      "corona": 2.2,
      "beads": 0.6
    }
  },
  "demo": {
    "camera": [
      0,
      0.0,
      0.5
    ],
    "lookAt": [
      0,
      0.6,
      -6
    ],
    "fov": 55,
    "bg": "#0a1020"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uRing;
uniform float uCorona;
uniform float uBeads;
` + `
vec3 eclipseSky(vec3 rd, vec3 sunDir, float t) {
  float y = rd.y;
  vec3 col = envSkyGrad(rd, uColA * 1.1, mix(uColA * 1.4, uColB * 0.55, 0.55), uColA * 0.8, 0.6);
  // 360-degree twilight along the horizon
  col += uColC * 0.42 * exp(-max(y, 0.0) * 11.0) * (0.7 + 0.3 * envNoise2(vec2(atan(rd.x, -rd.z) * 3.0, 1.0)));
  col += uColB * 0.12 * exp(-max(y, 0.0) * 5.0);
  col += envStars(rd, 120.0) * 0.9 * envSmooth(0.04, 0.4, y);
  float c = clamp(dot(rd, sunDir), -1.0, 1.0);
  float ang = acos(c);
  float Rm = uRing;
  float Rs = 0.055;
  float phi = atan(rd.y - sunDir.y, rd.x - sunDir.x);
  // corona: radial streamers with fine angular noise
  float st = envNoise2(vec2(phi * 5.0, 1.0)) * 0.55 + envNoise2(vec2(phi * 15.0 + 3.0, 2.0)) * 0.3 + envNoise2(vec2(phi * 37.0, 4.0)) * 0.15;
  float reach = 0.022 + 0.075 * st * st;
  float fall = 1.0 / (1.0 + pow(max(0.0, (ang - Rm) / reach), 1.7));
  float cor = fall * (0.25 + 0.95 * pow(st, 1.6)) * envSmooth(Rm * 0.92, Rm * 1.05, ang);
  vec3 corona = uColD * cor * 0.85 * uCorona;
  // inner bright ring / Baily's beads along the limb
  float limb = envSmooth(Rm + 0.005, Rm - 0.001, ang) * envSmooth(Rm - 0.014, Rm - 0.002, ang);
  float beads = envSmooth(0.55, 0.95, envNoise2(vec2(phi * 24.0, 3.0)));
  vec3 ringGlow = uColD * limb * (0.25 + 3.2 * beads * uBeads) * 1.8;
  // photosphere visible in annular mode (moon smaller than the sun)
  float photosphere = step(Rm + 0.001, Rs) * envSmooth(Rs + 0.003, Rs - 0.001, ang) * envSmooth(Rm - 0.002, Rm + 0.002, ang);
  col += corona + ringGlow + uColD * photosphere * 4.0;
  // moon disc: black with a hint of earthshine
  float moon = envSmooth(Rm + 0.0015, Rm - 0.0015, ang);
  col = mix(col, vec3(0.004, 0.005, 0.008), moon);
  return col;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(0.0, 0.10, -1.0));
  vec3 col = eclipseSky(rd, sunDir, t);
  // dark ground silhouette below the horizon
  if (rd.y < -0.005) {
    vec3 ground = uColA * 0.5 + uColC * 0.08 * exp(rd.y * 14.0);
    col = mix(col, ground, envSmooth(-0.005, -0.04, rd.y));
  }
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 23 · Wireframe Holo Terrain (worlds) ----------
const __m23 = (() => {
// Miren Three.js Environments Pack — 23 · Wireframe Holo Terrain · Procedural Worlds & Props


const meta = {
  "num": 23,
  "id": "wireframe-holo",
  "name": "Wireframe Holo Terrain",
  "category": "worlds",
  "kind": "raymarch",
  "tags": [
    "wireframe",
    "synthwave",
    "holo",
    "grid",
    "retro",
    "neon",
    "terrain"
  ],
  "description": "Synthwave holographic landscape: ray-marched ridged terrain drawn as a glowing wireframe grid with elevation contours, scan-line fill, a striped retro sun on the horizon and a dark violet sky.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#1a0a3a",
      "label": "Fill"
    },
    "colB": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Grid"
    },
    "colC": {
      "type": "color",
      "default": "#ff2a8a",
      "label": "Sun"
    },
    "colD": {
      "type": "color",
      "default": "#0a0420",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "grid": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 2.2,
      "step": 0.05,
      "label": "Grid glow"
    },
    "haze": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Haze"
    }
  },
  "presets": {
    "Synth Grid": {
      "colA": "#1a0a3a",
      "colB": "#22d3ee",
      "colC": "#ff2a8a",
      "colD": "#0a0420",
      "grid": 1.0,
      "haze": 1.0
    },
    "Tron Night": {
      "colA": "#06182a",
      "colB": "#38f0ff",
      "colC": "#ff6a2a",
      "colD": "#020a18",
      "grid": 1.3,
      "haze": 1.2
    },
    "Holo Cyan": {
      "colA": "#06182a",
      "colB": "#4af0e0",
      "colC": "#3a80ff",
      "colD": "#04101c",
      "grid": 1.2,
      "haze": 0.8
    },
    "Aurora Wire": {
      "colA": "#0a1a24",
      "colB": "#4aff9a",
      "colC": "#b060ff",
      "colD": "#080c20",
      "grid": 1.1,
      "haze": 1.1
    }
  },
  "demo": {
    "camera": [
      0,
      3.0,
      12
    ],
    "lookAt": [
      0,
      1.6,
      -10
    ],
    "fov": 55,
    "bg": "#0a0420"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uGrid;
uniform float uHaze;
` + `
float terrainH(vec2 p) {
  float r = envRidge2(p * 0.06 + vec2(1.0, 3.0));
  return pow(r, 1.4) * 7.5 + envFbm2L(p * 0.18) * 1.6 - 1.8;
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 52; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.02 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.42, 0.12 + t * 0.025, 3.0);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  // sky: dark gradient + stars + striped retro sun near the horizon
  vec3 skyCol = mix(uColD * 1.6, uColA * 0.8, envSmooth(0.0, 0.5, rd.y) * 0.0 + pow(clamp(rd.y, 0.0, 1.0), 0.6));
  skyCol = envSkyGrad(rd, uColD * 1.2, mix(uColD, uColC, 0.35) * 0.7, uColD, 0.55);
  skyCol += envStars(rd, 110.0) * 0.8 * envSmooth(0.03, 0.3, rd.y);
  vec3 sunDir = normalize(vec3(0.0, 0.10, -1.0));
  float sc = dot(rd, sunDir);
  float disc = envSmooth(cos(0.16), cos(0.145), sc);
  float sy = (rd.y - 0.06) / 0.16;
  float stripe = step(0.30, fract(sy * 11.0 - t * 0.8));
  vec3 sunCol = mix(uColC, vec3(1.0, 0.85, 0.5), envSmooth(0.0, 0.9, rd.y - 0.0) * 0.5);
  skyCol += sunCol * disc * (0.45 + 0.75 * stripe) * 1.1;
  skyCol += uColC * pow(max(sc, 0.0), 24.0) * 0.35;
  // horizon glow line
  skyCol += mix(uColB, uColC, 0.5) * 0.45 * exp(-abs(rd.y) * 34.0);
  float th = marchTerrain(ro, rd, 80.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  // wireframe: world-space x/z grid + elevation contour lines
  float gs = 0.5;
  float gx = abs(fract(p.x * gs + 0.5) - 0.5);
  float gz = abs(fract(p.z * gs + 0.5) - 0.5);
  float gy = abs(fract(p.y * gs) - 0.5);
  float lw = 0.015 + th * 0.0012;
  float wx = 1.0 - envSmooth(0.0, lw, gx);
  float wz = 1.0 - envSmooth(0.0, lw, gz);
  float wy = 1.0 - envSmooth(0.0, lw * 0.7, gy);
  float wire = clamp(max(max(wx, wz), wy * 0.55), 0.0, 1.0);
  // fill: violet body with elevation tint + horizontal scan shimmer
  float hN = envSmooth(-1.8, 7.0, p.y);
  vec3 fill = mix(uColA * 0.55, mix(uColA, uColB, 0.25) * 1.1, hN);
  fill *= 0.8 + 0.2 * envNoise2(p.xz * 0.4 + t * 0.1);
  // travelling pulse along the grid
  float pulse = 0.6 + 0.4 * sin(p.z * 0.6 + t * 2.2 + p.y);
  vec3 col = fill + uColB * wire * (1.6 + 0.8 * hN) * uGrid * pulse;
  col += uColC * wire * wy * 1.2 * uGrid;
  float fog = 1.0 - exp(-th * 0.012 * uHaze);
  col = mix(col, mix(uColD, uColC, 0.3) * 0.75, fog * 0.85);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 24 · Hex Grid Biome (worlds) ----------
const __m24 = (() => {
// Miren Three.js Environments Pack — 24 · Hex Grid Biome · Procedural Worlds & Props


const meta = {
  "num": 24,
  "id": "hex-grid-biome",
  "name": "Hex Grid Biome",
  "category": "worlds",
  "kind": "raymarch",
  "tags": [
    "hex",
    "grid",
    "biome",
    "strategy",
    "tile",
    "terrain",
    "strategy game"
  ],
  "description": "A raymarched landscape re-tiled into hexagonal cells: each hex takes a biome colour from its elevation and a per-cell hash, with glowing cell borders and a subtle per-tile extrusion shade — a ready-made strategy-map look.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#3f9a52",
      "label": "Grass"
    },
    "colB": {
      "type": "color",
      "default": "#1a5a9a",
      "label": "Water"
    },
    "colC": {
      "type": "color",
      "default": "#c8b47a",
      "label": "Highland"
    },
    "colD": {
      "type": "color",
      "default": "#9affc8",
      "label": "Border glow"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "tile": {
      "type": "float",
      "default": 1.0,
      "min": 0.6,
      "max": 2.0,
      "step": 0.05,
      "label": "Hex size"
    },
    "glow": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Border glow"
    }
  },
  "presets": {
    "Emerald Hex": {
      "colA": "#3f9a52",
      "colB": "#1a5a9a",
      "colC": "#c8b47a",
      "colD": "#9affc8",
      "tile": 1.0,
      "glow": 1.0
    },
    "Desert Hex": {
      "colA": "#d8a860",
      "colB": "#2a8a9a",
      "colC": "#f0d8a0",
      "colD": "#ffe8a0",
      "tile": 1.0,
      "glow": 0.9
    },
    "Frozen Hex": {
      "colA": "#b8d8ec",
      "colB": "#3a6a9c",
      "colC": "#f4fbff",
      "colD": "#bfe8ff",
      "tile": 0.9,
      "glow": 1.2
    },
    "Volcanic Hex": {
      "colA": "#4a3a3a",
      "colB": "#ff5a1a",
      "colC": "#7a6a64",
      "colD": "#ffb040",
      "tile": 1.1,
      "glow": 1.3
    }
  },
  "demo": {
    "camera": [
      0,
      7.0,
      15
    ],
    "lookAt": [
      0,
      3.2,
      -10
    ],
    "fov": 55,
    "bg": "#1a5a9a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uTile;
uniform float uGlow;
` + `
float terrainH(vec2 p) {
  return envFbm2L(p * 0.085 + vec2(2.0, 4.0)) * 6.5 - 2.0;
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.5, tp = 0.5;
  for (int i = 0; i < 56; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.02 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.42, 0.12 + t * 0.025, 3.0);
    if (t > tmax) break;
  }
  return -1.0;
}

// Hex-grid: returns the centre of the hex cell containing p, and edge = distance to the border (0 at edge, 0.5 at centre)
vec2 hexCell(vec2 p, out float edge) {
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  edge = 0.5 - max(abs(gv.x), dot(abs(gv), vec2(0.5, 0.8660254)));
  return p - gv;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.35, 0.5 + 0.4 * 0.6, -0.7));
  vec3 skyCol = envSkyGrad(rd, uColB * 0.75, mix(uColB, vec3(1.0), 0.45), uColC * 0.5, 0.6);
  skyCol += envSun(rd, sunDir, vec3(1.0, 0.97, 0.9), 0.025, 60.0) * 0.6;
  float th = marchTerrain(ro, rd, 85.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  float hexSize = 1.5 * max(0.5, uTile);
  float edge;
  vec2 cid = hexCell(p.xz / hexSize, edge);       // hex-local coords in cell units
  vec2 cWorld = cid * hexSize;
  float cellH = terrainH(cWorld) + 0.6 * (envHash21(cid + 3.3) - 0.5);
  float ch = envHash21(cid + 17.0);
  // biome by cell elevation
  vec3 grass = mix(uColA * 0.55, uColA * 1.0, ch);
  vec3 rock = mix(uColC * 0.65, uColC * 0.95, ch);
  vec3 water = uColB * (0.7 + 0.4 * ch);
  vec3 base = mix(grass, rock, envSmooth(1.6, 3.4, cellH));
  base = mix(water, base, envSmooth(-1.2, -0.2, cellH));
  // per-tile flat shading: tilt normal toward the cell's elevation slope + tiny jitter
  vec2 cN = (cid + vec2(0.5, 0.5));
  float slopeX = terrainH(cWorld + vec2(hexSize, 0.0)) - terrainH(cWorld - vec2(hexSize, 0.0));
  float slopeZ = terrainH(cWorld + vec2(0.0, hexSize)) - terrainH(cWorld - vec2(0.0, hexSize));
  vec3 N = normalize(vec3(-slopeX * 0.5, 1.0, -slopeZ * 0.5) + vec3(ch - 0.5, 0.0, envHash21(cid + 9.0) - 0.5) * 0.15);
  float ndl = max(dot(N, sunDir), 0.0);
  vec3 col = base * (0.32 + 0.85 * ndl);
  // tile edge highlight + glow line
  float border = envSmooth(0.055, 0.0, edge);
  float inner = envSmooth(0.10, 0.03, edge);
  col *= 1.0 - 0.28 * inner;
  col += uColD * border * (0.55 + 0.45 * sin(t * 1.5 + cid.x * 0.6 + cid.y * 0.4)) * uGlow;
  // water tiles shimmer
  float isWater = envSmooth(-0.2, -1.2, cellH);
  col += uColD * isWater * 0.12 * envCaustics(p.xz * 0.6, t);
  float fog = 1.0 - exp(-th * 0.007);
  col = mix(col, mix(uColB, vec3(1.0), 0.4) * 0.9, fog * 0.7);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 25 · Voxel Valley (worlds) ----------
const __m25 = (() => {
// Miren Three.js Environments Pack — 25 · Voxel Valley · Procedural Worlds & Props


const meta = {
  "num": 25,
  "id": "voxel-valley",
  "name": "Voxel Valley",
  "category": "worlds",
  "kind": "raymarch",
  "tags": [
    "voxel",
    "blocks",
    "minecraft",
    "cube",
    "terrain",
    "game"
  ],
  "description": "Block-built valley: a 2D voxel DDA walks ray-marched block columns (top faces with sealed seams and side faces on cliffs), layered grass / dirt / stone colour bands and a flat blocky river.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#58b04a",
      "label": "Grass"
    },
    "colB": {
      "type": "color",
      "default": "#8a6a4a",
      "label": "Dirt / stone"
    },
    "colC": {
      "type": "color",
      "default": "#2a7ac8",
      "label": "Water"
    },
    "colD": {
      "type": "color",
      "default": "#7ab8f0",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.65,
      "min": 0.1,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    },
    "block": {
      "type": "float",
      "default": 1.2,
      "min": 0.8,
      "max": 2.0,
      "step": 0.1,
      "label": "Block size"
    }
  },
  "presets": {
    "Minecraft Morning": {
      "colA": "#58b04a",
      "colB": "#8a6a4a",
      "colC": "#2a7ac8",
      "colD": "#7ab8f0",
      "sunEl": 0.65,
      "block": 1.2
    },
    "Autumn Valley": {
      "colA": "#d8902a",
      "colB": "#8a5a3a",
      "colC": "#2a6aa8",
      "colD": "#a8c8e0",
      "sunEl": 0.4,
      "block": 1.2
    },
    "Snowy Voxel Peaks": {
      "colA": "#e8f0f8",
      "colB": "#8a94a4",
      "colC": "#4a8ac8",
      "colD": "#8fc0e8",
      "sunEl": 0.55,
      "block": 1.2
    },
    "Mesa Blocks": {
      "colA": "#c8703a",
      "colB": "#a8582e",
      "colC": "#3a8a9a",
      "colD": "#8fb0d8",
      "sunEl": 0.7,
      "block": 1.2
    }
  },
  "demo": {
    "camera": [
      0,
      7.5,
      15
    ],
    "lookAt": [
      0,
      2.4,
      -9
    ],
    "fov": 55,
    "bg": "#7ab8f0"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uBlock;
` + `
float columnH(vec2 cell) {
  vec2 c = (cell + 0.5) * uBlock;
  float h = envFbm2L(c * 0.07 + vec2(3.0, 1.0)) * 11.5 - 2.8 + 0.8 * envNoise2(c * 0.3);
  return floor(h / uBlock) * uBlock;
}

float traceVoxel(vec3 ro, vec3 rd, out vec2 outCell, out float outH, out float outSide, out float outWater) {
  outCell = vec2(0.0); outH = 0.0; outSide = 0.0; outWater = 0.0;
  vec2 cell = floor(ro.xz / uBlock);
  vec2 sd = vec2(rd.x >= 0.0 ? 1.0 : -1.0, rd.z >= 0.0 ? 1.0 : -1.0);
  vec2 adx = max(abs(rd.xz), vec2(1e-5));
  vec2 tDelta = uBlock / adx;
  vec2 nextB = vec2(cell.x + (sd.x > 0.0 ? 1.0 : 0.0), cell.y + (sd.y > 0.0 ? 1.0 : 0.0)) * uBlock;
  vec2 tMax = (nextB - ro.xz) / (sd * adx);
  float t = 0.0;
  for (int i = 0; i < 56; i++) {
    float h = columnH(cell);
    if (h < 0.0) {
      // water column: check plane y = 0 inside this cell
      float tW = (0.0 - ro.y) / rd.y;
      if (rd.y < 0.0 && tW >= t - 0.001) {
        vec2 pw = ro.xz + rd.xz * tW;
        if (floor(pw / uBlock) == cell) {
          outCell = cell; outH = 0.0; outSide = 0.0; outWater = 1.0;
          return tW;
        }
      }
    } else {
      // side face if the ray enters this column below its top
      float yAtT = ro.y + rd.y * t;
      if (t > 0.01 && yAtT < h) {
        outCell = cell; outH = h; outSide = 1.0;
        return t;
      }
      float tTop = (h - ro.y) / rd.y;
      if (rd.y < 0.0 && tTop >= t - 0.001) {
        vec2 ph = ro.xz + rd.xz * tTop;
        if (floor(ph / uBlock) == cell) {
          outCell = cell; outH = h; outSide = 0.0;
          return tTop;
        }
      }
    }
    if (tMax.x < tMax.y) { t = tMax.x; tMax.x += tDelta.x; cell.x += sd.x; }
    else { t = tMax.y; tMax.y += tDelta.y; cell.y += sd.y; }
    if (t > 80.0) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.35, 0.25 + 0.55 * uSunEl, -0.75));
  vec3 skyCol = envSkyGrad(rd, uColD * 0.85, mix(uColD, vec3(1.0), 0.45), uColD * 0.7, 0.6);
  skyCol += envSun(rd, sunDir, vec3(1.0, 0.97, 0.9), 0.026, 60.0) * 0.6;
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.5, 0.45, 0.55);
  skyCol = mix(skyCol, vec3(0.96), cl * 0.65 * envSmooth(0.02, 0.18, rd.y));
  vec2 cell; float vh; float side; float water;
  float tv = traceVoxel(ro, rd, cell, vh, side, water);
  if (tv < 0.0) return skyCol;
  vec3 p = ro + rd * tv;
  vec2 luv = fract(p.xz / uBlock);
  float seam = 1.0 - envSmooth(0.03, 0.07, min(min(luv.x, 1.0 - luv.x), min(luv.y, 1.0 - luv.y)));
  float ch = envHash21(cell + 11.0);
  vec3 col;
  if (water > 0.5) {
    vec3 wcol = uColC * (0.8 + 0.3 * envNoise2(p.xz * 0.7 + vec2(t * 0.5, 0.0)));
    float sp = envSmooth(0.72, 0.9, envNoise2(p.xz * 1.6 + vec2(0.0, t * 0.8)));
    wcol = mix(wcol, mix(uColC, vec3(1.0), 0.6), sp * 0.45);
    col = wcol * (0.75 + 0.35 * max(dot(vec3(0.0, 1.0, 0.0), sunDir), 0.0));
  } else {
    float layer = vh - fract(p.y / uBlock + 0.001) * 0.0;
    // top face: grass cap when this is the surface column; side face: dirt / stone bands
    vec3 topCol = uColA * (0.82 + 0.3 * ch);
    if (vh < 1.2) topCol = mix(uColA, uColB, 0.55) * (0.85 + 0.25 * ch);
    vec3 dirt = uColB * (0.72 + 0.35 * ch);
    float band = step(0.5, fract(p.y / (uBlock * 0.9)));
    vec3 sideCol = mix(dirt, dirt * (0.72 + 0.2 * band), 0.5);
    vec3 base = (side > 0.5) ? sideCol * 0.72 : topCol;
    float ndl = (side > 0.5) ? 0.55 : max(dot(vec3(0.0, 1.0, 0.0), sunDir), 0.0) + 0.25;
    col = base * (0.55 + 0.65 * ndl) * (1.0 - 0.38 * seam);
  }
  float fog = 1.0 - exp(-tv * 0.010);
  col = mix(col, mix(uColD, vec3(1.0), 0.45), fog * 0.8);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 26 · Crystal Cavern (worlds) ----------
const __m26 = (() => {
// Miren Three.js Environments Pack — 26 · Crystal Cavern · Procedural Worlds & Props


const meta = {
  "num": 26,
  "id": "crystal-cavern",
  "name": "Crystal Cavern",
  "category": "worlds",
  "kind": "raymarch",
  "tags": [
    "cave",
    "crystal",
    "interior",
    "glow",
    "gems",
    "sdf"
  ],
  "description": "Underground geode: an interior cave shell and a ring of elongated octahedral crystal SDFs marched from inside the cavern, each glowing with layered gradient colour, fresnel edge light and a pulsing core.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#a060ff",
      "label": "Crystal A"
    },
    "colB": {
      "type": "color",
      "default": "#e060c8",
      "label": "Crystal B"
    },
    "colC": {
      "type": "color",
      "default": "#1e1838",
      "label": "Cave rock"
    },
    "colD": {
      "type": "color",
      "default": "#38d8ff",
      "label": "Glow / water"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "glow": {
      "type": "float",
      "default": 1.0,
      "min": 0.3,
      "max": 2.5,
      "step": 0.05,
      "label": "Crystal glow"
    },
    "pulse": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Pulse"
    }
  },
  "presets": {
    "Amethyst Grotto": {
      "colA": "#a060ff",
      "colB": "#e060c8",
      "colC": "#1e1838",
      "colD": "#38d8ff",
      "glow": 1.0,
      "pulse": 1.0
    },
    "Emerald Cavern": {
      "colA": "#28e090",
      "colB": "#60f0c0",
      "colC": "#10241c",
      "colD": "#c8ff60",
      "glow": 1.1,
      "pulse": 1.0
    },
    "Ruby Core": {
      "colA": "#ff3a4a",
      "colB": "#ff8a5a",
      "colC": "#2a1418",
      "colD": "#ffb060",
      "glow": 1.3,
      "pulse": 1.4
    },
    "Ice Crystal Cave": {
      "colA": "#80c8ff",
      "colB": "#e0f4ff",
      "colC": "#16202c",
      "colD": "#80e8ff",
      "glow": 1.1,
      "pulse": 0.6
    }
  },
  "demo": {
    "camera": [
      0,
      2.6,
      9.5
    ],
    "lookAt": [
      0,
      1.6,
      -6
    ],
    "fov": 58,
    "bg": "#0a0a18"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uGlow;
uniform float uPulse;
` + `
float caveWall(vec3 p) {
  float R = 11.5 + 2.2 * envNoise3(p * 0.22) + 1.1 * envNoise3(p * 0.55 + 7.0);
  return R - length(p);
}
float floorH(vec3 p) {
  return p.y + 0.9 + 0.45 * envNoise2(p.xz * 0.45);
}
float crystalSDF(vec3 p, vec3 c, float r, float hgt, float rot) {
  vec3 q = p - c;
  q.xz = envRot2(rot) * q.xz;
  q.y *= 0.5;
  return (abs(q.x) + abs(q.y) + abs(q.z) - r) * 0.40;
}
float crystalField(vec3 p, out float idx) {
  float d = 1e9;
  idx = 0.0;
  float s;
  s = crystalSDF(p, vec3(-2.8, 1.1, -3.4), 1.5, 3.0, 0.3); if (s < d) { d = s; idx = 1.0; }
  s = crystalSDF(p, vec3(2.4, 0.9, -4.3), 1.3, 2.6, 1.1); if (s < d) { d = s; idx = 2.0; }
  s = crystalSDF(p, vec3(0.2, 1.6, -7.0), 2.1, 4.0, 0.7); if (s < d) { d = s; idx = 3.0; }
  s = crystalSDF(p, vec3(4.3, 0.6, -1.4), 0.9, 1.8, 2.0); if (s < d) { d = s; idx = 4.0; }
  s = crystalSDF(p, vec3(-4.6, 0.6, -0.8), 0.85, 1.6, 0.9); if (s < d) { d = s; idx = 5.0; }
  s = crystalSDF(p, vec3(1.9, 0.5, 2.2), 0.65, 1.4, 0.4); if (s < d) { d = s; idx = 6.0; }
  return d;
}
float mapCave(vec3 p, out float idx) {
  float d = min(caveWall(p), floorH(p));
  idx = 0.0;
  float ci;
  float cd = crystalField(p, ci);
  if (cd < d) { d = cd; idx = ci; }
  return d;
}
vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  float tt = 0.05;
  float idx = 0.0;
  float hit = 0.0;
  for (int i = 0; i < 72; i++) {
    vec3 q = ro + rd * tt;
    float ci;
    float d = mapCave(q, ci);
    if (d < 0.03) { hit = 1.0; idx = ci; break; }
    tt += max(d * 0.8, 0.06);
    if (tt > 45.0) break;
  }
  if (hit < 0.5) return uColC * 0.7;
  vec3 p = ro + rd * tt;
  float e = 0.04;
  float ci;
  float dx = mapCave(p + vec3(e, 0.0, 0.0), ci) - mapCave(p - vec3(e, 0.0, 0.0), ci);
  float dy = mapCave(p + vec3(0.0, e, 0.0), ci) - mapCave(p - vec3(0.0, e, 0.0), ci);
  float dz = mapCave(p + vec3(0.0, 0.0, e), ci) - mapCave(p - vec3(0.0, 0.0, e), ci);
  vec3 N = normalize(vec3(dx, dy, dz) + vec3(1e-5));
  vec3 V = normalize(ro - p);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  vec3 col;
  if (idx > 0.5) {
    // crystal: banded gradient + fresnel rim + pulsing facet sparkle
    float g = 0.5 + 0.5 * sin(p.y * 2.6 + p.x * 1.3 + idx * 1.7 + t * 1.3 * uPulse);
    vec3 cc = mix(uColA, uColB, g);
    float facet = pow(max(0.0, dot(N, normalize(vec3(0.3, 0.8, 0.5)))), 6.0);
    col = cc * (0.30 + 1.15 * fres + 0.55 * g) * uGlow + uColD * pow(fres, 2.0) * 0.6 * uGlow;
    col += cc * facet * 1.2;
    col += uColD * 0.35 * envSmooth(0.5, 0.0, p.y) * uGlow;     // glow bleeding from the cave floor
  } else if (p.y < floorH(p) + 0.12 && N.y > 0.4) {
    // cave floor: dark rock with glowing pool near the crystals
    vec3 rock = uColC * (0.7 + 0.6 * envNoise2(p.xz * 0.9));
    float pool = envSmooth(0.0, 1.6, caveWall(p));
    vec3 poolCol = mix(uColA, uColD, 0.5) * (0.35 + 0.35 * sin(t * 0.8 * uPulse + p.x));
    col = mix(rock * 0.8, poolCol * uGlow, 0.45);
    col += (uColA * 0.35 + uColD * 0.2) * pool * uGlow * 0.5;
  } else {
    // cave wall: dark noisy rock lit from the crystals
    float n = envFbm2L(p.xz * 0.6 + p.y * 0.5);
    vec3 rock = uColC * (0.55 + 0.75 * n) * (0.5 + 0.5 * max(dot(N, normalize(vec3(0.0, 0.4, -0.8))), 0.0));
    float glowNear = envSmooth(15.0, 3.0, length(p - vec3(0.0, 1.0, -4.0)));
    col = rock + (uColA * 0.5 + uColD * 0.2) * glowNear * glowNear * 0.45 * uGlow;
  }
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 27 · Procedural City Skyline (worlds) ----------
const __m27 = (() => {
// Miren Three.js Environments Pack — 27 · Procedural City Skyline · Procedural Worlds & Props


const meta = {
  "num": 27,
  "id": "city-skyline",
  "name": "Procedural City Skyline",
  "category": "worlds",
  "kind": "sky",
  "tags": [
    "city",
    "skyline",
    "buildings",
    "skyline",
    "skyline generator",
    "metropolis",
    "day"
  ],
  "description": "Generative metropolis skyline: four parallax city layers with hashed building gaps and heights, lit window grids, rooftop blocks and antenna spires, atmospheric depth between layers and a drifting cloud deck.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#5a72a0",
      "label": "Far buildings"
    },
    "colB": {
      "type": "color",
      "default": "#1a2238",
      "label": "Near buildings"
    },
    "colC": {
      "type": "color",
      "default": "#a8c8e8",
      "label": "Horizon sky"
    },
    "colD": {
      "type": "color",
      "default": "#2a4a8a",
      "label": "Zenith"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "sunEl": {
      "type": "float",
      "default": 0.45,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun height"
    },
    "haze": {
      "type": "float",
      "default": 0.9,
      "min": 0.2,
      "max": 2.0,
      "step": 0.05,
      "label": "Haze"
    },
    "windows": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.05,
      "label": "Lit windows"
    }
  },
  "presets": {
    "Manhattan Dusk": {
      "colA": "#4a5a8a",
      "colB": "#1a2238",
      "colC": "#ff9a6a",
      "colD": "#2a2a6a",
      "sunEl": 0.12,
      "haze": 0.9,
      "windows": 1.3
    },
    "Tokyo Neon": {
      "colA": "#3a4a7a",
      "colB": "#121a2c",
      "colC": "#ff6a9a",
      "colD": "#1a1a4a",
      "sunEl": 0.2,
      "haze": 1.0,
      "windows": 1.5
    },
    "Foggy Metropolis": {
      "colA": "#7a8a9a",
      "colB": "#3a4a5a",
      "colC": "#c8d4e0",
      "colD": "#6a7a9a",
      "sunEl": 0.5,
      "haze": 1.6,
      "windows": 0.8
    },
    "Golden Skyline": {
      "colA": "#6a5a8a",
      "colB": "#2a2a3a",
      "colC": "#ffc060",
      "colD": "#3a4a8a",
      "sunEl": 0.3,
      "haze": 1.0,
      "windows": 1.1
    }
  },
  "demo": {
    "camera": [
      0,
      3.0,
      8.0
    ],
    "lookAt": [
      0,
      3.6,
      -8
    ],
    "fov": 55,
    "bg": "#2a4a8a"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uSunEl;
uniform float uHaze;
uniform float uWindows;
` + `
vec3 cityLayer(vec3 col, vec3 rd, float az, float scale, float seed, vec3 body, vec3 winCol, float fogMix, float litCut) {
  if (rd.y < 0.0) return col;
  float x = az * scale + seed * 3.0;
  float ci = floor(x);
  float fx = fract(x);
  float gapL = envHash11(ci * 2.3 + seed) * 0.15;
  float gapR = envHash11(ci * 2.3 + 1.0 + seed) * 0.15;
  float inX = step(gapL, fx) * step(fx, 1.0 - gapR);
  float bh = 0.045 + 0.30 * pow(envHash11(ci + seed * 3.0 + 0.5), 1.6);
  if (envHash11(ci + seed * 5.0 + 2.0) > 0.86) bh *= 0.35;
  if (inX < 0.5 || rd.y > bh) return col;
  float wx = (fx - gapL) / max(0.05, 1.0 - gapL - gapR);
  vec3 bcol = body * (0.55 + 0.45 * envSmooth(bh, 0.0, rd.y));
  float cols = 7.0 + floor(envHash11(ci + 4.4 + seed) * 5.0);
  float colI = floor(wx * cols);
  float rowI = floor(rd.y * 95.0);
  vec2 wid = vec2(ci * 13.1 + colI * 3.7, rowI * 1.9 + seed);
  float lit = step(litCut, envHash21(wid));
  float wmask = step(0.22, fract(wx * cols)) * step(0.35, fract(rd.y * 95.0)) * envSmooth(bh, bh - 0.004, rd.y);
  vec3 wc = mix(winCol, winCol * vec3(1.2, 1.05, 0.8), envHash21(wid + 3.3));
  bcol += wc * lit * wmask * 0.55 * uWindows;
  // roof trim
  bcol += (body + winCol * 0.25) * envSmooth(0.005, 0.0, abs(rd.y - bh)) * 0.9;
  // antenna spire on tall buildings
  float spire = step(0.72, envHash11(ci + 31.0 + seed)) * envSmooth(0.03, 0.0, abs(wx - 0.5)) * step(bh, rd.y) * step(rd.y, bh + 0.06);
  bcol = mix(bcol, body * 1.3, spire);
  return mix(bcol, col, fogMix);
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.3, 0.04 + 0.34 * uSunEl, -1.0));
  vec3 col = envSkyGrad(rd, uColD * 0.85, mix(uColC, uColB, 0.25), uColB, 0.55);
  col += envSun(rd, sunDir, mix(uColC, vec3(1.0), 0.5), 0.03, 60.0) * 0.55;
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.45, 0.45, 0.6);
  col = mix(col, mix(uColC, vec3(1.0), 0.5), cl * 0.55 * envSmooth(0.02, 0.18, rd.y));
  float az = atan(rd.x, -rd.z);
  vec3 hazeCol = mix(uColC, uColA, 0.5);
  // far to near layers
  col = cityLayer(col, rd, az, 26.0, 2.1, mix(uColA * 0.9, hazeCol, 0.55), mix(uColC, vec3(1.0), 0.4), 0.55 * uHaze, 0.74);
  col = cityLayer(col, rd, az, 16.0, 5.4, mix(uColA * 0.8, hazeCol, 0.3), mix(uColC, vec3(1.0), 0.3), 0.36 * uHaze, 0.70);
  col = cityLayer(col, rd, az, 10.0, 8.7, uColB * 1.25, mix(uColC, vec3(1.0), 0.35), 0.18 * uHaze, 0.66);
  col = cityLayer(col, rd, az, 6.0, 12.3, uColB * 0.95, uColC, 0.05 * uHaze, 0.62);
  if (rd.y < 0.0) col = mix(col, uColB * 1.4, envSmooth(0.0, -0.04, rd.y));
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 28 · Wind Grass Field (worlds) ----------
const __m28 = (() => {
// Miren Three.js Environments Pack — 28 · Wind Grass Field · Procedural Worlds & Props


const meta = {
  "num": 28,
  "id": "wind-grass",
  "name": "Wind Grass Field",
  "category": "worlds",
  "kind": "raymarch",
  "tags": [
    "grass",
    "field",
    "wind",
    "meadow",
    "wheat",
    "nature"
  ],
  "description": "Rolling meadow with wind: travelling wave bands sweep through the grass, bending it between dark lit and golden highlights, with blade-scale noise, wildflower specks, distant hills and a cloud-filled sky.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#5aa832",
      "label": "Grass lit"
    },
    "colB": {
      "type": "color",
      "default": "#c8c84a",
      "label": "Golden tips"
    },
    "colC": {
      "type": "color",
      "default": "#6ab0e8",
      "label": "Sky"
    },
    "colD": {
      "type": "color",
      "default": "#1e4a1c",
      "label": "Grass shade"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "wind": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Wind"
    },
    "sunEl": {
      "type": "float",
      "default": 0.55,
      "min": 0.0,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun elevation"
    }
  },
  "presets": {
    "Summer Breeze": {
      "colA": "#5aa832",
      "colB": "#c8c84a",
      "colC": "#6ab0e8",
      "colD": "#1e4a1c",
      "wind": 1.0,
      "sunEl": 0.55
    },
    "Golden Wheat": {
      "colA": "#d8b048",
      "colB": "#ffe89a",
      "colC": "#8ab8e0",
      "colD": "#6a5220",
      "wind": 0.8,
      "sunEl": 0.4
    },
    "Dusk Wind": {
      "colA": "#4a7a3a",
      "colB": "#e89a6a",
      "colC": "#e88a6a",
      "colD": "#1a2a2a",
      "wind": 1.5,
      "sunEl": 0.15
    },
    "Lavender Field": {
      "colA": "#8a6ad8",
      "colB": "#d8b0f0",
      "colC": "#a0b8e8",
      "colD": "#3a2a6a",
      "wind": 1.0,
      "sunEl": 0.5
    }
  },
  "demo": {
    "camera": [
      0,
      2.4,
      10
    ],
    "lookAt": [
      0,
      1.8,
      -7
    ],
    "fov": 55,
    "bg": "#6ab0e8"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uWind;
uniform float uSunEl;
` + `
float terrainH(vec2 p) {
  return envFbm2L(p * 0.06 + vec2(5.0, 2.0)) * 6.0 - 1.5 + 0.5 * envFbm2L(p * 0.25);
}

vec3 terrainNormal(vec2 p, float e) {
  float hx1 = terrainH(p + vec2(e, 0.0));
  float hx0 = terrainH(p - vec2(e, 0.0));
  float hz1 = terrainH(p + vec2(0.0, e));
  float hz0 = terrainH(p - vec2(0.0, e));
  return normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
}

float marchTerrain(vec3 ro, vec3 rd, float tmax) {
  float t = 0.4, tp = 0.4;
  for (int i = 0; i < 48; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - terrainH(q.xz);
    if (dh < 0.02 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - terrainH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.45, 0.15 + t * 0.03, 3.2);
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.35, 0.2 + 0.55 * uSunEl, -0.75));
  vec3 skyCol = envSkyGrad(rd, uColC * 0.8, mix(uColC, vec3(1.0), 0.4), uColC * 0.6, 0.6);
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.5, 0.48, 0.6);
  skyCol = mix(skyCol, vec3(0.96), cl * 0.72 * envSmooth(0.015, 0.16, rd.y));
  skyCol += envSun(rd, sunDir, vec3(1.0, 0.96, 0.86), 0.026, 60.0) * 0.55;
  float th = marchTerrain(ro, rd, 75.0);
  if (th < 0.0) return skyCol;
  vec3 p = ro + rd * th;
  vec3 N = terrainNormal(p.xz, 0.25 + th * 0.01);
  // travelling wind waves bend the grass and shift its colour
  float windPhase = p.x * 0.42 + p.z * 0.16 + envNoise2(p.xz * 0.16) * 6.0;
  float wave = sin(windPhase + t * 1.9 * uWind);
  float wband = envSmooth(0.05, 0.95, wave * 0.5 + 0.5);
  float blades = envNoise2(p.xz * 13.0 + vec2(wave * 0.7 * uWind, t * 0.8 * uWind));
  float fine = envNoise2(p.xz * 31.0 + vec2(t * 0.4, 0.0));
  vec3 grass = mix(uColD * 1.3, uColA, 0.25 + 0.6 * wband);
  grass = mix(grass, uColB, wband * wband * 0.5);
  grass *= 0.72 + 0.4 * blades + 0.15 * fine;
  // scattered wildflowers
  float fl = step(0.988, envHash21(floor(p.xz * 22.0)));
  grass = mix(grass, vec3(1.0, 0.94, 0.75), fl * 0.85);
  float ndl = max(dot(N, sunDir), 0.0);
  vec3 col = grass * (0.35 + 0.8 * ndl) + uColC * 0.06 * N.y;
  float fog = 1.0 - exp(-th * 0.011);
  col = mix(col, mix(uColC, vec3(1.0), 0.45), fog * 0.8);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 29 · Cherry Blossom Breeze (worlds) ----------
const __m29 = (() => {
// Miren Three.js Environments Pack — 29 · Cherry Blossom Breeze · Procedural Worlds & Props


const meta = {
  "num": 29,
  "id": "cherry-blossom",
  "name": "Cherry Blossom Breeze",
  "category": "worlds",
  "kind": "raymarch",
  "tags": [
    "sakura",
    "cherry blossom",
    "spring",
    "petals",
    "pastel",
    "trees"
  ],
  "description": "Pastel spring scene: ray-sphere cherry canopies with fluffy noise shading and cylinder trunks over a gentle grassy hill, plus drifting petal sprites and a soft clouded pastel sky.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#ffa8c8",
      "label": "Blossom"
    },
    "colB": {
      "type": "color",
      "default": "#ffe0ec",
      "label": "Blossom light"
    },
    "colC": {
      "type": "color",
      "default": "#7ac86a",
      "label": "Grass"
    },
    "colD": {
      "type": "color",
      "default": "#8fc4f0",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "wind": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.5,
      "step": 0.05,
      "label": "Wind / petals"
    },
    "sunEl": {
      "type": "float",
      "default": 0.45,
      "min": 0.05,
      "max": 1.0,
      "step": 0.02,
      "label": "Sun height"
    }
  },
  "presets": {
    "Kyoto Spring": {
      "colA": "#ffa8c8",
      "colB": "#ffe0ec",
      "colC": "#7ac86a",
      "colD": "#8fc4f0",
      "wind": 1.0,
      "sunEl": 0.45
    },
    "Sakura Dusk": {
      "colA": "#ff8ab0",
      "colB": "#ffd0c0",
      "colC": "#5a8a4a",
      "colD": "#e89a9a",
      "wind": 1.1,
      "sunEl": 0.15
    },
    "Petal Storm": {
      "colA": "#ff9ac0",
      "colB": "#fff0f6",
      "colC": "#6ab860",
      "colD": "#a8c8f0",
      "wind": 1.9,
      "sunEl": 0.4
    },
    "Moonlight Blossom": {
      "colA": "#c88ad8",
      "colB": "#e8d0f8",
      "colC": "#3a5a4a",
      "colD": "#1a2048",
      "wind": 0.8,
      "sunEl": 0.2
    }
  },
  "demo": {
    "camera": [
      0,
      2.6,
      11
    ],
    "lookAt": [
      0,
      2.4,
      -7
    ],
    "fov": 55,
    "bg": "#8fc4f0"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uWind;
uniform float uSunEl;
` + `
float groundH(vec2 p) {
  return envFbm2L(p * 0.07 + vec2(4.0, 2.0)) * 4.5 - 1.2;
}

float marchGround(vec3 ro, vec3 rd, float tmax) {
  float t = 0.4, tp = 0.4;
  for (int i = 0; i < 44; i++) {
    vec3 q = ro + rd * t;
    float dh = q.y - groundH(q.xz);
    if (dh < 0.02 + t * 0.0015) {
      float lo = tp, hi = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (lo + hi);
        vec3 qm = ro + rd * m;
        if (qm.y - groundH(qm.xz) < 0.0) hi = m; else lo = m;
      }
      return hi;
    }
    tp = t;
    t += clamp(dh * 0.45, 0.15 + t * 0.03, 3.0);
    if (t > tmax) break;
  }
  return -1.0;
}

float trunkHit(vec3 ro, vec3 rd, vec2 c, float hTop, float r) {
  vec2 oc = ro.xz - c;
  float a = dot(rd.xz, rd.xz);
  float b = dot(oc, rd.xz);
  float cc = dot(oc, oc) - r * r;
  float h = b * b - a * cc;
  if (h < 0.0 || a < 1e-5) return -1.0;
  float t = (-b - sqrt(h)) / a;
  if (t <= 0.0) return -1.0;
  float y = ro.y + rd.y * t;
  if (y < hTop - 3.0 || y > hTop) return -1.0;
  return t;
}

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 sunDir = normalize(vec3(-0.35, 0.15 + 0.5 * uSunEl, -0.8));
  vec3 skyCol = envSkyGrad(rd, uColD * 0.85, mix(uColD, uColB, 0.55), uColC * 0.55, 0.6);
  skyCol += envSun(rd, sunDir, mix(uColB, vec3(1.0), 0.7), 0.03, 50.0) * 0.55;
  vec2 cuv = rd.xz / (max(0.03, rd.y) + 0.08);
  float cl = envCloud2(cuv, t, 0.45, 0.45, 0.6);
  skyCol = mix(skyCol, mix(uColB, vec3(1.0), 0.6), cl * 0.7 * envSmooth(0.02, 0.18, rd.y));

  // trees: canopy spheres at (x, y, z) + trunk below
  vec3 canC[4];
  float canR[4];
  canC[0] = vec3(-4.2, 3.4, -3.0); canR[0] = 2.3;
  canC[1] = vec3(3.8, 3.8, -5.2); canR[1] = 2.6;
  canC[2] = vec3(0.6, 4.4, -9.5); canR[2] = 3.1;
  canC[3] = vec3(7.2, 3.0, -1.5); canR[3] = 1.7;

  float tG = marchGround(ro, rd, 70.0);
  float tBest = tG > 0.0 ? tG : 1e9;
  vec3 hitCol = vec3(0.0);
  float hitType = 0.0; // 0 = none, 1 = ground, 2 = canopy, 3 = trunk
  if (tG > 0.0) { hitType = 1.0; }

  for (int i = 0; i < 4; i++) {
    vec3 cc = canC[i];
    cc.x += 0.25 * sin(t * 0.5 + float(i));
    float s = envSphere(ro, rd, cc, canR[i]);
    if (s > 0.0 && s < tBest) {
      vec3 hp = ro + rd * s;
      vec3 n = normalize(hp - cc);
      float fluff = envFbm3(hp * 1.6 + float(i));
      vec3 bump = vec3(envFbm3(hp * 2.4 + 1.0), envFbm3(hp * 2.4 + 4.0), envFbm3(hp * 2.4 + 7.0)) - 0.5;
      n = normalize(n + bump * 0.9);
      float ndl = max(dot(n, sunDir), 0.0);
      float shade = envSmooth(0.10, 0.80, fluff + 0.25 * ndl);
      vec3 pk = mix(uColA * 0.78, uColB, clamp(shade, 0.0, 1.0));
      vec3 c2 = pk * (0.62 + 0.62 * ndl + 0.28 * pow(1.0 - max(dot(n, -rd), 0.0), 2.0));
      c2 = mix(c2, uColB, 0.15 * pow(1.0 - max(dot(n, -rd), 0.0), 3.0));
      tBest = s; hitCol = c2; hitType = 2.0;
    }
    float tt = trunkHit(ro, rd, cc.xz, cc.y - canR[i] * 0.4, 0.22);
    if (tt > 0.0 && tt < tBest) {
      tBest = tt; hitCol = vec3(0.16, 0.09, 0.07) * (0.75 + 0.55 * envNoise2(ro.xz + rd.xz * tt + 4.0));
      hitType = 3.0;
    }
  }

  vec3 col = skyCol;
  if (hitType > 0.5) {
    if (hitType == 1.0) {
      vec3 p = ro + rd * tBest;
      float e = 0.2 + tBest * 0.01;
      float hx1 = groundH(p.xz + vec2(e, 0.0));
      float hx0 = groundH(p.xz - vec2(e, 0.0));
      float hz1 = groundH(p.xz + vec2(0.0, e));
      float hz0 = groundH(p.xz - vec2(0.0, e));
      vec3 N = normalize(vec3(hx0 - hx1, 2.0 * e, hz0 - hz1));
      float ndl = max(dot(N, sunDir), 0.0);
      vec3 grass = uColC * (0.75 + 0.5 * envNoise2(p.xz * 0.5));
      float fallen = envSmooth(0.42, 0.8, envFbm2(p.xz * 0.35 + 3.0));
      grass = mix(grass, mix(uColA, uColB, 0.4), fallen * 0.45);
      col = grass * (0.35 + 0.75 * ndl) + uColB * 0.06;
    } else {
      col = hitCol;
    }
    float fog = 1.0 - exp(-tBest * 0.012);
    col = mix(col, mix(uColD, uColB, 0.45), fog * 0.55);
  }

  // drifting petals in the air (screen-direction cell sprites)
  vec2 puv = vec2(atan(rd.x, -rd.z) * 3.2, rd.y * 3.6 + 0.35);
  vec2 pg = puv * vec2(11.0, 14.0);
  pg += vec2(sin(t * 0.9 * uWind + puv.y * 7.0) * 0.6, -t * 1.1 * uWind);
  vec2 pid = floor(pg);
  vec2 pf = fract(pg) - 0.5;
  vec2 po = (envHash22(pid) - 0.5) * 0.65;
  vec2 pdv = pf - po;
  pdv.x *= 1.0 + 0.8 * envHash21(pid + 2.0);                 // ellipse-ish petal
  float pd = length(pdv);
  float pon = step(0.62, envHash21(pid + 5.0));
  float petal = pon * envSmooth(0.30, 0.10, pd);
  vec3 pcol = mix(mix(uColA, uColB, envHash21(pid + 9.0)), vec3(1.0), 0.15);
  col = mix(col, pcol, petal * 0.9);
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------- 30 · Underwater Caustics (worlds) ----------
const __m30 = (() => {
// Miren Three.js Environments Pack — 30 · Underwater Caustics · Procedural Worlds & Props


const meta = {
  "num": 30,
  "id": "underwater-caustics",
  "name": "Underwater Caustics",
  "category": "worlds",
  "kind": "water",
  "tags": [
    "underwater",
    "caustics",
    "ocean",
    "reef",
    "diving",
    "blue",
    "sun rays"
  ],
  "description": "Underwater view from inside the water column: a rippling light surface overhead with animated caustic refraction, sun rays through the water, a sand-and-reef floor with projected caustics, blue depth absorption and floating marine snow.",
  "params": {
    "colA": {
      "type": "color",
      "default": "#0a6a8c",
      "label": "Deep water"
    },
    "colB": {
      "type": "color",
      "default": "#8ff8ff",
      "label": "Caustics"
    },
    "colC": {
      "type": "color",
      "default": "#e0c890",
      "label": "Sand floor"
    },
    "colD": {
      "type": "color",
      "default": "#d8f4ff",
      "label": "Sky light"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.1,
      "max": 2.5,
      "step": 0.05,
      "label": "Speed"
    },
    "caustic": {
      "type": "float",
      "default": 1.0,
      "min": 0.2,
      "max": 2.2,
      "step": 0.05,
      "label": "Caustics"
    },
    "rays": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Light rays"
    },
    "depth": {
      "type": "float",
      "default": 1.0,
      "min": 0.4,
      "max": 2.0,
      "step": 0.05,
      "label": "Depth absorption"
    }
  },
  "presets": {
    "Tropical Dive": {
      "colA": "#0a6a8c",
      "colB": "#8ff8ff",
      "colC": "#e0c890",
      "colD": "#d8f4ff",
      "caustic": 1.0,
      "rays": 1.0,
      "depth": 1.0
    },
    "Deep Blue": {
      "colA": "#04284a",
      "colB": "#4ab8e8",
      "colC": "#8a8a78",
      "colD": "#8fc8e8",
      "caustic": 0.7,
      "rays": 1.2,
      "depth": 1.5
    },
    "Emerald Water": {
      "colA": "#0a5a4a",
      "colB": "#8affd0",
      "colC": "#c8c090",
      "colD": "#c8ffe8",
      "caustic": 1.1,
      "rays": 0.9,
      "depth": 1.1
    },
    "Sunlit Reef": {
      "colA": "#0a7a9a",
      "colB": "#c8ffff",
      "colC": "#e8b878",
      "colD": "#fff8e0",
      "caustic": 1.5,
      "rays": 1.4,
      "depth": 0.8
    }
  },
  "demo": {
    "camera": [
      0,
      1.4,
      6.5
    ],
    "lookAt": [
      0,
      1.1,
      -6
    ],
    "fov": 58,
    "bg": "#0a6a8c"
  }
};

const FRAG = ENV_GLSL + `
uniform float uTime;
varying vec3 vDir;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform float uSpeed;
uniform float uCaustic;
uniform float uRays;
uniform float uDepth;
` + `
float surfaceY = 6.0;
float floorY = -2.6;

vec3 envScene(vec3 ro, vec3 rd) {
  float t = uTime * uSpeed;
  vec3 col;
  if (rd.y > 0.02) {
    // looking up toward the water surface
    float tS = (surfaceY - ro.y) / rd.y;
    vec3 ps = ro + rd * tS;
    vec2 rp = ps.xz + vec2(sin(ps.x * 0.8 + t * 1.2), cos(ps.z * 0.7 - t * 1.1)) * 0.35;
    float ca = envCaustics(rp * 0.55, t * 1.3) * uCaustic;
    vec3 skyRefr = mix(uColD, vec3(1.0), 0.45) * (0.65 + 0.5 * ca);
    skyRefr += uColB * pow(ca, 1.5) * 0.6 * uCaustic;
    // Snell's window edge: bright at the centre, deeper water tint at grazing angles
    float win = envSmooth(0.02, 0.45, rd.y);
    col = mix(uColA * 0.9, skyRefr, win);
    col = mix(col, uColB * 0.9, ca * 0.35 * uCaustic);
    col = mix(col, uColA, exp(-tS * 0.12 * uDepth));
  } else {
    // looking down / forward to the sea floor
    float tF = (floorY - ro.y) / rd.y;
    vec3 pf = ro + rd * tF;
    float ca = envCaustics(pf.xz * 0.75, t * 1.15) * uCaustic;
    float sand = 0.5 + 0.5 * sin(pf.x * 2.2 + envNoise2(pf.xz * 0.8) * 5.0);
    vec3 reef = mix(uColA * 1.6, uColB * 0.5, envSmooth(0.55, 0.85, envFbm2(pf.xz * 0.4 + 2.0)));
    vec3 base = mix(uColC * (0.55 + 0.2 * sand), reef, envSmooth(0.58, 0.72, envFbm2(pf.xz * 0.3 + 7.0)));
    base *= 0.55 + 0.75 * ca;
    base += uColB * pow(ca, 2.0) * 0.35 * uCaustic;
    col = base;
    col = mix(col, uColA, 1.0 - exp(-tF * 0.085 * uDepth));
  }
  // volumetric sun rays slanting down through the water
  float az = atan(rd.x, -rd.z);
  vec2 ruv = vec2(az * 5.0 + rd.y * 1.5, rd.y * 3.0);
  float ray = pow(envNoise2(ruv + vec2(t * 0.15, -t * 0.35)), 2.0);
  float rayMask = envSmooth(-0.3, 0.5, rd.y) * 0.55 + 0.2;
  col += mix(uColB, uColD, 0.5) * ray * rayMask * 0.5 * uRays;
  // marine snow specks
  vec2 suv = vec2(az * 14.0, rd.y * 12.0) + vec2(t * 0.15, t * 0.3);
  vec2 sid = floor(suv);
  vec2 sf = fract(suv) - 0.5;
  vec2 so = (envHash22(sid) - 0.5) * 0.8;
  float snow = step(0.82, envHash21(sid + 3.0)) * envSmooth(0.12, 0.02, length(sf - so));
  col += uColD * snow * 0.55;
  return col;
}
` + `
void main() {
  vec3 rd = normalize(vDir);
  vec3 col = envScene(cameraPosition, rd);
  col = envAces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function create(params) {
  const uniforms = makeUniforms(meta, params);
  return makeDome(uniforms, FRAG);
}

return { meta, create };
})();

// ---------------------------------------------------------------------------------------------
// Registry & public API
// ---------------------------------------------------------------------------------------------
const __MODULES = [__m01, __m02, __m03, __m04, __m05, __m06, __m07, __m08, __m09, __m10, __m11, __m12, __m13, __m14, __m15, __m16, __m17, __m18, __m19, __m20, __m21, __m22, __m23, __m24, __m25, __m26, __m27, __m28, __m29, __m30];

const ENVS = __MODULES.map(function (m) { return m.meta; }).sort(function (a, b) { return a.num - b.num; });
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
 * Create an environment instance.
 *   const env = createEnv('gerstner-ocean', 'Sunset Swell');    // preset name
 *   const env = createEnv('gerstner-ocean', { wave: 1.4, colA: '#123456' });
 *   scene.add(env.object3D);
 *   env.setTime(t);  env.setUniform('wave', 1.4);  env.applyPreset('Tropical Noon');
 */
function createEnv(id, params) {
  const mod = __BY_ID[id];
  if (!mod) throw new Error('[Miren Env] Unknown environment id "' + id + '". Available: ' + Object.keys(__BY_ID).join(', '));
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
    env: state,
    setTime: function (t) { return setTime(handle, t); },
    setUniform: function (key, value) { return setUniform(handle, key, value); },
    applyPreset: function (name) { return applyPreset(handle, name); },
    setView: function (heightPx) { return setViewHeight(handle, heightPx); },
    dispose: function () { return disposeEnv(handle); },
  };
  handle._inst = inst;
  return handle;
}

function setTime(target, t) {
  if (!target || !target._inst) return target;
  target.env.time = t;
  target.uniforms.uTime.value = t;
  if (target._inst.update) target._inst.update(t);
  return target;
}

function setUniform(target, key, value) {
  if (!target || !target._inst) return target;
  if (setUniformValue(target.uniforms, key, value)) {
    target.env.params[key] = value;
    if (target._inst.set) target._inst.set(key, value);
  }
  return target;
}

function applyPreset(target, name) {
  if (!target || !target._inst) return target;
  const meta = target.meta;
  const p = meta.presets && meta.presets[name];
  if (!p) throw new Error('[Miren Env] Unknown preset "' + name + '" for "' + meta.id + '". Available: ' + Object.keys(meta.presets || {}).join(', '));
  for (const k of Object.keys(p)) setUniform(target, k, p[k]);
  target.env.activePreset = name;
  if (target._inst.onPreset) target._inst.onPreset(name);
  return target;
}

/** Kept for API parity with the other Miren packs (environments are resolution independent). */
function setViewHeight(target, heightPx) {
  if (!target || !target._inst) return target;
  const fov = (target.meta.demo && target.meta.demo.fov) || 45;
  target.uniforms.uProj.value = heightPx / (2 * Math.tan((fov * Math.PI) / 360));
  return target;
}

function disposeEnv(target) {
  if (!target) return;
  const inst = target._inst;
  if (inst && inst.dispose) inst.dispose();
  else if (target.object3D) disposeTree(target.object3D);
  target._inst = null;
}

function stateOf(target) {
  return target && target.env ? target.env : null;
}

export {
  ENVS,
  createEnv,
  setTime,
  setUniform,
  applyPreset,
  setViewHeight,
  disposeEnv,
  stateOf,
  getMeta,
  defaultParams,
  ENV_PACK_VERSION,
};
