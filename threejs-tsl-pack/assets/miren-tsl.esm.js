// Miren Three.js TSL (WebGPU) Shader Pack — single-file ESM bundle v1.0.0 (2026-12-23)
// 30 procedural TSL node materials & NodePass effects for three/webgpu (r170+, WebGPU with automatic WebGL2 fallback).
// Peer import: 'three/webgpu' (npm three >= 0.170 — 'three/tsl' resolves to the same module).
// License: MIT + commercial-use grant (see LICENSE.txt). Author: Miren Studio (Dogyun Kim).
import * as THREE from 'three/webgpu';

const {
    AdditiveBlending,
    Color,
    DoubleSide,
    MeshBasicNodeMaterial,
    MeshPhysicalNodeMaterial,
    MeshStandardNodeMaterial,
    PostProcessing,
    Vector2,
    abs,
    atan,
    cameraPosition,
    clamp,
    cos,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    min,
    mix,
    mod,
    mx_cell_noise_float,
    mx_fractal_noise_float,
    mx_noise_float,
    mx_worley_noise_float,
    mx_worley_noise_vec3,
    negate,
    normalLocal,
    normalView,
    normalWorld,
    normalize,
    pass,
    positionLocal,
    positionViewDirection,
    positionWorld,
    pow,
    refract,
    screenUV,
    select,
    sin,
    smoothstep,
    step,
    texture,
    uniform,
    uv,
    vec2,
    vec3
} = THREE;

// Miren Three.js TSL (WebGPU) Shader Pack — shared TSL helpers & material binding
// Part of the single-file ESM bundle (dist/miren-tsl.esm.js) and the src/*.ts sources.

const MIREN_PACK_VERSION = '1.0.0';

/** Bind parameter state + uniform map to a material (userData.miren) or post-effect object (miren). */
function mrnBind(target, meta, params, uniforms) {
  const state = {
    meta,
    params: Object.assign({}, params),
    uniforms,
    activePreset: null,
    set(key, value) {
      const u = uniforms[key];
      if (!u) return state;
      const spec = meta.params && meta.params[key];
      const type = spec ? spec.type : (u.value && u.value.isColor ? 'color' : 'float');
      if (type === 'color') {
        if (u.value && u.value.set) u.value.set(value);
      } else if (type === 'vec2') {
        const a = Array.isArray(value) ? value : [value.x, value.y];
        if (u.value && u.value.set) u.value.set(a[0], a[1]);
      } else if (type === 'boolean') {
        u.value = !!value;
      } else {
        u.value = value;
      }
      state.params[key] = value;
      return state;
    },
    preset(name) {
      const pr = meta.presets && meta.presets[name];
      if (!pr) return state;
      for (const key of Object.keys(pr)) state.set(key, pr[key]);
      state.activePreset = name;
      return state;
    },
    setTime(t) {
      if (uniforms.time) uniforms.time.value = t;
      return state;
    },
  };
  if (target && target.isMaterial) {
    target.userData.miren = state;
  } else if (target) {
    target.miren = state;
  }
  return state;
}

function mrnState(target) {
  if (!target) return null;
  if (target.miren) return target.miren;
  if (target.userData && target.userData.miren) return target.userData.miren;
  return null;
}

/** Fresnel term from view-space normal and view direction (0 front .. 1 rim). */
function mrnFresnel(power = 2.5) {
  return pow(float(1.0).sub(abs(dot(normalize(normalView), normalize(positionViewDirection)))), power);
}

/** MaterialX Perlin noise, float in [-1, 1]. */
function mrnNoise(p) {
  return mx_noise_float(p);
}

/** MaterialX fractal noise, float in [-1, 1]. */
function mrnFbm(p, octaves = 4) {
  return mx_fractal_noise_float(p, octaves, 2.0, 0.5);
}

/** Worley F1 distance (0 at cell point). */
function mrnWorley(p, jitter = 1.0) {
  return mx_worley_noise_float(p, jitter, 0);
}

/** Worley F1/F2/F3 distances as vec3 — use .y.sub(.x) for cell borders. */
function mrnWorley3(p, jitter = 1.0) {
  return mx_worley_noise_vec3(p, jitter, 0);
}

/** Deterministic per-cell random value in [0, 1]. */
function mrnRand(p) {
  return mx_cell_noise_float(p);
}

/** Rotate a 2D vector node by angle a (radians). */
function mrnRot2(p, a) {
  const c = cos(a);
  const s = sin(a);
  return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));
}

/** Rec.709 luma of a vec3 node. */
function mrnLuma(c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

/** Cosine rainbow palette; returns vec3 in [0, 1]. */
function mrnPalette(phase) {
  return vec3(0.5).add(cos(vec3(0.0, 2.0943951, 4.1887902).add(phase)).mul(0.5));
}

/** Thin grid lines at integer coordinates of p; width = fraction of cell. */
function mrnGrid(p, width = 0.04) {
  const fx = abs(fract(p.x).sub(0.5));
  const fy = abs(fract(p.y).sub(0.5));
  return max(smoothstep(float(0.5).sub(width), float(0.5), fx), smoothstep(float(0.5).sub(width), float(0.5), fy));
}

/** Soft halo glow around the same grid lines (0..1). */
function mrnGridGlow(p, falloff = 8.0) {
  const fx = abs(fract(p.x).sub(0.5)).mul(2.0);
  const fy = abs(fract(p.y).sub(0.5)).mul(2.0);
  return max(pow(clamp(fx, 0.0, 1.0), falloff), pow(clamp(fy, 0.0, 1.0), falloff));
}

/** Hexagonal cell edge distance (0 at cell centre, 1 at the hex border). */
function mrnHexEdge(p) {
  const s = vec2(1.0, 1.7320508);
  const h = vec2(0.5, 0.8660254);
  const a = mod(p, s).sub(h);
  const b = mod(p.add(h), s).sub(h);
  const g = select(dot(a, a).lessThan(dot(b, b)), a, b);
  return max(abs(g.x).mul(0.8660254).add(abs(g.y).mul(0.5)), abs(g.y)).mul(2.0);
}

/** Smooth radial vignette mask (1 centre → 1 - amount at corner). */
function mrnVignette(uvNode, falloff = 2.0, amount = 0.6) {
  const d = clamp(length(uvNode.sub(0.5)).mul(1.4142), 0.0, 1.0);
  return float(1.0).sub(pow(d, falloff).mul(amount));
}


// ---------- 01 · Hologram Scanline (materials) ----------
const __m01 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 01 · Hologram Scanline · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "hologram",
  "num": 1,
  "name": "Hologram Scanline",
  "category": "materials",
  "kind": "material",
  "tags": [
    "hologram",
    "scanline",
    "fresnel",
    "sci-fi",
    "projection",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Sci-fi hologram projection: Fresnel rim glow, animated scanlines, a travelling light sweep and subtle flicker. Transparent material — drop it on any mesh to turn it into a hologram. TSL version: unlit emissive node graph with fresnel, scanline and sweep nodes on MeshStandardNodeMaterial (additive).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Primary glow"
    },
    "colorB": {
      "type": "color",
      "default": "#a855f7",
      "label": "Rim accent"
    },
    "colorC": {
      "type": "color",
      "default": "#050816",
      "label": "Base body"
    },
    "scanline": {
      "type": "float",
      "default": 140.0,
      "label": "Scanline density",
      "min": 20.0,
      "max": 400.0,
      "step": 1.0
    },
    "rimPower": {
      "type": "float",
      "default": 2.2,
      "label": "Fresnel power",
      "min": 0.5,
      "max": 6.0,
      "step": 0.05
    },
    "flicker": {
      "type": "float",
      "default": 0.35,
      "label": "Flicker amount",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "sweep": {
      "type": "float",
      "default": 0.55,
      "label": "Sweep intensity",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "label": "Animation speed",
      "min": 0.0,
      "max": 3.0,
      "step": 0.01
    }
  },
  "presets": {
    "Cyan Violet": {},
    "Matrix Green": {
      "colorA": "#4ade80",
      "colorB": "#22c55e",
      "colorC": "#02140a"
    },
    "Amber Terminal": {
      "colorA": "#fbbf24",
      "colorB": "#f97316",
      "colorC": "#1a0e02"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#060a18",
    "transparent": true
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kScan = float(p.scanline);
  const kRim = float(p.rimPower);
  const kFlicker = float(p.flicker);
  const kSweep = float(p.sweep);
  const t = timeU.mul(p.speed);
  const fres = mrnFresnel(kRim);
  const y = positionLocal.y;
  const lines = smoothstep(0.55, 0.95, sin(y.mul(kScan).sub(t.mul(5.0))).mul(0.5).add(0.5));
  const sweepPos = fract(y.mul(0.35).sub(t.mul(0.22)));
  const sweepBand = smoothstep(0.09, 0.0, abs(sweepPos.sub(0.5)));
  const rnd = mrnRand(vec2(floor(t.mul(20.0)), float(7.13)));
  const flick = float(1.0).sub(kFlicker.mul(0.65).mul(step(0.88, rnd)));
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(uColorC, uColorA, float(0.32).add(fres.mul(0.62)));
  mat.emissiveNode = uColorA.mul(lines.mul(0.55).add(fres.mul(1.1))).add(uColorB.mul(sweepBand.mul(kSweep).mul(1.6)));
  mat.opacityNode = clamp(float(0.22).add(fres.mul(1.7)).add(lines.mul(0.32)).add(sweepBand.mul(kSweep).mul(0.8)), 0.0, 1.0).mul(flick);
  mat.roughnessNode = float(0.4);
  mat.metalnessNode = float(0.0);
  mat.transparent = true;
  mat.blending = AdditiveBlending;
  mat.depthWrite = false;
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 02 · Liquid Chrome (materials) ----------
const __m02 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 02 · Liquid Chrome · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "liquid-chrome",
  "num": 2,
  "name": "Liquid Chrome",
  "category": "materials",
  "kind": "material",
  "tags": [
    "chrome",
    "metal",
    "liquid",
    "iridescent",
    "reflect",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Liquid metal / chrome material with procedural environment reflections, rippling normals and two analytic specular lobes. No HDR environment map required. TSL version: physical clearcoat material whose reflection colours are driven by fractal-noise flow and horizon nodes.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#dbeafe",
      "label": "Sky reflection"
    },
    "colorB": {
      "type": "color",
      "default": "#6366f1",
      "label": "Horizon tint"
    },
    "colorC": {
      "type": "color",
      "default": "#0f172a",
      "label": "Ground reflection"
    },
    "wobble": {
      "type": "float",
      "default": 0.1,
      "label": "Liquid ripple",
      "min": 0.0,
      "max": 0.6,
      "step": 0.005
    },
    "speed": {
      "type": "float",
      "default": 0.6,
      "label": "Flow speed",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    },
    "spec": {
      "type": "float",
      "default": 1.4,
      "label": "Specular strength",
      "min": 0.0,
      "max": 3.0,
      "step": 0.05
    },
    "metal": {
      "type": "float",
      "default": 1.0,
      "label": "Metal brightness",
      "min": 0.2,
      "max": 1.6,
      "step": 0.01
    }
  },
  "presets": {
    "Silver Indigo": {},
    "Rose Gold": {
      "colorA": "#ffe4d6",
      "colorB": "#fb7185",
      "colorC": "#3b0d1a"
    },
    "Emerald Alloy": {
      "colorA": "#d1fae5",
      "colorB": "#10b981",
      "colorC": "#052e2b"
    }
  },
  "demo": {
    "geo": "torusKnot",
    "camera": [
      0.0,
      0.0,
      3.0
    ],
    "fov": 42,
    "bg": "#070b16"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kWobble = float(p.wobble);
  const kSpec = float(p.spec);
  const kMetal = float(p.metal);
  const t = timeU.mul(p.speed);
  const pn = positionLocal.mul(vec3(3.2, 1.1, 3.2));
  const flow = mrnFbm(pn.add(vec3(0.0, t.mul(1.3), t.mul(0.4))), 4);
  const ripple = mrnFbm(pn.mul(1.6).add(vec3(t.mul(0.8), 0.0, 0.0)), 3);
  const n01 = flow.mul(0.5).add(0.5);
  const w = ripple.mul(kWobble);
  const ny = normalView.y.add(w.mul(1.4));
  const sky = smoothstep(-0.6, 0.75, ny.add(n01.mul(0.35).sub(0.15)));
  const horizon = exp(abs(ny.sub(0.02)).mul(-8.0));
  const fres = mrnFresnel(3.0);
  const mat = new MeshPhysicalNodeMaterial();
  mat.colorNode = mix(uColorC, mix(uColorB, uColorA, sky), float(0.25).add(sky.mul(0.75))).add(uColorA.mul(horizon.mul(kSpec).mul(0.45))).add(uColorB.mul(fres.mul(0.35)));
  mat.emissiveNode = uColorA.mul(horizon.mul(0.18)).add(uColorB.mul(fres.mul(0.12)));
  mat.metalnessNode = clamp(kMetal, 0.0, 1.0);
  mat.roughnessNode = clamp(float(0.12).sub(n01.mul(0.07)).add(abs(w).mul(0.5)), 0.03, 0.6);
  mat.clearcoat = 1.0;
  mat.clearcoatRoughnessNode = float(0.04);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 03 · Fresnel Energy Shield (materials) ----------
const __m03 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 03 · Fresnel Energy Shield · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "energy-shield",
  "num": 3,
  "name": "Fresnel Energy Shield",
  "category": "materials",
  "kind": "material",
  "tags": [
    "shield",
    "hex",
    "fresnel",
    "energy",
    "sci-fi",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Hex-tiled force-field shield with Fresnel edge glow, per-cell energy pulses and a travelling impact ring. Transparent additive-friendly material. TSL version: procedural spherical hex-grid node (no textures) with travelling pulse and fresnel rim.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#38bdf8",
      "label": "Shield glow"
    },
    "colorB": {
      "type": "color",
      "default": "#8b5cf6",
      "label": "Cell accent"
    },
    "colorC": {
      "type": "color",
      "default": "#0b1020",
      "label": "Body tint"
    },
    "hexScale": {
      "type": "float",
      "default": 7.0,
      "label": "Hex tiling",
      "min": 2.0,
      "max": 16.0,
      "step": 0.1
    },
    "rimPower": {
      "type": "float",
      "default": 2.0,
      "label": "Fresnel power",
      "min": 0.5,
      "max": 6.0,
      "step": 0.05
    },
    "pulse": {
      "type": "float",
      "default": 1.0,
      "label": "Cell pulse",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "label": "Animation speed",
      "min": 0.0,
      "max": 3.0,
      "step": 0.01
    }
  },
  "presets": {
    "Cryo Blue": {},
    "Toxic Green": {
      "colorA": "#4ade80",
      "colorB": "#a3e635",
      "colorC": "#04140a"
    },
    "Magma Shield": {
      "colorA": "#fb923c",
      "colorB": "#f43f5e",
      "colorC": "#1a0606"
    }
  },
  "demo": {
    "geo": "icosahedron",
    "camera": [
      0.0,
      0.0,
      2.9
    ],
    "fov": 42,
    "bg": "#050816",
    "transparent": true
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kHex = float(p.hexScale);
  const kRim = float(p.rimPower);
  const kPulse = float(p.pulse);
  const t = timeU.mul(p.speed);
  const fres = mrnFresnel(kRim);
  const lon = atan(positionLocal.z, positionLocal.x);
  const lat = atan(positionLocal.y, length(vec2(positionLocal.x, positionLocal.z)));
  const hp = vec2(lon.mul(1.8), lat.mul(3.2)).mul(kHex).mul(0.5).add(vec2(0.0, t.mul(0.12)));
  const edge = mrnHexEdge(hp);
  const hexLine = smoothstep(0.78, 1.0, edge);
  const cellGlow = float(1.0).sub(smoothstep(0.0, 0.92, edge));
  const wave = sin(positionLocal.y.mul(4.0).sub(t.mul(3.0))).mul(0.5).add(0.5);
  const pulseW = smoothstep(0.5, 1.0, wave).mul(kPulse);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(uColorC, uColorA, fres.mul(0.8).add(hexLine.mul(0.35)));
  mat.emissiveNode = mix(uColorA, uColorB, fres).mul(fres.mul(1.6).add(hexLine.mul(0.8)).add(cellGlow.mul(0.12))).mul(pulseW.mul(0.9).add(0.45));
  mat.opacityNode = clamp(fres.mul(0.75).add(hexLine.mul(0.42)).add(cellGlow.mul(0.08)).add(0.04), 0.0, 1.0).mul(pulseW.mul(0.5).add(0.6));
  mat.roughnessNode = float(0.3);
  mat.metalnessNode = float(0.2);
  mat.transparent = true;
  mat.blending = AdditiveBlending;
  mat.depthWrite = false;
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 04 · Noise Dissolve (materials) ----------
const __m04 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 04 · Noise Dissolve · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "noise-dissolve",
  "num": 4,
  "name": "Noise Dissolve",
  "category": "materials",
  "kind": "material",
  "tags": [
    "dissolve",
    "erosion",
    "noise",
    "burn",
    "transition",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "FBM noise erosion dissolve with a glowing ember edge and hot core — for spawn/despawn transitions, burn-away reveals and disintegration effects. Animate uProgress from 0 to 1. TSL version: fractal-noise threshold drives opacityNode + alphaTest, with an emissive burn-edge band.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#a78bfa",
      "label": "Surface color"
    },
    "colorB": {
      "type": "color",
      "default": "#f97316",
      "label": "Ember edge"
    },
    "colorC": {
      "type": "color",
      "default": "#fde68a",
      "label": "Hot core"
    },
    "progress": {
      "type": "float",
      "default": 0.38,
      "label": "Dissolve amount",
      "min": 0.0,
      "max": 1.0,
      "step": 0.005
    },
    "noiseScale": {
      "type": "float",
      "default": 2.3,
      "label": "Noise scale",
      "min": 0.4,
      "max": 6.0,
      "step": 0.05
    },
    "edge": {
      "type": "float",
      "default": 0.09,
      "label": "Burn edge width",
      "min": 0.01,
      "max": 0.4,
      "step": 0.005
    },
    "speed": {
      "type": "float",
      "default": 0.25,
      "label": "Noise drift",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    }
  },
  "presets": {
    "Violet Ember": {},
    "Ice Dissolve": {
      "colorA": "#93c5fd",
      "colorB": "#22d3ee",
      "colorC": "#f0f9ff"
    },
    "Toxic Burn": {
      "colorA": "#65a30d",
      "colorB": "#a3e635",
      "colorC": "#fef08a"
    }
  },
  "demo": {
    "geo": "torusKnot",
    "camera": [
      0.0,
      0.0,
      3.0
    ],
    "fov": 42,
    "bg": "#0b0716"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kProg = float(p.progress);
  const kScale = float(p.noiseScale);
  const kEdge = float(p.edge);
  const t = timeU.mul(p.speed);
  const n = mrnFbm(positionLocal.mul(kScale).add(vec3(0.0, t, t.mul(0.35))), 4).mul(0.5).add(0.5);
  const th = kProg.mul(1.1).sub(0.05);
  const visible = smoothstep(th, th.add(0.03), n);
  const burn = smoothstep(th, th.add(0.02), n).mul(float(1.0).sub(smoothstep(th.add(0.02), th.add(kEdge), n)));
  const fres = mrnFresnel(2.5);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(uColorA, uColorB, smoothstep(th.add(kEdge.mul(0.3)), th.add(kEdge.mul(1.8)), n));
  mat.emissiveNode = uColorC.mul(burn.mul(3.2)).add(uColorB.mul(fres.mul(0.35)));
  mat.opacityNode = visible;
  mat.alphaTest = 0.5;
  mat.roughnessNode = float(0.35);
  mat.metalnessNode = float(0.25);
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 05 · Toon / Cel Shading (materials) ----------
const __m05 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 05 · Toon / Cel Shading · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "toon-cel",
  "num": 5,
  "name": "Toon / Cel Shading",
  "category": "materials",
  "kind": "material",
  "tags": [
    "toon",
    "cel",
    "cartoon",
    "stylized",
    "shading",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Band-limited cel shading with anti-aliased light steps, a hard rim-light band and a crisp stylised specular highlight. Controllable band count for anime, comic and game looks. TSL version: view-space N·L quantised into hard cel bands with a fresnel rim band (unlit node graph).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#ff7a59",
      "label": "Lit color"
    },
    "colorB": {
      "type": "color",
      "default": "#3b1d5e",
      "label": "Shadow color"
    },
    "colorC": {
      "type": "color",
      "default": "#fff3c4",
      "label": "Highlight"
    },
    "bands": {
      "type": "float",
      "default": 4.0,
      "label": "Light bands",
      "min": 2.0,
      "max": 8.0,
      "step": 1.0
    },
    "rim": {
      "type": "float",
      "default": 0.55,
      "label": "Rim band",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "spec": {
      "type": "float",
      "default": 0.6,
      "label": "Specular dot",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    }
  },
  "presets": {
    "Sunset Pop": {},
    "Anime Sky": {
      "colorA": "#7dd3fc",
      "colorB": "#1e3a8a",
      "colorC": "#fef9c3"
    },
    "Mint Tea": {
      "colorA": "#6ee7b7",
      "colorB": "#065f46",
      "colorC": "#f0fdf4"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#140f24"
  }
};

function create(params = {}) {
  const p = params;
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kBands = float(p.bands);
  const kRim = float(p.rim);
  const kSpec = float(p.spec);
  const L = normalize(vec3(0.55, 0.65, 0.52));
  const ndl = dot(normalize(normalView), L);
  const lit = clamp(ndl.mul(1.12).add(0.08), 0.0, 1.0);
  const band = clamp(floor(lit.mul(kBands)).div(kBands), 0.0, 1.0);
  const fres = mrnFresnel(2.4);
  const rimBand = smoothstep(0.55, 0.63, fres).mul(kRim);
  const specSpot = smoothstep(0.955, 0.985, ndl).mul(kSpec);
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = mix(mix(uColorB, uColorA, band), uColorC, clamp(rimBand.add(specSpot), 0.0, 1.0));
  mrnBind(mat, meta, p, { colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 06 · Glassmorphism Refraction (materials) ----------
const __m06 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 06 · Glassmorphism Refraction · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "glass-refraction",
  "num": 6,
  "name": "Glassmorphism Refraction",
  "category": "materials",
  "kind": "material",
  "tags": [
    "glass",
    "glassmorphism",
    "refraction",
    "frosted",
    "dispersion",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Fake refractive glass orb with chromatic dispersion, frosted roughness and Fresnel highlight. The shader renders its own soft gradient backdrop for the refraction sample, so the glass reads clearly on any scene. TSL version: per-channel refract() with three IORs produces procedural chromatic dispersion (no HDR/reflection map needed).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#a5f3fc",
      "label": "Tint A"
    },
    "colorB": {
      "type": "color",
      "default": "#c4b5fd",
      "label": "Tint B"
    },
    "colorC": {
      "type": "color",
      "default": "#ffffff",
      "label": "Highlight"
    },
    "refract": {
      "type": "float",
      "default": 0.35,
      "label": "Refraction",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "dispersion": {
      "type": "float",
      "default": 0.08,
      "label": "Dispersion",
      "min": 0.0,
      "max": 0.4,
      "step": 0.005
    },
    "roughness": {
      "type": "float",
      "default": 0.12,
      "label": "Frosting",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "spec": {
      "type": "float",
      "default": 1.0,
      "label": "Specular",
      "min": 0.0,
      "max": 3.0,
      "step": 0.05
    }
  },
  "presets": {
    "Ice Glass": {},
    "Rose Glass": {
      "colorA": "#fbcfe8",
      "colorB": "#fda4af",
      "colorC": "#fff7ed"
    },
    "Forest Glass": {
      "colorA": "#bbf7d0",
      "colorB": "#34d399",
      "colorC": "#f0fdf4"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      3.25
    ],
    "fov": 42,
    "bg": "#0a1220"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kRefract = float(p.refract);
  const kDisp = float(p.dispersion);
  const kRough = float(p.roughness);
  const V = normalize(cameraPosition.sub(positionWorld));
  const N = normalize(normalWorld);
  const ior = float(1.45);
  const r0 = refract(negate(V), N, float(1.0).div(ior));
  const r1 = refract(negate(V), N, float(1.0).div(ior.add(kDisp.mul(0.5))));
  const r2 = refract(negate(V), N, float(1.0).div(ior.sub(kDisp.mul(0.5))));
  const flow = mrnNoise(positionLocal.mul(2.5).add(vec3(0.0, timeU.mul(0.25), 0.0)));
  const rainbow = vec3(r1.mul(0.5).add(0.5).x, r0.mul(0.5).add(0.5).y, r2.mul(0.5).add(0.5).z);
  const fres = mrnFresnel(2.2);
  const inner = mix(uColorA, uColorB, clamp(rainbow.mul(kRefract.mul(2.2)).add(flow.mul(0.3)).add(0.12), 0.0, 1.0));
  const mat = new MeshPhysicalNodeMaterial();
  mat.colorNode = mix(uColorA, inner, clamp(kRefract.mul(1.6).add(0.3), 0.0, 1.0));
  mat.emissiveNode = uColorC.mul(fres.pow(2.0).mul(0.55)).add(rainbow.mul(kRefract).mul(0.35)).add(uColorB.mul(flow.mul(0.25).add(0.1)));
  mat.opacityNode = clamp(float(0.26).add(fres.mul(0.62)).add(kRefract.mul(0.12)), 0.0, 1.0);
  mat.roughnessNode = clamp(kRough, 0.02, 1.0);
  mat.metalnessNode = float(0.0);
  mat.ior = 1.45;
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = 0.04;
  mat.transparent = true;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 07 · Iridescent Foil (materials) ----------
const __m07 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 07 · Iridescent Foil · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "iridescent-foil",
  "num": 7,
  "name": "Iridescent Foil",
  "category": "materials",
  "kind": "material",
  "tags": [
    "iridescent",
    "thin-film",
    "holographic",
    "oil-slick",
    "foil",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Thin-film interference iridescence — a view-dependent rainbow sheen like holographic foil or oil on water, with procedural micro-noise and a sharp metallic specular. TSL version: thin-film interference simulated with a cosine palette driven by fresnel × thickness plus micro-grain roughness.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#ffffff",
      "label": "Brightness tint"
    },
    "colorB": {
      "type": "color",
      "default": "#1e1b4b",
      "label": "Deep shadow"
    },
    "colorC": {
      "type": "color",
      "default": "#ffffff",
      "label": "Specular"
    },
    "thickness": {
      "type": "float",
      "default": 1.6,
      "label": "Film thickness",
      "min": 0.2,
      "max": 4.0,
      "step": 0.05
    },
    "grain": {
      "type": "float",
      "default": 0.25,
      "label": "Micro grain",
      "min": 0.0,
      "max": 1.5,
      "step": 0.01
    },
    "speed": {
      "type": "float",
      "default": 0.4,
      "label": "Shimmer speed",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    },
    "metal": {
      "type": "float",
      "default": 1.0,
      "label": "Metal brightness",
      "min": 0.3,
      "max": 1.5,
      "step": 0.01
    }
  },
  "presets": {
    "Holo Pearl": {},
    "Acid Foil": {
      "colorB": "#2e1065",
      "thickness": 2.4
    },
    "Warm Chrome": {
      "colorB": "#3b1c0a",
      "thickness": 1.1
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#0a0a14"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kThick = float(p.thickness);
  const kGrain = float(p.grain);
  const kMetal = float(p.metal);
  const t = timeU.mul(p.speed);
  const fres = mrnFresnel(1.6);
  const wob = mrnFbm(positionLocal.mul(2.6).add(vec3(0.0, t.mul(0.5), t.mul(0.2))), 3).mul(0.35);
  const phase = fres.mul(kThick).mul(6.28318).add(wob).add(normalView.y.mul(1.2));
  const film = mrnPalette(phase);
  const filmTint = mix(uColorB.mul(0.45).add(0.05), film, 0.82);
  const mat = new MeshPhysicalNodeMaterial();
  mat.colorNode = clamp(filmTint.add(uColorA.mul(fres.mul(0.35))).add(film.mul(fres.mul(0.45))), 0.0, 2.5);
  mat.emissiveNode = film.mul(fres.mul(0.6).add(0.2)).add(uColorA.mul(fres.pow(2.5).mul(0.3))).add(uColorC.mul(fres.pow(3.0).mul(0.2)));
  mat.metalnessNode = clamp(kMetal.mul(0.4), 0.0, 1.0);
  mat.roughnessNode = clamp(float(0.22).add(mrnNoise(positionLocal.mul(40.0)).mul(kGrain.mul(0.25))), 0.04, 0.8);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 08 · Plasma Lava Flow (materials) ----------
const __m08 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 08 · Plasma Lava Flow · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "plasma-lava",
  "num": 8,
  "name": "Plasma Lava Flow",
  "category": "materials",
  "kind": "material",
  "tags": [
    "plasma",
    "lava",
    "magma",
    "fbm",
    "flow",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Domain-warped FBM plasma with a dark crust, glowing magma veins and white-hot cores — animated lava, molten metal or nebula energy flowing across any mesh. TSL version: two counter-flowing fractal-noise layers split crust and molten glow through colorNode, emissiveNode and roughnessNode.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#fde047",
      "label": "Hot core"
    },
    "colorB": {
      "type": "color",
      "default": "#f97316",
      "label": "Magma"
    },
    "colorC": {
      "type": "color",
      "default": "#1e0a0a",
      "label": "Crust"
    },
    "scale": {
      "type": "float",
      "default": 1.8,
      "label": "Flow scale",
      "min": 0.4,
      "max": 5.0,
      "step": 0.05
    },
    "speed": {
      "type": "float",
      "default": 0.35,
      "label": "Flow speed",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    },
    "crust": {
      "type": "float",
      "default": 0.42,
      "label": "Crust threshold",
      "min": 0.1,
      "max": 0.8,
      "step": 0.01
    },
    "glow": {
      "type": "float",
      "default": 1.2,
      "label": "Glow strength",
      "min": 0.0,
      "max": 3.0,
      "step": 0.05
    }
  },
  "presets": {
    "Classic Lava": {},
    "Cryo Plasma": {
      "colorA": "#e0f2fe",
      "colorB": "#38bdf8",
      "colorC": "#0b1120"
    },
    "Toxic Slime": {
      "colorA": "#fef08a",
      "colorB": "#84cc16",
      "colorC": "#07130a"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#150707"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kScale = float(p.scale);
  const kCrust = float(p.crust);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const q = positionLocal.mul(kScale);
  const n1 = mrnFbm(q.add(vec3(0.0, t.mul(1.5), t.mul(0.5))), 5).mul(0.5).add(0.5);
  const n2 = mrnFbm(q.mul(2.2).sub(vec3(t.mul(1.0), 0.0, t.mul(0.6))), 4).mul(0.5).add(0.5);
  const n = clamp(n1.mul(0.7).add(n2.mul(0.3)), 0.0, 1.0);
  const hot = smoothstep(kCrust, kCrust.add(0.3), n);
  const hotCore = pow(hot, 3.0);
  const fres = mrnFresnel(2.5);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(uColorC, mix(uColorB, uColorA, hotCore.mul(0.7)), hot);
  mat.emissiveNode = uColorB.mul(pow(hot, 1.8).mul(kGlow)).add(uColorA.mul(hotCore.mul(kGlow.mul(1.1)))).add(uColorB.mul(fres.mul(0.12)));
  mat.roughnessNode = clamp(float(0.85).sub(hot.mul(0.55)), 0.1, 1.0);
  mat.metalnessNode = float(0.1);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 09 · Electric Veins (materials) ----------
const __m09 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 09 · Electric Veins · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "electric-veins",
  "num": 9,
  "name": "Electric Veins",
  "category": "materials",
  "kind": "material",
  "tags": [
    "electric",
    "lightning",
    "veins",
    "energy",
    "pulse",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Ridged-noise lightning veins crawling over the surface with pulsing violet halos and white-hot filament cores. Great for energy creatures, power cores and sci-fi props. TSL version: contour lines of two scrolling fractal-noise fields become glowing filaments.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#e0f2fe",
      "label": "Core filament"
    },
    "colorB": {
      "type": "color",
      "default": "#6366f1",
      "label": "Vein glow"
    },
    "colorC": {
      "type": "color",
      "default": "#05070f",
      "label": "Dark body"
    },
    "scale": {
      "type": "float",
      "default": 1.5,
      "label": "Vein scale",
      "min": 0.4,
      "max": 5.0,
      "step": 0.05
    },
    "density": {
      "type": "float",
      "default": 1.6,
      "label": "Vein density",
      "min": 0.5,
      "max": 5.0,
      "step": 0.05
    },
    "speed": {
      "type": "float",
      "default": 1.6,
      "label": "Pulse speed",
      "min": 0.0,
      "max": 4.0,
      "step": 0.05
    },
    "sharp": {
      "type": "float",
      "default": 6.0,
      "label": "Filament sharpness",
      "min": 1.0,
      "max": 20.0,
      "step": 0.1
    }
  },
  "presets": {
    "Storm Blue": {},
    "Crimson Surge": {
      "colorA": "#fecdd3",
      "colorB": "#e11d48",
      "colorC": "#12030a"
    },
    "Solar Gold": {
      "colorA": "#fef9c3",
      "colorB": "#f59e0b",
      "colorC": "#140c02"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#04060e"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kScale = float(p.scale);
  const kDensity = float(p.density);
  const kSharp = float(p.sharp);
  const t = timeU.mul(p.speed);
  const q = positionLocal.mul(kScale);
  const f1 = mrnFbm(q.mul(1.4).add(vec3(t.mul(0.25), 0.0, t.mul(0.1))), 4).mul(0.5).add(0.5);
  const f2 = mrnFbm(q.mul(2.6).add(vec3(0.0, t.mul(0.3), t.mul(0.22))), 3).mul(0.5).add(0.5);
  const cell1 = abs(fract(f1.mul(kDensity.mul(3.0)).add(t.mul(0.55))).sub(0.5));
  const cell2 = abs(fract(f2.mul(kDensity.mul(4.0)).sub(t.mul(0.38))).sub(0.5));
  const line1 = float(1.0).sub(smoothstep(0.0, 0.075, cell1));
  const line2 = float(1.0).sub(smoothstep(0.0, 0.05, cell2)).mul(0.55);
  const vein = max(line1, line2);
  const core = pow(vein, kSharp);
  const fres = mrnFresnel(2.2);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(uColorC, uColorB, vein.mul(0.85));
  mat.emissiveNode = mix(uColorB, uColorA, core).mul(vein.mul(2.6).add(fres.mul(0.18))).add(uColorB.mul(fres.mul(0.4)));
  mat.roughnessNode = clamp(float(0.45).sub(vein.mul(0.3)), 0.05, 1.0);
  mat.metalnessNode = float(0.2);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 10 · Voronoi Caustics (materials) ----------
const __m10 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 10 · Voronoi Caustics · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "voronoi-caustics",
  "num": 10,
  "name": "Voronoi Caustics",
  "category": "materials",
  "kind": "material",
  "tags": [
    "voronoi",
    "caustics",
    "water",
    "cells",
    "procedural",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Animated 3D Voronoi caustic network — shimmering light cells across deep water. Two counter-animated voronoi layers combine into bright caustic filaments. TSL version: MaterialX worley F1 distance gives caustic pools, F2-F1 gives the bright cell edges.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#67e8f9",
      "label": "Caustic light"
    },
    "colorB": {
      "type": "color",
      "default": "#e0f2fe",
      "label": "Hot spots"
    },
    "colorC": {
      "type": "color",
      "default": "#082f49",
      "label": "Deep water"
    },
    "scale": {
      "type": "float",
      "default": 2.2,
      "label": "Cell scale",
      "min": 0.5,
      "max": 6.0,
      "step": 0.05
    },
    "speed": {
      "type": "float",
      "default": 0.6,
      "label": "Flow speed",
      "min": 0.0,
      "max": 3.0,
      "step": 0.01
    },
    "sharp": {
      "type": "float",
      "default": 3.0,
      "label": "Caustic sharpness",
      "min": 0.5,
      "max": 10.0,
      "step": 0.1
    }
  },
  "presets": {
    "Pool Aqua": {},
    "Pool Sunset": {
      "colorA": "#fb923c",
      "colorB": "#fde68a",
      "colorC": "#1e1b4b"
    },
    "Emerald": {
      "colorA": "#34d399",
      "colorB": "#d1fae5",
      "colorC": "#022c22"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#04121f"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kScale = float(p.scale);
  const kSharp = float(p.sharp);
  const t = timeU.mul(p.speed);
  const p3 = positionLocal.mul(kScale).add(vec3(0.0, t.mul(0.4), 0.0));
  const w = mrnWorley(p3, 1.0);
  const caustic = pow(clamp(float(1.0).sub(w), 0.0, 1.0), kSharp);
  const cells = mrnWorley3(p3.mul(1.7), 1.0);
  const edges = float(1.0).sub(smoothstep(0.0, 0.18, cells.y.sub(cells.x)));
  const ripple = sin(w.mul(14.0).sub(t.mul(2.4))).mul(0.5).add(0.5);
  const light = clamp(caustic.mul(0.85).add(ripple.mul(0.18)).add(edges.mul(0.35)), 0.0, 1.5);
  const fres = mrnFresnel(2.4);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(uColorC, mix(uColorA, uColorB, caustic.mul(0.6)), clamp(light, 0.0, 1.0));
  mat.emissiveNode = mix(uColorA, uColorB, caustic.mul(0.8)).mul(light.mul(1.1)).add(uColorA.mul(fres.mul(0.25)));
  mat.roughnessNode = clamp(float(0.18).add(float(1.0).sub(caustic).mul(0.35)), 0.04, 0.9);
  mat.metalnessNode = float(0.35);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 11 · Halftone Print (materials) ----------
const __m11 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 11 · Halftone Print · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "halftone",
  "num": 11,
  "name": "Halftone Print",
  "category": "materials",
  "kind": "material",
  "tags": [
    "halftone",
    "comic",
    "print",
    "dots",
    "shading",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Comic-book halftone dot shading: dot radius follows the light level for a hand-printed two-ink look with accent rim and specular dot. TSL version: 45°-rotated dot screen whose ink-dot radius follows N·L (unlit print node graph).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#fef9c3",
      "label": "Paper"
    },
    "colorB": {
      "type": "color",
      "default": "#111827",
      "label": "Ink"
    },
    "colorC": {
      "type": "color",
      "default": "#f43f5e",
      "label": "Rim accent"
    },
    "dots": {
      "type": "float",
      "default": 24.0,
      "label": "Dot grid",
      "min": 6.0,
      "max": 60.0,
      "step": 0.5
    },
    "contrast": {
      "type": "float",
      "default": 1.15,
      "label": "Shade contrast",
      "min": 0.5,
      "max": 2.0,
      "step": 0.01
    },
    "rim": {
      "type": "float",
      "default": 0.85,
      "label": "Rim accent",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    }
  },
  "presets": {
    "Newsprint": {},
    "Cyan Pop": {
      "colorA": "#e0f2fe",
      "colorB": "#0c4a6e",
      "colorC": "#f472b6"
    },
    "Manga Red": {
      "colorA": "#fff7ed",
      "colorB": "#1c1917",
      "colorC": "#dc2626"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#12100c"
  }
};

function create(params = {}) {
  const p = params;
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kDots = float(p.dots);
  const kContrast = float(p.contrast);
  const kRim = float(p.rim);
  const L = normalize(vec3(0.55, 0.65, 0.52));
  const ndl = dot(normalize(normalView), L).mul(0.5).add(0.5);
  const fres = mrnFresnel(2.0);
  const shade = clamp(ndl.mul(kContrast).add(fres.mul(0.18)), 0.0, 1.0);
  const q = mrnRot2(uv().sub(0.5), float(0.785398));
  const cell = fract(q.mul(kDots)).sub(0.5);
  const d = length(cell);
  const radius = float(1.0).sub(shade).mul(0.68);
  const inkMask = float(1.0).sub(smoothstep(radius.sub(0.04), radius.add(0.04), d));
  const accent = smoothstep(0.6, 0.85, fres).mul(kRim);
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = mix(mix(uColorA, uColorB, inkMask), uColorC, accent);
  mrnBind(mat, meta, p, { colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 12 · Aurora Flow (materials) ----------
const __m12 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 12 · Aurora Flow · TSL PBR Materials
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "aurora-flow",
  "num": 12,
  "name": "Aurora Flow",
  "category": "materials",
  "kind": "material",
  "tags": [
    "aurora",
    "gradient",
    "mesh-gradient",
    "background",
    "sky",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Layered aurora curtains with ray streaks, colour mixing and twinkling stars — a ready-made animated hero background. Apply to a plane or Background mesh. TSL version: layered fractal noise curtains with band falloff and cell-noise stars (unlit node graph).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#34d399",
      "label": "Curtain A"
    },
    "colorB": {
      "type": "color",
      "default": "#818cf8",
      "label": "Curtain B"
    },
    "colorC": {
      "type": "color",
      "default": "#0b1026",
      "label": "Night sky"
    },
    "speed": {
      "type": "float",
      "default": 0.45,
      "label": "Flow speed",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    },
    "intensity": {
      "type": "float",
      "default": 1.25,
      "label": "Aurora intensity",
      "min": 0.0,
      "max": 2.5,
      "step": 0.05
    },
    "stars": {
      "type": "float",
      "default": 0.8,
      "label": "Star brightness",
      "min": 0.0,
      "max": 2.0,
      "step": 0.05
    }
  },
  "presets": {
    "Arctic Night": {},
    "Magenta Dawn": {
      "colorA": "#f472b6",
      "colorB": "#a78bfa",
      "colorC": "#150a26"
    },
    "Solar Flare": {
      "colorA": "#fbbf24",
      "colorB": "#fb7185",
      "colorC": "#1a0a14"
    }
  },
  "demo": {
    "geo": "plane",
    "camera": [
      0.0,
      0.0,
      2.6
    ],
    "fov": 45,
    "bg": "#070b1a",
    "size": [
      2.4,
      2.4
    ],
    "seg": [
      1,
      1
    ]
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kInt = float(p.intensity);
  const kStars = float(p.stars);
  const t = timeU.mul(p.speed);
  const q = positionLocal.xy;
  const f = mrnFbm(vec3(q.x.mul(1.1), q.y.mul(1.7), t.mul(0.6)), 4).mul(0.5).add(0.5);
  const f2 = mrnFbm(vec3(q.x.mul(2.4).add(3.1), q.y.mul(1.1).sub(t.mul(0.3)), t.mul(0.4)), 3).mul(0.5).add(0.5);
  const ray = sin(q.x.mul(4.2).add(f.mul(5.2)).add(t.mul(1.1))).mul(0.5).add(0.5);
  const curtain = pow(ray, 4.0).mul(f.mul(0.75).add(0.35));
  const bandPos = float(0.15).add(sin(q.x.mul(1.3).add(t.mul(0.7))).mul(0.35));
  const band = exp(abs(q.y.sub(bandPos)).mul(-2.2).mul(f2.mul(0.6).add(0.6)));
  const glow = curtain.mul(band).mul(kInt);
  const sc = q.mul(70.0);
  const starSeed = mrnRand(vec2(floor(sc.x), floor(sc.y)));
  const star = step(0.985, starSeed).mul(mrnRand(vec2(floor(sc.x).add(13.0), floor(sc.y).add(7.0))).mul(0.8).add(0.4));
  const twinkle = star.mul(kStars).mul(sin(t.mul(3.0).add(starSeed.mul(20.0))).mul(0.35).add(0.65));
  const sky = mix(uColorC, uColorC.mul(1.8).add(vec3(0.01, 0.02, 0.05)), f2.mul(0.5));
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = clamp(sky.add(mix(uColorA, uColorB, f).mul(glow)).add(vec3(0.9, 0.95, 1.0).mul(twinkle)), 0.0, 3.0);
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 13 · Neon Tron Grid (hero) ----------
const __m13 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 13 · Neon Tron Grid · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "neon-grid",
  "num": 13,
  "name": "Neon Tron Grid",
  "category": "hero",
  "kind": "material",
  "tags": [
    "retro",
    "synthwave",
    "grid",
    "neon",
    "tron",
    "background",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Synthwave horizon: perspective neon grid, striped retro sun, glow line and twinkling stars. A complete animated hero background in a single shader. TSL version: projected perspective grid nodes with glow halo, striped synthwave sun and horizon line (unlit).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Grid cyan"
    },
    "colorB": {
      "type": "color",
      "default": "#f472b6",
      "label": "Grid pink / sun"
    },
    "colorC": {
      "type": "color",
      "default": "#0a0a1f",
      "label": "Sky"
    },
    "speed": {
      "type": "float",
      "default": 1.2,
      "label": "Grid speed",
      "min": 0.0,
      "max": 4.0,
      "step": 0.05
    },
    "line": {
      "type": "float",
      "default": 0.045,
      "label": "Line width",
      "min": 0.01,
      "max": 0.2,
      "step": 0.005
    },
    "horizon": {
      "type": "float",
      "default": 0.52,
      "label": "Horizon line",
      "min": 0.3,
      "max": 0.75,
      "step": 0.01
    },
    "sun": {
      "type": "float",
      "default": 1.0,
      "label": "Sun visibility",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    }
  },
  "presets": {
    "Synthwave": {},
    "Matrix": {
      "colorA": "#4ade80",
      "colorB": "#22c55e",
      "colorC": "#02110a"
    },
    "Amber CRT": {
      "colorA": "#fbbf24",
      "colorB": "#f97316",
      "colorC": "#140b02"
    }
  },
  "demo": {
    "geo": "plane",
    "camera": [
      0.0,
      0.0,
      2.6
    ],
    "fov": 45,
    "bg": "#07071a",
    "size": [
      2.4,
      2.4
    ],
    "seg": [
      1,
      1
    ]
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kLine = float(p.line);
  const kHorizon = float(p.horizon);
  const kSun = float(p.sun);
  const t = timeU.mul(p.speed);
  const q = positionLocal.xy;
  const hy = kHorizon.mul(2.4).sub(1.2);
  const below = smoothstep(hy.add(0.03), hy.sub(0.01), q.y);
  const v = hy.sub(q.y);
  const depth = float(1.0).div(v.add(0.08));
  const gx = q.x.mul(depth).mul(1.7);
  const gy = depth.mul(2.4).sub(t.mul(2.0));
  const gp = vec2(gx, gy);
  const gridLine = mrnGrid(gp, kLine.mul(1.6));
  const gridGlow = mrnGridGlow(gp, 10.0);
  const fadeFloor = smoothstep(0.0, 0.45, v);
  const g = max(gridLine, gridGlow.mul(0.3)).mul(below).mul(fadeFloor);
  const gridCol = mix(uColorA, uColorB, smoothstep(-1.2, 1.2, q.x).mul(0.5));
  const sunC = vec2(0.0, hy.add(0.5));
  const sd = q.sub(sunC);
  const sunR = length(sd);
  const sunDisk = smoothstep(0.52, 0.49, sunR);
  const gapFrac = smoothstep(-0.42, 0.3, sd.y).mul(0.55);
  const gap = float(1.0).sub(step(gapFrac, fract(sd.y.mul(6.5).add(0.35))));
  const sunMask = sunDisk.mul(float(1.0).sub(gap.mul(0.9))).mul(smoothstep(hy.sub(0.02), hy.add(0.02), q.y)).mul(kSun);
  const hLine = exp(abs(q.y.sub(hy)).mul(-42.0)).add(exp(abs(q.y.sub(hy)).mul(-9.0)).mul(0.35));
  const sky = mix(uColorC, uColorC.mul(2.4).add(uColorB.mul(0.14)), smoothstep(hy, 1.2, q.y));
  const floorBase = uColorC.mul(0.9);
  const sunCol = mix(uColorB, uColorA.mul(0.7).add(uColorB.mul(0.4)), smoothstep(-0.4, 0.4, sd.y));
  const col = mix(sky, floorBase, below).add(gridCol.mul(g).mul(1.5)).add(sunCol.mul(sunMask).mul(1.3)).add(uColorB.mul(hLine).mul(0.7));
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = clamp(col, 0.0, 2.6);
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 14 · Portal Swirl Vortex (hero) ----------
const __m14 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 14 · Portal Swirl Vortex · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "portal-swirl",
  "num": 14,
  "name": "Portal Swirl Vortex",
  "category": "hero",
  "kind": "material",
  "tags": [
    "portal",
    "vortex",
    "swirl",
    "magic",
    "transparent",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "A swirling energy portal with twisted noise arms, hot core and soft circular alpha falloff. Works as a billboard portal, magic FX or a loading indicator. TSL version: polar-coordinate spiral arms warped by fractal noise, additive core glow (unlit).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#7c3aed",
      "label": "Outer swirl"
    },
    "colorB": {
      "type": "color",
      "default": "#f472b6",
      "label": "Inner swirl"
    },
    "colorC": {
      "type": "color",
      "default": "#e0f2fe",
      "label": "Core"
    },
    "speed": {
      "type": "float",
      "default": 1.4,
      "label": "Spin speed",
      "min": 0.0,
      "max": 4.0,
      "step": 0.05
    },
    "arms": {
      "type": "float",
      "default": 3.0,
      "label": "Swirl arms",
      "min": 1.0,
      "max": 8.0,
      "step": 0.1
    },
    "twist": {
      "type": "float",
      "default": 2.4,
      "label": "Twist",
      "min": 0.0,
      "max": 6.0,
      "step": 0.05
    },
    "glow": {
      "type": "float",
      "default": 1.2,
      "label": "Glow strength",
      "min": 0.2,
      "max": 3.0,
      "step": 0.05
    }
  },
  "presets": {
    "Arcane Violet": {},
    "Healing Gold": {
      "colorA": "#b45309",
      "colorB": "#fde047",
      "colorC": "#fffbeb"
    },
    "Abyss Teal": {
      "colorA": "#0f766e",
      "colorB": "#2dd4bf",
      "colorC": "#ecfeff"
    }
  },
  "demo": {
    "geo": "plane",
    "camera": [
      0.0,
      0.0,
      2.6
    ],
    "fov": 45,
    "bg": "#06040f",
    "size": [
      2.4,
      2.4
    ],
    "seg": [
      1,
      1
    ],
    "transparent": true
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kArms = float(p.arms);
  const kTwist = float(p.twist);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const q = positionLocal.xy;
  const r = length(q);
  const a = atan(q.y, q.x);
  const wob = mrnFbm(vec3(q.x.mul(2.0), q.y.mul(2.0), t.mul(0.4)), 3).mul(0.35);
  const spiral = sin(a.mul(kArms).add(r.mul(kTwist.mul(3.0))).sub(t.mul(2.2)).add(wob.mul(4.0)));
  const arms01 = spiral.mul(0.5).add(0.5);
  const swirl = pow(arms01, 2.2).mul(smoothstep(1.5, 0.15, r));
  const core = exp(r.mul(-3.2));
  const edgeFade = smoothstep(1.7, 0.95, r);
  const col = mix(uColorA, uColorB, smoothstep(0.85, 0.2, r)).mul(swirl.mul(kGlow).mul(1.35));
  const base = mix(uColorA.mul(0.08), uColorA.mul(0.22), swirl).mul(edgeFade);
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = clamp(base.add(col.mul(edgeFade)).add(uColorC.mul(core.mul(1.25))).add(uColorB.mul(core.mul(0.55))), 0.0, 3.0);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 15 · Supernova Core (hero) ----------
const __m15 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 15 · Supernova Core · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "supernova-core",
  "num": 15,
  "name": "Supernova Core",
  "category": "hero",
  "kind": "material",
  "tags": [
    "supernova",
    "star",
    "plasma",
    "solar",
    "glow",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Raging stellar core: warped 5-octave fractal plasma, granular hot cells and a fresnel corona. TSL node graph on MeshBasicNodeMaterial — no textures, drive it with any colour preset.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#fff7d6",
      "label": "Hot core"
    },
    "colorB": {
      "type": "color",
      "default": "#fb923c",
      "label": "Plasma orange"
    },
    "colorC": {
      "type": "color",
      "default": "#ef4444",
      "label": "Deep red"
    },
    "scale": {
      "type": "float",
      "default": 2.4,
      "min": 0.6,
      "max": 5.0,
      "step": 0.05,
      "label": "Turbulence scale"
    },
    "speed": {
      "type": "float",
      "default": 0.8,
      "min": 0.0,
      "max": 3.0,
      "step": 0.01,
      "label": "Burn speed"
    },
    "turbulence": {
      "type": "float",
      "default": 1.4,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Warp amount"
    },
    "corona": {
      "type": "float",
      "default": 1.2,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Corona glow"
    }
  },
  "presets": {
    "Solar Flare": {},
    "Neon Nova": {
      "colorA": "#f5f3ff",
      "colorB": "#a855f7",
      "colorC": "#2563eb"
    },
    "Ice Star": {
      "colorA": "#ffffff",
      "colorB": "#38bdf8",
      "colorC": "#1e3a8a"
    },
    "Toxic Pulsar": {
      "colorA": "#fef9c3",
      "colorB": "#84cc16",
      "colorC": "#14532d"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#12060a"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kScale = float(p.scale);
  const kTurb = float(p.turbulence);
  const kCorona = float(p.corona);
  const t = timeU.mul(p.speed);
  const q = positionLocal.mul(kScale);
  const w = mrnFbm(q.mul(1.2).add(vec3(t.mul(0.6), 0.0, t.mul(0.25))), 4);
  const warp = mrnFbm(q.mul(1.8).add(w.mul(kTurb)).add(vec3(0.0, t.mul(0.8), 0.0)), 5).mul(0.5).add(0.5);
  const heat = pow(clamp(warp, 0.0, 1.0), 1.6);
  const cells = pow(mrnRand(floor(positionLocal.mul(24.0).add(vec3(0.0, t.mul(2.0), 0.0)))), 9.0).mul(0.7);
  const fres = mrnFresnel(1.8);
  const body = mix(mix(uColorC, uColorB, heat), uColorA, pow(heat, 3.0).mul(0.75).add(cells));
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = clamp(body.add(uColorA.mul(pow(fres, 2.2).mul(kCorona))).add(uColorC.mul(fres.mul(0.6))), 0.0, 3.5);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 16 · Nebula Gas Giant (hero) ----------
const __m16 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 16 · Nebula Gas Giant · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "nebula-gas-giant",
  "num": 16,
  "name": "Nebula Gas Giant",
  "category": "hero",
  "kind": "material",
  "tags": [
    "planet",
    "gas giant",
    "nebula",
    "space",
    "bands",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Banded gas-giant world with noise-warped cloud belts and an animated storm vortex, using standard PBR lighting nodes (colorNode / roughnessNode).",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#fbbf24",
      "label": "Warm belt"
    },
    "colorB": {
      "type": "color",
      "default": "#7c3aed",
      "label": "Cool belt"
    },
    "colorC": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Storm accent"
    },
    "speed": {
      "type": "float",
      "default": 0.5,
      "min": 0.0,
      "max": 2.5,
      "step": 0.01,
      "label": "Rotation speed"
    },
    "bands": {
      "type": "float",
      "default": 7.0,
      "min": 2.0,
      "max": 16.0,
      "step": 0.1,
      "label": "Belt count"
    },
    "storm": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.01,
      "label": "Storm strength"
    },
    "glow": {
      "type": "float",
      "default": 0.6,
      "min": 0.0,
      "max": 2.0,
      "step": 0.01,
      "label": "Storm glow"
    }
  },
  "presets": {
    "Amber Violet": {},
    "Ice Neptune": {
      "colorA": "#e0f2fe",
      "colorB": "#1d4ed8",
      "colorC": "#67e8f9"
    },
    "Ember Giant": {
      "colorA": "#fde68a",
      "colorB": "#b91c1c",
      "colorC": "#fb923c"
    },
    "Toxic Tide": {
      "colorA": "#d9f99d",
      "colorB": "#0f766e",
      "colorC": "#f0abfc"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#070a1a"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kBands = float(p.bands);
  const kStorm = float(p.storm);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const lat = positionLocal.y;
  const warp = mrnFbm(positionLocal.mul(2.2).add(vec3(t.mul(0.5), 0.0, t.mul(0.25))), 4);
  const bandWave = sin(lat.mul(kBands.mul(3.0)).add(warp.mul(4.5)).add(t.mul(0.6))).mul(0.5).add(0.5);
  const finer = sin(lat.mul(kBands.mul(7.5)).sub(warp.mul(3.0)).add(t.mul(0.3))).mul(0.5).add(0.5);
  const bands = clamp(bandWave.mul(0.65).add(finer.mul(0.35)), 0.0, 1.0);
  const spotD = length(positionLocal.xyz.sub(normalize(vec3(0.55, -0.25, 0.8))).mul(vec3(1.0, 1.9, 1.0)));
  const storm = smoothstep(0.42, 0.1, spotD).mul(kStorm);
  const swirlAng = atan(positionLocal.y.add(0.25), positionLocal.x.sub(0.55));
  const swirl = sin(swirlAng.mul(3.0).add(spotD.mul(22.0)).sub(t.mul(2.0))).mul(0.5).add(0.5);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(mix(uColorB, uColorA, bands), uColorC, storm.mul(swirl.mul(0.5).add(0.35)));
  mat.emissiveNode = uColorC.mul(storm.mul(0.5).mul(kGlow)).add(uColorA.mul(bands.mul(0.12).mul(kGlow)));
  mat.roughnessNode = clamp(float(0.82).sub(storm.mul(0.3)), 0.2, 1.0);
  mat.metalnessNode = float(0.05);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 17 · Magma Planet (hero) ----------
const __m17 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 17 · Magma Planet · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "magma-planet",
  "num": 17,
  "name": "Magma Planet",
  "category": "hero",
  "kind": "material",
  "tags": [
    "planet",
    "lava",
    "magma",
    "cracks",
    "voronoi",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Cracked volcanic world: worley F2-F1 cell borders become glowing lava fissures over a fractal crust, with emissive heat and roughness variation.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#fff3b0",
      "label": "Hot lava"
    },
    "colorB": {
      "type": "color",
      "default": "#f97316",
      "label": "Magma"
    },
    "colorC": {
      "type": "color",
      "default": "#1a0d0b",
      "label": "Crust"
    },
    "scale": {
      "type": "float",
      "default": 2.8,
      "min": 1.0,
      "max": 6.0,
      "step": 0.05,
      "label": "Plate scale"
    },
    "speed": {
      "type": "float",
      "default": 0.35,
      "min": 0.0,
      "max": 2.0,
      "step": 0.01,
      "label": "Flow speed"
    },
    "cracks": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.0,
      "step": 0.01,
      "label": "Crack intensity"
    },
    "glow": {
      "type": "float",
      "default": 1.4,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Lava glow"
    }
  },
  "presets": {
    "Molten Core": {},
    "Blue Plasma": {
      "colorA": "#e0f2fe",
      "colorB": "#38bdf8",
      "colorC": "#0b1120"
    },
    "Toxic World": {
      "colorA": "#fef08a",
      "colorB": "#84cc16",
      "colorC": "#0a140a"
    },
    "Blood Ice": {
      "colorA": "#fecaca",
      "colorB": "#e11d48",
      "colorC": "#1e1b4b"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.8
    ],
    "fov": 42,
    "bg": "#120504"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kScale = float(p.scale);
  const kCracks = float(p.cracks);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const q = positionLocal.mul(kScale).add(vec3(0.0, t.mul(0.4), 0.0));
  const wv = mrnWorley3(q, 1.0);
  const edge = wv.y.sub(wv.x);
  const crack = pow(float(1.0).sub(smoothstep(0.0, 0.16, edge)), 1.4).mul(kCracks);
  const wv2 = mrnWorley3(q.mul(2.2).add(vec3(3.1, 1.7, 0.5)), 1.0);
  const fineCrack = float(1.0).sub(smoothstep(0.0, 0.1, wv2.y.sub(wv2.x))).mul(0.55).mul(kCracks);
  const n = mrnFbm(q.mul(1.6).add(vec3(t.mul(0.5), 0.0, 0.0)), 4).mul(0.5).add(0.5);
  const heat = clamp(max(crack, fineCrack).mul(n.mul(0.6).add(0.55)), 0.0, 1.5);
  const fres = mrnFresnel(2.4);
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = mix(mix(uColorC, uColorB.mul(0.55), n.mul(0.5)), mix(uColorB, uColorA, pow(heat, 2.0)), clamp(heat, 0.0, 1.0));
  mat.emissiveNode = mix(uColorB, uColorA, pow(heat, 2.5)).mul(heat.mul(kGlow)).add(uColorB.mul(fres.mul(0.25)));
  mat.roughnessNode = clamp(float(0.9).sub(heat.mul(0.5)), 0.2, 1.0);
  mat.metalnessNode = float(0.05);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 18 · Quantum Tunnel (hero) ----------
const __m18 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 18 · Quantum Tunnel · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "quantum-tunnel",
  "num": 18,
  "name": "Quantum Tunnel",
  "category": "hero",
  "kind": "material",
  "tags": [
    "tunnel",
    "hyperspace",
    "warp",
    "rings",
    "radial",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Infinite hyperspace tunnel: radial depth rings, twisting spokes and a bright vanishing point, all from a single polar-coordinate node graph.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Near hue"
    },
    "colorB": {
      "type": "color",
      "default": "#a855f7",
      "label": "Deep hue"
    },
    "colorC": {
      "type": "color",
      "default": "#020617",
      "label": "Void"
    },
    "speed": {
      "type": "float",
      "default": 1.2,
      "min": 0.0,
      "max": 4.0,
      "step": 0.05,
      "label": "Travel speed"
    },
    "rings": {
      "type": "float",
      "default": 7.0,
      "min": 1.0,
      "max": 16.0,
      "step": 0.1,
      "label": "Ring density"
    },
    "twist": {
      "type": "float",
      "default": 0.35,
      "min": 0.0,
      "max": 1.5,
      "step": 0.01,
      "label": "Twist"
    },
    "glow": {
      "type": "float",
      "default": 1.2,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Ring glow"
    }
  },
  "presets": {
    "Warp Gate": {},
    "Inferno": {
      "colorA": "#fbbf24",
      "colorB": "#ef4444",
      "colorC": "#140303"
    },
    "Emerald": {
      "colorA": "#34d399",
      "colorB": "#0ea5e9",
      "colorC": "#02140f"
    },
    "Neon Pink": {
      "colorA": "#f472b6",
      "colorB": "#6366f1",
      "colorC": "#0b0420"
    }
  },
  "demo": {
    "geo": "plane",
    "size": [
      2.4,
      2.4
    ],
    "seg": [
      1,
      1
    ],
    "camera": [
      0.0,
      0.0,
      2.6
    ],
    "fov": 45,
    "bg": "#020617"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kRings = float(p.rings);
  const kTwist = float(p.twist);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const q = positionLocal.xy;
  const r = length(q);
  const a = atan(q.y, q.x);
  const depth = float(1.0).div(r.add(0.18));
  const tw = a.add(depth.mul(kTwist.mul(1.6)));
  const ringsRaw = fract(depth.mul(kRings.mul(0.5)).sub(t.mul(1.6)));
  const ringLine = smoothstep(0.82, 0.98, ringsRaw).mul(smoothstep(1.1, 0.35, r));
  const ringGlow = pow(ringsRaw, 6.0).mul(0.45);
  const spokes = pow(abs(sin(tw.mul(6.0))), 24.0).mul(0.45);
  const seg = sin(tw.mul(4.0).add(t.mul(0.6))).mul(0.5).add(0.5);
  const hueShift = fract(depth.mul(0.12).sub(t.mul(0.15)));
  const tunnelCol = mix(uColorA, uColorB, clamp(hueShift.mul(1.5).add(seg.mul(0.25)), 0.0, 1.0));
  const core = exp(r.mul(-4.5)).mul(1.6);
  const vign = smoothstep(1.75, 0.6, r);
  const pattern = clamp(ringLine.mul(kGlow).add(ringGlow).add(spokes), 0.0, 2.0);
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = clamp(uColorC.mul(1.2).mul(vign.add(0.2)).add(tunnelCol.mul(pattern).mul(vign)).add(mix(uColorB, uColorA, 0.5).mul(core)), 0.0, 3.0);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 19 · Black Hole Accretion (hero) ----------
const __m19 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 19 · Black Hole Accretion · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "black-hole",
  "num": 19,
  "name": "Black Hole Accretion",
  "category": "hero",
  "kind": "material",
  "tags": [
    "black hole",
    "accretion",
    "space",
    "event horizon",
    "disk",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Tilted accretion disk around an event horizon with a photon ring, spiral disk flow and a dust starfield — a single TSL fragment node graph.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#fff7d6",
      "label": "White-hot inner"
    },
    "colorB": {
      "type": "color",
      "default": "#fb923c",
      "label": "Disk orange"
    },
    "colorC": {
      "type": "color",
      "default": "#05060a",
      "label": "Void"
    },
    "speed": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 3.0,
      "step": 0.01,
      "label": "Orbit speed"
    },
    "spin": {
      "type": "float",
      "default": 2.4,
      "min": 0.0,
      "max": 8.0,
      "step": 0.05,
      "label": "Disk swirl"
    },
    "lens": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 2.5,
      "step": 0.01,
      "label": "Photon ring"
    },
    "glow": {
      "type": "float",
      "default": 1.3,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Disk glow"
    }
  },
  "presets": {
    "Gargantua": {},
    "Neon Void": {
      "colorA": "#e0f2fe",
      "colorB": "#6366f1",
      "colorC": "#020617"
    },
    "Crimson Gate": {
      "colorA": "#fee2e2",
      "colorB": "#dc2626",
      "colorC": "#0a0202"
    },
    "Emerald Rift": {
      "colorA": "#ecfdf5",
      "colorB": "#10b981",
      "colorC": "#020a08"
    }
  },
  "demo": {
    "geo": "plane",
    "size": [
      2.4,
      2.4
    ],
    "seg": [
      1,
      1
    ],
    "camera": [
      0.0,
      0.0,
      2.6
    ],
    "fov": 45,
    "bg": "#05060a"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kSpin = float(p.spin);
  const kLens = float(p.lens);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const q = positionLocal.xy;
  const r = length(q);
  const a = atan(q.y, q.x);
  const de = length(vec2(q.x, q.y.mul(2.6)));
  const swirlNoise = mrnFbm(vec3(q.x.mul(2.4), q.y.mul(4.5), t.mul(0.4)), 3).mul(0.4);
  const spiral = sin(a.mul(2.0).add(de.mul(11.0)).sub(t.mul(kSpin)).add(swirlNoise.mul(3.0))).mul(0.5).add(0.5);
  const disk = smoothstep(0.16, 0.3, de).mul(smoothstep(1.15, 0.5, de));
  const heat = clamp(smoothstep(1.05, 0.22, de).mul(0.85).add(spiral.mul(0.35).mul(disk)), 0.0, 1.0);
  const photonRing = exp(abs(de.sub(0.185)).mul(-55.0)).mul(kLens);
  const halo = exp(abs(de.sub(0.24)).mul(-9.0)).mul(0.35).mul(kLens);
  const voidMask = smoothstep(0.145, 0.165, de);
  const diskCol = mix(uColorB, uColorA, pow(heat, 2.2)).mul(disk.mul(spiral.mul(0.55).add(0.55)).mul(kGlow));
  const col = diskCol.add(mix(uColorB, uColorA, 0.75).mul(photonRing.mul(1.8).add(halo)));
  const star = step(0.994, mrnRand(floor(q.mul(90.0)))).mul(0.8);
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = clamp(mix(uColorC, col, voidMask).add(vec3(0.8, 0.9, 1.0).mul(star).mul(smoothstep(1.2, 1.5, r))), 0.0, 3.5);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 20 · Crystal Prism (hero) ----------
const __m20 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 20 · Crystal Prism · Hero Effects
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "crystal-prism",
  "num": 20,
  "name": "Crystal Prism",
  "category": "hero",
  "kind": "material",
  "tags": [
    "crystal",
    "prism",
    "rainbow",
    "facet",
    "iridescent",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Faceted low-poly crystal with view-angle rainbow dispersion (cosine palette) and flat-shaded physical clearcoat. Great as a hero object or pickup.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#e0f2fe",
      "label": "Highlight facet"
    },
    "colorB": {
      "type": "color",
      "default": "#a78bfa",
      "label": "Body A"
    },
    "colorC": {
      "type": "color",
      "default": "#f0abfc",
      "label": "Body B"
    },
    "speed": {
      "type": "float",
      "default": 0.5,
      "min": 0.0,
      "max": 2.0,
      "step": 0.01,
      "label": "Shimmer speed"
    },
    "prism": {
      "type": "float",
      "default": 1.4,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Prism strength"
    },
    "glow": {
      "type": "float",
      "default": 0.8,
      "min": 0.0,
      "max": 2.5,
      "step": 0.05,
      "label": "Edge glow"
    }
  },
  "presets": {
    "Opal Shard": {},
    "Ruby Light": {
      "colorA": "#ffe4e6",
      "colorB": "#e11d48",
      "colorC": "#f59e0b"
    },
    "Sapphire": {
      "colorA": "#e0f2fe",
      "colorB": "#1d4ed8",
      "colorC": "#22d3ee"
    },
    "Amethyst": {
      "colorA": "#f5f3ff",
      "colorB": "#7c3aed",
      "colorC": "#ec4899"
    }
  },
  "demo": {
    "geo": "icosahedron",
    "detail": 1,
    "camera": [
      0.0,
      0.0,
      3.0
    ],
    "fov": 42,
    "bg": "#070a18"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kPrism = float(p.prism);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const fres = mrnFresnel(1.8);
  const flow = mrnFbm(positionLocal.mul(3.4).add(vec3(0.0, t.mul(0.5), t.mul(0.2))), 3).mul(0.35);
  const phase = fres.mul(kPrism.mul(3.0)).add(normalView.x.mul(1.2)).add(normalView.y.mul(0.8)).add(flow).add(t.mul(0.35));
  const rainbow = mrnPalette(phase);
  const facetVar = mrnRand(floor(positionLocal.mul(6.0)));
  const base = mix(mix(uColorB, uColorC, clamp(normalView.y.mul(0.5).add(0.5), 0.0, 1.0)), uColorA, clamp(fres.mul(0.9).add(facetVar.mul(0.25)), 0.0, 1.0));
  const mat = new MeshPhysicalNodeMaterial();
  mat.colorNode = clamp(mix(base, rainbow, clamp(kPrism.sub(0.6).mul(0.6), 0.0, 0.6)).add(rainbow.mul(fres.mul(0.45))), 0.0, 2.5);
  mat.emissiveNode = rainbow.mul(fres.pow(2.0).mul(kGlow));
  mat.roughnessNode = float(0.06);
  mat.metalnessNode = float(0.25);
  mat.ior = 1.8;
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = 0.03;
  mat.flatShading = true;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 21 · CRT Arcade Monitor (post) ----------
const __m21 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 21 · CRT Arcade Monitor · Post-processing (NodePass)
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "crt-arcade",
  "num": 21,
  "name": "CRT Arcade Monitor",
  "category": "post",
  "kind": "post",
  "tags": [
    "crt",
    "retro",
    "scanlines",
    "arcade",
    "post-processing",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Arcade CRT post-processing: barrel screen curvature, RGB aperture grille, scanlines, rolling refresh bar, flicker, channel aberration and vignette. TSL version: NodePass post-processing — curved screen sampling, RGB triad mask, scanlines and flicker via outputNode.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#ffffff",
      "label": "Screen tint"
    },
    "curve": {
      "type": "float",
      "default": 0.12,
      "label": "Screen curvature",
      "min": 0.0,
      "max": 0.4,
      "step": 0.005
    },
    "scanlines": {
      "type": "float",
      "default": 640.0,
      "label": "Scanline count",
      "min": 80.0,
      "max": 1600.0,
      "step": 10.0
    },
    "vignette": {
      "type": "float",
      "default": 0.35,
      "label": "Vignette",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "aberration": {
      "type": "float",
      "default": 0.9,
      "label": "Chromatic offset",
      "min": 0.0,
      "max": 3.0,
      "step": 0.05
    },
    "mask": {
      "type": "float",
      "default": 0.55,
      "label": "RGB mask",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "flicker": {
      "type": "float",
      "default": 0.06,
      "label": "Flicker",
      "min": 0.0,
      "max": 0.3,
      "step": 0.005
    }
  },
  "presets": {
    "Arcade": {},
    "P1 Phosphor": {
      "colorA": "#86efac",
      "mask": 0.2
    },
    "Amber Monitor": {
      "colorA": "#fcd34d",
      "mask": 0.2
    }
  }
};

function create(renderer, scene, camera, params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uRest = uniform(new Vector2(512, 512));
  const uColorA = uniform(new Color(p.colorA));
  const kCurve = float(p.curve);
  const kScan = float(p.scanlines);
  const kVig = float(p.vignette);
  const kAberr = float(p.aberration);
  const kMask = float(p.mask);
  const kFlick = float(p.flicker);
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneCol = scenePass.getTextureNode('output');
  const texAt = (v) => sceneCol.uv(v);
  const t = timeU;
  const cc = screenUV.sub(0.5);
  const r2 = dot(cc, cc);
  const uvC = cc.mul(float(1.0).add(r2.mul(kCurve.mul(1.6)))).add(0.5);
  const ca = cc.mul(kAberr.mul(0.0035)).mul(float(1.0).add(r2.mul(1.5)));
  const cr = texAt(clamp(uvC.add(ca), 0.001, 0.999)).r;
  const cg = texAt(clamp(uvC, 0.001, 0.999)).g;
  const cb = texAt(clamp(uvC.sub(ca), 0.001, 0.999)).b;
  const col0 = vec3(cr, cg, cb);
  const scan = sin(uvC.y.mul(kScan).add(t.mul(9.0))).mul(0.5).add(0.5);
  const scanMul = float(1.0).sub(scan.mul(0.42));
  const maskPhase = uvC.x.mul(uRest.x).mul(0.35).mul(6.28318);
  const triad = cos(maskPhase.add(vec3(0.0, 2.094, 4.188))).mul(0.5).add(0.5);
  const maskMul = mix(vec3(1.0, 1.0, 1.0), triad.mul(1.5).add(0.25), kMask);
  const d = length(cc);
  const vig = float(1.0).sub(smoothstep(0.25, 0.85, d.mul(1.35)).mul(kVig));
  const flick = float(1.0).add(sin(t.mul(43.0)).mul(kFlick));
  const inX = step(0.0, uvC.x).mul(step(uvC.x, 1.0));
  const inY = step(0.0, uvC.y).mul(step(uvC.y, 1.0));
  const inScreen = inX.mul(inY);
  const tint = mix(vec3(1.0, 1.0, 1.0), uColorA, 0.85);
  const out = col0.mul(scanMul).mul(maskMul).mul(vig.mul(flick)).mul(tint).mul(inScreen);
  post.outputNode = clamp(out, 0.0, 1.0);
  const fx = {
    id: meta.id, meta, post, scenePass,
    uniforms: { time: timeU, resolution: uRest, colorA: uColorA },
    setSize(w, h) { uRest.value.set(w, h); return fx; },
    render(tv) { if (tv !== undefined) timeU.value = tv; return post.renderAsync(); },
    dispose() { if (post.dispose) post.dispose(); },
  };
  mrnBind(fx, meta, p, fx.uniforms);
  return fx;
}

return { meta, create };
})();

// ---------- 22 · Pixelate Mosaic (post) ----------
const __m22 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 22 · Pixelate Mosaic · Post-processing (NodePass)
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "pixelate",
  "num": 22,
  "name": "Pixelate Mosaic",
  "category": "post",
  "kind": "post",
  "tags": [
    "pixelate",
    "mosaic",
    "pixel-art",
    "retro",
    "post-processing",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Pixelation post pass with adjustable block size, optional colour posterisation, saturation and contrast — for pixel-art reveals, censoring and retro transitions. TSL version: NodePass post-processing — resolution-quantised UV node, saturation/contrast nodes and optional colour-level posterise.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#ffffff",
      "label": "Tint"
    },
    "pixelSize": {
      "type": "float",
      "default": 10.0,
      "label": "Pixel size",
      "min": 2.0,
      "max": 64.0,
      "step": 1.0
    },
    "levels": {
      "type": "float",
      "default": 0.0,
      "label": "Colour levels (0=off)",
      "min": 0.0,
      "max": 16.0,
      "step": 1.0
    },
    "saturation": {
      "type": "float",
      "default": 1.15,
      "label": "Saturation",
      "min": 0.0,
      "max": 2.0,
      "step": 0.01
    },
    "contrast": {
      "type": "float",
      "default": 1.05,
      "label": "Contrast",
      "min": 0.5,
      "max": 2.0,
      "step": 0.01
    }
  },
  "presets": {
    "Mosaic": {},
    "8-Bit": {
      "pixelSize": 16.0,
      "levels": 6.0,
      "saturation": 1.35
    },
    "Game Boy": {
      "pixelSize": 8.0,
      "levels": 4.0,
      "colorA": "#c8f08f",
      "saturation": 0.0
    }
  }
};

function create(renderer, scene, camera, params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uRest = uniform(new Vector2(512, 512));
  const uColorA = uniform(new Color(p.colorA));
  const kSize = float(p.pixelSize);
  const kSat = float(p.saturation);
  const kContrast = float(p.contrast);
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneCol = scenePass.getTextureNode('output');
  const texAt = (v) => sceneCol.uv(v);
  const px = floor(screenUV.mul(uRest).div(kSize)).mul(kSize);
  const uvP = clamp(px.add(kSize.mul(0.5)).div(uRest), 0.001, 0.999);
  const base = texAt(uvP);
  const l = mrnLuma(base.rgb);
  const grey = vec3(l, l, l);
  let col = mix(grey, base, kSat);
  col = col.sub(0.5).mul(kContrast).add(0.5);
  if (p.levels > 0) {
    const lv = float(p.levels);
    col = floor(clamp(col, 0.0, 1.0).mul(lv)).div(max(lv.sub(1.0), float(1.0)));
  }
  const tint = mix(vec3(1.0, 1.0, 1.0), uColorA, 0.85);
  post.outputNode = clamp(col, 0.0, 1.0).mul(tint);
  const fx = {
    id: meta.id, meta, post, scenePass,
    uniforms: { time: timeU, resolution: uRest, colorA: uColorA },
    setSize(w, h) { uRest.value.set(w, h); return fx; },
    render(tv) { if (tv !== undefined) timeU.value = tv; return post.renderAsync(); },
    dispose() { if (post.dispose) post.dispose(); },
  };
  mrnBind(fx, meta, p, fx.uniforms);
  return fx;
}

return { meta, create };
})();

// ---------- 23 · Chromatic Lens & Vignette (post) ----------
const __m23 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 23 · Chromatic Lens & Vignette · Post-processing (NodePass)
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "chromatic-vignette",
  "num": 23,
  "name": "Chromatic Lens & Vignette",
  "category": "post",
  "kind": "post",
  "tags": [
    "chromatic-aberration",
    "vignette",
    "lens",
    "zoom-blur",
    "post-processing",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Cinematic lens pass: radial chromatic aberration that grows toward the frame edge, soft zoom-blur falloff and a coloured vignette. TSL version: NodePass post-processing — three offset texture taps for lens aberration plus power-falloff vignette.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#000000",
      "label": "Vignette tint"
    },
    "strength": {
      "type": "float",
      "default": 0.012,
      "label": "Aberration",
      "min": 0.0,
      "max": 0.05,
      "step": 0.0005
    },
    "vignette": {
      "type": "float",
      "default": 0.65,
      "label": "Vignette",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "falloff": {
      "type": "float",
      "default": 1.8,
      "label": "Vignette falloff",
      "min": 0.5,
      "max": 3.0,
      "step": 0.05
    },
    "radial": {
      "type": "float",
      "default": 0.25,
      "label": "Edge zoom blur",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    }
  },
  "presets": {
    "Cinema": {},
    "Subtle Lens": {
      "strength": 0.005,
      "vignette": 0.35,
      "radial": 0.1
    },
    "Sci-Fi Edge": {
      "strength": 0.03,
      "vignette": 0.8,
      "colorA": "#1e1b4b"
    }
  }
};

function create(renderer, scene, camera, params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uRest = uniform(new Vector2(512, 512));
  const uColorA = uniform(new Color(p.colorA));
  const kStrength = float(p.strength);
  const kVig = float(p.vignette);
  const kFalloff = float(p.falloff);
  const kRadial = float(p.radial);
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneCol = scenePass.getTextureNode('output');
  const texAt = (v) => sceneCol.uv(v);
  const cc = screenUV.sub(0.5);
  const d = length(cc);
  const off = cc.mul(kStrength).mul(float(1.0).add(d.mul(kRadial)));
  const cr = texAt(clamp(screenUV.add(off), 0.001, 0.999)).r;
  const cg = texAt(screenUV).g;
  const cb = texAt(clamp(screenUV.sub(off), 0.001, 0.999)).b;
  const col = vec3(cr, cg, cb);
  const dn = clamp(d.mul(1.4142), 0.0, 1.0);
  const vig = float(1.0).sub(pow(dn, kFalloff).mul(kVig));
  const l = mrnLuma(col);
  const edgeTint = uColorA.mul(l.mul(1.2).add(0.02));
  post.outputNode = clamp(mix(edgeTint, col, vig), 0.0, 1.0);
  const fx = {
    id: meta.id, meta, post, scenePass,
    uniforms: { time: timeU, resolution: uRest, colorA: uColorA },
    setSize(w, h) { uRest.value.set(w, h); return fx; },
    render(tv) { if (tv !== undefined) timeU.value = tv; return post.renderAsync(); },
    dispose() { if (post.dispose) post.dispose(); },
  };
  mrnBind(fx, meta, p, fx.uniforms);
  return fx;
}

return { meta, create };
})();

// ---------- 24 · Film Grain & Split Tone (post) ----------
const __m24 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 24 · Film Grain & Split Tone · Post-processing (NodePass)
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "film-grain",
  "num": 24,
  "name": "Film Grain & Split Tone",
  "category": "post",
  "kind": "post",
  "tags": [
    "film-grain",
    "color-grade",
    "split-tone",
    "analog",
    "post-processing",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Analogue film finishing pass: animated two-scale grain, contrast and saturation grade, teal/orange split toning and soft vignette. TSL version: NodePass post-processing — cell-noise grain, split-tone duotone mapping, contrast/saturation and vignette nodes.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#38bdf8",
      "label": "Shadow tint"
    },
    "colorB": {
      "type": "color",
      "default": "#fb923c",
      "label": "Highlight tint"
    },
    "grain": {
      "type": "float",
      "default": 0.09,
      "label": "Grain",
      "min": 0.0,
      "max": 0.3,
      "step": 0.005
    },
    "contrast": {
      "type": "float",
      "default": 1.1,
      "label": "Contrast",
      "min": 0.6,
      "max": 1.8,
      "step": 0.01
    },
    "saturation": {
      "type": "float",
      "default": 1.08,
      "label": "Saturation",
      "min": 0.0,
      "max": 1.8,
      "step": 0.01
    },
    "split": {
      "type": "float",
      "default": 0.22,
      "label": "Split tone",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "vignette": {
      "type": "float",
      "default": 0.25,
      "label": "Vignette",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    }
  },
  "presets": {
    "Teal & Orange": {},
    "Vintage Sepia": {
      "colorA": "#a16207",
      "colorB": "#fde68a",
      "saturation": 0.8,
      "grain": 0.14
    },
    "Mono Noir": {
      "colorA": "#e2e8f0",
      "colorB": "#f8fafc",
      "saturation": 0.0,
      "contrast": 1.3,
      "split": 0.1
    }
  }
};

function create(renderer, scene, camera, params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uRest = uniform(new Vector2(512, 512));
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const kGrain = float(p.grain);
  const kContrast = float(p.contrast);
  const kSat = float(p.saturation);
  const kSplit = float(p.split);
  const kVig = float(p.vignette);
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneCol = scenePass.getTextureNode('output');
  const texAt = (v) => sceneCol.uv(v);
  const col = texAt(screenUV);
  const l0 = mrnLuma(col.rgb);
  const tint = mix(uColorA, uColorB, smoothstep(0.2, 0.8, l0));
  const toned = col.mul(tint.mul(1.55).add(0.2));
  let outC = mix(col, toned, kSplit.mul(0.65));
  const l1 = mrnLuma(outC.rgb);
  outC = mix(vec3(l1, l1, l1), outC, kSat);
  outC = outC.sub(0.5).mul(kContrast).add(0.5);
  const pxf = floor(screenUV.mul(uRest));
  const tf = floor(timeU.mul(24.0));
  const g1 = mrnRand(pxf.add(vec2(tf.mul(17.3), float(3.1))));
  const g2 = mrnRand(pxf.mul(0.5).add(vec2(tf.mul(9.7), float(11.3))));
  const grainN = g1.mul(0.65).add(g2.mul(0.35)).sub(0.5).mul(kGrain).mul(2.2);
  const d = length(screenUV.sub(0.5));
  const vig = float(1.0).sub(pow(clamp(d.mul(1.4142), 0.0, 1.0), 2.0).mul(kVig));
  post.outputNode = clamp(outC.add(grainN).mul(vig), 0.0, 1.0);
  const fx = {
    id: meta.id, meta, post, scenePass,
    uniforms: { time: timeU, resolution: uRest, colorA: uColorA, colorB: uColorB },
    setSize(w, h) { uRest.value.set(w, h); return fx; },
    render(tv) { if (tv !== undefined) timeU.value = tv; return post.renderAsync(); },
    dispose() { if (post.dispose) post.dispose(); },
  };
  mrnBind(fx, meta, p, fx.uniforms);
  return fx;
}

return { meta, create };
})();

// ---------- 25 · Glitch Slice RGB Shift (post) ----------
const __m25 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 25 · Glitch Slice RGB Shift · Post-processing (NodePass)
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "glitch-slice",
  "num": 25,
  "name": "Glitch Slice RGB Shift",
  "category": "post",
  "kind": "post",
  "tags": [
    "glitch",
    "rgb-shift",
    "digital",
    "transition",
    "post-processing",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Datamosh style glitch: randomised horizontal slice displacement, per-slice chromatic split, block tears and accent colour bars. Drive uIntensity to 0→1 for a glitch transition. TSL version: NodePass post-processing — random slice offsets and RGB split from time-stepped cell-noise nodes.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Bar accent A"
    },
    "colorB": {
      "type": "color",
      "default": "#f472b6",
      "label": "Bar accent B"
    },
    "intensity": {
      "type": "float",
      "default": 0.55,
      "label": "Glitch amount",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    },
    "speed": {
      "type": "float",
      "default": 8.0,
      "label": "Glitch rate",
      "min": 1.0,
      "max": 24.0,
      "step": 0.5
    },
    "slices": {
      "type": "float",
      "default": 18.0,
      "label": "Slice count",
      "min": 4.0,
      "max": 60.0,
      "step": 1.0
    },
    "shift": {
      "type": "float",
      "default": 0.12,
      "label": "Slice shift",
      "min": 0.0,
      "max": 0.4,
      "step": 0.005
    },
    "rgb": {
      "type": "float",
      "default": 1.4,
      "label": "RGB split",
      "min": 0.0,
      "max": 4.0,
      "step": 0.05
    }
  },
  "presets": {
    "Datamosh": {},
    "VHS Tear": {
      "slices": 30.0,
      "shift": 0.06,
      "speed": 12.0,
      "colorA": "#facc15",
      "colorB": "#38bdf8"
    },
    "Cyber Burst": {
      "intensity": 0.9,
      "shift": 0.22,
      "rgb": 2.4
    }
  }
};

function create(renderer, scene, camera, params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uRest = uniform(new Vector2(512, 512));
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const kInt = float(p.intensity);
  const kSlices = float(p.slices);
  const kShift = float(p.shift);
  const kRGB = float(p.rgb);
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneCol = scenePass.getTextureNode('output');
  const texAt = (v) => sceneCol.uv(v);
  const t = timeU.mul(p.speed);
  const tStep = floor(t);
  const row = floor(screenUV.y.mul(kSlices));
  const rnd = mrnRand(vec2(row, tStep));
  const rnd2 = mrnRand(vec2(row.add(31.7), tStep.add(5.3)));
  const gate = step(float(1.0).sub(kInt), rnd);
  const shiftX = rnd2.sub(0.5).mul(kShift).mul(gate);
  const uvG = vec2(clamp(screenUV.x.add(shiftX), 0.001, 0.999), screenUV.y);
  const base = texAt(uvG);
  const ab = float(0.004).mul(kRGB).mul(gate.add(0.35));
  const cr = texAt(clamp(uvG.add(vec2(ab, 0.0)), 0.001, 0.999)).r;
  const cb = texAt(clamp(uvG.sub(vec2(ab, 0.0)), 0.001, 0.999)).b;
  let col = vec3(cr, base.g, cb);
  const barRow = floor(screenUV.y.mul(kSlices.mul(2.7)));
  const bar = step(0.9, mrnRand(vec2(barRow, tStep.add(11.0)))).mul(gate);
  const accent = mix(uColorA, uColorB, mrnRand(vec2(barRow, tStep.add(2.0))));
  col = mix(col, col.mul(0.4).add(accent.mul(0.55)), bar.mul(0.55));
  col = col.mul(float(0.94).add(sin(screenUV.y.mul(600.0).add(t.mul(20.0))).mul(0.03)));
  post.outputNode = clamp(col, 0.0, 1.0);
  const fx = {
    id: meta.id, meta, post, scenePass,
    uniforms: { time: timeU, resolution: uRest, colorA: uColorA, colorB: uColorB },
    setSize(w, h) { uRest.value.set(w, h); return fx; },
    render(tv) { if (tv !== undefined) timeU.value = tv; return post.renderAsync(); },
    dispose() { if (post.dispose) post.dispose(); },
  };
  mrnBind(fx, meta, p, fx.uniforms);
  return fx;
}

return { meta, create };
})();

// ---------- 26 · Retro Dither Duotone (post) ----------
const __m26 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 26 · Retro Dither Duotone · Post-processing (NodePass)
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "dither-retro",
  "num": 26,
  "name": "Retro Dither Duotone",
  "category": "post",
  "kind": "post",
  "tags": [
    "dither",
    "bayer",
    "duotone",
    "retro",
    "1-bit",
    "post-processing",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Ordered 4×4 Bayer dithering into a two-colour duotone palette with pixel blocking — Game Boy, 1-bit and risograph print looks from any render. TSL version: NodePass post-processing — ordered 4×4 Bayer dither (recursive 2×2 arithmetic) into a duotone palette.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#f8fafc",
      "label": "Light colour"
    },
    "colorB": {
      "type": "color",
      "default": "#0f172a",
      "label": "Dark colour"
    },
    "pixelSize": {
      "type": "float",
      "default": 4.0,
      "label": "Pixel size",
      "min": 1.0,
      "max": 16.0,
      "step": 1.0
    },
    "levels": {
      "type": "float",
      "default": 4.0,
      "label": "Tone levels",
      "min": 2.0,
      "max": 8.0,
      "step": 1.0
    },
    "dither": {
      "type": "float",
      "default": 1.0,
      "label": "Dither strength",
      "min": 0.0,
      "max": 2.0,
      "step": 0.05
    }
  },
  "presets": {
    "Slate Mono": {},
    "Game Boy": {
      "colorA": "#9bbc0f",
      "colorB": "#0f380f",
      "levels": 4.0
    },
    "Amber Hack": {
      "colorA": "#ffb000",
      "colorB": "#1a0f00",
      "pixelSize": 3.0
    },
    "Blueprint": {
      "colorA": "#e0f2fe",
      "colorB": "#0c4a6e"
    }
  }
};

function create(renderer, scene, camera, params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uRest = uniform(new Vector2(512, 512));
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const kSize = float(p.pixelSize);
  const kDither = float(p.dither);
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneCol = scenePass.getTextureNode('output');
  const texAt = (v) => sceneCol.uv(v);
  const px = floor(screenUV.mul(uRest).div(kSize));
  const uvP = clamp(px.mul(kSize).add(kSize.mul(0.5)).div(uRest), 0.001, 0.999);
  const col = texAt(uvP);
  const l = clamp(mrnLuma(col.rgb), 0.0, 1.0);
  const x0 = mod(px.x, 2.0);
  const y0 = mod(px.y, 2.0);
  const m2a = x0.mul(3.0).add(y0.mul(2.0)).sub(x0.mul(y0).mul(4.0));
  const x1 = floor(mod(px.x, 4.0).div(2.0));
  const y1 = floor(mod(px.y, 4.0).div(2.0));
  const m2b = x1.mul(3.0).add(y1.mul(2.0)).sub(x1.mul(y1).mul(4.0));
  const bayer = m2b.mul(4.0).add(m2a).div(16.0);
  const thr = bayer.sub(0.5).mul(kDither);
  const lv = max(float(p.levels).sub(1.0), float(1.0));
  const q = clamp(floor(l.mul(lv).add(0.5).add(thr)).div(lv), 0.0, 1.0);
  post.outputNode = mix(uColorB, uColorA, q);
  const fx = {
    id: meta.id, meta, post, scenePass,
    uniforms: { time: timeU, resolution: uRest, colorA: uColorA, colorB: uColorB },
    setSize(w, h) { uRest.value.set(w, h); return fx; },
    render(tv) { if (tv !== undefined) timeU.value = tv; return post.renderAsync(); },
    dispose() { if (post.dispose) post.dispose(); },
  };
  mrnBind(fx, meta, p, fx.uniforms);
  return fx;
}

return { meta, create };
})();

// ---------- 27 · Ocean Water Waves (vertex) ----------
const __m27 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 27 · Ocean Water Waves · Vertex Displacement
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "water-waves",
  "num": 27,
  "name": "Ocean Water Waves",
  "category": "vertex",
  "kind": "vertex",
  "tags": [
    "water",
    "ocean",
    "waves",
    "vertex-displacement",
    "caustics",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Animated ocean surface: analytic multi-wave vertex displacement with recomputed normals, depth colour ramp, caustic shimmer, Fresnel and sharp sun glints. Needs a subdivided plane (128×128). TSL version: vertex-stage positionNode sums four wave octaves; height drives colour, foam crest and glint in the fragment nodes.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#67e8f9",
      "label": "Shallow water"
    },
    "colorB": {
      "type": "color",
      "default": "#0b2a6f",
      "label": "Deep water"
    },
    "colorC": {
      "type": "color",
      "default": "#e0f2fe",
      "label": "Foam / specular"
    },
    "amplitude": {
      "type": "float",
      "default": 0.2,
      "label": "Wave amplitude",
      "min": 0.0,
      "max": 0.6,
      "step": 0.005
    },
    "frequency": {
      "type": "float",
      "default": 2.4,
      "label": "Wave frequency",
      "min": 0.5,
      "max": 6.0,
      "step": 0.05
    },
    "speed": {
      "type": "float",
      "default": 1.2,
      "label": "Wave speed",
      "min": 0.0,
      "max": 3.0,
      "step": 0.01
    },
    "gloss": {
      "type": "float",
      "default": 1.0,
      "label": "Glint strength",
      "min": 0.0,
      "max": 3.0,
      "step": 0.05
    }
  },
  "presets": {
    "Pacific": {},
    "Tropical Lagoon": {
      "colorA": "#5eead4",
      "colorB": "#0e7490",
      "colorC": "#f0fdfa"
    },
    "Sunset Sea": {
      "colorA": "#fb923c",
      "colorB": "#1e1b4b",
      "colorC": "#fde68a"
    }
  },
  "demo": {
    "geo": "plane",
    "camera": [
      0.0,
      1.5,
      2.8
    ],
    "fov": 50,
    "bg": "#061226",
    "size": [
      5.0,
      5.0
    ],
    "seg": [
      140,
      140
    ],
    "rotateX": -1.5707963,
    "lookAt": [
      0.0,
      -0.15,
      0.0
    ]
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kAmp = float(p.amplitude);
  const kFreq = float(p.frequency);
  const kGloss = float(p.gloss);
  const t = timeU.mul(p.speed);
  const px = positionLocal.x;
  const py = positionLocal.y;
  const h = sin(px.mul(kFreq).add(t.mul(1.4))).mul(kAmp.mul(0.5))
    .add(sin(px.mul(kFreq.mul(1.7)).add(py.mul(kFreq.mul(0.8))).sub(t.mul(1.8))).mul(kAmp.mul(0.3)))
    .add(sin(py.mul(kFreq.mul(2.1)).add(t.mul(1.1))).mul(kAmp.mul(0.25)))
    .add(mrnNoise(vec3(px.mul(1.8), py.mul(1.8), t.mul(0.6))).mul(kAmp.mul(0.18)));
  const mat = new MeshStandardNodeMaterial();
  mat.positionNode = vec3(positionLocal.x, positionLocal.y, h);
  const hn = clamp(h.div(kAmp.mul(1.15)).mul(0.5).add(0.5), 0.0, 1.0);
  const fres = mrnFresnel(2.0);
  const crest = smoothstep(0.62, 0.95, hn);
  const glint = pow(mrnNoise(vec3(px.mul(9.0), py.mul(9.0), t.mul(2.0))).mul(0.5).add(0.5), 6.0).mul(kGloss);
  mat.colorNode = mix(uColorB, uColorA, hn);
  mat.emissiveNode = uColorA.mul(fres.mul(0.35)).add(uColorC.mul(crest.mul(0.6).add(glint.mul(0.8))));
  mat.roughnessNode = clamp(float(0.18).add(crest.mul(0.35)), 0.04, 1.0);
  mat.metalnessNode = float(0.35);
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 28 · Cloth Flag Wave (vertex) ----------
const __m28 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 28 · Cloth Flag Wave · Vertex Displacement
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "flag-wave",
  "num": 28,
  "name": "Cloth Flag Wave",
  "category": "vertex",
  "kind": "vertex",
  "tags": [
    "flag",
    "cloth",
    "wave",
    "fabric",
    "vertex-displacement",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Wind-blown cloth flag: pinned hoist edge, travelling folds with analytic normals, tri-band fabric colours and a subtle woven micro-texture. Use with a subdivided plane (96×48). TSL version: vertex positionNode waves pinned at the left edge (u^0.85), with three-stripe node colouring and fold shading.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#dc2626",
      "label": "Stripe 1"
    },
    "colorB": {
      "type": "color",
      "default": "#f8fafc",
      "label": "Stripe 2"
    },
    "colorC": {
      "type": "color",
      "default": "#1e3a8a",
      "label": "Stripe 3"
    },
    "amplitude": {
      "type": "float",
      "default": 0.16,
      "label": "Wave amplitude",
      "min": 0.0,
      "max": 0.5,
      "step": 0.005
    },
    "speed": {
      "type": "float",
      "default": 1.6,
      "label": "Wind speed",
      "min": 0.0,
      "max": 4.0,
      "step": 0.05
    },
    "waves": {
      "type": "float",
      "default": 2.2,
      "label": "Wave count",
      "min": 0.5,
      "max": 6.0,
      "step": 0.05
    }
  },
  "presets": {
    "Tricolor": {},
    "Emerald Banner": {
      "colorA": "#059669",
      "colorB": "#ecfdf5",
      "colorC": "#065f46"
    },
    "Solar Banner": {
      "colorA": "#f97316",
      "colorB": "#fef3c7",
      "colorC": "#7c2d12"
    }
  },
  "demo": {
    "geo": "plane",
    "camera": [
      0.0,
      0.0,
      3.1
    ],
    "fov": 42,
    "bg": "#0b1224",
    "size": [
      2.4,
      1.5
    ],
    "seg": [
      96,
      48
    ]
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kAmp = float(p.amplitude);
  const kWaves = float(p.waves);
  const t = timeU.mul(p.speed);
  const x = positionLocal.x;
  const y = positionLocal.y;
  const u = x.add(1.2).div(2.4);
  const phase = x.mul(kWaves).sub(t.mul(2.4));
  const z = sin(phase).mul(kAmp).add(sin(x.mul(kWaves.mul(0.6)).add(y.mul(1.2)).sub(t.mul(1.4))).mul(kAmp.mul(0.45))).mul(u.pow(0.85));
  const mat = new MeshStandardNodeMaterial();
  mat.positionNode = vec3(positionLocal.x, positionLocal.y.sub(z.mul(0.12)), z);
  const s = u.mul(3.0);
  const c1 = mix(uColorA, uColorB, step(1.0, s));
  const c2 = mix(c1, uColorC, step(2.0, s));
  const shade = sin(phase.add(1.35)).mul(0.22).add(0.86);
  mat.colorNode = c2.mul(shade);
  mat.emissiveNode = c2.mul(0.06).mul(shade);
  mat.roughnessNode = float(0.8);
  mat.metalnessNode = float(0.05);
  mat.side = DoubleSide;
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 29 · FBM Noise Terrain (vertex) ----------
const __m29 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 29 · FBM Noise Terrain · Vertex Displacement
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "noise-terrain",
  "num": 29,
  "name": "FBM Noise Terrain",
  "category": "vertex",
  "kind": "vertex",
  "tags": [
    "terrain",
    "fbm",
    "landscape",
    "contour",
    "vertex-displacement",
    "tsl",
    "three.js",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Procedural FBM terrain displaced in the vertex shader with analytic normals, elevation colour ramp and topographic contour lines. Slowly morphs over time with uSpeed. TSL version: 5-octave fractal-noise positionNode with a ridged boost; displaced height drives elevation colour and contour lines.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#f8fafc",
      "label": "Peaks"
    },
    "colorB": {
      "type": "color",
      "default": "#38bdf8",
      "label": "Mid elevation"
    },
    "colorC": {
      "type": "color",
      "default": "#0f172a",
      "label": "Valleys"
    },
    "amplitude": {
      "type": "float",
      "default": 0.5,
      "label": "Terrain height",
      "min": 0.05,
      "max": 1.2,
      "step": 0.01
    },
    "scale": {
      "type": "float",
      "default": 1.1,
      "label": "Noise scale",
      "min": 0.3,
      "max": 3.0,
      "step": 0.05
    },
    "contour": {
      "type": "float",
      "default": 2.6,
      "label": "Contour density",
      "min": 0.5,
      "max": 8.0,
      "step": 0.1
    },
    "speed": {
      "type": "float",
      "default": 0.15,
      "label": "Morph speed",
      "min": 0.0,
      "max": 1.0,
      "step": 0.01
    }
  },
  "presets": {
    "Alpine Ice": {},
    "Volcanic": {
      "colorA": "#fca5a5",
      "colorB": "#f97316",
      "colorC": "#1c0a0a"
    },
    "Verdant": {
      "colorA": "#fefce8",
      "colorB": "#4ade80",
      "colorC": "#052e16"
    }
  },
  "demo": {
    "geo": "plane",
    "camera": [
      0.0,
      1.3,
      2.7
    ],
    "fov": 50,
    "bg": "#081120",
    "size": [
      3.8,
      2.5
    ],
    "seg": [
      150,
      100
    ],
    "rotateX": -1.5707963,
    "lookAt": [
      0.0,
      0.0,
      0.0
    ]
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kAmp = float(p.amplitude);
  const kScale = float(p.scale);
  const kContour = float(p.contour);
  const kPulse = float(p.speed);
  const t = timeU.mul(kPulse);
  const x = positionLocal.x;
  const y = positionLocal.y;
  const n = mrnFbm(vec3(x.mul(kScale).add(3.7), y.mul(kScale).add(1.3), t), 5).mul(0.5).add(0.5);
  const ridge = pow(float(1.0).sub(abs(n.mul(2.0).sub(1.0))), 2.0).mul(0.35);
  const h = n.mul(0.75).add(ridge).mul(kAmp).mul(1.6);
  const mat = new MeshStandardNodeMaterial();
  mat.positionNode = vec3(positionLocal.x, positionLocal.y, h);
  const H = positionLocal.z;
  const hn = clamp(H.div(kAmp.mul(1.6)), 0.0, 1.0);
  const low = mix(uColorC, uColorB, smoothstep(0.18, 0.55, hn));
  const high = mix(low, uColorA, smoothstep(0.58, 0.92, hn));
  const contourLine = float(1.0).sub(smoothstep(0.0, 0.07, abs(fract(H.mul(kContour)).sub(0.5))));
  const fres = mrnFresnel(2.6);
  mat.colorNode = mix(high, uColorA, smoothstep(0.75, 0.95, hn).mul(0.55));
  mat.emissiveNode = uColorB.mul(contourLine.mul(0.35)).add(uColorB.mul(fres.mul(0.15)));
  mat.roughnessNode = clamp(float(0.88).sub(hn.mul(0.55)), 0.25, 1.0);
  mat.metalnessNode = float(0.05);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------- 30 · Wobble Pulse Sphere (vertex) ----------
const __m30 = (() => {
// Miren Three.js TSL (WebGPU) Shader Pack — 30 · Wobble Pulse Sphere · Vertex Displacement
// TSL node graph for three/webgpu (r170+). Rendering falls back to WebGL2 automatically.

const meta = {
  "id": "wobble-sphere",
  "num": 30,
  "name": "Wobble Pulse Sphere",
  "category": "vertex",
  "kind": "material",
  "tags": [
    "vertex displacement",
    "sphere",
    "jelly",
    "pulse",
    "noise",
    "tsl",
    "webgpu",
    "node-material"
  ],
  "description": "Organic breathing sphere: vertex-stage positionNode displaces along the normal with a sine pulse plus 3D noise, shaded by banded iridescent metal.",
  "params": {
    "colorA": {
      "type": "color",
      "default": "#22d3ee",
      "label": "Band A"
    },
    "colorB": {
      "type": "color",
      "default": "#a855f7",
      "label": "Band B"
    },
    "colorC": {
      "type": "color",
      "default": "#fde047",
      "label": "Rim glow"
    },
    "amplitude": {
      "type": "float",
      "default": 0.16,
      "min": 0.0,
      "max": 0.5,
      "step": 0.005,
      "label": "Displacement"
    },
    "frequency": {
      "type": "float",
      "default": 4.0,
      "min": 1.0,
      "max": 10.0,
      "step": 0.05,
      "label": "Frequency"
    },
    "speed": {
      "type": "float",
      "default": 1.2,
      "min": 0.0,
      "max": 4.0,
      "step": 0.01,
      "label": "Pulse speed"
    },
    "glow": {
      "type": "float",
      "default": 1.0,
      "min": 0.0,
      "max": 3.0,
      "step": 0.05,
      "label": "Rim glow strength"
    }
  },
  "presets": {
    "Plasma Jelly": {},
    "Acid Blob": {
      "colorA": "#a3e635",
      "colorB": "#16a34a",
      "colorC": "#fef08a"
    },
    "Ice Orb": {
      "colorA": "#7dd3fc",
      "colorB": "#6366f1",
      "colorC": "#ffffff"
    },
    "Magma Pulse": {
      "colorA": "#fb923c",
      "colorB": "#b91c1c",
      "colorC": "#fde68a"
    }
  },
  "demo": {
    "geo": "sphere",
    "camera": [
      0.0,
      0.0,
      2.9
    ],
    "fov": 42,
    "bg": "#060a18"
  }
};

function create(params = {}) {
  const p = params;
  const timeU = uniform(0.0);
  const uColorA = uniform(new Color(p.colorA));
  const uColorB = uniform(new Color(p.colorB));
  const uColorC = uniform(new Color(p.colorC));
  const kAmp = float(p.amplitude);
  const kFreq = float(p.frequency);
  const kGlow = float(p.glow);
  const t = timeU.mul(p.speed);
  const q = positionLocal.mul(kFreq);
  const wave = sin(positionLocal.y.mul(kFreq.mul(2.2)).add(t.mul(2.0))).mul(0.45);
  const wob = mrnNoise(vec3(q.x, q.y.add(t.mul(1.2)), q.z)).mul(0.55);
  const disp = wave.add(wob).mul(kAmp);
  const mat = new MeshStandardNodeMaterial();
  mat.positionNode = positionLocal.add(normalLocal.mul(disp));
  const d01 = clamp(disp.div(kAmp.mul(1.15)).mul(0.5).add(0.5), 0.0, 1.0);
  const bands = sin(d01.mul(kFreq.mul(3.0)).add(t.mul(1.5))).mul(0.5).add(0.5);
  const fres = mrnFresnel(2.0);
  mat.colorNode = mix(mix(uColorA, uColorB, d01), uColorC, bands.mul(0.35));
  mat.emissiveNode = mix(uColorA, uColorC, bands).mul(fres.mul(1.4).add(bands.mul(0.22))).mul(kGlow);
  mat.roughnessNode = clamp(float(0.22).add(bands.mul(0.25)), 0.04, 1.0);
  mat.metalnessNode = float(0.55);
  mrnBind(mat, meta, p, { time: timeU, colorA: uColorA, colorB: uColorB, colorC: uColorC });
  return mat;
}

return { meta, create };
})();

// ---------------------------------------------------------------------------------------------
// Registry & public API
// ---------------------------------------------------------------------------------------------
const __MODULES = [__m01, __m02, __m03, __m04, __m05, __m06, __m07, __m08, __m09, __m10, __m11, __m12, __m13, __m14, __m15, __m16, __m17, __m18, __m19, __m20, __m21, __m22, __m23, __m24, __m25, __m26, __m27, __m28, __m29, __m30];

const SHADERS = __MODULES.map((m) => ({ ...m.meta })).sort((a, b) => a.num - b.num);
const __BY_ID = {};
for (const m of __MODULES) __BY_ID[m.meta.id] = m;

function getMeta(id) {
  return __BY_ID[id] ? __BY_ID[id].meta : null;
}

function resolveParams(meta, params) {
  const out = {};
  const specs = meta.params || {};
  for (const k of Object.keys(specs)) out[k] = specs[k].default;
  let over = params || {};
  if (typeof params === 'string') {
    over = (meta.presets && meta.presets[params]) || {};
  } else if (params && params.preset && meta.presets && meta.presets[params.preset]) {
    over = { ...meta.presets[params.preset], ...params };
  }
  return { ...out, ...over };
}

/** Create a TSL node material for a shader id. params may be an object, a preset name, or { preset: 'Name', ... } */
function createMaterial(id, params = {}) {
  const mod = __BY_ID[id];
  if (!mod) throw new Error('[Miren TSL] Unknown shader id "' + id + '". Available: ' + Object.keys(__BY_ID).join(', '));
  if (mod.meta.kind === 'post') throw new Error('[Miren TSL] "' + id + '" is a post-processing effect — use createPostEffect(renderer, scene, camera, id, params).');
  return mod.create(resolveParams(mod.meta, params));
}

/** Create a NodePass post-processing effect (returns { post, scenePass, uniforms, render(t), setSize(w,h), dispose(), miren }). */
function createPostEffect(renderer, scene, camera, id, params = {}) {
  const mod = __BY_ID[id];
  if (!mod || mod.meta.kind !== 'post') throw new Error('[Miren TSL] Unknown post effect id "' + id + '".');
  const fx = mod.create(renderer, scene, camera, resolveParams(mod.meta, params));
  return fx;
}

/** Update the animation time uniform of a material or post effect. */
function setTime(target, t) {
  const st = mrnState(target);
  if (st) st.setTime(t);
  return target;
}

/** Set one uniform by its param key (color hex string, float, vec2 array...). */
function setUniform(target, key, value) {
  const st = mrnState(target);
  if (st) st.set(key, value);
  return target;
}

/** Apply a named preset to a material or post effect. */
function applyPreset(target, name) {
  const st = mrnState(target);
  if (st) st.preset(name);
  return target;
}

function stateOf(target) {
  return mrnState(target);
}

export {
  SHADERS,
  createMaterial,
  createPostEffect,
  setTime,
  setUniform,
  applyPreset,
  stateOf,
  getMeta,
  MIREN_PACK_VERSION,
};
