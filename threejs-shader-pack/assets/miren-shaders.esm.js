/**
 * Miren Three.js & R3F Production Shaders Pack — v1.0.0
 * 24 production GLSL shaders + vanilla Three.js factories + post-processing pipeline
 * Author: Miren Studio (Dogyun Kim) · License: MIT (commercial use allowed, see LICENSE.txt)
 * Peer dependency: three >= 0.150 (tested with r170)
 *
 * Usage:
 *   import * as THREE from 'three';
 *   import { createShaderMaterial, ShaderPostFX } from 'miren-threejs-shaders';
 *
 *   const mat = createShaderMaterial('hologram', { preset: 'Cyan Violet' });
 *   const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat);
 *   // each frame: mat.uniforms.uTime.value = clock.elapsedTime;
 */
import * as THREE from 'three';

const PACK_DATA = [
 {
  "id": "hologram",
  "num": 1,
  "name": "Hologram Scanline",
  "category": "Materials & Surface",
  "tags": [
   "hologram",
   "scanline",
   "fresnel",
   "sci-fi",
   "projection",
   "glsl",
   "three.js"
  ],
  "description": "Sci-fi hologram projection: Fresnel rim glow, animated scanlines, a travelling light sweep and subtle flicker. Transparent material — drop it on any mesh to turn it into a hologram.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uScanline, uRimPower, uFlicker, uSweep, uSpeed;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float ndv = clamp(dot(N, V), 0.0, 1.0);\n  float fresnel = pow(1.0 - ndv, uRimPower);\n  float y = vWorldPos.y;\n  float t = uTime * uSpeed;\n  float scan = 0.5 + 0.5 * sin(y * uScanline - t * 5.0);\n  float lines = smoothstep(0.55, 0.95, scan);\n  float sweepPos = fract(y * 0.35 - t * 0.22);\n  float sweep = smoothstep(0.09, 0.0, abs(sweepPos - 0.5));\n  float flick = 1.0 - uFlicker * 0.65 * step(0.88, hash21(vec2(floor(t * 20.0), 7.13)));\n  vec3 col = mix(uColorC, uColorA, 0.32 + 0.62 * fresnel) + uColorB * fresnel * 1.1;\n  col += uColorA * lines * 0.55 + uColorA * fresnel * 1.1;\n  col += uColorB * sweep * uSweep * 1.6;\n  float alpha = clamp(0.22 + fresnel * 1.7 + lines * 0.32 + sweep * uSweep * 0.8, 0.0, 1.0) * flick;\n  gl_FragColor = vec4(col, alpha);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#22d3ee",
    "label": "Primary glow"
   },
   "uColorB": {
    "type": "color",
    "value": "#a855f7",
    "label": "Rim accent"
   },
   "uColorC": {
    "type": "color",
    "value": "#050816",
    "label": "Base body"
   },
   "uScanline": {
    "type": "float",
    "value": 140.0,
    "min": 20.0,
    "max": 400.0,
    "step": 1.0,
    "label": "Scanline density"
   },
   "uRimPower": {
    "type": "float",
    "value": 2.2,
    "min": 0.5,
    "max": 6.0,
    "step": 0.05,
    "label": "Fresnel power"
   },
   "uFlicker": {
    "type": "float",
    "value": 0.35,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Flicker amount"
   },
   "uSweep": {
    "type": "float",
    "value": 0.55,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Sweep intensity"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 3.0,
    "step": 0.01,
    "label": "Animation speed"
   }
  },
  "defaults": {
   "uColorA": "#22d3ee",
   "uColorB": "#a855f7",
   "uColorC": "#050816",
   "uScanline": 140.0,
   "uRimPower": 2.2,
   "uFlicker": 0.35,
   "uSweep": 0.55,
   "uSpeed": 1.0
  },
  "presets": {
   "Cyan Violet": {},
   "Matrix Green": {
    "uColorA": "#4ade80",
    "uColorB": "#22c55e",
    "uColorC": "#02140a"
   },
   "Amber Terminal": {
    "uColorA": "#fbbf24",
    "uColorB": "#f97316",
    "uColorC": "#1a0e02"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "transparent": true,
   "bg": "#060a18"
  }
 },
 {
  "id": "liquid-chrome",
  "num": 2,
  "name": "Liquid Chrome",
  "category": "Materials & Surface",
  "tags": [
   "chrome",
   "metal",
   "liquid",
   "iridescent",
   "reflect",
   "glsl",
   "three.js"
  ],
  "description": "Liquid metal / chrome material with procedural environment reflections, rippling normals and two analytic specular lobes. No HDR environment map required.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uWobble, uSpeed, uSpec, uMetal;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float t = uTime * uSpeed;\n  float n1 = noise3(vWorldPos * 2.2 + vec3(0.0, t, 0.0));\n  float n2 = noise3(vWorldPos * 2.2 + vec3(t, 0.0, 3.7));\n  vec3 Np = normalize(N + uWobble * vec3(n1 - 0.5, n2 - 0.5, (n1 + n2) - 1.0));\n  vec3 R = reflect(-V, Np);\n  float y = R.y * 0.5 + 0.5;\n  vec3 env = mix(uColorC, uColorB, smoothstep(0.15, 0.55, y));\n  env = mix(env, uColorA, smoothstep(0.55, 0.92, y));\n  float band = smoothstep(0.025, 0.0, abs(R.y + 0.08));\n  vec3 L1 = normalize(vec3(0.5, 0.9, 0.6));\n  vec3 L2 = normalize(vec3(-0.7, 0.3, 0.5));\n  float s1 = pow(max(dot(R, L1), 0.0), 60.0);\n  float s2 = pow(max(dot(R, L2), 0.0), 24.0) * 0.4;\n  float fres = pow(1.0 - clamp(dot(Np, V), 0.0, 1.0), 3.0);\n  vec3 col = env * uMetal + (s1 + s2) * uSpec * uColorA + band * 0.35 * uColorA + fres * uColorB * 0.5;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#dbeafe",
    "label": "Sky reflection"
   },
   "uColorB": {
    "type": "color",
    "value": "#6366f1",
    "label": "Horizon tint"
   },
   "uColorC": {
    "type": "color",
    "value": "#0f172a",
    "label": "Ground reflection"
   },
   "uWobble": {
    "type": "float",
    "value": 0.1,
    "min": 0.0,
    "max": 0.6,
    "step": 0.005,
    "label": "Liquid ripple"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.6,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Flow speed"
   },
   "uSpec": {
    "type": "float",
    "value": 1.4,
    "min": 0.0,
    "max": 3.0,
    "step": 0.05,
    "label": "Specular strength"
   },
   "uMetal": {
    "type": "float",
    "value": 1.0,
    "min": 0.2,
    "max": 1.6,
    "step": 0.01,
    "label": "Metal brightness"
   }
  },
  "defaults": {
   "uColorA": "#dbeafe",
   "uColorB": "#6366f1",
   "uColorC": "#0f172a",
   "uWobble": 0.1,
   "uSpeed": 0.6,
   "uSpec": 1.4,
   "uMetal": 1.0
  },
  "presets": {
   "Silver Indigo": {},
   "Rose Gold": {
    "uColorA": "#ffe4d6",
    "uColorB": "#fb7185",
    "uColorC": "#3b0d1a"
   },
   "Emerald Alloy": {
    "uColorA": "#d1fae5",
    "uColorB": "#10b981",
    "uColorC": "#052e2b"
   }
  },
  "demo": {
   "geometry": "torusKnot",
   "camera": [
    0.0,
    0.0,
    3.0
   ],
   "fov": 42,
   "bg": "#070b16"
  }
 },
 {
  "id": "energy-shield",
  "num": 3,
  "name": "Fresnel Energy Shield",
  "category": "Procedural & Energy",
  "tags": [
   "shield",
   "hex",
   "fresnel",
   "energy",
   "sci-fi",
   "glsl",
   "three.js"
  ],
  "description": "Hex-tiled force-field shield with Fresnel edge glow, per-cell energy pulses and a travelling impact ring. Transparent additive-friendly material.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uHexScale, uRimPower, uPulse, uSpeed;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nfloat hexDist(vec2 p) { p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x); }\nvec4 hexCoords(vec2 uv) {\n  vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5;\n  vec2 a = mod(uv, r) - h; vec2 b = mod(uv - h, r) - h;\n  vec2 gv = dot(a, a) < dot(b, b) ? a : b;\n  return vec4(gv, uv - gv);\n}\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float ndv = clamp(dot(N, V), 0.0, 1.0);\n  float fresnel = pow(1.0 - ndv, uRimPower);\n  vec2 suv = vec2(atan(N.x, N.z), asin(clamp(N.y, -1.0, 1.0))) * uHexScale;\n  vec4 hc = hexCoords(suv);\n  float hd = hexDist(hc.xy);\n  float edge = smoothstep(0.40, 0.50, hd);\n  float t = uTime * uSpeed;\n  float pulse = 0.5 + 0.5 * sin(t * 3.0 + hash21(hc.zw) * 6.2831);\n  float ring = exp(-pow((fract(t * 0.22) - (1.0 - fresnel)) * 5.0, 2.0));\n  vec3 col = mix(uColorC, uColorA, 0.35 + 0.65 * edge) * (0.6 + 0.4 * fresnel);\n  col += uColorB * edge * pulse * 0.9 * uPulse;\n  col += uColorA * fresnel * 1.3 + uColorB * ring * 0.8;\n  float alpha = clamp(0.25 + fresnel * 1.1 + edge * 0.45 * (0.5 + uPulse * 0.5), 0.0, 1.0);\n  gl_FragColor = vec4(col, alpha);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#38bdf8",
    "label": "Shield glow"
   },
   "uColorB": {
    "type": "color",
    "value": "#8b5cf6",
    "label": "Cell accent"
   },
   "uColorC": {
    "type": "color",
    "value": "#0b1020",
    "label": "Body tint"
   },
   "uHexScale": {
    "type": "float",
    "value": 7.0,
    "min": 2.0,
    "max": 16.0,
    "step": 0.1,
    "label": "Hex tiling"
   },
   "uRimPower": {
    "type": "float",
    "value": 2.0,
    "min": 0.5,
    "max": 6.0,
    "step": 0.05,
    "label": "Fresnel power"
   },
   "uPulse": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Cell pulse"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 3.0,
    "step": 0.01,
    "label": "Animation speed"
   }
  },
  "defaults": {
   "uColorA": "#38bdf8",
   "uColorB": "#8b5cf6",
   "uColorC": "#0b1020",
   "uHexScale": 7.0,
   "uRimPower": 2.0,
   "uPulse": 1.0,
   "uSpeed": 1.0
  },
  "presets": {
   "Cryo Blue": {},
   "Toxic Green": {
    "uColorA": "#4ade80",
    "uColorB": "#a3e635",
    "uColorC": "#04140a"
   },
   "Magma Shield": {
    "uColorA": "#fb923c",
    "uColorB": "#f43f5e",
    "uColorC": "#1a0606"
   }
  },
  "demo": {
   "geometry": "icosahedron",
   "camera": [
    0.0,
    0.0,
    2.9
   ],
   "fov": 42,
   "transparent": true,
   "bg": "#050816"
  }
 },
 {
  "id": "noise-dissolve",
  "num": 4,
  "name": "Noise Dissolve",
  "category": "Procedural & Energy",
  "tags": [
   "dissolve",
   "erosion",
   "noise",
   "burn",
   "transition",
   "glsl",
   "three.js"
  ],
  "description": "FBM noise erosion dissolve with a glowing ember edge and hot core — for spawn/despawn transitions, burn-away reveals and disintegration effects. Animate uProgress from 0 to 1.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uProgress, uNoiseScale, uEdge, uSpeed;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float n = fbm3(vWorldPos * uNoiseScale + vec3(0.0, uTime * uSpeed, 0.0));\n  float th = mix(-0.05, 1.0, uProgress);\n  if (n < th) discard;\n  float d = n - th;\n  float edge = smoothstep(uEdge, 0.0, d);\n  float shade = 0.35 + 0.65 * max(dot(N, normalize(vec3(0.4, 0.7, 0.7))), 0.0);\n  vec3 col = uColorA * shade;\n  col = mix(col, uColorB, edge * 0.9);\n  col += uColorC * smoothstep(uEdge * 0.45, 0.0, d) * 1.5;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#a78bfa",
    "label": "Surface color"
   },
   "uColorB": {
    "type": "color",
    "value": "#f97316",
    "label": "Ember edge"
   },
   "uColorC": {
    "type": "color",
    "value": "#fde68a",
    "label": "Hot core"
   },
   "uProgress": {
    "type": "float",
    "value": 0.38,
    "min": 0.0,
    "max": 1.0,
    "step": 0.005,
    "label": "Dissolve amount"
   },
   "uNoiseScale": {
    "type": "float",
    "value": 2.3,
    "min": 0.4,
    "max": 6.0,
    "step": 0.05,
    "label": "Noise scale"
   },
   "uEdge": {
    "type": "float",
    "value": 0.09,
    "min": 0.01,
    "max": 0.4,
    "step": 0.005,
    "label": "Burn edge width"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.25,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Noise drift"
   }
  },
  "defaults": {
   "uColorA": "#a78bfa",
   "uColorB": "#f97316",
   "uColorC": "#fde68a",
   "uProgress": 0.38,
   "uNoiseScale": 2.3,
   "uEdge": 0.09,
   "uSpeed": 0.25
  },
  "presets": {
   "Violet Ember": {},
   "Ice Dissolve": {
    "uColorA": "#93c5fd",
    "uColorB": "#22d3ee",
    "uColorC": "#f0f9ff"
   },
   "Toxic Burn": {
    "uColorA": "#65a30d",
    "uColorB": "#a3e635",
    "uColorC": "#fef08a"
   }
  },
  "demo": {
   "geometry": "torusKnot",
   "camera": [
    0.0,
    0.0,
    3.0
   ],
   "fov": 42,
   "side": "double",
   "bg": "#0b0716"
  }
 },
 {
  "id": "toon-cel",
  "num": 5,
  "name": "Toon / Cel Shading",
  "category": "Materials & Surface",
  "tags": [
   "toon",
   "cel",
   "cartoon",
   "stylized",
   "shading",
   "glsl",
   "three.js"
  ],
  "description": "Band-limited cel shading with anti-aliased light steps, a hard rim-light band and a crisp stylised specular highlight. Controllable band count for anime, comic and game looks.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uBands, uRim, uSpec;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  vec3 L = normalize(vec3(0.55, 0.75, 0.6));\n  float ndl = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 0.9999);\n  float scaled = ndl * uBands;\n  float q = (floor(scaled) + smoothstep(0.90, 1.0, fract(scaled))) / uBands;\n  q = clamp(q, 0.0, 1.0);\n  vec3 col = mix(uColorB, uColorA, q);\n  float rimMask = smoothstep(0.58, 0.64, 1.0 - clamp(dot(N, V), 0.0, 1.0));\n  col = mix(col, uColorC, rimMask * uRim);\n  float sp = smoothstep(0.968, 0.98, dot(N, normalize(L + V))) * uSpec;\n  col = mix(col, uColorC, sp);\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#ff7a59",
    "label": "Lit color"
   },
   "uColorB": {
    "type": "color",
    "value": "#3b1d5e",
    "label": "Shadow color"
   },
   "uColorC": {
    "type": "color",
    "value": "#fff3c4",
    "label": "Highlight"
   },
   "uBands": {
    "type": "float",
    "value": 4.0,
    "min": 2.0,
    "max": 8.0,
    "step": 1.0,
    "label": "Light bands"
   },
   "uRim": {
    "type": "float",
    "value": 0.55,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Rim band"
   },
   "uSpec": {
    "type": "float",
    "value": 0.6,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Specular dot"
   }
  },
  "defaults": {
   "uColorA": "#ff7a59",
   "uColorB": "#3b1d5e",
   "uColorC": "#fff3c4",
   "uBands": 4.0,
   "uRim": 0.55,
   "uSpec": 0.6
  },
  "presets": {
   "Sunset Pop": {},
   "Anime Sky": {
    "uColorA": "#7dd3fc",
    "uColorB": "#1e3a8a",
    "uColorC": "#fef9c3"
   },
   "Mint Tea": {
    "uColorA": "#6ee7b7",
    "uColorB": "#065f46",
    "uColorC": "#f0fdf4"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "bg": "#140f24"
  }
 },
 {
  "id": "glass-refraction",
  "num": 6,
  "name": "Glassmorphism Refraction",
  "category": "Materials & Surface",
  "tags": [
   "glass",
   "glassmorphism",
   "refraction",
   "frosted",
   "dispersion",
   "glsl",
   "three.js"
  ],
  "description": "Fake refractive glass orb with chromatic dispersion, frosted roughness and Fresnel highlight. The shader renders its own soft gradient backdrop for the refraction sample, so the glass reads clearly on any scene.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uRefract, uDispersion, uRoughness, uSpec;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvec3 backdrop(vec2 uv) {\n  float t = uTime * 0.25;\n  vec3 base = mix(uColorB * 0.58, uColorA * 0.24, smoothstep(0.0, 1.0, uv.y));\n  float b1 = exp(-pow((length(uv - vec2(0.30 + 0.1 * sin(t), 0.36)) - 0.22) * 5.0, 2.0));\n  float b2 = exp(-pow((length(uv - vec2(0.72, 0.65 + 0.08 * cos(t * 1.3))) - 0.20) * 5.5, 2.0));\n  float gx = abs(fract(uv.x * 6.0) - 0.5);\n  float gy = abs(fract(uv.y * 6.0) - 0.5);\n  float grid = smoothstep(0.03, 0.0, min(gx, gy));\n  return base + uColorA * b1 * 0.95 + uColorB * b2 * 1.10 + uColorC * grid * 0.22;\n}\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  vec2 suv = gl_FragCoord.xy / max(uResolution, vec2(1.0));\n  vec2 off = N.xy * uRefract * 0.8;\n  float frost = (noise2(vUv * 46.0) - 0.5) * uRoughness * 0.12;\n  vec2 base = suv + vec2(frost);\n  vec3 col;\n  col.r = backdrop(base + off * (1.0 + uDispersion)).r;\n  col.g = backdrop(base + off).g;\n  col.b = backdrop(base + off * (1.0 - uDispersion)).b;\n  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);\n  vec3 L = normalize(vec3(0.5, 0.8, 0.7));\n  float sp = pow(max(dot(reflect(-V, N), L), 0.0), 90.0) * uSpec;\n  col += uColorC * sp * 0.8 + mix(uColorA, uColorC, 0.5) * fres * 0.35;\n  col *= 0.90;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#a5f3fc",
    "label": "Tint A"
   },
   "uColorB": {
    "type": "color",
    "value": "#c4b5fd",
    "label": "Tint B"
   },
   "uColorC": {
    "type": "color",
    "value": "#ffffff",
    "label": "Highlight"
   },
   "uRefract": {
    "type": "float",
    "value": 0.35,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Refraction"
   },
   "uDispersion": {
    "type": "float",
    "value": 0.08,
    "min": 0.0,
    "max": 0.4,
    "step": 0.005,
    "label": "Dispersion"
   },
   "uRoughness": {
    "type": "float",
    "value": 0.12,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Frosting"
   },
   "uSpec": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 3.0,
    "step": 0.05,
    "label": "Specular"
   }
  },
  "defaults": {
   "uColorA": "#a5f3fc",
   "uColorB": "#c4b5fd",
   "uColorC": "#ffffff",
   "uRefract": 0.35,
   "uDispersion": 0.08,
   "uRoughness": 0.12,
   "uSpec": 1.0
  },
  "presets": {
   "Ice Glass": {},
   "Rose Glass": {
    "uColorA": "#fbcfe8",
    "uColorB": "#fda4af",
    "uColorC": "#fff7ed"
   },
   "Forest Glass": {
    "uColorA": "#bbf7d0",
    "uColorB": "#34d399",
    "uColorC": "#f0fdf4"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    3.25
   ],
   "fov": 42,
   "bg": "#0a1220"
  }
 },
 {
  "id": "iridescent-foil",
  "num": 7,
  "name": "Iridescent Foil",
  "category": "Materials & Surface",
  "tags": [
   "iridescent",
   "thin-film",
   "holographic",
   "oil-slick",
   "foil",
   "glsl",
   "three.js"
  ],
  "description": "Thin-film interference iridescence — a view-dependent rainbow sheen like holographic foil or oil on water, with procedural micro-noise and a sharp metallic specular.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uThickness, uGrain, uSpeed, uMetal;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float ndv = clamp(dot(N, V), 0.0, 1.0);\n  float fres = 1.0 - ndv;\n  float n = noise3(vWorldPos * 3.0 + vec3(uTime * 0.15, 0.0, 0.0));\n  float phase = fres * uThickness * 2.2 + n * uGrain + uTime * uSpeed * 0.18 + dot(N, vec3(0.3, 0.6, 0.2)) * 0.4;\n  vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));\n  vec3 L = normalize(vec3(0.4, 0.85, 0.55));\n  float spec = pow(max(dot(reflect(-V, N), L), 0.0), 40.0);\n  float diff = max(dot(N, L), 0.0) * 0.45 + 0.55;\n  vec3 col = mix(uColorB, rainbow * uColorA, 0.25 + 0.75 * fres) * diff * uMetal;\n  col += uColorC * spec * 0.8;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#ffffff",
    "label": "Brightness tint"
   },
   "uColorB": {
    "type": "color",
    "value": "#1e1b4b",
    "label": "Deep shadow"
   },
   "uColorC": {
    "type": "color",
    "value": "#ffffff",
    "label": "Specular"
   },
   "uThickness": {
    "type": "float",
    "value": 1.6,
    "min": 0.2,
    "max": 4.0,
    "step": 0.05,
    "label": "Film thickness"
   },
   "uGrain": {
    "type": "float",
    "value": 0.25,
    "min": 0.0,
    "max": 1.5,
    "step": 0.01,
    "label": "Micro grain"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.4,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Shimmer speed"
   },
   "uMetal": {
    "type": "float",
    "value": 1.0,
    "min": 0.3,
    "max": 1.5,
    "step": 0.01,
    "label": "Metal brightness"
   }
  },
  "defaults": {
   "uColorA": "#ffffff",
   "uColorB": "#1e1b4b",
   "uColorC": "#ffffff",
   "uThickness": 1.6,
   "uGrain": 0.25,
   "uSpeed": 0.4,
   "uMetal": 1.0
  },
  "presets": {
   "Holo Pearl": {},
   "Acid Foil": {
    "uColorB": "#2e1065",
    "uThickness": 2.4
   },
   "Warm Chrome": {
    "uColorB": "#3b1c0a",
    "uThickness": 1.1
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "bg": "#0a0a14"
  }
 },
 {
  "id": "plasma-lava",
  "num": 8,
  "name": "Plasma Lava Flow",
  "category": "Procedural & Energy",
  "tags": [
   "plasma",
   "lava",
   "magma",
   "fbm",
   "flow",
   "glsl",
   "three.js"
  ],
  "description": "Domain-warped FBM plasma with a dark crust, glowing magma veins and white-hot cores — animated lava, molten metal or nebula energy flowing across any mesh.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uScale, uSpeed, uCrust, uGlow;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float t = uTime * uSpeed;\n  vec3 p = vWorldPos * uScale;\n  float q1 = fbm3(p + vec3(0.0, t, 0.0));\n  float q2 = fbm3(p + vec3(4.1, -t * 0.8, 2.3 + q1 * 1.5));\n  float f = fbm3(p + vec3(q1, q2, q1 - q2) * 1.8 + vec3(0.0, t * 0.5, 0.0));\n  float lava = smoothstep(uCrust, uCrust + 0.28, f);\n  float hot = smoothstep(uCrust + 0.17, uCrust + 0.42, f + q2 * 0.25);\n  vec3 col = mix(uColorC, uColorB, lava);\n  col = mix(col, uColorA, hot);\n  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);\n  col += uColorB * uGlow * (lava * 0.28 + rim * 0.22);\n  float shade = 0.55 + 0.45 * max(dot(N, normalize(vec3(0.3, 0.7, 0.65))), 0.0);\n  col *= mix(1.0, shade, 1.0 - lava);\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#fde047",
    "label": "Hot core"
   },
   "uColorB": {
    "type": "color",
    "value": "#f97316",
    "label": "Magma"
   },
   "uColorC": {
    "type": "color",
    "value": "#1e0a0a",
    "label": "Crust"
   },
   "uScale": {
    "type": "float",
    "value": 1.8,
    "min": 0.4,
    "max": 5.0,
    "step": 0.05,
    "label": "Flow scale"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.35,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Flow speed"
   },
   "uCrust": {
    "type": "float",
    "value": 0.42,
    "min": 0.1,
    "max": 0.8,
    "step": 0.01,
    "label": "Crust threshold"
   },
   "uGlow": {
    "type": "float",
    "value": 1.2,
    "min": 0.0,
    "max": 3.0,
    "step": 0.05,
    "label": "Glow strength"
   }
  },
  "defaults": {
   "uColorA": "#fde047",
   "uColorB": "#f97316",
   "uColorC": "#1e0a0a",
   "uScale": 1.8,
   "uSpeed": 0.35,
   "uCrust": 0.42,
   "uGlow": 1.2
  },
  "presets": {
   "Classic Lava": {},
   "Cryo Plasma": {
    "uColorA": "#e0f2fe",
    "uColorB": "#38bdf8",
    "uColorC": "#0b1120"
   },
   "Toxic Slime": {
    "uColorA": "#fef08a",
    "uColorB": "#84cc16",
    "uColorC": "#07130a"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "bg": "#150707"
  }
 },
 {
  "id": "electric-veins",
  "num": 9,
  "name": "Electric Veins",
  "category": "Procedural & Energy",
  "tags": [
   "electric",
   "lightning",
   "veins",
   "energy",
   "pulse",
   "glsl",
   "three.js"
  ],
  "description": "Ridged-noise lightning veins crawling over the surface with pulsing violet halos and white-hot filament cores. Great for energy creatures, power cores and sci-fi props.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uScale, uDensity, uSpeed, uSharp;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float t = uTime * uSpeed;\n  vec3 p = vWorldPos * uScale;\n  float n = fbm3(p * uDensity + vec3(0.0, t * 0.3, 0.0));\n  float vein = pow(clamp(1.0 - abs(n - 0.5) * 2.0, 0.0, 1.0), uSharp);\n  float n2 = fbm3(p * uDensity * 1.7 + vec3(t * 0.5, 3.1, -t * 0.2));\n  float vein2 = pow(clamp(1.0 - abs(n2 - 0.5) * 2.0, 0.0, 1.0), uSharp + 2.0) * 0.6;\n  float pulse = 0.65 + 0.35 * sin(t * 6.0 + n * 30.0);\n  vec3 col = uColorC * (0.7 + 0.3 * dot(N, V));\n  col += uColorB * (vein + vein2) * pulse * 1.1;\n  col += uColorA * pow(vein, 2.0) * pulse * 1.6;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#e0f2fe",
    "label": "Core filament"
   },
   "uColorB": {
    "type": "color",
    "value": "#6366f1",
    "label": "Vein glow"
   },
   "uColorC": {
    "type": "color",
    "value": "#05070f",
    "label": "Dark body"
   },
   "uScale": {
    "type": "float",
    "value": 1.5,
    "min": 0.4,
    "max": 5.0,
    "step": 0.05,
    "label": "Vein scale"
   },
   "uDensity": {
    "type": "float",
    "value": 1.6,
    "min": 0.5,
    "max": 5.0,
    "step": 0.05,
    "label": "Vein density"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.6,
    "min": 0.0,
    "max": 4.0,
    "step": 0.05,
    "label": "Pulse speed"
   },
   "uSharp": {
    "type": "float",
    "value": 6.0,
    "min": 1.0,
    "max": 20.0,
    "step": 0.1,
    "label": "Filament sharpness"
   }
  },
  "defaults": {
   "uColorA": "#e0f2fe",
   "uColorB": "#6366f1",
   "uColorC": "#05070f",
   "uScale": 1.5,
   "uDensity": 1.6,
   "uSpeed": 1.6,
   "uSharp": 6.0
  },
  "presets": {
   "Storm Blue": {},
   "Crimson Surge": {
    "uColorA": "#fecdd3",
    "uColorB": "#e11d48",
    "uColorC": "#12030a"
   },
   "Solar Gold": {
    "uColorA": "#fef9c3",
    "uColorB": "#f59e0b",
    "uColorC": "#140c02"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "bg": "#04060e"
  }
 },
 {
  "id": "voronoi-caustics",
  "num": 10,
  "name": "Voronoi Caustics",
  "category": "Procedural & Energy",
  "tags": [
   "voronoi",
   "caustics",
   "water",
   "cells",
   "procedural",
   "glsl",
   "three.js"
  ],
  "description": "Animated 3D Voronoi caustic network — shimmering light cells across deep water. Two counter-animated voronoi layers combine into bright caustic filaments.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uScale, uSpeed, uSharp;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nfloat voronoi3(vec3 x, float t) {\n  vec3 p = floor(x);\n  vec3 f = fract(x);\n  float md = 8.0;\n  for (int k = -1; k <= 1; k++) {\n    for (int j = -1; j <= 1; j++) {\n      for (int i = -1; i <= 1; i++) {\n        vec3 g = vec3(float(i), float(j), float(k));\n        vec3 o = hash33(p + g);\n        o = 0.5 + 0.5 * sin(t + 6.2831 * o);\n        vec3 r = g + o - f;\n        float d = dot(r, r);\n        md = min(md, d);\n      }\n    }\n  }\n  return sqrt(md);\n}\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float t = uTime * uSpeed;\n  float c1 = voronoi3(vWorldPos * uScale + vec3(0.0, t, 0.0), t);\n  float c2 = voronoi3(vWorldPos * uScale * 1.8 - vec3(t * 0.7, 0.0, t * 0.4), -t * 1.3);\n  float web = pow(clamp(c1, 0.0, 1.0), uSharp) + 0.55 * pow(clamp(c2, 0.0, 1.0), uSharp + 1.5);\n  float ndv = clamp(dot(N, V), 0.0, 1.0);\n  vec3 col = mix(uColorC, uColorA, clamp(web * 1.15, 0.0, 1.0) * (0.55 + 0.45 * ndv));\n  col += uColorB * pow(clamp(web, 0.0, 1.5), 3.0) * 1.1;\n  float fres = pow(1.0 - ndv, 3.0);\n  col += uColorA * fres * 0.25;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#67e8f9",
    "label": "Caustic light"
   },
   "uColorB": {
    "type": "color",
    "value": "#e0f2fe",
    "label": "Hot spots"
   },
   "uColorC": {
    "type": "color",
    "value": "#082f49",
    "label": "Deep water"
   },
   "uScale": {
    "type": "float",
    "value": 2.2,
    "min": 0.5,
    "max": 6.0,
    "step": 0.05,
    "label": "Cell scale"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.6,
    "min": 0.0,
    "max": 3.0,
    "step": 0.01,
    "label": "Flow speed"
   },
   "uSharp": {
    "type": "float",
    "value": 3.0,
    "min": 0.5,
    "max": 10.0,
    "step": 0.1,
    "label": "Caustic sharpness"
   }
  },
  "defaults": {
   "uColorA": "#67e8f9",
   "uColorB": "#e0f2fe",
   "uColorC": "#082f49",
   "uScale": 2.2,
   "uSpeed": 0.6,
   "uSharp": 3.0
  },
  "presets": {
   "Pool Aqua": {},
   "Pool Sunset": {
    "uColorA": "#fb923c",
    "uColorB": "#fde68a",
    "uColorC": "#1e1b4b"
   },
   "Emerald": {
    "uColorA": "#34d399",
    "uColorB": "#d1fae5",
    "uColorC": "#022c22"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "bg": "#04121f"
  }
 },
 {
  "id": "halftone",
  "num": 11,
  "name": "Halftone Print",
  "category": "Materials & Surface",
  "tags": [
   "halftone",
   "comic",
   "print",
   "dots",
   "shading",
   "glsl",
   "three.js"
  ],
  "description": "Comic-book halftone dot shading: dot radius follows the light level for a hand-printed two-ink look with accent rim and specular dot.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uDots, uContrast, uRim;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  vec3 L = normalize(vec3(0.45, 0.75, 0.6));\n  float ndl = dot(N, L) * 0.5 + 0.5;\n  float shade = 1.0 - clamp(ndl * uContrast - 0.05, 0.0, 1.0);\n  float aspect = uResolution.x / max(uResolution.y, 1.0);\n  vec2 gp = vec2(vUv.x * aspect * 2.0, vUv.y) * uDots;\n  vec2 g = fract(gp) - 0.5;\n  float d = length(g);\n  float r = 0.52 * sqrt(shade);\n  float mask = smoothstep(r, r - 0.07, d);\n  vec3 col = mix(uColorA, uColorB, mask);\n  float rim = smoothstep(0.66, 0.72, 1.0 - clamp(dot(N, V), 0.0, 1.0));\n  col = mix(col, uColorC, rim * uRim);\n  float spec = smoothstep(0.965, 0.98, dot(N, normalize(L + V)));\n  col = mix(col, uColorB, spec * 0.8);\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#fef9c3",
    "label": "Paper"
   },
   "uColorB": {
    "type": "color",
    "value": "#111827",
    "label": "Ink"
   },
   "uColorC": {
    "type": "color",
    "value": "#f43f5e",
    "label": "Rim accent"
   },
   "uDots": {
    "type": "float",
    "value": 24.0,
    "min": 6.0,
    "max": 60.0,
    "step": 0.5,
    "label": "Dot grid"
   },
   "uContrast": {
    "type": "float",
    "value": 1.15,
    "min": 0.5,
    "max": 2.0,
    "step": 0.01,
    "label": "Shade contrast"
   },
   "uRim": {
    "type": "float",
    "value": 0.85,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Rim accent"
   }
  },
  "defaults": {
   "uColorA": "#fef9c3",
   "uColorB": "#111827",
   "uColorC": "#f43f5e",
   "uDots": 24.0,
   "uContrast": 1.15,
   "uRim": 0.85
  },
  "presets": {
   "Newsprint": {},
   "Cyan Pop": {
    "uColorA": "#e0f2fe",
    "uColorB": "#0c4a6e",
    "uColorC": "#f472b6"
   },
   "Manga Red": {
    "uColorA": "#fff7ed",
    "uColorB": "#1c1917",
    "uColorC": "#dc2626"
   }
  },
  "demo": {
   "geometry": "sphere",
   "camera": [
    0.0,
    0.0,
    2.8
   ],
   "fov": 42,
   "bg": "#12100c"
  }
 },
 {
  "id": "aurora-flow",
  "num": 12,
  "name": "Aurora Flow",
  "category": "Procedural & Energy",
  "tags": [
   "aurora",
   "gradient",
   "mesh-gradient",
   "background",
   "sky",
   "glsl",
   "three.js"
  ],
  "description": "Layered aurora curtains with ray streaks, colour mixing and twinkling stars — a ready-made animated hero background. Apply to a plane or Background mesh.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uSpeed, uIntensity, uStars;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec2 uv = vUv;\n  float t = uTime * uSpeed;\n  vec2 sc = uv * vec2(70.0, 70.0);\n  vec2 sp = floor(sc);\n  vec2 sf = fract(sc) - 0.5;\n  float star = step(0.988, hash21(sp)) * (0.5 + 0.5 * sin(uTime * 3.0 + hash21(sp + 3.0) * 20.0));\n  star *= smoothstep(0.16, 0.02, length(sf + (hash22(sp) - 0.5) * 0.5));\n  vec3 col = uColorC + vec3(0.6, 0.7, 1.0) * star * uStars * smoothstep(0.15, 0.55, uv.y) * 1.1;\n  for (int i = 0; i < 3; i++) {\n    float fi = float(i);\n    float x = uv.x * (2.6 + fi * 0.7) + t * (0.25 + fi * 0.12) + fi * 2.1;\n    float curve = 0.52 + fi * 0.11 + 0.12 * sin(x * 1.3 + fi) + 0.05 * sin(x * 3.1 - t * 2.0 + fi * 4.0);\n    float dy = uv.y - curve;\n    float band = exp(-dy * dy * (34.0 - fi * 8.0));\n    float rays = 0.5 + 0.5 * noise2(vec2(uv.x * 26.0 + fi * 10.0 + t * 1.5, fi * 3.0 + uv.y * 3.0));\n    rays *= 0.55 + 0.45 * sin(uv.x * 7.0 - t * 3.0 + fi * 2.0);\n    vec3 c = mix(uColorA, uColorB, clamp(0.25 + fi * 0.3 + dy * 1.5, 0.0, 1.0));\n    col += c * band * rays * uIntensity;\n  }\n  col *= (smoothstep(0.0, 0.10, uv.y) * smoothstep(1.0, 0.93, uv.y)) * 0.55 + 0.45;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#34d399",
    "label": "Curtain A"
   },
   "uColorB": {
    "type": "color",
    "value": "#818cf8",
    "label": "Curtain B"
   },
   "uColorC": {
    "type": "color",
    "value": "#0b1026",
    "label": "Night sky"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.45,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Flow speed"
   },
   "uIntensity": {
    "type": "float",
    "value": 1.25,
    "min": 0.0,
    "max": 2.5,
    "step": 0.05,
    "label": "Aurora intensity"
   },
   "uStars": {
    "type": "float",
    "value": 0.8,
    "min": 0.0,
    "max": 2.0,
    "step": 0.05,
    "label": "Star brightness"
   }
  },
  "defaults": {
   "uColorA": "#34d399",
   "uColorB": "#818cf8",
   "uColorC": "#0b1026",
   "uSpeed": 0.45,
   "uIntensity": 1.25,
   "uStars": 0.8
  },
  "presets": {
   "Arctic Night": {},
   "Magenta Dawn": {
    "uColorA": "#f472b6",
    "uColorB": "#a78bfa",
    "uColorC": "#150a26"
   },
   "Solar Flare": {
    "uColorA": "#fbbf24",
    "uColorB": "#fb7185",
    "uColorC": "#1a0a14"
   }
  },
  "demo": {
   "geometry": "plane",
   "plane": [
    2.4,
    2.4
   ],
   "camera": [
    0.0,
    0.0,
    2.6
   ],
   "fov": 45,
   "bg": "#070b1a"
  }
 },
 {
  "id": "neon-grid",
  "num": 13,
  "name": "Neon Tron Grid",
  "category": "Vertex & Scene",
  "tags": [
   "retro",
   "synthwave",
   "grid",
   "neon",
   "tron",
   "background",
   "glsl",
   "three.js"
  ],
  "description": "Synthwave horizon: perspective neon grid, striped retro sun, glow line and twinkling stars. A complete animated hero background in a single shader.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uSpeed, uLine, uHorizon, uSun;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec2 uv = vUv;\n  float t = uTime * uSpeed;\n  float horizon = uHorizon;\n  vec3 col = mix(uColorC, vec3(0.12, 0.04, 0.25), smoothstep(0.0, 1.0, uv.y / horizon));\n  vec2 sp = floor(uv * vec2(80.0, 40.0));\n  float star = step(0.994, hash21(sp)) * smoothstep(0.1, 0.5, uv.y);\n  col += vec3(0.8, 0.85, 1.0) * star * 0.7;\n  vec2 sunPos = vec2(0.5, horizon + 0.24);\n  float sr = length((uv - sunPos) * vec2(1.0, 1.35));\n  float sunMask = smoothstep(0.155, 0.145, sr) * uSun;\n  float stripes = step(0.42, fract((uv.y - (horizon + 0.08)) * 46.0 + t * 0.6));\n  stripes = mix(1.0, stripes, smoothstep(horizon + 0.02, horizon + 0.22, uv.y));\n  vec3 sunCol = mix(uColorB, vec3(1.0, 0.85, 0.35), smoothstep(horizon + 0.1, horizon + 0.34, uv.y));\n  col = mix(col, sunCol * 1.3, sunMask * stripes);\n  col += uColorB * exp(-abs(uv.y - horizon) * 22.0) * 0.5;\n  if (uv.y < horizon) {\n    float depth = horizon - uv.y;\n    float z = 0.16 / max(depth, 0.0005);\n    vec2 g = vec2((uv.x - 0.5) * z * 1.3, z + t * 2.2);\n    vec2 gl = abs(fract(g) - 0.5);\n    float line = 1.0 - smoothstep(0.0, uLine, min(gl.x, gl.y));\n    float fade = smoothstep(0.0, 0.03, depth) * exp(-z * 0.08);\n    vec3 gcol = mix(uColorA, uColorB, smoothstep(0.2, 0.8, uv.x));\n    col = mix(uColorC * 0.6 + vec3(0.02, 0.01, 0.06), gcol, clamp(line * fade, 0.0, 1.0));\n    col += gcol * line * fade * 0.6;\n    col += uColorB * exp(-depth * 30.0) * 0.35;\n  }\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#22d3ee",
    "label": "Grid cyan"
   },
   "uColorB": {
    "type": "color",
    "value": "#f472b6",
    "label": "Grid pink / sun"
   },
   "uColorC": {
    "type": "color",
    "value": "#0a0a1f",
    "label": "Sky"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.2,
    "min": 0.0,
    "max": 4.0,
    "step": 0.05,
    "label": "Grid speed"
   },
   "uLine": {
    "type": "float",
    "value": 0.045,
    "min": 0.01,
    "max": 0.2,
    "step": 0.005,
    "label": "Line width"
   },
   "uHorizon": {
    "type": "float",
    "value": 0.52,
    "min": 0.3,
    "max": 0.75,
    "step": 0.01,
    "label": "Horizon line"
   },
   "uSun": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Sun visibility"
   }
  },
  "defaults": {
   "uColorA": "#22d3ee",
   "uColorB": "#f472b6",
   "uColorC": "#0a0a1f",
   "uSpeed": 1.2,
   "uLine": 0.045,
   "uHorizon": 0.52,
   "uSun": 1.0
  },
  "presets": {
   "Synthwave": {},
   "Matrix": {
    "uColorA": "#4ade80",
    "uColorB": "#22c55e",
    "uColorC": "#02110a"
   },
   "Amber CRT": {
    "uColorA": "#fbbf24",
    "uColorB": "#f97316",
    "uColorC": "#140b02"
   }
  },
  "demo": {
   "geometry": "plane",
   "plane": [
    2.4,
    2.4
   ],
   "camera": [
    0.0,
    0.0,
    2.6
   ],
   "fov": 45,
   "bg": "#07071a"
  }
 },
 {
  "id": "portal-swirl",
  "num": 14,
  "name": "Portal Swirl Vortex",
  "category": "Vertex & Scene",
  "tags": [
   "portal",
   "vortex",
   "swirl",
   "magic",
   "transparent",
   "glsl",
   "three.js"
  ],
  "description": "A swirling energy portal with twisted noise arms, hot core and soft circular alpha falloff. Works as a billboard portal, magic FX or a loading indicator.",
  "kind": "surface",
  "vertexShader": "\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nvoid main() {\n  vUv = uv;\n  vNormal = normalize(normalMatrix * normal);\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uSpeed, uArms, uTwist, uGlow;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec2 p = vUv - 0.5;\n  float r = length(p) * 2.0;\n  float a = atan(p.y, p.x);\n  float t = uTime * uSpeed;\n  float warp = fbm2(vec2(a * 1.2 + r * 2.0 - t * 0.4, r * 3.0 + t * 0.3));\n  float swirl = a + r * uTwist - t + warp * 1.6;\n  float arms = 0.5 + 0.5 * sin(swirl * uArms + r * 4.0);\n  arms = pow(arms, 2.2);\n  float core = exp(-r * r * 9.0);\n  float halo = exp(-r * 2.2);\n  vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.9, r * 0.6 + arms * 0.5));\n  col *= arms * halo * uGlow + core * 1.6;\n  col += uColorC * (core * 0.9 + pow(arms, 4.0) * halo * 0.3);\n  float alpha = smoothstep(1.0, 0.82, r) * clamp(arms * halo * 1.4 + core, 0.0, 1.0);\n  gl_FragColor = vec4(col, alpha);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#7c3aed",
    "label": "Outer swirl"
   },
   "uColorB": {
    "type": "color",
    "value": "#f472b6",
    "label": "Inner swirl"
   },
   "uColorC": {
    "type": "color",
    "value": "#e0f2fe",
    "label": "Core"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.4,
    "min": 0.0,
    "max": 4.0,
    "step": 0.05,
    "label": "Spin speed"
   },
   "uArms": {
    "type": "float",
    "value": 3.0,
    "min": 1.0,
    "max": 8.0,
    "step": 0.1,
    "label": "Swirl arms"
   },
   "uTwist": {
    "type": "float",
    "value": 2.4,
    "min": 0.0,
    "max": 6.0,
    "step": 0.05,
    "label": "Twist"
   },
   "uGlow": {
    "type": "float",
    "value": 1.2,
    "min": 0.2,
    "max": 3.0,
    "step": 0.05,
    "label": "Glow strength"
   }
  },
  "defaults": {
   "uColorA": "#7c3aed",
   "uColorB": "#f472b6",
   "uColorC": "#e0f2fe",
   "uSpeed": 1.4,
   "uArms": 3.0,
   "uTwist": 2.4,
   "uGlow": 1.2
  },
  "presets": {
   "Arcane Violet": {},
   "Healing Gold": {
    "uColorA": "#b45309",
    "uColorB": "#fde047",
    "uColorC": "#fffbeb"
   },
   "Abyss Teal": {
    "uColorA": "#0f766e",
    "uColorB": "#2dd4bf",
    "uColorC": "#ecfeff"
   }
  },
  "demo": {
   "geometry": "plane",
   "plane": [
    2.4,
    2.4
   ],
   "camera": [
    0.0,
    0.0,
    2.6
   ],
   "fov": 45,
   "transparent": true,
   "bg": "#06040f"
  }
 },
 {
  "id": "water-waves",
  "num": 15,
  "name": "Ocean Water Waves",
  "category": "Vertex & Scene",
  "tags": [
   "water",
   "ocean",
   "waves",
   "vertex-displacement",
   "caustics",
   "glsl",
   "three.js"
  ],
  "description": "Animated ocean surface: analytic multi-wave vertex displacement with recomputed normals, depth colour ramp, caustic shimmer, Fresnel and sharp sun glints. Needs a subdivided plane (128×128).",
  "kind": "surface",
  "vertexShader": "\nuniform float uTime;\nuniform float uAmplitude;\nuniform float uFrequency;\nuniform float uSpeed;\n\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\nvarying float vHeight;\n\nfloat waveH(vec2 p) {\n  float t = uTime * uSpeed;\n  float h = sin(p.x * uFrequency + t * 1.3) * 0.5;\n  h += sin(p.y * uFrequency * 1.3 - t * 1.7) * 0.32;\n  h += sin((p.x + p.y) * uFrequency * 0.7 + t * 1.1) * 0.22;\n  h += sin((p.x - p.y * 0.6) * uFrequency * 2.1 - t * 2.3) * 0.08;\n  return h;\n}\n\nvoid main() {\n  vUv = uv;\n  vec3 p = position;\n  float h = waveH(p.xy) * uAmplitude;\n  float eps = 0.04;\n  float hx = waveH(p.xy + vec2(eps, 0.0)) * uAmplitude;\n  float hy = waveH(p.xy + vec2(0.0, eps)) * uAmplitude;\n  vec3 n = normalize(vec3(-(hx - h) / eps, -(hy - h) / eps, 1.0));\n  p.z += h;\n  vHeight = h / max(uAmplitude, 0.0001);\n  vNormal = normalize(normalMatrix * n);\n  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uGloss, uSpeed;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\nvarying float vHeight;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float t = uTime * uSpeed;\n  float h = clamp(vHeight * 0.5 + 0.5, 0.0, 1.0);\n  float caust = fbm2(vWorldPos.xz * 2.4 + vec2(t * 0.4, -t * 0.3));\n  caust = pow(smoothstep(0.45, 0.8, caust), 2.0);\n  vec3 L = normalize(vec3(0.4, 0.85, 0.35));\n  float spec = pow(max(dot(reflect(-V, N), L), 0.0), 80.0) * uGloss;\n  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);\n  vec3 col = mix(uColorB, uColorA, clamp(h * 0.5 + fres * 0.22, 0.0, 1.0)) * (0.72 + 0.28 * h);\n  col += uColorC * (caust * 0.6 + spec * 1.1);\n  col += uColorC * fres * 0.3;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#67e8f9",
    "label": "Shallow water"
   },
   "uColorB": {
    "type": "color",
    "value": "#0b2a6f",
    "label": "Deep water"
   },
   "uColorC": {
    "type": "color",
    "value": "#e0f2fe",
    "label": "Foam / specular"
   },
   "uAmplitude": {
    "type": "float",
    "value": 0.2,
    "min": 0.0,
    "max": 0.6,
    "step": 0.005,
    "label": "Wave amplitude"
   },
   "uFrequency": {
    "type": "float",
    "value": 2.4,
    "min": 0.5,
    "max": 6.0,
    "step": 0.05,
    "label": "Wave frequency"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.2,
    "min": 0.0,
    "max": 3.0,
    "step": 0.01,
    "label": "Wave speed"
   },
   "uGloss": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 3.0,
    "step": 0.05,
    "label": "Glint strength"
   }
  },
  "defaults": {
   "uColorA": "#67e8f9",
   "uColorB": "#0b2a6f",
   "uColorC": "#e0f2fe",
   "uAmplitude": 0.2,
   "uFrequency": 2.4,
   "uSpeed": 1.2,
   "uGloss": 1.0
  },
  "presets": {
   "Pacific": {},
   "Tropical Lagoon": {
    "uColorA": "#5eead4",
    "uColorB": "#0e7490",
    "uColorC": "#f0fdfa"
   },
   "Sunset Sea": {
    "uColorA": "#fb923c",
    "uColorB": "#1e1b4b",
    "uColorC": "#fde68a"
   }
  },
  "demo": {
   "geometry": "plane",
   "plane": [
    5.0,
    5.0,
    140,
    140
   ],
   "rotateX": -1.5707963,
   "camera": [
    0.0,
    1.5,
    2.8
   ],
   "lookAt": [
    0.0,
    -0.15,
    0.0
   ],
   "fov": 50,
   "bg": "#061226"
  }
 },
 {
  "id": "flag-wave",
  "num": 16,
  "name": "Cloth Flag Wave",
  "category": "Vertex & Scene",
  "tags": [
   "flag",
   "cloth",
   "wave",
   "fabric",
   "vertex-displacement",
   "glsl",
   "three.js"
  ],
  "description": "Wind-blown cloth flag: pinned hoist edge, travelling folds with analytic normals, tri-band fabric colours and a subtle woven micro-texture. Use with a subdivided plane (96×48).",
  "kind": "surface",
  "vertexShader": "\nuniform float uTime;\nuniform float uAmplitude;\nuniform float uSpeed;\nuniform float uWaves;\n\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying float vCloth;\n\nfloat flagH(vec2 p) {\n  float t = uTime * uSpeed;\n  float pin = smoothstep(-1.2, 1.1, p.x);\n  float w = sin(p.x * uWaves * 2.2 - t * 2.2) * 0.7 + sin(p.x * uWaves * 4.0 - t * 3.1 + p.y * 1.5) * 0.3;\n  float droop = -0.02 * p.x * p.x;\n  return (w + droop) * pin;\n}\n\nvoid main() {\n  vUv = uv;\n  vec3 p = position;\n  float h = flagH(p.xy);\n  float eps = 0.03;\n  float hx = flagH(p.xy + vec2(eps, 0.0));\n  float hy = flagH(p.xy + vec2(0.0, eps));\n  vec3 n = normalize(vec3(-(hx - h) / eps, -(hy - h) / eps, 1.0));\n  p.z += h * uAmplitude;\n  vCloth = smoothstep(-1.2, 1.1, p.x);\n  vNormal = normalize(normalMatrix * n);\n  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\nvarying float vCloth;\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float s = vUv.y;\n  vec3 col = s < 0.3333 ? uColorA : (s < 0.6667 ? uColorB : uColorC);\n  float ndl = max(dot(N, normalize(vec3(0.3, 0.6, 0.75))), 0.0);\n  float shade = 0.45 + 0.6 * ndl;\n  float weave = 0.97 + 0.03 * sin(vUv.x * 600.0) * sin(vUv.y * 400.0);\n  col *= shade * weave;\n  float fold = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);\n  col += vec3(0.06, 0.05, 0.04) * fold + vec3(0.04) * vCloth * ndl;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#dc2626",
    "label": "Stripe 1"
   },
   "uColorB": {
    "type": "color",
    "value": "#f8fafc",
    "label": "Stripe 2"
   },
   "uColorC": {
    "type": "color",
    "value": "#1e3a8a",
    "label": "Stripe 3"
   },
   "uAmplitude": {
    "type": "float",
    "value": 0.16,
    "min": 0.0,
    "max": 0.5,
    "step": 0.005,
    "label": "Wave amplitude"
   },
   "uSpeed": {
    "type": "float",
    "value": 1.6,
    "min": 0.0,
    "max": 4.0,
    "step": 0.05,
    "label": "Wind speed"
   },
   "uWaves": {
    "type": "float",
    "value": 2.2,
    "min": 0.5,
    "max": 6.0,
    "step": 0.05,
    "label": "Wave count"
   }
  },
  "defaults": {
   "uColorA": "#dc2626",
   "uColorB": "#f8fafc",
   "uColorC": "#1e3a8a",
   "uAmplitude": 0.16,
   "uSpeed": 1.6,
   "uWaves": 2.2
  },
  "presets": {
   "Tricolor": {},
   "Emerald Banner": {
    "uColorA": "#059669",
    "uColorB": "#ecfdf5",
    "uColorC": "#065f46"
   },
   "Solar Banner": {
    "uColorA": "#f97316",
    "uColorB": "#fef3c7",
    "uColorC": "#7c2d12"
   }
  },
  "demo": {
   "geometry": "plane",
   "plane": [
    2.4,
    1.5,
    96,
    48
   ],
   "camera": [
    0.0,
    0.0,
    3.1
   ],
   "fov": 42,
   "bg": "#0b1224"
  }
 },
 {
  "id": "noise-terrain",
  "num": 17,
  "name": "FBM Noise Terrain",
  "category": "Vertex & Scene",
  "tags": [
   "terrain",
   "fbm",
   "landscape",
   "contour",
   "vertex-displacement",
   "glsl",
   "three.js"
  ],
  "description": "Procedural FBM terrain displaced in the vertex shader with analytic normals, elevation colour ramp and topographic contour lines. Slowly morphs over time with uSpeed.",
  "kind": "surface",
  "vertexShader": "\nuniform float uTime;\nuniform float uAmplitude;\nuniform float uScale;\nuniform float uSpeed;\n\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\nvarying float vHeight;\n\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nfloat terrainH(vec2 p) {\n  float n = fbm3(vec3(p * uScale, uTime * uSpeed));\n  float ridge = 1.0 - abs(2.0 * noise3(vec3(p * uScale * 1.7, uTime * uSpeed + 4.0)) - 1.0);\n  return (n * 0.8 + ridge * 0.25) * uAmplitude;\n}\n\nvoid main() {\n  vUv = uv;\n  vec3 p = position;\n  float h = terrainH(p.xy);\n  float eps = 0.05;\n  float hx = terrainH(p.xy + vec2(eps, 0.0));\n  float hy = terrainH(p.xy + vec2(0.0, eps));\n  vec3 n = normalize(vec3(-(hx - h) / eps, -(hy - h) / eps, 1.0));\n  p.z += h;\n  vHeight = h;\n  vNormal = normalize(normalMatrix * n);\n  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);\n  vViewPosition = -mvPosition.xyz;\n  vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;\n  gl_Position = projectionMatrix * mvPosition;\n}\n",
  "fragmentShader": "uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB, uColorC;\nuniform float uAmplitude, uContour;\nvarying vec2 vUv;\nvarying vec3 vNormal;\nvarying vec3 vViewPosition;\nvarying vec3 vWorldPos;\nvarying float vHeight;\n\nvoid main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(vViewPosition);\n  float hn = clamp(vHeight / max(uAmplitude, 0.0001) * 1.45, 0.0, 1.0);\n  vec3 col = mix(uColorC, uColorB, smoothstep(0.15, 0.55, hn));\n  col = mix(col, uColorA, smoothstep(0.6, 0.95, hn));\n  float f = fract(vHeight * uContour);\n  float line = 1.0 - smoothstep(0.0, 0.08, min(f, 1.0 - f));\n  col = mix(col, uColorA * 1.1, line * 0.5);\n  float ndl = max(dot(N, normalize(vec3(0.45, 0.75, 0.5))), 0.0);\n  col *= 0.35 + 0.75 * ndl;\n  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);\n  col += uColorB * rim * 0.15;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#f8fafc",
    "label": "Peaks"
   },
   "uColorB": {
    "type": "color",
    "value": "#38bdf8",
    "label": "Mid elevation"
   },
   "uColorC": {
    "type": "color",
    "value": "#0f172a",
    "label": "Valleys"
   },
   "uAmplitude": {
    "type": "float",
    "value": 0.5,
    "min": 0.05,
    "max": 1.2,
    "step": 0.01,
    "label": "Terrain height"
   },
   "uScale": {
    "type": "float",
    "value": 1.1,
    "min": 0.3,
    "max": 3.0,
    "step": 0.05,
    "label": "Noise scale"
   },
   "uContour": {
    "type": "float",
    "value": 2.6,
    "min": 0.5,
    "max": 8.0,
    "step": 0.1,
    "label": "Contour density"
   },
   "uSpeed": {
    "type": "float",
    "value": 0.15,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Morph speed"
   }
  },
  "defaults": {
   "uColorA": "#f8fafc",
   "uColorB": "#38bdf8",
   "uColorC": "#0f172a",
   "uAmplitude": 0.5,
   "uScale": 1.1,
   "uContour": 2.6,
   "uSpeed": 0.15
  },
  "presets": {
   "Alpine Ice": {},
   "Volcanic": {
    "uColorA": "#fca5a5",
    "uColorB": "#f97316",
    "uColorC": "#1c0a0a"
   },
   "Verdant": {
    "uColorA": "#fefce8",
    "uColorB": "#4ade80",
    "uColorC": "#052e16"
   }
  },
  "demo": {
   "geometry": "plane",
   "plane": [
    3.8,
    2.5,
    150,
    100
   ],
   "rotateX": -1.5707963,
   "camera": [
    0.0,
    1.3,
    2.7
   ],
   "lookAt": [
    0.0,
    0.0,
    0.0
   ],
   "fov": 50,
   "bg": "#081120"
  }
 },
 {
  "id": "crt-arcade",
  "num": 18,
  "name": "CRT Arcade Monitor",
  "category": "Post-Processing",
  "tags": [
   "crt",
   "retro",
   "scanlines",
   "arcade",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Arcade CRT post-processing: barrel screen curvature, RGB aperture grille, scanlines, rolling refresh bar, flicker, channel aberration and vignette.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA;\nuniform float uCurve, uScanlines, uVignette, uAberration, uMask, uFlicker;\nvarying vec2 vUv;\n\nvec2 crtCurve(vec2 uv) {\n  uv = uv * 2.0 - 1.0;\n  vec2 offset = abs(uv.yx) / vec2(6.0, 5.0) * uCurve * 4.0;\n  uv = uv + uv * offset * offset;\n  return uv * 0.5 + 0.5;\n}\nvoid main() {\n  vec2 uv = crtCurve(vUv);\n  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {\n    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n    return;\n  }\n  vec2 cc = uv - 0.5;\n  float dist = dot(cc, cc);\n  vec2 ab = cc * dist * 0.012 * uAberration;\n  vec3 col;\n  col.r = texture2D(tDiffuse, uv + ab).r;\n  col.g = texture2D(tDiffuse, uv).g;\n  col.b = texture2D(tDiffuse, uv - ab).b;\n  float scan = 0.5 + 0.5 * sin(uv.y * uScanlines * 6.2831853);\n  col *= mix(1.0, 0.72 + 0.28 * scan, 0.85);\n  float mx = mod(gl_FragCoord.x, 3.0);\n  vec3 mask = vec3(mx < 1.0 ? 1.0 : 0.35, (mx >= 1.0 && mx < 2.0) ? 1.0 : 0.35, mx >= 2.0 ? 1.0 : 0.35);\n  col *= mix(vec3(1.0), mask * 1.45, uMask);\n  float bar = smoothstep(0.0, 0.15, abs(fract(uv.y - uTime * 0.12) - 0.5));\n  col *= 0.94 + 0.06 * bar;\n  col *= 1.0 - uFlicker * (0.5 + 0.5 * sin(uTime * 47.0));\n  col *= 1.0 - uVignette * smoothstep(0.2, 0.85, dist * 2.0);\n  col *= uColorA;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#ffffff",
    "label": "Screen tint"
   },
   "uCurve": {
    "type": "float",
    "value": 0.12,
    "min": 0.0,
    "max": 0.4,
    "step": 0.005,
    "label": "Screen curvature"
   },
   "uScanlines": {
    "type": "float",
    "value": 640.0,
    "min": 80.0,
    "max": 1600.0,
    "step": 10.0,
    "label": "Scanline count"
   },
   "uVignette": {
    "type": "float",
    "value": 0.35,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Vignette"
   },
   "uAberration": {
    "type": "float",
    "value": 0.9,
    "min": 0.0,
    "max": 3.0,
    "step": 0.05,
    "label": "Chromatic offset"
   },
   "uMask": {
    "type": "float",
    "value": 0.55,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "RGB mask"
   },
   "uFlicker": {
    "type": "float",
    "value": 0.06,
    "min": 0.0,
    "max": 0.3,
    "step": 0.005,
    "label": "Flicker"
   }
  },
  "defaults": {
   "uColorA": "#ffffff",
   "uCurve": 0.12,
   "uScanlines": 640.0,
   "uVignette": 0.35,
   "uAberration": 0.9,
   "uMask": 0.55,
   "uFlicker": 0.06
  },
  "presets": {
   "Arcade": {},
   "P1 Phosphor": {
    "uColorA": "#86efac",
    "uMask": 0.2
   },
   "Amber Monitor": {
    "uColorA": "#fcd34d",
    "uMask": 0.2
   }
  },
  "demo": {}
 },
 {
  "id": "pixelate",
  "num": 19,
  "name": "Pixelate Mosaic",
  "category": "Post-Processing",
  "tags": [
   "pixelate",
   "mosaic",
   "pixel-art",
   "retro",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Pixelation post pass with adjustable block size, optional colour posterisation, saturation and contrast — for pixel-art reveals, censoring and retro transitions.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA;\nuniform float uPixelSize, uLevels, uSaturation, uContrast;\nvarying vec2 vUv;\n\nvoid main() {\n  vec2 d = max(uResolution / max(uPixelSize, 1.0), vec2(1.0));\n  vec2 uv = (floor(vUv * d) + 0.5) / d;\n  vec3 col = texture2D(tDiffuse, uv).rgb;\n  float l = dot(col, vec3(0.299, 0.587, 0.114));\n  col = mix(vec3(l), col, uSaturation);\n  col = (col - 0.5) * uContrast + 0.5;\n  if (uLevels > 0.5) {\n    col = floor(clamp(col, 0.0, 0.999) * uLevels + 0.5) / uLevels;\n  }\n  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * uColorA, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#ffffff",
    "label": "Tint"
   },
   "uPixelSize": {
    "type": "float",
    "value": 10.0,
    "min": 2.0,
    "max": 64.0,
    "step": 1.0,
    "label": "Pixel size"
   },
   "uLevels": {
    "type": "float",
    "value": 0.0,
    "min": 0.0,
    "max": 16.0,
    "step": 1.0,
    "label": "Colour levels (0=off)"
   },
   "uSaturation": {
    "type": "float",
    "value": 1.15,
    "min": 0.0,
    "max": 2.0,
    "step": 0.01,
    "label": "Saturation"
   },
   "uContrast": {
    "type": "float",
    "value": 1.05,
    "min": 0.5,
    "max": 2.0,
    "step": 0.01,
    "label": "Contrast"
   }
  },
  "defaults": {
   "uColorA": "#ffffff",
   "uPixelSize": 10.0,
   "uLevels": 0.0,
   "uSaturation": 1.15,
   "uContrast": 1.05
  },
  "presets": {
   "Mosaic": {},
   "8-Bit": {
    "uPixelSize": 16.0,
    "uLevels": 6.0,
    "uSaturation": 1.35
   },
   "Game Boy": {
    "uPixelSize": 8.0,
    "uLevels": 4.0,
    "uColorA": "#c8f08f",
    "uSaturation": 0.0
   }
  },
  "demo": {}
 },
 {
  "id": "chromatic-vignette",
  "num": 20,
  "name": "Chromatic Lens & Vignette",
  "category": "Post-Processing",
  "tags": [
   "chromatic-aberration",
   "vignette",
   "lens",
   "zoom-blur",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Cinematic lens pass: radial chromatic aberration that grows toward the frame edge, soft zoom-blur falloff and a coloured vignette.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA;\nuniform float uStrength, uVignette, uFalloff, uRadial;\nvarying vec2 vUv;\n\nvoid main() {\n  vec2 cc = vUv - 0.5;\n  float r2 = dot(cc, cc);\n  vec2 dir = cc * (uStrength + r2 * uStrength * 2.0);\n  vec3 col;\n  col.r = texture2D(tDiffuse, vUv + dir * 1.4).r;\n  col.g = texture2D(tDiffuse, vUv + dir * 0.2).g;\n  col.b = texture2D(tDiffuse, vUv - dir * 1.0).b;\n  vec3 blur = vec3(0.0);\n  for (int i = 1; i <= 4; i++) {\n    float f = 1.0 - float(i) * uRadial * 0.02 * (0.4 + r2 * 4.0);\n    blur += texture2D(tDiffuse, vUv * f + (1.0 - f) * 0.5).rgb;\n  }\n  col = mix(col, blur / 4.0, clamp(r2 * 2.2 * uRadial, 0.0, 0.65));\n  float vig = smoothstep(0.25, 0.95, sqrt(r2) * uFalloff);\n  col = mix(col, uColorA, vig * uVignette);\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#000000",
    "label": "Vignette tint"
   },
   "uStrength": {
    "type": "float",
    "value": 0.012,
    "min": 0.0,
    "max": 0.05,
    "step": 0.0005,
    "label": "Aberration"
   },
   "uVignette": {
    "type": "float",
    "value": 0.65,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Vignette"
   },
   "uFalloff": {
    "type": "float",
    "value": 1.8,
    "min": 0.5,
    "max": 3.0,
    "step": 0.05,
    "label": "Vignette falloff"
   },
   "uRadial": {
    "type": "float",
    "value": 0.25,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Edge zoom blur"
   }
  },
  "defaults": {
   "uColorA": "#000000",
   "uStrength": 0.012,
   "uVignette": 0.65,
   "uFalloff": 1.8,
   "uRadial": 0.25
  },
  "presets": {
   "Cinema": {},
   "Subtle Lens": {
    "uStrength": 0.005,
    "uVignette": 0.35,
    "uRadial": 0.1
   },
   "Sci-Fi Edge": {
    "uStrength": 0.03,
    "uVignette": 0.8,
    "uColorA": "#1e1b4b"
   }
  },
  "demo": {}
 },
 {
  "id": "film-grain",
  "num": 21,
  "name": "Film Grain & Split Tone",
  "category": "Post-Processing",
  "tags": [
   "film-grain",
   "color-grade",
   "split-tone",
   "analog",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Analogue film finishing pass: animated two-scale grain, contrast and saturation grade, teal/orange split toning and soft vignette.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB;\nuniform float uGrain, uContrast, uSaturation, uSplit, uVignette;\nvarying vec2 vUv;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  vec3 col = texture2D(tDiffuse, vUv).rgb;\n  float l = dot(col, vec3(0.299, 0.587, 0.114));\n  col = mix(vec3(l), col, uSaturation);\n  col = (col - 0.5) * uContrast + 0.5;\n  col += uColorA * (1.0 - smoothstep(0.0, 0.45, l)) * uSplit * 0.5;\n  col += uColorB * smoothstep(0.55, 1.0, l) * uSplit * 0.5;\n  float g = hash21(vUv * uResolution + vec2(fract(uTime * 7.13) * 1000.0));\n  float g2 = hash21(vUv * uResolution * 0.5 + vec2(uTime * 3.1));\n  col += (g - 0.5) * uGrain + (g2 - 0.5) * uGrain * 0.5;\n  vec2 cc = vUv - 0.5;\n  col *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(cc, cc) * 2.2);\n  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#38bdf8",
    "label": "Shadow tint"
   },
   "uColorB": {
    "type": "color",
    "value": "#fb923c",
    "label": "Highlight tint"
   },
   "uGrain": {
    "type": "float",
    "value": 0.09,
    "min": 0.0,
    "max": 0.3,
    "step": 0.005,
    "label": "Grain"
   },
   "uContrast": {
    "type": "float",
    "value": 1.1,
    "min": 0.6,
    "max": 1.8,
    "step": 0.01,
    "label": "Contrast"
   },
   "uSaturation": {
    "type": "float",
    "value": 1.08,
    "min": 0.0,
    "max": 1.8,
    "step": 0.01,
    "label": "Saturation"
   },
   "uSplit": {
    "type": "float",
    "value": 0.22,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Split tone"
   },
   "uVignette": {
    "type": "float",
    "value": 0.25,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Vignette"
   }
  },
  "defaults": {
   "uColorA": "#38bdf8",
   "uColorB": "#fb923c",
   "uGrain": 0.09,
   "uContrast": 1.1,
   "uSaturation": 1.08,
   "uSplit": 0.22,
   "uVignette": 0.25
  },
  "presets": {
   "Teal & Orange": {},
   "Vintage Sepia": {
    "uColorA": "#a16207",
    "uColorB": "#fde68a",
    "uSaturation": 0.8,
    "uGrain": 0.14
   },
   "Mono Noir": {
    "uColorA": "#e2e8f0",
    "uColorB": "#f8fafc",
    "uSaturation": 0.0,
    "uContrast": 1.3,
    "uSplit": 0.1
   }
  },
  "demo": {}
 },
 {
  "id": "glitch-slice",
  "num": 22,
  "name": "Glitch Slice RGB Shift",
  "category": "Post-Processing",
  "tags": [
   "glitch",
   "rgb-shift",
   "digital",
   "transition",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Datamosh style glitch: randomised horizontal slice displacement, per-slice chromatic split, block tears and accent colour bars. Drive uIntensity to 0→1 for a glitch transition.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB;\nuniform float uIntensity, uSpeed, uSlices, uShift, uRGB;\nvarying vec2 vUv;\n\nfloat hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nvec2 hash22(vec2 p) { float n = hash21(p); return vec2(n, hash21(p + n * 37.17 + 11.3)); }\nfloat hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\nvec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }\nfloat noise2(vec2 p) {\n  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);\n  float a = mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);\n  float b = mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);\n  return mix(a, b, u.z);\n}\nfloat fbm2(vec2 p) {\n  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = m * p; a *= 0.5; }\n  return v;\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0; float a = 0.5;\n  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }\n  return v;\n}\n\nvoid main() {\n  float t = floor(uTime * uSpeed);\n  float slice = floor(vUv.y * uSlices);\n  float rnd = hash21(vec2(slice, t));\n  float sliceOn = step(1.0 - uIntensity * 0.35, rnd);\n  float off = (hash21(vec2(slice + 13.7, t + 3.1)) - 0.5) * uShift * sliceOn;\n  vec2 uv = vUv + vec2(off, 0.0);\n  float block = step(0.985, hash21(vec2(floor(vUv.y * uSlices * 0.5) + 5.0, t)));\n  uv.y = mix(uv.y, fract(uv.y + 0.04), block);\n  float ab = (0.004 + sliceOn * uShift * 0.4) * uRGB;\n  vec3 col;\n  col.r = texture2D(tDiffuse, uv + vec2(ab, 0.0)).r;\n  col.g = texture2D(tDiffuse, uv).g;\n  col.b = texture2D(tDiffuse, uv - vec2(ab, 0.0)).b;\n  float band = smoothstep(0.92, 1.0, rnd) * sliceOn;\n  col += mix(uColorA, uColorB, hash21(vec2(t, slice))) * band * 0.25;\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#22d3ee",
    "label": "Bar accent A"
   },
   "uColorB": {
    "type": "color",
    "value": "#f472b6",
    "label": "Bar accent B"
   },
   "uIntensity": {
    "type": "float",
    "value": 0.55,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Glitch amount"
   },
   "uSpeed": {
    "type": "float",
    "value": 8.0,
    "min": 1.0,
    "max": 24.0,
    "step": 0.5,
    "label": "Glitch rate"
   },
   "uSlices": {
    "type": "float",
    "value": 18.0,
    "min": 4.0,
    "max": 60.0,
    "step": 1.0,
    "label": "Slice count"
   },
   "uShift": {
    "type": "float",
    "value": 0.12,
    "min": 0.0,
    "max": 0.4,
    "step": 0.005,
    "label": "Slice shift"
   },
   "uRGB": {
    "type": "float",
    "value": 1.4,
    "min": 0.0,
    "max": 4.0,
    "step": 0.05,
    "label": "RGB split"
   }
  },
  "defaults": {
   "uColorA": "#22d3ee",
   "uColorB": "#f472b6",
   "uIntensity": 0.55,
   "uSpeed": 8.0,
   "uSlices": 18.0,
   "uShift": 0.12,
   "uRGB": 1.4
  },
  "presets": {
   "Datamosh": {},
   "VHS Tear": {
    "uSlices": 30.0,
    "uShift": 0.06,
    "uSpeed": 12.0,
    "uColorA": "#facc15",
    "uColorB": "#38bdf8"
   },
   "Cyber Burst": {
    "uIntensity": 0.9,
    "uShift": 0.22,
    "uRGB": 2.4
   }
  },
  "demo": {}
 },
 {
  "id": "dither-retro",
  "num": 23,
  "name": "Retro Dither Duotone",
  "category": "Post-Processing",
  "tags": [
   "dither",
   "bayer",
   "duotone",
   "retro",
   "1-bit",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Ordered 4×4 Bayer dithering into a two-colour duotone palette with pixel blocking — Game Boy, 1-bit and risograph print looks from any render.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA, uColorB;\nuniform float uPixelSize, uLevels, uDither;\nvarying vec2 vUv;\n\nfloat bayer4(vec2 p) {\n  vec2 f = floor(mod(p, 4.0));\n  float i = f.x + f.y * 4.0;\n  float m = 0.0;\n  if (i < 0.5) m = 0.0; else if (i < 1.5) m = 8.0; else if (i < 2.5) m = 2.0; else if (i < 3.5) m = 10.0;\n  else if (i < 4.5) m = 12.0; else if (i < 5.5) m = 4.0; else if (i < 6.5) m = 14.0; else if (i < 7.5) m = 6.0;\n  else if (i < 8.5) m = 3.0; else if (i < 9.5) m = 11.0; else if (i < 10.5) m = 1.0; else if (i < 11.5) m = 9.0;\n  else if (i < 12.5) m = 15.0; else if (i < 13.5) m = 7.0; else if (i < 14.5) m = 13.0; else m = 5.0;\n  return m / 16.0;\n}\nvoid main() {\n  vec2 px = max(vec2(uPixelSize), vec2(1.0));\n  vec2 d = uResolution / px;\n  vec2 uv = (floor(vUv * d) + 0.5) / d;\n  vec3 src = texture2D(tDiffuse, uv).rgb;\n  float l = dot(src, vec3(0.299, 0.587, 0.114));\n  float b = bayer4(vUv * uResolution / px);\n  float th = (b - 0.5) * uDither / uLevels;\n  float q = floor(clamp(l + th, 0.0, 0.9999) * uLevels) / (uLevels - 1.0);\n  vec3 col = mix(uColorB, uColorA, clamp(q, 0.0, 1.0));\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#f8fafc",
    "label": "Light colour"
   },
   "uColorB": {
    "type": "color",
    "value": "#0f172a",
    "label": "Dark colour"
   },
   "uPixelSize": {
    "type": "float",
    "value": 4.0,
    "min": 1.0,
    "max": 16.0,
    "step": 1.0,
    "label": "Pixel size"
   },
   "uLevels": {
    "type": "float",
    "value": 4.0,
    "min": 2.0,
    "max": 8.0,
    "step": 1.0,
    "label": "Tone levels"
   },
   "uDither": {
    "type": "float",
    "value": 1.0,
    "min": 0.0,
    "max": 2.0,
    "step": 0.05,
    "label": "Dither strength"
   }
  },
  "defaults": {
   "uColorA": "#f8fafc",
   "uColorB": "#0f172a",
   "uPixelSize": 4.0,
   "uLevels": 4.0,
   "uDither": 1.0
  },
  "presets": {
   "Slate Mono": {},
   "Game Boy": {
    "uColorA": "#9bbc0f",
    "uColorB": "#0f380f",
    "uLevels": 4.0
   },
   "Amber Hack": {
    "uColorA": "#ffb000",
    "uColorB": "#1a0f00",
    "uPixelSize": 3.0
   },
   "Blueprint": {
    "uColorA": "#e0f2fe",
    "uColorB": "#0c4a6e"
   }
  },
  "demo": {}
 },
 {
  "id": "edge-outline",
  "num": 24,
  "name": "Sobel Edge Outline",
  "category": "Post-Processing",
  "tags": [
   "outline",
   "sobel",
   "edge-detect",
   "ink",
   "comic",
   "post-processing",
   "glsl",
   "three.js"
  ],
  "description": "Sobel edge detection post pass: draws clean ink outlines over a toned-down fill — comic, blueprint and technical-illustration looks with adjustable threshold and line opacity.",
  "kind": "post",
  "vertexShader": "\nvarying vec2 vUv;\n\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n",
  "fragmentShader": "uniform sampler2D tDiffuse;\nuniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uColorA;\nuniform float uThreshold, uStrength, uOpacity, uFill, uPixel;\nvarying vec2 vUv;\n\nfloat luma(vec2 uv) {\n  vec3 c = texture2D(tDiffuse, uv).rgb;\n  return dot(c, vec3(0.299, 0.587, 0.114));\n}\nvoid main() {\n  vec2 px = vec2(uPixel) / uResolution;\n  float tl = luma(vUv + px * vec2(-1.0, 1.0));\n  float tc = luma(vUv + px * vec2(0.0, 1.0));\n  float tr = luma(vUv + px * vec2(1.0, 1.0));\n  float ml = luma(vUv + px * vec2(-1.0, 0.0));\n  float mr = luma(vUv + px * vec2(1.0, 0.0));\n  float bl = luma(vUv + px * vec2(-1.0, -1.0));\n  float bc = luma(vUv + px * vec2(0.0, -1.0));\n  float br = luma(vUv + px * vec2(1.0, 1.0));\n  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;\n  float gy = tl + 2.0 * tc + tr - bl - 2.0 * bc - br;\n  float edge = clamp(sqrt(gx * gx + gy * gy) * uStrength, 0.0, 1.0);\n  vec3 src = texture2D(tDiffuse, vUv).rgb;\n  float l = dot(src, vec3(0.299, 0.587, 0.114));\n  vec3 fill = mix(vec3(l), src, uFill) * 0.55;\n  float e = smoothstep(uThreshold, uThreshold + 0.25, edge) * uOpacity;\n  vec3 col = mix(fill, uColorA, e);\n  gl_FragColor = vec4(col, 1.0);\n  #include <colorspace_fragment>\n}\n",
  "uniforms": {
   "uColorA": {
    "type": "color",
    "value": "#f8fafc",
    "label": "Ink colour"
   },
   "uThreshold": {
    "type": "float",
    "value": 0.12,
    "min": 0.0,
    "max": 0.6,
    "step": 0.005,
    "label": "Edge threshold"
   },
   "uStrength": {
    "type": "float",
    "value": 2.2,
    "min": 0.5,
    "max": 6.0,
    "step": 0.1,
    "label": "Edge strength"
   },
   "uOpacity": {
    "type": "float",
    "value": 0.85,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Line opacity"
   },
   "uFill": {
    "type": "float",
    "value": 0.25,
    "min": 0.0,
    "max": 1.0,
    "step": 0.01,
    "label": "Fill colour amount"
   },
   "uPixel": {
    "type": "float",
    "value": 1.5,
    "min": 0.5,
    "max": 3.0,
    "step": 0.1,
    "label": "Sample step"
   }
  },
  "defaults": {
   "uColorA": "#f8fafc",
   "uThreshold": 0.12,
   "uStrength": 2.2,
   "uOpacity": 0.85,
   "uFill": 0.25,
   "uPixel": 1.5
  },
  "presets": {
   "Ink Sketch": {},
   "Neon Outline": {
    "uColorA": "#22d3ee",
    "uFill": 0.1,
    "uThreshold": 0.08
   },
   "Blueprint": {
    "uColorA": "#e0f2fe",
    "uThreshold": 0.1
   }
  },
  "demo": {}
 }
];

export const SHADER_PACK_INFO = Object.freeze({
  name: 'miren-threejs-shaders',
  title: 'Miren Three.js & R3F Production Shaders Pack',
  version: '1.0.0',
  author: 'Miren Studio',
  license: 'MIT',
  count: PACK_DATA.length,
});

/** Normalise the generated data into runtime shader definitions. */
export const SHADERS = PACK_DATA.map((raw) => Object.freeze({
  ...raw,
  defaultUniforms: Object.freeze(raw.defaults),
  presetNames: Object.freeze(Object.keys(raw.presets)),
}));

export const SHADERS_BY_ID = Object.freeze(SHADERS.reduce((acc, s) => { acc[s.id] = s; return acc; }, {}));
export const SHADER_IDS = Object.freeze(SHADERS.map((s) => s.id));
export const CATEGORIES = Object.freeze([...new Set(SHADERS.map((s) => s.category))]);

/** Look up a shader definition by id. */
export function getShader(id) {
  const def = SHADERS_BY_ID[id];
  if (!def) throw new Error(`[miren-shaders] Unknown shader id "${id}". Available: ${SHADER_IDS.join(', ')}`);
  return def;
}

function makeUniformValue(spec) {
  switch (spec.type) {
    case 'color': return new THREE.Color(spec.value);
    case 'float': return spec.value;
    case 'vec2': return new THREE.Vector2(spec.value[0], spec.value[1]);
    case 'vec3': return new THREE.Vector3(spec.value[0], spec.value[1], spec.value[2]);
    default: throw new Error(`[miren-shaders] Unsupported uniform type "${spec.type}"`);
  }
}

function assignUniform(uniform, value) {
  if (!uniform) return;
  const v = uniform.value;
  if (v && v.isColor) v.set(value);
  else if (v && v.isVector2) { if (typeof value === 'number') v.set(value, value); else v.set(value[0], value[1]); }
  else if (v && v.isVector3) v.set(value[0], value[1], value[2]);
  else uniform.value = value;
}

function buildUniforms(def, options = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  };
  for (const [name, spec] of Object.entries(def.uniforms)) uniforms[name] = { value: makeUniformValue(spec) };
  if (options.preset) applyPresetToUniforms(uniforms, def, options.preset);
  if (options.overrides) {
    for (const [name, value] of Object.entries(options.overrides)) {
      if (uniforms[name]) assignUniform(uniforms[name], value);
    }
  }
  return uniforms;
}

function applyPresetToUniforms(uniforms, def, preset) {
  let values = null;
  if (typeof preset === 'string') {
    values = def.presets[preset];
    if (!values) throw new Error(`[miren-shaders] Unknown preset "${preset}" for "${def.id}". Available: ${Object.keys(def.presets).join(', ')}`);
  } else if (preset && typeof preset === 'object') {
    values = preset;
  }
  if (!values) return;
  for (const [name, value] of Object.entries(values)) {
    if (uniforms[name]) assignUniform(uniforms[name], value);
  }
}

function materialFlags(def, options) {
  const demo = def.demo || {};
  const sideMap = { front: THREE.FrontSide, back: THREE.BackSide, double: THREE.DoubleSide };
  const flags = {};
  flags.side = options.side !== undefined ? options.side : (demo.side ? sideMap[demo.side] : THREE.FrontSide);
  if (def.kind === 'post') {
    flags.depthTest = false;
    flags.depthWrite = false;
    flags.transparent = false;
  } else {
    flags.transparent = options.transparent !== undefined ? options.transparent : !!demo.transparent;
  }
  if (options.blending !== undefined) flags.blending = options.blending;
  if (options.depthWrite !== undefined) flags.depthWrite = options.depthWrite;
  if (options.depthTest !== undefined) flags.depthTest = options.depthTest;
  if (options.wireframe !== undefined) flags.wireframe = options.wireframe;
  if (options.extensions !== undefined) flags.extensions = options.extensions;
  return flags;
}

/**
 * Create a THREE.ShaderMaterial for a surface / vertex-displacement shader.
 * @param {string} id shader id, e.g. 'hologram'
 * @param {{preset?: string|object, overrides?: Record<string, number|string|number[]>, transparent?: boolean, side?: THREE.Side}} [options]
 */
export function createShaderMaterial(id, options = {}) {
  const def = getShader(id);
  if (def.kind !== 'surface') throw new Error(`[miren-shaders] "${id}" is a post-processing shader — use createPostMaterial() or ShaderPostFX.`);
  const uniforms = buildUniforms(def, options);
  const material = new THREE.ShaderMaterial({
    name: `Miren_${def.id}`,
    vertexShader: def.vertexShader,
    fragmentShader: def.fragmentShader,
    uniforms,
    ...materialFlags(def, options),
  });
  material.userData.mirenShader = def.id;
  return material;
}

/**
 * Create a THREE.ShaderMaterial for a post-processing shader (fullscreen pass).
 * Attach it to a 2x2 plane rendered with an OrthographicCamera, or use ShaderPostFX.
 */
export function createPostMaterial(id, options = {}) {
  const def = getShader(id);
  if (def.kind !== 'post') throw new Error(`[miren-shaders] "${id}" is not a post-processing shader — use createShaderMaterial().`);
  const uniforms = buildUniforms(def, options);
  uniforms.tDiffuse = { value: options.tDiffuse || null };
  const material = new THREE.ShaderMaterial({
    name: `MirenPost_${def.id}`,
    vertexShader: def.vertexShader,
    fragmentShader: def.fragmentShader,
    uniforms,
    ...materialFlags(def, options),
  });
  material.userData.mirenShader = def.id;
  return material;
}

/** Apply a named preset (or an object of overrides) to an existing material. */
export function applyPreset(material, id, preset) {
  const def = getShader(id);
  applyPresetToUniforms(material.uniforms, def, preset);
  return material;
}

/** Set a single uniform on a material (handles color / vec2 / number). */
export function setUniform(material, name, value) {
  const u = material.uniforms[name];
  if (!u) throw new Error(`[miren-shaders] Material "${material.name}" has no uniform "${name}".`);
  assignUniform(u, value);
  return material;
}

/**
 * One-call post-processing pipeline: renders a scene into an internal WebGLRenderTarget
 * and then runs the chosen post shader over a fullscreen quad.
 *
 *   const fx = new ShaderPostFX(renderer, { shader: 'crt-arcade', preset: 'Arcade' });
 *   renderer.setAnimationLoop((t) => { fx.render(scene, camera, t / 1000); });
 */
export class ShaderPostFX {
  constructor(renderer, options = {}) {
    const { shader = 'crt-arcade', preset, overrides, renderTarget, ...rest } = options;
    this.renderer = renderer;
    this.shaderId = shader;
    this.material = createPostMaterial(shader, { preset, overrides, ...rest });
    this.target = renderTarget || new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this._size = new THREE.Vector2();
    this._ownedTarget = !renderTarget;
    this.setSizeFromRenderer();
  }

  setSizeFromRenderer() {
    const size = this.renderer.getDrawingBufferSize(this._size);
    this.setSize(size.x, size.y);
    return this;
  }

  setSize(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.target.setSize(w, h);
    this.material.uniforms.uResolution.value.set(w, h);
    return this;
  }

  /** Render the scene through the post shader to the screen. */
  render(scene, camera, time = 0, delta = 0) {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(this._size);
    if (this.target.width !== Math.max(1, Math.floor(size.x)) || this.target.height !== Math.max(1, Math.floor(size.y))) {
      this.setSize(size.x, size.y);
    }
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uDeltaTime = this.material.uniforms.uDeltaTime || { value: 0 };
    this.material.uniforms.uDeltaTime.value = delta;
    const prevTarget = r.getRenderTarget();
    const prevAutoClear = r.autoClear;
    r.autoClear = true;
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(prevTarget);
    this.material.uniforms.tDiffuse.value = this.target.texture;
    r.render(this.scene, this.camera);
    r.autoClear = prevAutoClear;
    return this;
  }

  dispose() {
    this.material.dispose();
    this.quad.geometry.dispose();
    if (this._ownedTarget) this.target.dispose();
  }
}

export default SHADERS;
