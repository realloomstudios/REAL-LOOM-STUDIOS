import * as THREE from 'three';
import gsap from 'gsap';
import { acquireSmoothScroll, getSmoothScrollY, smoothScrollTo } from './smoothScroll';

export interface LoomCinemaElements {
  readonly section: HTMLElement;
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly beats: readonly [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  readonly dotButtons: readonly [
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  readonly skipButton: HTMLButtonElement;
}

export interface LoomCinemaController {
  readonly goToBeat: (beatIndex: number) => void;
  readonly scrollToHero: () => void;
  readonly destroy: () => void;
}

interface StoryBeat {
  readonly el: HTMLElement;
  readonly start: number;
  readonly peakIn: number;
  readonly peakOut: number;
  readonly end: number;
  lastAlpha: number;
  lastY: number;
  lastInteractive: boolean | null;
  lastHidden: boolean | null;
}

interface FaceConfig {
  readonly indexTag: string;
  readonly body: string;
  readonly highlight: string;
  readonly footer: string;
  readonly motif: 'threads' | 'weave' | 'architecture' | 'peek';
  readonly tintPrimary: string;
  readonly tintSecondary: string;
}

interface StaticFace {
  readonly texture: THREE.CanvasTexture;
  readonly redraw: () => void;
}

type EmblemBar = readonly [
  x: number,
  y: number,
  w: number,
  h: number,
  zOffset: number,
  isTeal: boolean,
];

interface CubeTileSlot {
  readonly faceIndex: number;
  readonly col: 0 | 1;
  readonly row: 0 | 1;
  readonly localPos: THREE.Vector3;
  readonly localQuat: THREE.Quaternion;
  readonly faceNormal: THREE.Vector3;
}

interface MorphPiece {
  readonly instanceIndex: number;
  readonly skinMesh: THREE.Mesh;
  readonly skinMat: THREE.ShaderMaterial;
  readonly reflSkinMesh: THREE.Mesh;
  readonly reflSkinMat: THREE.ShaderMaterial;
  readonly tile: CubeTileSlot;
  readonly logoLocalPos: THREE.Vector3;
  readonly logoScale: THREE.Vector3;
  readonly isTeal: boolean;
  readonly stagger: number;
  readonly explodeDist: number;
  readonly tumbleAxis: THREE.Vector3;
  readonly tumbleSign: number;
}

// Scroll progress anchors for each clickable pagination dot (centered in each act's dwell plateau)
const BEAT_SCROLL_STOPS = [0.0, 0.35, 0.59, 0.96] as const;

// Exact 24 non-overlapping bars of the REAL LOOM woven mark (all flush on z = 0)
const EMBLEM_3D_BARS: readonly EmblemBar[] = [
  // Outer left corner brackets (non-overlapping L-splits) & center notch
  [12, 4, 14, 10, 0.0, false],
  [12, 14, 8, 18, 0.0, false],
  [12, 48, 8, 7, 0.0, false],
  [12, 69, 8, 17, 0.0, false],
  [12, 86, 14, 10, 0.0, false],
  // Inner vertical charcoal strands
  [30, 4, 10, 28, 0.0, false],
  [30, 48, 10, 48, 0.0, false],
  [44, 4, 4, 10, 0.0, false],
  [44, 86, 4, 10, 0.0, false],
  [52, 4, 10, 28, 0.0, false],
  [52, 48, 10, 7, 0.0, false],
  [52, 69, 10, 27, 0.0, false],
  [66, 86, 4, 10, 0.0, false],
  // Outer right corner brackets (non-overlapping L-splits) & center notch
  [84, 4, 14, 10, 0.0, false],
  [90, 14, 8, 18, 0.0, false],
  [90, 48, 8, 7, 0.0, false],
  [90, 69, 8, 17, 0.0, false],
  [84, 86, 14, 10, 0.0, false],
  // Horizontal charcoal weave segments
  [4, 58, 22, 9, 0.0, false],
  [44, 58, 25, 9, 0.0, false],
  [85, 58, 15, 9, 0.0, false],
  // Signature extruded teal horizontal & continuous vertical strands
  [4, 36, 65, 9, 0.0, true],
  [85, 36, 15, 9, 0.0, true],
  [72, 4, 10, 92, 0.0, true],
];

const SIDE_FACES: readonly FaceConfig[] = [
  {
    indexTag: '01  /  THE BEGINNING',
    body: 'Independent sparks of logic, design, and ambition—suspended in digital space, waiting to converge.',
    highlight: 'logic, design, and ambition',
    footer: 'LOGIC  ·  DESIGN  ·  AMBITION',
    motif: 'threads',
    tintPrimary: 'rgba(22, 171, 164, 0.24)',
    tintSecondary: 'rgba(216, 195, 165, 0.14)',
  },
  {
    indexTag: '02  /  THE CONNECTION',
    body: 'Ideas lock into collaboration as engineering precision, creative direction, and modern technology intertwine.',
    highlight: 'engineering precision,',
    footer: 'PRECISION  ·  COLLABORATION',
    motif: 'weave',
    tintPrimary: 'rgba(22, 171, 164, 0.28)',
    tintSecondary: 'rgba(216, 195, 165, 0.16)',
  },
  {
    indexTag: '03  /  DIGITAL FORMATION',
    body: 'Scalable web applications, intelligent AI workflows, and interactive digital systems taking form in real time.',
    highlight: 'intelligent AI workflows,',
    footer: 'WEB APPS  ·  AI  ·  SYSTEMS',
    motif: 'architecture',
    tintPrimary: 'rgba(22, 171, 164, 0.26)',
    tintSecondary: 'rgba(126, 247, 240, 0.14)',
  },
  {
    indexTag: '04  /  WOVEN INTO FORM',
    body: '',
    highlight: '',
    footer: 'REAL LOOM STUDIOS',
    motif: 'peek',
    tintPrimary: 'rgba(22, 171, 164, 0.28)',
    tintSecondary: 'rgba(216, 195, 165, 0.16)',
  },
];

// Single-draw-call InstancedMesh shader for ALL 24 glossy piano-black / teal blocks + glowing extruded side walls
// Zero PMREM texture fetches, zero PBR clearcoat overhead -> ~0.04ms GPU time!
const INSTANCED_BLOCK_VERTEX = /* glsl */ `
  attribute float aIsTeal;
  attribute float aMuteSideY;

  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vIsTeal;
  varying float vMuteSideY;

  void main() {
    vLocalPos = position;
    vLocalNormal = normal;
    vIsTeal = aIsTeal;
    vMuteSideY = aMuteSideY;

    mat4 fullMat = modelMatrix * instanceMatrix;
    vec4 worldPos = fullMat * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(fullMat) * normal);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const INSTANCED_BLOCK_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSideGlowWeight;
  uniform float uShineWeight;
  uniform vec3 uGlintPos;

  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vIsTeal;
  varying float vMuteSideY;

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(cameraPosition - vWorldPos);

    bool isFrontOrBack = abs(vLocalNormal.z) > 0.5;
    bool isMutedJoint =
      (vMuteSideY > 0.5 && vLocalNormal.y > 0.5) ||
      (vMuteSideY < -0.5 && vLocalNormal.y < -0.5);

    if (!isFrontOrBack && !isMutedJoint) {
      // Luminous pulsing cyan/teal extruded side walls
      float zRim = smoothstep(0.32, 1.0, abs(vLocalPos.z) * 2.0);
      float pulse = 0.9 + 0.1 * sin(uTime * 1.9 + vWorldPos.x * 1.4 + vWorldPos.y * 1.4);
      float facing = 0.72 + 0.28 * abs(dot(n, v));

      vec3 coreCol = mix(vec3(0.086, 0.671, 0.643), vec3(0.294, 0.957, 0.922), vIsTeal);
      vec3 edgeCol = mix(vec3(0.494, 0.988, 0.957), vec3(0.949, 1.0, 0.992), vIsTeal);
      vec3 unlitSide = vec3(0.10, 0.12, 0.13);
      vec3 glowCol = mix(coreCol, edgeCol, zRim * 0.82) * (1.36 * pulse * facing);

      gl_FragColor = vec4(mix(unlitSide, glowCol, uSideGlowWeight), 1.0);
      return;
    }

    // Glossy piano-black (#131417) or rich jewel brand teal (#16ABA4) front/back face
    vec3 baseCol = mix(vec3(0.055, 0.058, 0.068), vec3(0.086, 0.671, 0.643), vIsTeal);

    // Analytical studio key & subtle fill lighting
    vec3 keyDir = normalize(vec3(0.42, 0.56, 0.72));
    vec3 fillDir = normalize(vec3(-0.55, -0.25, 0.80));
    float keyDiff = max(dot(n, keyDir), 0.0);
    float fillDiff = max(dot(n, fillDir), 0.0);
    vec3 lit = baseCol * (0.48 + keyDiff * 0.62 + fillDiff * 0.18);

    // Analytical liquid-glass studio softbox strip reflections (reflect vector vs. 3 overhead/diagonal strips)
    vec3 r = reflect(-v, n);
    float stripTop = smoothstep(0.76, 0.96, dot(r, normalize(vec3(0.24, 0.64, 0.73))));
    float stripDiag = smoothstep(0.80, 0.97, dot(r, normalize(vec3(-0.62, 0.28, 0.73))));
    float stripRight = smoothstep(0.82, 0.97, dot(r, normalize(vec3(0.68, -0.14, 0.72))));

    vec3 softboxSpec =
      vec3(0.98, 0.96, 0.92) * stripTop * 0.72 +
      vec3(0.88, 0.80, 0.68) * stripDiag * 0.48 +
      vec3(0.95, 0.96, 0.98) * stripRight * 0.42;

    // Live sweeping studio specular glint gliding across the clearcoat faces in Act 4
    vec3 glintVec = uGlintPos - vWorldPos;
    float glintDist = length(glintVec);
    vec3 glintDir = glintVec / max(0.001, glintDist);
    vec3 halfVec = normalize(glintDir + v);
    float glintSpec = pow(max(dot(n, halfVec), 0.0), 42.0);
    float glintAtten = 1.0 / (1.0 + 0.09 * glintDist * glintDist);
    vec3 glintCol = vec3(1.0, 0.98, 0.94) * glintSpec * glintAtten * 1.45 * uShineWeight;

    // Subtle crisp clearcoat grazing Fresnel
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 clearcoatRim = vec3(0.85, 0.88, 0.90) * fresnel * 0.24;

    // Subtle self-luminance on teal weave bars so brand teal stays vibrant
    vec3 tealEmissive = vec3(0.086, 0.671, 0.643) * 0.22 * vIsTeal;

    vec3 finalCol = lit + tealEmissive + softboxSpec * mix(0.85, 0.55, vIsTeal) + glintCol + clearcoatRim;
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

// Single-draw-call InstancedMesh shader for ALL 24 reflected solid logo blocks
const INSTANCED_REFL_VERTEX = /* glsl */ `
  attribute float aIsTeal;
  attribute float aOpacity;

  varying float vWorldY;
  varying float vIsTeal;
  varying float vOpacity;

  void main() {
    vIsTeal = aIsTeal;
    vOpacity = aOpacity;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldY = worldPos.y;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const INSTANCED_REFL_FRAGMENT = /* glsl */ `
  uniform float uFloorY;

  varying float vWorldY;
  varying float vIsTeal;
  varying float vOpacity;

  void main() {
    float verticalFade = smoothstep(uFloorY - 2.3, uFloorY - 0.05, vWorldY);
    float alpha = verticalFade * verticalFade * vOpacity;
    if (alpha < 0.005) discard;
    vec3 col = mix(vec3(0.045, 0.048, 0.058), vec3(0.086, 0.671, 0.643), vIsTeal);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Solid 3D beveled architectural backing plaque behind the 24 raised REAL LOOM bars
// Fills all open gaps with a warm satin champagne-stone surface + glowing teal outer rim
const PLAQUE_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vLocalPos = position;
    vLocalNormal = normal;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const PLAQUE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSideGlowWeight;
  uniform vec2 uHalfSize;
  uniform vec3 uGlintPos;

  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    if (uOpacity < 0.005) discard;

    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(cameraPosition - vWorldPos);
    vec3 ln = normalize(vLocalNormal);

    // Outer side wall rim: dark titanium with pulsing cyan/teal core glow
    if (abs(ln.z) < 0.18) {
      float pulse = 0.92 + 0.08 * sin(uTime * 1.9 + vWorldPos.x * 1.2 + vWorldPos.y * 1.2);
      float rimBand = smoothstep(0.02, 0.07, abs(vLocalPos.z + 0.158));
      vec3 darkMetal = vec3(0.11, 0.125, 0.135);
      vec3 tealRim = mix(vec3(0.45, 0.96, 0.93), vec3(0.086, 0.671, 0.643), rimBand) * (1.28 * pulse);
      vec3 col = mix(darkMetal, tealRim, uSideGlowWeight);
      gl_FragColor = vec4(col, uOpacity);
      return;
    }

    // Back face: clean matte obsidian finish
    if (ln.z < -0.82) {
      gl_FragColor = vec4(vec3(0.085, 0.092, 0.102), uOpacity);
      return;
    }

    // Normalized coordinates in [-1, 1] across the plaque face
    vec2 pUv = vLocalPos.xy / uHalfSize;
    float radial = clamp(length(pUv * vec2(0.92, 0.95)), 0.0, 1.25);

    // Satin warm champagne-paper / architectural stone base (high contrast behind glossy piano-black bars)
    vec3 centerStone = vec3(0.845, 0.808, 0.742);
    vec3 edgeStone = vec3(0.625, 0.594, 0.546);
    vec3 baseCol = mix(centerStone, edgeStone, smoothstep(0.08, 1.15, radial));

    // Ultra-subtle woven architectural linen grain (zero texture overhead)
    float weaveGrain =
      sin(vLocalPos.x * 78.0) * 0.009 +
      sin(vLocalPos.y * 78.0) * 0.009;
    baseCol += vec3(weaveGrain);

    // Soft teal ambient bounce light spilling subtly along the teal cross strands
    float tealHoriz = exp(-pow((pUv.y - 0.19) * 5.2, 2.0));
    float tealVert = exp(-pow((pUv.x - 0.48) * 5.2, 2.0));
    float tealBounce = clamp(tealHoriz + tealVert, 0.0, 1.0) * 0.14 * uSideGlowWeight;
    baseCol = mix(baseCol, vec3(0.55, 0.88, 0.86), tealBounce);

    // Crisp recessed architectural hairline border just inside the chamfer
    float edgeBox = max(abs(pUv.x), abs(pUv.y));
    float hairline = smoothstep(0.935, 0.945, edgeBox) * (1.0 - smoothstep(0.950, 0.960, edgeBox));
    baseCol = mix(baseCol, vec3(0.18, 0.34, 0.34), hairline * 0.28);

    // Chamfered 45-degree metallic bevel catches bright highlight + subtle cyan edge
    float isBevel = 1.0 - smoothstep(0.84, 0.96, ln.z);

    // Analytical studio key & fill lighting
    vec3 keyDir = normalize(vec3(0.42, 0.56, 0.72));
    vec3 fillDir = normalize(vec3(-0.55, -0.25, 0.80));
    float keyDiff = max(dot(n, keyDir), 0.0);
    float fillDiff = max(dot(n, fillDir), 0.0);
    vec3 lit = baseCol * (0.56 + keyDiff * 0.44 + fillDiff * 0.14);

    // Silky satin sheen gliding with the live sweeping studio glint
    vec3 glintVec = uGlintPos - vWorldPos;
    float glintDist = length(glintVec);
    vec3 glintDir = glintVec / max(0.001, glintDist);
    vec3 halfVec = normalize(glintDir + v);
    float satinSpec = pow(max(dot(n, halfVec), 0.0), mix(14.0, 36.0, isBevel));
    float glintAtten = 1.0 / (1.0 + 0.08 * glintDist * glintDist);
    vec3 specCol = vec3(1.0, 0.98, 0.94) * satinSpec * glintAtten * mix(0.32, 0.85, isBevel);

    // Crisp teal edge kiss on chamfered outer bezel
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 bevelTint = vec3(0.32, 0.86, 0.83) * (isBevel * 0.28 + fresnel * 0.14) * uSideGlowWeight;

    gl_FragColor = vec4(lit + specCol + bevelTint, uOpacity);
  }
`;

// Matching floor reflection shader for the solid 3D backing plaque
const REFL_PLAQUE_VERTEX = /* glsl */ `
  varying float vWorldY;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldY = worldPos.y;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const REFL_PLAQUE_FRAGMENT = /* glsl */ `
  uniform float uFloorY;
  uniform float uOpacity;

  varying float vWorldY;

  void main() {
    float verticalFade = smoothstep(uFloorY - 2.3, uFloorY - 0.05, vWorldY);
    float alpha = verticalFade * verticalFade * 0.22 * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(vec3(0.56, 0.53, 0.48), alpha);
  }
`;

// GPU-accelerated cube face skin shader
const SKIN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKIN_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    vec3 n = normalize(vWorldNormal);
    vec3 lightDir = normalize(vec3(0.42, 0.55, 0.72));
    float diff = 0.86 + 0.18 * max(dot(n, lightDir), 0.0);

    float diag = vUv.x * 0.78 + vUv.y * 0.62;
    float sweepPos = fract(uTime * 0.12) * 2.2 - 0.5;
    float sheen = exp(-pow((diag - sweepPos) * 5.5, 2.0)) * 0.075;

    float fresnel = pow(1.0 - max(dot(n, normalize(vViewDir)), 0.0), 3.0);
    vec3 rimGlow = vec3(0.086, 0.671, 0.643) * fresnel * (0.14 + 0.04 * sin(uTime * 1.2));

    vec3 color = tex.rgb * diff + vec3(0.45, 0.92, 0.89) * sheen + rimGlow;
    gl_FragColor = vec4(color, uOpacity);
  }
`;

// Subtle undulating dotted particle-wave ribbon behind the cube & emblem
const WAVE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aPhase;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float wave1 = sin(pos.x * 0.72 + uTime * 0.5 + aPhase) * 0.48;
    float wave2 = cos(pos.z * 0.85 - uTime * 0.38 + pos.x * 0.35) * 0.32;
    pos.y += wave1 + wave2;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float edgeFade = 1.0 - smoothstep(2.4, 5.2, abs(pos.x));
    float crest = 0.5 + 0.5 * sin(pos.x * 0.72 + uTime * 0.5 + aPhase);
    gl_PointSize = (1.6 + crest * 1.35) * uPixelRatio;

    vColor = aColor;
    vAlpha = edgeFade * (0.2 + crest * 0.3);
  }
`;

const WAVE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacityScale;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d2 = dot(c, c);
    if (d2 > 0.25) discard;
    float soft = exp(-d2 * 16.0);
    gl_FragColor = vec4(vColor, soft * vAlpha * uOpacityScale);
  }
`;

// World-space vertical mirror reflection shader for textured cube skins
const REFL_SKIN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vWorldY;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldY = worldPos.y;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const REFL_SKIN_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFloorY;
  uniform float uOpacityScale;

  varying vec2 vUv;
  varying float vWorldY;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float verticalFade = smoothstep(uFloorY - 2.3, uFloorY - 0.05, vWorldY);
    float alpha = verticalFade * verticalFade * 0.38 * uOpacityScale;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(tex.rgb * 0.92, alpha);
  }
`;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function getNavHeight(): number {
  const navbar = document.querySelector<HTMLElement>('[data-navbar]');
  return navbar?.getBoundingClientRect().height || 72;
}

function drawEmblemMark(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  size: number
): void {
  const scale = size / 100;
  const originX = centerX - size / 2;
  const originY = centerY - size / 2;

  ctx.save();
  for (const [x, y, w, h, _zOff, isTeal] of EMBLEM_3D_BARS) {
    const rx = originX + x * scale;
    const ry = originY + y * scale;
    const rw = w * scale;
    const rh = h * scale;

    if (isTeal) {
      ctx.fillStyle = '#16ABA4';
      ctx.shadowColor = 'rgba(22, 171, 164, 0.55)';
      ctx.shadowBlur = 12;
      ctx.fillRect(rx, ry, rw, rh);
    } else {
      ctx.fillStyle = '#2B2D32';
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(243, 240, 233, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);
    }
  }
  ctx.restore();
}

function drawCornerBrackets(ctx: CanvasRenderingContext2D, size: number): void {
  const pad = 42;
  const arm = 26;
  ctx.save();
  ctx.strokeStyle = 'rgba(243, 240, 233, 0.1)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  ctx.strokeStyle = 'rgba(22, 171, 164, 0.78)';
  ctx.lineWidth = 3;
  const corners: ReadonlyArray<readonly [number, number, number, number]> = [
    [pad, pad, 1, 1],
    [size - pad, pad, -1, 1],
    [pad, size - pad, 1, -1],
    [size - pad, size - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * arm);
    ctx.stroke();
  }
  ctx.restore();
}

function wrapStyledParagraph(
  ctx: CanvasRenderingContext2D,
  text: string,
  highlight: string,
  maxWidth: number
): Array<Array<{ readonly word: string; readonly accented: boolean }>> {
  const hlStart = highlight ? text.indexOf(highlight) : -1;
  const hlEnd = hlStart >= 0 ? hlStart + highlight.length : -1;

  const tokens: Array<{ readonly word: string; readonly accented: boolean }> = [];
  let cursor = 0;
  for (const raw of text.split(' ')) {
    const start = text.indexOf(raw, cursor);
    const end = start + raw.length;
    cursor = end;
    const accented = hlStart >= 0 && start < hlEnd && end > hlStart;
    tokens.push({ word: raw, accented });
  }

  const lines: Array<Array<{ readonly word: string; readonly accented: boolean }>> = [];
  let currentLine: Array<{ readonly word: string; readonly accented: boolean }> = [];
  let currentWidth = 0;
  const spaceW = ctx.measureText(' ').width;

  for (const token of tokens) {
    const wordW = ctx.measureText(token.word).width;
    const nextW = currentLine.length === 0 ? wordW : currentWidth + spaceW + wordW;
    if (nextW > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [token];
      currentWidth = wordW;
    } else {
      currentLine.push(token);
      currentWidth = nextW;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);
  return lines;
}

function drawStyledParagraph(
  ctx: CanvasRenderingContext2D,
  text: string,
  highlight: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number
): void {
  ctx.save();
  ctx.font = `600 ${fontSize}px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const lines = wrapStyledParagraph(ctx, text, highlight, maxWidth);
  const spaceW = ctx.measureText(' ').width;
  const totalHeight = (lines.length - 1) * lineHeight;
  const startY = centerY - totalHeight / 2;

  lines.forEach((line, lineIdx) => {
    let lineW = 0;
    line.forEach((tok, i) => {
      lineW += ctx.measureText(tok.word).width + (i > 0 ? spaceW : 0);
    });

    let x = centerX - lineW / 2;
    const y = startY + lineIdx * lineHeight;

    line.forEach((tok, i) => {
      if (i > 0) x += spaceW;
      ctx.fillStyle = tok.accented ? '#D8C3A5' : '#F3F0E9';
      ctx.shadowColor = tok.accented ? 'rgba(216, 195, 165, 0.25)' : 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 12;
      ctx.fillText(tok.word, x, y);
      x += ctx.measureText(tok.word).width;
    });
  });

  ctx.shadowBlur = 0;
  ctx.restore();
}

function createSideFace(config: FaceConfig, maxAnisotropy: number, resolution: number): StaticFace {
  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for cube face texture.');
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const redraw = (): void => {
    const S = resolution;
    ctx.clearRect(0, 0, S, S);

    const baseGrad = ctx.createLinearGradient(0, 0, S, S);
    baseGrad.addColorStop(0, '#13151A');
    baseGrad.addColorStop(0.55, '#191B20');
    baseGrad.addColorStop(1, '#101216');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, S, S);

    const aura1 = ctx.createRadialGradient(S * 0.28, S * 0.3, 10, S * 0.28, S * 0.3, S * 0.64);
    aura1.addColorStop(0, config.tintPrimary);
    aura1.addColorStop(1, 'rgba(20, 20, 22, 0)');
    ctx.fillStyle = aura1;
    ctx.fillRect(0, 0, S, S);

    const aura2 = ctx.createRadialGradient(S * 0.74, S * 0.72, 10, S * 0.74, S * 0.72, S * 0.56);
    aura2.addColorStop(0, config.tintSecondary);
    aura2.addColorStop(1, 'rgba(20, 20, 22, 0)');
    ctx.fillStyle = aura2;
    ctx.fillRect(0, 0, S, S);

    ctx.save();
    if (config.motif === 'threads') {
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        const yBase = S * (0.2 + i * 0.1);
        ctx.strokeStyle =
          i % 3 === 0 ? 'rgba(216, 195, 165, 0.22)' : 'rgba(22, 171, 164, 0.26)';
        ctx.lineWidth = i % 3 === 0 ? 1.5 : 2;
        for (let x = 0; x <= S; x += 24) {
          const y = yBase + Math.sin(x * 0.009 + i * 0.9) * 32 + Math.cos(x * 0.005 + i) * 16;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (config.motif === 'weave') {
      const step = S / 8;
      ctx.lineWidth = 1.5;
      for (let i = 1; i < 8; i++) {
        const shift = Math.sin(i * 0.7) * 12;
        ctx.strokeStyle = 'rgba(22, 171, 164, 0.2)';
        ctx.beginPath();
        ctx.moveTo(i * step + shift, 48);
        ctx.lineTo(i * step - shift, S - 48);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(216, 195, 165, 0.14)';
        ctx.beginPath();
        ctx.moveTo(48, i * step - shift);
        ctx.lineTo(S - 48, i * step + shift);
        ctx.stroke();
      }
      for (let k = 0; k < 6; k++) {
        const px = S * (0.2 + ((k * 0.17) % 0.65));
        const py = S * (0.22 + ((k * 0.23) % 0.58));
        ctx.fillStyle = k % 2 === 0 ? 'rgba(126, 247, 240, 0.65)' : 'rgba(216, 195, 165, 0.55)';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (config.motif === 'architecture') {
      const grid = S / 10;
      ctx.strokeStyle = 'rgba(243, 240, 233, 0.065)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo(i * grid, 44);
        ctx.lineTo(i * grid, S - 44);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(44, i * grid);
        ctx.lineTo(S - 44, i * grid);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(22, 171, 164, 0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(S * 0.5, S * 0.5, S * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(216, 195, 165, 0.22)';
      ctx.strokeRect(S * 0.24, S * 0.24, S * 0.52, S * 0.52);
    } else {
      const grid = S / 8;
      ctx.strokeStyle = 'rgba(22, 171, 164, 0.16)';
      ctx.lineWidth = 1.5;
      for (let i = 1; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(i * grid, 48);
        ctx.lineTo(i * grid, S - 48);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(48, i * grid);
        ctx.lineTo(S - 48, i * grid);
        ctx.stroke();
      }
      drawEmblemMark(ctx, S / 2, S / 2, S * 0.34);
    }
    ctx.restore();

    drawCornerBrackets(ctx, S);

    if (config.motif !== 'peek') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = '#D8C3A5';
      ctx.font = `700 ${Math.round(S * 0.027)}px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(config.indexTag, S / 2, S * 0.16);

      drawStyledParagraph(
        ctx,
        config.body,
        config.highlight,
        S / 2,
        S * 0.48,
        S * 0.74,
        Math.round(S * 0.046),
        Math.round(S * 0.068)
      );

      ctx.fillStyle = 'rgba(22, 171, 164, 0.55)';
      ctx.fillRect(S * 0.42, S * 0.78, S * 0.16, 2);

      ctx.fillStyle = '#C9C5BC';
      ctx.font = `600 ${Math.round(S * 0.024)}px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(config.footer, S / 2, S * 0.85);
      ctx.restore();
    }

    texture.needsUpdate = true;
  };

  redraw();
  return { texture, redraw };
}

function createCapFace(isTop: boolean, maxAnisotropy: number, resolution: number): StaticFace {
  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for cube cap texture.');
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const redraw = (): void => {
    const S = resolution;
    ctx.clearRect(0, 0, S, S);

    const bg = ctx.createRadialGradient(S * 0.5, S * 0.5, 20, S * 0.5, S * 0.5, S * 0.72);
    bg.addColorStop(0, isTop ? '#1A2628' : '#15161B');
    bg.addColorStop(1, '#0F1115');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    const grid = S / 8;
    ctx.fillStyle = 'rgba(22, 171, 164, 0.28)';
    for (let x = 1; x < 8; x++) {
      for (let y = 1; y < 8; y++) {
        ctx.globalAlpha = 0.22 + ((x + y) % 3) * 0.08;
        ctx.fillRect(x * grid - 1.5, y * grid - 1.5, 3, 3);
      }
    }
    ctx.globalAlpha = 1;

    drawCornerBrackets(ctx, S);

    if (isTop) {
      drawEmblemMark(ctx, S / 2, S / 2, S * 0.36);
    }

    texture.needsUpdate = true;
  };

  redraw();
  return { texture, redraw };
}

function createQuadrantPlaneGeometry(col: 0 | 1, row: 0 | 1): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1);
  const uv = geo.attributes.uv;
  const u0 = col * 0.5;
  const v0 = row * 0.5;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

function createRoundedPlaqueGeometry(
  outerWidth: number,
  outerHeight: number,
  cornerRadius: number,
  extrudeDepth: number,
  bevelSize: number,
  bevelThickness: number,
  frontFaceZ: number
): THREE.ExtrudeGeometry {
  const w = outerWidth - bevelSize * 2;
  const h = outerHeight - bevelSize * 2;
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(cornerRadius, hw * 0.4, hh * 0.4);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments: 8,
  });

  // Position front flat face cleanly at frontFaceZ (seated tightly behind raised bars with zero z-fighting)
  geo.translate(0, 0, frontFaceZ - (extrudeDepth + bevelThickness));
  geo.computeVertexNormals();
  return geo;
}

function buildCubeTileSlots(cubeSize: number, tileThickness: number): CubeTileSlot[] {
  const half = cubeSize / 2;
  const quarter = cubeSize / 4;
  const faceCenterOffset = half - tileThickness / 2;

  const faceSpecs: ReadonlyArray<{
    readonly euler: THREE.Euler;
    readonly normal: THREE.Vector3;
  }> = [
    { euler: new THREE.Euler(0, 0, 0), normal: new THREE.Vector3(0, 0, 1) },
    { euler: new THREE.Euler(0, Math.PI / 2, 0), normal: new THREE.Vector3(1, 0, 0) },
    { euler: new THREE.Euler(0, Math.PI, 0), normal: new THREE.Vector3(0, 0, -1) },
    { euler: new THREE.Euler(0, -Math.PI / 2, 0), normal: new THREE.Vector3(-1, 0, 0) },
    { euler: new THREE.Euler(-Math.PI / 2, 0, 0), normal: new THREE.Vector3(0, 1, 0) },
    { euler: new THREE.Euler(Math.PI / 2, 0, 0), normal: new THREE.Vector3(0, -1, 0) },
  ];

  const slots: CubeTileSlot[] = [];
  faceSpecs.forEach((spec, faceIndex) => {
    const faceQuat = new THREE.Quaternion().setFromEuler(spec.euler);
    const cols: readonly (0 | 1)[] = [0, 1];
    const rows: readonly (0 | 1)[] = [0, 1];
    for (const row of rows) {
      for (const col of cols) {
        const localInFace = new THREE.Vector3(
          (col === 0 ? -1 : 1) * quarter,
          (row === 0 ? -1 : 1) * quarter,
          faceCenterOffset
        );
        const localPos = localInFace.applyQuaternion(faceQuat);
        slots.push({
          faceIndex,
          col,
          row,
          localPos,
          localQuat: faceQuat.clone(),
          faceNormal: spec.normal.clone(),
        });
      }
    }
  });

  return slots;
}

function pairTilesToBars(
  tiles: readonly CubeTileSlot[],
  bars: readonly EmblemBar[],
  unit: number
): Array<{ readonly tile: CubeTileSlot; readonly bar: EmblemBar; readonly barIndex: number }> {
  const breakCubeQuat = new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(0.27, 0, 0))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI - 0.26, 0)));

  const tileWorldAtBreak = tiles.map((t) => t.localPos.clone().applyQuaternion(breakCubeQuat));

  const barIndices = bars.map((_, i) => i).sort((a, b) => Number(bars[b][5]) - Number(bars[a][5]));
  const usedTiles = new Set<number>();
  const paired: Array<{ readonly tile: CubeTileSlot; readonly bar: EmblemBar; readonly barIndex: number }> = [];

  for (const barIndex of barIndices) {
    const bar = bars[barIndex];
    const [x, y, w, h, zOff] = bar;
    const barPos = new THREE.Vector3((x + w / 2 - 50) * unit, -(y + h / 2 - 50) * unit, zOff);

    let bestTileIdx = -1;
    let bestScore = Infinity;
    for (let ti = 0; ti < tiles.length; ti++) {
      if (usedTiles.has(ti)) continue;
      const distSq = tileWorldAtBreak[ti].distanceToSquared(barPos);
      const frontBonus = bar[5] && tileWorldAtBreak[ti].z > 0 ? -0.9 : 0;
      const score = distSq + frontBonus;
      if (score < bestScore) {
        bestScore = score;
        bestTileIdx = ti;
      }
    }
    usedTiles.add(bestTileIdx);
    paired.push({ tile: tiles[bestTileIdx], bar, barIndex });
  }

  return paired;
}

function computeCubeTurnIndex(p: number): number {
  const step1 = smootherstep(0.13, 0.32, p);
  const step2 = smootherstep(0.39, 0.58, p);
  return step1 + step2;
}

function disposeObjectResources(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if ('geometry' in obj && obj.geometry instanceof THREE.BufferGeometry) {
      if (!disposedGeometries.has(obj.geometry)) {
        disposedGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
    }

    if ('material' in obj && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (mat instanceof THREE.Material && !disposedMaterials.has(mat)) {
          disposedMaterials.add(mat);
          if ('map' in mat && mat.map instanceof THREE.Texture && !disposedTextures.has(mat.map)) {
            disposedTextures.add(mat.map);
            mat.map.dispose();
          }
          if (mat instanceof THREE.ShaderMaterial && mat.uniforms?.uMap?.value instanceof THREE.Texture) {
            const tex = mat.uniforms.uMap.value;
            if (!disposedTextures.has(tex)) {
              disposedTextures.add(tex);
              tex.dispose();
            }
          }
          mat.dispose();
        }
      });
    }
  });
}

export function initLoomCinema(elements: LoomCinemaElements): LoomCinemaController {
  const { section, stage, canvas, beats: beatEls, dotButtons, skipButton } = elements;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 767px)').matches;

  const beats: StoryBeat[] = [
    { el: beatEls[0], start: -0.02, peakIn: 0.0, peakOut: 0.17, end: 0.25, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
    { el: beatEls[1], start: 0.23, peakIn: 0.3, peakOut: 0.43, end: 0.5, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
    { el: beatEls[2], start: 0.48, peakIn: 0.55, peakOut: 0.67, end: 0.74, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
    { el: beatEls[3], start: 0.74, peakIn: 0.85, peakOut: 1.02, end: 1.08, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
  ];

  const releaseSmoothScroll = acquireSmoothScroll();

  // Cached layout geometry — NEVER queried inside the animation frame loop (zero forced synchronous layout!)
  let cachedNavH = getNavHeight();
  let cachedSectionStartY = 0;
  let cachedScrollable = 1;

  const syncSectionMetrics = (): void => {
    cachedNavH = getNavHeight();
    cachedSectionStartY = Math.max(
      0,
      section.getBoundingClientRect().top + window.scrollY - cachedNavH
    );
    cachedScrollable = Math.max(1, section.offsetHeight - window.innerHeight + cachedNavH);
  };
  syncSectionMetrics();

  let activeDotIndex = prefersReducedMotion ? 3 : 0;
  const syncActiveDot = (idx: number): void => {
    if (idx === activeDotIndex) return;
    activeDotIndex = idx;
    // Direct DOM dot toggle: ZERO React re-renders during scroll!
    for (let i = 0; i < dotButtons.length; i++) {
      const active = i === idx;
      dotButtons[i].classList.toggle('loom-cinema__dot--active', active);
      dotButtons[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };

  let lastSkipAlpha = -1;
  let lastSkipInteractive: boolean | null = null;

  const goToBeat = (beatIndex: number): void => {
    const stop = BEAT_SCROLL_STOPS[beatIndex];
    if (stop === undefined) return;
    syncSectionMetrics();
    smoothScrollTo(Math.round(cachedSectionStartY + cachedScrollable * stop), { duration: 1.25 });
  };

  const scrollToHero = (): void => {
    const heroEl = document.getElementById('home');
    if (!heroEl) return;
    const navH = getNavHeight();
    const targetY = Math.max(
      0,
      Math.round(heroEl.getBoundingClientRect().top + window.scrollY - navH)
    );
    smoothScrollTo(targetY, {
      duration: 1.15,
      onComplete: () => {
        heroEl.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
      },
    });
  };

  const updateBeatsUI = (p: number): void => {
    if (prefersReducedMotion) return;

    let dominantBeat = 0;
    let maxAlpha = -1;

    for (let idx = 0; idx < beats.length; idx++) {
      const b = beats[idx];
      let alpha = 0;
      if (p >= b.start && p <= b.end) {
        if (p < b.peakIn) {
          alpha = smootherstep(b.start, b.peakIn, p);
        } else if (p <= b.peakOut) {
          alpha = 1;
        } else {
          alpha = 1 - smootherstep(b.peakOut, b.end, p);
        }
      }

      if (alpha > maxAlpha) {
        maxAlpha = alpha;
        dominantBeat = idx;
      }

      const yOffset = p < b.peakIn ? (1 - alpha) * 18 : -(1 - alpha) * 12;

      if (Math.abs(alpha - b.lastAlpha) > 0.0005) {
        b.lastAlpha = alpha;
        b.el.style.opacity = alpha.toFixed(3);
      }
      if (Math.abs(yOffset - b.lastY) > 0.05) {
        b.lastY = yOffset;
        b.el.style.transform = `translate3d(0, ${yOffset.toFixed(2)}px, 0)`;
      }
      const interactive = alpha > 0.45;
      if (interactive !== b.lastInteractive) {
        b.lastInteractive = interactive;
        b.el.style.pointerEvents = interactive ? 'auto' : 'none';
      }
      const hidden = alpha < 0.2;
      if (hidden !== b.lastHidden) {
        b.lastHidden = hidden;
        b.el.setAttribute('aria-hidden', hidden ? 'true' : 'false');
      }
    }

    syncActiveDot(dominantBeat);

    const skipAlpha = 1 - smootherstep(0.74, 0.88, p);
    if (Math.abs(skipAlpha - lastSkipAlpha) > 0.001) {
      lastSkipAlpha = skipAlpha;
      skipButton.style.opacity = skipAlpha.toFixed(3);
    }
    const skipInteractive = skipAlpha > 0.15;
    if (skipInteractive !== lastSkipInteractive) {
      lastSkipInteractive = skipInteractive;
      skipButton.style.pointerEvents = skipInteractive ? 'auto' : 'none';
    }
  };

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    // Opaque canvas (alpha: false) enables zero-copy hardware DirectComposition overlay in Chromium!
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    updateBeatsUI(prefersReducedMotion ? 0.96 : 0);
    return { goToBeat, scrollToHero, destroy: () => releaseSmoothScroll() };
  }

  const getStageSize = (): { width: number; height: number } => ({
    width: Math.max(1, stage.clientWidth || 520),
    height: Math.max(1, stage.clientHeight || 520),
  });

  const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
  const initialSize = getStageSize();
  renderer.setClearColor(0x141416, 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(initialSize.width, initialSize.height, false);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    isMobile ? 42 : 36,
    initialSize.width / initialSize.height,
    0.1,
    100
  );
  camera.position.set(0, 0.35, isMobile ? 8.2 : 8.1);
  camera.lookAt(0, -0.32, 0);

  // 1. Subtle Ambient Stage Glow (replaces CSS gradient compositing so the opaque canvas blends seamlessly with #141416)
  const ambientGlowCanvas = document.createElement('canvas');
  ambientGlowCanvas.width = 256;
  ambientGlowCanvas.height = 256;
  const ambCtx = ambientGlowCanvas.getContext('2d');
  if (ambCtx) {
    const g = ambCtx.createRadialGradient(128, 128, 8, 128, 128, 122);
    g.addColorStop(0.0, 'rgba(22, 171, 164, 0.14)');
    g.addColorStop(0.45, 'rgba(216, 195, 165, 0.05)');
    g.addColorStop(1.0, 'rgba(20, 20, 22, 0)');
    ambCtx.fillStyle = g;
    ambCtx.fillRect(0, 0, 256, 256);
  }
  const ambientBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(7.8, 7.8),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(ambientGlowCanvas),
      transparent: true,
      depthWrite: false,
    })
  );
  ambientBackdrop.position.set(0, 0.05, -4.2);
  scene.add(ambientBackdrop);

  // 2. Subtle Undulating Particle-Mesh Wave Ribbon in Background
  const waveCols = isMobile ? 36 : 56;
  const waveRows = isMobile ? 12 : 16;
  const waveCount = waveCols * waveRows;
  const wavePos = new Float32Array(waveCount * 3);
  const wavePhase = new Float32Array(waveCount);
  const waveCol = new Float32Array(waveCount * 3);
  const colTeal = new THREE.Color(0x16aba4);
  const colAqua = new THREE.Color(0x7ef7f0);
  const colBeige = new THREE.Color(0xd8c3a5);

  let waveIdx = 0;
  for (let r = 0; r < waveRows; r++) {
    const v = r / (waveRows - 1) - 0.5;
    for (let c = 0; c < waveCols; c++) {
      const u = c / (waveCols - 1) - 0.5;
      const i3 = waveIdx * 3;
      wavePos[i3] = u * 9.8;
      wavePos[i3 + 1] = -0.35 + v * 2.2;
      wavePos[i3 + 2] = -3.4 + v * 2.8;
      wavePhase[waveIdx] = r * 0.28 + c * 0.06;

      const mixCol = r % 5 === 0 ? colBeige : c % 3 === 0 ? colAqua : colTeal;
      waveCol[i3] = mixCol.r;
      waveCol[i3 + 1] = mixCol.g;
      waveCol[i3 + 2] = mixCol.b;
      waveIdx++;
    }
  }

  const waveGeo = new THREE.BufferGeometry();
  waveGeo.setAttribute('position', new THREE.BufferAttribute(wavePos, 3));
  waveGeo.setAttribute('aPhase', new THREE.BufferAttribute(wavePhase, 1));
  waveGeo.setAttribute('aColor', new THREE.BufferAttribute(waveCol, 3));

  const waveUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uOpacityScale: { value: 1.0 },
  };
  const wavePoints = new THREE.Points(
    waveGeo,
    new THREE.ShaderMaterial({
      uniforms: waveUniforms,
      vertexShader: WAVE_VERTEX_SHADER,
      fragmentShader: WAVE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(wavePoints);

  // 3. Pre-baked 1024px Cube Face Textures (uploaded ONCE, animated on GPU!)
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const faceRes = isMobile ? 512 : 1024;

  const faceAct1 = createSideFace(SIDE_FACES[0], maxAniso, faceRes);
  const faceAct2 = createSideFace(SIDE_FACES[1], maxAniso, faceRes);
  const faceAct3 = createSideFace(SIDE_FACES[2], maxAniso, faceRes);
  const facePeek = createSideFace(SIDE_FACES[3], maxAniso, faceRes);
  const faceTop = createCapFace(true, maxAniso, faceRes);
  const faceBottom = createCapFace(false, maxAniso, faceRes);

  const orderedFaces: readonly StaticFace[] = [
    faceAct1,
    faceAct2,
    faceAct3,
    facePeek,
    faceTop,
    faceBottom,
  ];

  // 4. Unified 24-Piece Fracturing Cube -> 2-Draw-Call InstancedMesh Piano-Black & Teal 3D Emblem!
  const cubeSize = 2.65;
  const tileThickness = 0.036;
  const tileSize = cubeSize / 2;
  const yFloor = -1.62;
  const UNIT = 0.033;

  const reflectionRoot = new THREE.Group();
  reflectionRoot.position.y = yFloor * 2;
  reflectionRoot.scale.set(1, -1, 1);
  scene.add(reflectionRoot);

  const seamBoxGeo = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
  const seamEdgesGeo = new THREE.EdgesGeometry(seamBoxGeo);
  seamBoxGeo.dispose();
  const primaryEdgeMat = new THREE.LineBasicMaterial({
    color: 0x5af3eb,
    transparent: true,
    opacity: 0.88,
  });
  const outerSeamBoxGeo = new THREE.BoxGeometry(
    cubeSize * 1.012,
    cubeSize * 1.012,
    cubeSize * 1.012
  );
  const outerSeamEdgesGeo = new THREE.EdgesGeometry(outerSeamBoxGeo);
  outerSeamBoxGeo.dispose();
  const outerEdgeMat = new THREE.LineBasicMaterial({
    color: 0x16aba4,
    transparent: true,
    opacity: 0.34,
  });
  const reflEdgeMat = new THREE.LineBasicMaterial({
    color: 0x16aba4,
    transparent: true,
    opacity: 0.2,
  });

  const cubeSeamGroup = new THREE.Group();
  cubeSeamGroup.add(
    new THREE.LineSegments(seamEdgesGeo, primaryEdgeMat),
    new THREE.LineSegments(outerSeamEdgesGeo, outerEdgeMat)
  );
  scene.add(cubeSeamGroup);

  const reflSeamGroup = new THREE.Group();
  reflSeamGroup.add(new THREE.LineSegments(seamEdgesGeo, reflEdgeMat));
  reflectionRoot.add(reflSeamGroup);

  const tileSlots = buildCubeTileSlots(cubeSize, tileThickness);
  const pairedPieces = pairTilesToBars(tileSlots, EMBLEM_3D_BARS, UNIT);
  const pieceCount = pairedPieces.length;

  // Build ONE InstancedMesh for ALL 24 sculpted 3D logo blocks (1 draw call total!)
  const sharedTimeUniform = { value: 0 };
  const sharedSideGlowWeight = { value: prefersReducedMotion ? 1.0 : 0.0 };
  const sharedShineWeight = { value: prefersReducedMotion ? 1.0 : 0.0 };
  const sharedGlintPos = { value: new THREE.Vector3(2.5, 1.5, 3.2) };

  const instancedIsTeal = new Float32Array(pieceCount);
  const instancedMuteSideY = new Float32Array(pieceCount);
  const instancedReflOpacity = new Float32Array(pieceCount);

  pairedPieces.forEach(({ bar, barIndex }, i) => {
    instancedIsTeal[i] = bar[5] ? 1.0 : 0.0;
    instancedMuteSideY[i] =
      barIndex === 1 || barIndex === 14 ? 1.0 : barIndex === 3 || barIndex === 16 ? -1.0 : 0.0;
    instancedReflOpacity[i] = 0.0;
  });

  const logoBlockGeo = new THREE.BoxGeometry(1, 1, 1);
  logoBlockGeo.setAttribute('aIsTeal', new THREE.InstancedBufferAttribute(instancedIsTeal, 1));
  logoBlockGeo.setAttribute('aMuteSideY', new THREE.InstancedBufferAttribute(instancedMuteSideY, 1));

  const logoInstancedMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedTimeUniform,
      uSideGlowWeight: sharedSideGlowWeight,
      uShineWeight: sharedShineWeight,
      uGlintPos: sharedGlintPos,
    },
    vertexShader: INSTANCED_BLOCK_VERTEX,
    fragmentShader: INSTANCED_BLOCK_FRAGMENT,
  });

  const logoInstancedMesh = new THREE.InstancedMesh(logoBlockGeo, logoInstancedMat, pieceCount);
  logoInstancedMesh.frustumCulled = false;
  logoInstancedMesh.visible = prefersReducedMotion;
  scene.add(logoInstancedMesh);

  // Build ONE InstancedMesh for ALL 24 reflected 3D logo blocks (1 draw call total!)
  const reflBlockGeo = new THREE.BoxGeometry(1, 1, 1);
  reflBlockGeo.setAttribute('aIsTeal', new THREE.InstancedBufferAttribute(instancedIsTeal, 1));
  const reflOpacityAttr = new THREE.InstancedBufferAttribute(instancedReflOpacity, 1);
  reflOpacityAttr.setUsage(THREE.DynamicDrawUsage);
  reflBlockGeo.setAttribute('aOpacity', reflOpacityAttr);

  const reflInstancedMat = new THREE.ShaderMaterial({
    uniforms: {
      uFloorY: { value: yFloor },
    },
    vertexShader: INSTANCED_REFL_VERTEX,
    fragmentShader: INSTANCED_REFL_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  const reflInstancedMesh = new THREE.InstancedMesh(reflBlockGeo, reflInstancedMat, pieceCount);
  reflInstancedMesh.frustumCulled = false;
  reflInstancedMesh.visible = prefersReducedMotion;
  reflInstancedMesh.renderOrder = 2;
  reflectionRoot.add(reflInstancedMesh);

  // Solid 3D beveled architectural backing plaque filling all open gaps behind the 24 raised logo bars
  const plaqueCenterX = 2 * UNIT; // Exact SVG horizontal midpoint of bars [4..100] -> 52
  const plaqueCenterY = 0; // Exact SVG vertical midpoint of bars [4..96] -> 50
  const plaqueOuterW = 104 * UNIT; // Uniform 4-unit margin on left & right
  const plaqueOuterH = 100 * UNIT; // Uniform 4-unit margin on top & bottom
  const plaqueGeo = createRoundedPlaqueGeometry(
    plaqueOuterW,
    plaqueOuterH,
    0.11,
    0.068,
    0.036,
    0.036,
    -0.088 // Bars span z ∈ [-0.11, +0.11], rooting cleanly 0.022 into plaque with zero gaps & zero z-fighting
  );

  const plaqueOpacityUniform = { value: prefersReducedMotion ? 1.0 : 0.0 };
  const plaqueMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedTimeUniform,
      uOpacity: plaqueOpacityUniform,
      uSideGlowWeight: sharedSideGlowWeight,
      uHalfSize: { value: new THREE.Vector2(plaqueOuterW * 0.5, plaqueOuterH * 0.5) },
      uGlintPos: sharedGlintPos,
    },
    vertexShader: PLAQUE_VERTEX,
    fragmentShader: PLAQUE_FRAGMENT,
    transparent: true,
    depthWrite: prefersReducedMotion,
  });

  const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
  plaqueMesh.visible = prefersReducedMotion;
  scene.add(plaqueMesh);

  const reflPlaqueMat = new THREE.ShaderMaterial({
    uniforms: {
      uFloorY: { value: yFloor },
      uOpacity: plaqueOpacityUniform,
    },
    vertexShader: REFL_PLAQUE_VERTEX,
    fragmentShader: REFL_PLAQUE_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  const reflPlaqueMesh = new THREE.Mesh(plaqueGeo, reflPlaqueMat);
  reflPlaqueMesh.visible = prefersReducedMotion;
  reflPlaqueMesh.renderOrder = 1;
  reflectionRoot.add(reflPlaqueMesh);

  const quadrantGeos: Record<string, THREE.PlaneGeometry> = {
    '0-0': createQuadrantPlaneGeometry(0, 0),
    '1-0': createQuadrantPlaneGeometry(1, 0),
    '0-1': createQuadrantPlaneGeometry(0, 1),
    '1-1': createQuadrantPlaneGeometry(1, 1),
  };

  const pieces: MorphPiece[] = pairedPieces.map(({ tile, bar }, idx) => {
    const [x, y, w, h, zOff, isTeal] = bar;
    const depth = 0.22;
    const faceTex = orderedFaces[tile.faceIndex].texture;
    const quadGeo = quadrantGeos[`${tile.col}-${tile.row}`];

    const skinMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: faceTex },
        uTime: sharedTimeUniform,
        uOpacity: { value: 1.0 },
      },
      vertexShader: SKIN_VERTEX_SHADER,
      fragmentShader: SKIN_FRAGMENT_SHADER,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const skinMesh = new THREE.Mesh(quadGeo, skinMat);
    scene.add(skinMesh);

    const reflSkinMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: faceTex },
        uFloorY: { value: yFloor },
        uOpacityScale: { value: 1.0 },
      },
      vertexShader: REFL_SKIN_VERTEX,
      fragmentShader: REFL_SKIN_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const reflSkinMesh = new THREE.Mesh(quadGeo, reflSkinMat);
    reflectionRoot.add(reflSkinMesh);

    const logoLocalPos = new THREE.Vector3(
      (x + w / 2 - 50) * UNIT,
      -(y + h / 2 - 50) * UNIT,
      zOff
    );
    const logoScale = new THREE.Vector3(w * UNIT, h * UNIT, depth);

    const waveCoord = (-tile.localPos.y * 0.62 + tile.localPos.x * 0.38) / cubeSize + 0.5;
    const waveStagger = clamp01(waveCoord) * 0.085 + (isTeal ? 0.015 : 0);

    const angle = (idx / pieceCount) * Math.PI * 2;
    const tumbleAxis = new THREE.Vector3(
      Math.cos(angle) * 0.55,
      Math.sin(angle * 1.2) * 0.85,
      Math.sin(angle) * 0.35
    ).normalize();

    return {
      instanceIndex: idx,
      skinMesh,
      skinMat,
      reflSkinMesh,
      reflSkinMat,
      tile,
      logoLocalPos,
      logoScale,
      isTeal,
      stagger: waveStagger,
      explodeDist: 0.68 + (idx % 4) * 0.1,
      tumbleAxis,
      tumbleSign: idx % 2 === 0 ? 1 : -1,
    };
  });

  // Luminous studio spotlight backdrop behind the piano-black Act 4 emblem
  const auraCanvas = document.createElement('canvas');
  auraCanvas.width = 512;
  auraCanvas.height = 512;
  const aCtx = auraCanvas.getContext('2d');
  if (aCtx) {
    const ag = aCtx.createRadialGradient(256, 256, 16, 256, 256, 224);
    ag.addColorStop(0.0, 'rgba(232, 223, 207, 0.58)');
    ag.addColorStop(0.32, 'rgba(138, 206, 200, 0.40)');
    ag.addColorStop(0.58, 'rgba(28, 146, 142, 0.18)');
    ag.addColorStop(0.82, 'rgba(22, 92, 92, 0.04)');
    ag.addColorStop(1.0, 'rgba(20, 20, 22, 0)');
    aCtx.fillStyle = ag;
    aCtx.fillRect(0, 0, 512, 512);
  }
  const emblemBacklightMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(auraCanvas),
    transparent: true,
    opacity: prefersReducedMotion ? 1.0 : 0,
    depthWrite: false,
  });
  const emblemBacklight = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), emblemBacklightMat);
  emblemBacklight.position.set(0, 0.22, -0.95);
  emblemBacklight.visible = prefersReducedMotion;
  scene.add(emblemBacklight);

  // Soft glossy floor glow pool
  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = 256;
  poolCanvas.height = 256;
  const pCtx = poolCanvas.getContext('2d');
  if (pCtx) {
    const g = pCtx.createRadialGradient(128, 128, 8, 128, 128, 124);
    g.addColorStop(0, 'rgba(22, 171, 164, 0.42)');
    g.addColorStop(0.5, 'rgba(216, 195, 165, 0.12)');
    g.addColorStop(1, 'rgba(20, 20, 22, 0)');
    pCtx.fillStyle = g;
    pCtx.fillRect(0, 0, 256, 256);
  }
  const floorPool = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 5.6),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(poolCanvas),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  floorPool.rotation.x = -Math.PI / 2;
  floorPool.position.set(0, yFloor + 0.02, 0);
  scene.add(floorPool);

  if ('fonts' in document) {
    void document.fonts.ready.then(() => {
      if (!destroyed) {
        orderedFaces.forEach((f) => f.redraw());
      }
    });
  }

  // 5. Zero-Reflow Sub-Pixel Float Scroll Loop on Shared GSAP Vsync Ticker
  let smoothProgress = prefersReducedMotion
    ? 0.96
    : clamp01((getSmoothScrollY() - cachedSectionStartY) / cachedScrollable);
  let pointerX = 0;
  let pointerY = 0;
  let smoothPtrX = 0;
  let smoothPtrY = 0;
  let isSectionVisible = true;
  let destroyed = false;

  const visObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (entry) isSectionVisible = entry.isIntersecting;
    },
    { threshold: 0.01 }
  );
  visObserver.observe(section);

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
    pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  // Zero-allocation scratch math objects
  const cubeOrigin = new THREE.Vector3();
  const logoOrigin = new THREE.Vector3();
  const tiltQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const cubeQuat = new THREE.Quaternion();
  const logoQuat = new THREE.Quaternion();
  const eulerScratch = new THREE.Euler();

  const posA = new THREE.Vector3();
  const posB = new THREE.Vector3();
  const posMid = new THREE.Vector3();
  const curPos = new THREE.Vector3();
  const curScale = new THREE.Vector3();
  const skinPos = new THREE.Vector3();
  const skinScale = new THREE.Vector3();
  const localForward = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const quatA = new THREE.Quaternion();
  const curQuat = new THREE.Quaternion();
  const quatMid = new THREE.Quaternion();
  const tumbleQuat = new THREE.Quaternion();
  const scaleA = new THREE.Vector3(tileSize, tileSize, tileThickness);
  const zeroScale = new THREE.Vector3(0, 0, 0);
  const instanceMatrix = new THREE.Matrix4();
  const plaqueLocalOffset = new THREE.Vector3();
  const plaqueWorldPos = new THREE.Vector3();

  let elapsedAccum = 0;

  const renderFrame = (elapsed: number, dt: number): void => {
    if (!renderer) return;

    if (prefersReducedMotion) {
      smoothProgress = 0.96;
      smoothPtrX = 0;
      smoothPtrY = 0;
    } else {
      // Pure float math against cached bounds — ZERO getBoundingClientRect() reflows per frame!
      const targetProgress = clamp01((getSmoothScrollY() - cachedSectionStartY) / cachedScrollable);
      smoothProgress = damp(smoothProgress, targetProgress, 16, dt);
      smoothPtrX = damp(smoothPtrX, pointerX, 5.2, dt);
      smoothPtrY = damp(smoothPtrY, pointerY, 5.2, dt);
    }

    const p = smoothProgress;
    sharedTimeUniform.value = elapsed;

    // Weightless cube float & quintic 90° turns
    const floatY = prefersReducedMotion ? 0 : Math.sin(elapsed * 0.95) * 0.075;
    cubeOrigin.set(0, 0.28 + floatY, 0);

    const turnIndex = computeCubeTurnIndex(p);
    const gentleDrift = p * 0.08;
    const preBreakTwist = smootherstep(0.62, 0.76, p) * 0.18;
    const baseTiltX =
      0.27 + (prefersReducedMotion ? 0 : Math.sin(elapsed * 0.58) * 0.02) + smoothPtrY * 0.095;
    const baseTiltZ = prefersReducedMotion ? 0 : Math.cos(elapsed * 0.54) * 0.015;
    const spinYaw =
      -turnIndex * (Math.PI / 2) - 0.24 - gentleDrift - preBreakTwist + smoothPtrX * 0.14;

    tiltQuat.setFromEuler(eulerScratch.set(baseTiltX, 0, baseTiltZ));
    spinQuat.setFromEuler(eulerScratch.set(0, spinYaw, 0));
    cubeQuat.copy(tiltQuat).multiply(spinQuat);

    logoOrigin.set(0, 0.22 + floatY * 0.7, 0);
    const logoRotY =
      (prefersReducedMotion ? -0.14 : Math.sin(elapsed * 0.48) * 0.12 - 0.1) + smoothPtrX * 0.15;
    const logoRotX =
      (prefersReducedMotion ? 0.05 : Math.cos(elapsed * 0.4) * 0.035 + 0.04) + smoothPtrY * 0.085;
    logoQuat.setFromEuler(eulerScratch.set(logoRotX, logoRotY, 0));

    // Glowing cube seams flare briefly as fracture begins, then vanish
    const seamFlare = smootherstep(0.6, 0.67, p) * (1 - smootherstep(0.67, 0.73, p));
    const seamFade = 1 - smootherstep(0.64, 0.74, p);
    const showSeams = seamFade > 0.005;
    cubeSeamGroup.visible = showSeams;
    reflSeamGroup.visible = showSeams;
    if (showSeams) {
      const seamBurstScale = 1 + (1 - seamFade) * 0.12;
      cubeSeamGroup.position.copy(cubeOrigin);
      cubeSeamGroup.quaternion.copy(cubeQuat);
      cubeSeamGroup.scale.setScalar(seamBurstScale);

      reflSeamGroup.position.copy(cubeOrigin);
      reflSeamGroup.quaternion.copy(cubeQuat);
      reflSeamGroup.scale.setScalar(seamBurstScale);

      primaryEdgeMat.opacity =
        Math.min(1, 0.78 + Math.sin(elapsed * 1.4) * 0.1 + seamFlare * 0.4) * seamFade;
      outerEdgeMat.opacity = (0.34 + seamFlare * 0.45) * seamFade;
      reflEdgeMat.opacity = 0.2 * seamFade;
    }

    // Batch all 24 solid 3D blocks + reflections into 2 InstancedMesh draw calls!
    let anyBlockVisible = false;
    let reflOpacityDirty = false;

    for (let i = 0; i < pieceCount; i++) {
      const piece = pieces[i];

      posA.copy(piece.tile.localPos).applyQuaternion(cubeQuat).add(cubeOrigin);
      quatA.copy(cubeQuat).multiply(piece.tile.localQuat);
      posB.copy(piece.logoLocalPos).applyQuaternion(logoQuat).add(logoOrigin);

      const m = smootherstep(0.63 + piece.stagger, 0.85 + piece.stagger * 0.9, p);

      if (m <= 0.0001) {
        // Intact airtight cube quadrant skin (block hidden inside InstancedMesh with zero scale)
        instanceMatrix.compose(posA, quatA, zeroScale);
        logoInstancedMesh.setMatrixAt(i, instanceMatrix);
        reflInstancedMesh.setMatrixAt(i, instanceMatrix);
        if (instancedReflOpacity[i] !== 0) {
          instancedReflOpacity[i] = 0;
          reflOpacityDirty = true;
        }

        localForward.set(0, 0, tileThickness * 0.502).applyQuaternion(quatA);
        skinPos.copy(posA).add(localForward);
        skinScale.set(tileSize * 1.002, tileSize * 1.002, 1);

        piece.skinMesh.visible = true;
        piece.skinMesh.position.copy(skinPos);
        piece.skinMesh.quaternion.copy(quatA);
        piece.skinMesh.scale.copy(skinScale);
        piece.skinMat.uniforms.uOpacity.value = 1;

        piece.reflSkinMesh.visible = true;
        piece.reflSkinMesh.position.copy(skinPos);
        piece.reflSkinMesh.quaternion.copy(quatA);
        piece.reflSkinMesh.scale.copy(skinScale);
        piece.reflSkinMat.uniforms.uOpacityScale.value = 1;
      } else if (m >= 0.9999) {
        anyBlockVisible = true;
        instanceMatrix.compose(posB, logoQuat, piece.logoScale);
        logoInstancedMesh.setMatrixAt(i, instanceMatrix);
        reflInstancedMesh.setMatrixAt(i, instanceMatrix);

        const targetReflOp = piece.isTeal ? 0.42 : 0.34;
        if (Math.abs(instancedReflOpacity[i] - targetReflOp) > 0.002) {
          instancedReflOpacity[i] = targetReflOp;
          reflOpacityDirty = true;
        }

        piece.skinMesh.visible = false;
        piece.reflSkinMesh.visible = false;
      } else {
        anyBlockVisible = true;

        worldNormal.copy(piece.tile.faceNormal).applyQuaternion(cubeQuat);
        posMid
          .copy(posA)
          .lerp(posB, 0.46)
          .addScaledVector(worldNormal, piece.explodeDist);

        const inv = 1 - m;
        curPos
          .set(0, 0, 0)
          .addScaledVector(posA, inv * inv)
          .addScaledVector(posMid, 2 * inv * m)
          .addScaledVector(posB, m * m);

        quatMid.copy(quatA).slerp(logoQuat, smootherstep(0.08, 0.94, m));
        const flipEnv = Math.sin(m * Math.PI);
        const flipAngle = flipEnv * flipEnv * 0.68 * piece.tumbleSign;
        tumbleQuat.setFromAxisAngle(piece.tumbleAxis, flipAngle);
        curQuat.copy(quatMid).multiply(tumbleQuat);

        const shapeT = smootherstep(0.14, 0.92, m);
        curScale.lerpVectors(scaleA, piece.logoScale, shapeT);

        instanceMatrix.compose(curPos, curQuat, curScale);
        logoInstancedMesh.setMatrixAt(i, instanceMatrix);
        reflInstancedMesh.setMatrixAt(i, instanceMatrix);

        const skinAlpha = 1 - smootherstep(0.16, 0.54, m);
        const showSkin = skinAlpha > 0.005;
        piece.skinMesh.visible = showSkin;
        piece.reflSkinMesh.visible = showSkin;

        if (showSkin) {
          const seamRelax = 1.002 - 0.002 * smootherstep(0.0, 0.08, m);
          localForward.set(0, 0, curScale.z * 0.502).applyQuaternion(curQuat);
          skinPos.copy(curPos).add(localForward);
          skinScale.set(curScale.x * seamRelax, curScale.y * seamRelax, 1);

          piece.skinMesh.position.copy(skinPos);
          piece.skinMesh.quaternion.copy(curQuat);
          piece.skinMesh.scale.copy(skinScale);
          piece.skinMat.uniforms.uOpacity.value = skinAlpha;

          piece.reflSkinMesh.position.copy(skinPos);
          piece.reflSkinMesh.quaternion.copy(curQuat);
          piece.reflSkinMesh.scale.copy(skinScale);
          piece.reflSkinMat.uniforms.uOpacityScale.value = skinAlpha;
        }

        const nextReflOp = (1 - skinAlpha) * (piece.isTeal ? 0.42 : 0.34);
        if (Math.abs(instancedReflOpacity[i] - nextReflOp) > 0.002) {
          instancedReflOpacity[i] = nextReflOp;
          reflOpacityDirty = true;
        }
      }
    }

    logoInstancedMesh.visible = anyBlockVisible;
    reflInstancedMesh.visible = anyBlockVisible;
    if (anyBlockVisible) {
      logoInstancedMesh.instanceMatrix.needsUpdate = true;
      reflInstancedMesh.instanceMatrix.needsUpdate = true;
      if (reflOpacityDirty) {
        reflOpacityAttr.needsUpdate = true;
      }
    }

    // Solid 3D beveled backing plaque materializes smoothly behind the converging bars in Act 4
    const plaqueT = prefersReducedMotion ? 1.0 : smootherstep(0.75, 0.91, p);
    const showPlaque = plaqueT > 0.005;
    plaqueMesh.visible = showPlaque;
    reflPlaqueMesh.visible = showPlaque;
    if (showPlaque) {
      plaqueOpacityUniform.value = plaqueT;
      plaqueMat.depthWrite = plaqueT > 0.72;

      plaqueLocalOffset.set(plaqueCenterX, plaqueCenterY, -(1 - plaqueT) * 0.42);
      plaqueWorldPos.copy(plaqueLocalOffset).applyQuaternion(logoQuat).add(logoOrigin);

      const plaqueScaleXY = 0.88 + 0.12 * plaqueT;
      const plaqueScaleZ = 0.35 + 0.65 * plaqueT;

      plaqueMesh.position.copy(plaqueWorldPos);
      plaqueMesh.quaternion.copy(logoQuat);
      plaqueMesh.scale.set(plaqueScaleXY, plaqueScaleXY, plaqueScaleZ);

      reflPlaqueMesh.position.copy(plaqueWorldPos);
      reflPlaqueMesh.quaternion.copy(logoQuat);
      reflPlaqueMesh.scale.set(plaqueScaleXY, plaqueScaleXY, plaqueScaleZ);
    }

    // Sweeping specular studio glint + glowing side walls + backlit spotlight halo in Act 4
    const logoShineWeight = smootherstep(0.68, 0.88, p);
    sharedSideGlowWeight.value = smootherstep(0.58, 0.86, p);
    sharedShineWeight.value = logoShineWeight;
    sharedGlintPos.value.set(
      Math.sin(elapsed * 0.85) * 3.6,
      Math.cos(elapsed * 0.62) * 2.2 + 0.5,
      3.2
    );

    emblemBacklight.visible = logoShineWeight > 0.005;
    if (emblemBacklight.visible) {
      emblemBacklightMat.opacity = logoShineWeight * 0.78;
      emblemBacklight.position.set(0, 0.22 + floatY * 0.5, -0.95);
    }

    waveUniforms.uTime.value = elapsed;
    const waveAlpha = 1 - smootherstep(0.72, 0.92, p) * 0.72;
    waveUniforms.uOpacityScale.value = waveAlpha;
    wavePoints.visible = waveAlpha > 0.01;

    updateBeatsUI(p);
    renderer.render(scene, camera);
  };

  const handleResize = (): void => {
    if (!renderer || destroyed) return;
    syncSectionMetrics();
    const { width, height } = getStageSize();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (prefersReducedMotion) {
      renderFrame(0, 0.016);
    }
  };

  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(stage);
  window.addEventListener('resize', syncSectionMetrics, { passive: true });

  const onTicker = (_time: number, deltaTimeMs: number): void => {
    if (destroyed || !isSectionVisible) return;
    const dt = Math.min(0.05, Math.max(0.001, deltaTimeMs / 1000));
    elapsedAccum += dt;
    renderFrame(elapsedAccum, dt);
  };

  if (prefersReducedMotion) {
    renderFrame(0, 0.016);
  } else {
    renderFrame(0, 0.016);
    gsap.ticker.add(onTicker);
  }

  return {
    goToBeat,
    scrollToHero,
    destroy: () => {
      destroyed = true;
      gsap.ticker.remove(onTicker);
      visObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('resize', syncSectionMetrics);
      window.removeEventListener('pointermove', onPointerMove);
      disposeObjectResources(scene);
      renderer?.dispose();
      releaseSmoothScroll();
    },
  };
}
