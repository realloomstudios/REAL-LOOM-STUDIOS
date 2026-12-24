import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

export interface LoomCinemaElements {
  readonly section: HTMLElement;
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly beats: readonly [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  readonly skipButton: HTMLButtonElement;
  readonly onActiveBeatChange: (beatIndex: number) => void;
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
  readonly root: THREE.Group;
  readonly bodyMesh: THREE.Mesh;
  readonly skinMesh: THREE.Mesh;
  readonly skinMat: THREE.ShaderMaterial;
  readonly reflRoot: THREE.Group;
  readonly reflBodyMat: THREE.ShaderMaterial;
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

// GPU-accelerated cube face skin shader: renders crisp pre-baked texture + silky 120fps glass sheen with ZERO CPU redraws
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

    // Subtle directional depth shading + silky GPU specular sweep (zero texture uploads!)
    vec3 n = normalize(vWorldNormal);
    vec3 lightDir = normalize(vec3(0.42, 0.55, 0.72));
    float diff = 0.86 + 0.18 * max(dot(n, lightDir), 0.0);

    // Soft animated diagonal glass sheen gliding across the face
    float diag = vUv.x * 0.78 + vUv.y * 0.62;
    float sweepPos = fract(uTime * 0.12) * 2.2 - 0.5;
    float sheen = exp(-pow((diag - sweepPos) * 5.5, 2.0)) * 0.075;

    // Gentle breathing teal rim fresnel
    float fresnel = pow(1.0 - max(dot(n, normalize(vViewDir)), 0.0), 3.0);
    vec3 rimGlow = vec3(0.086, 0.671, 0.643) * fresnel * (0.14 + 0.04 * sin(uTime * 1.2));

    vec3 color = tex.rgb * diff + vec3(0.45, 0.92, 0.89) * sheen + rimGlow;
    gl_FragColor = vec4(color, uOpacity);
  }
`;

// Luminous edge-lit side-wall shader for all 24 extruded 3D logo blocks
const SIDE_GLOW_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SIDE_GLOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uEdgeColor;
  uniform float uTime;
  uniform float uGlowWeight;

  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;

  void main() {
    // 0 along the mid-depth of the extruded wall, 1 right at the front & back edges
    float zRim = smoothstep(0.32, 1.0, abs(vLocalPos.z) * 2.0);
    float pulse = 0.9 + 0.1 * sin(uTime * 1.9 + vLocalPos.x * 2.4 + vLocalPos.y * 2.4);
    float facing = 0.72 + 0.28 * abs(dot(normalize(vWorldNormal), normalize(vViewDir)));

    vec3 unlitSide = vec3(0.14, 0.16, 0.18);
    vec3 glowCol = mix(uCoreColor, uEdgeColor, zRim * 0.82) * (1.38 * pulse * facing);
    vec3 color = mix(unlitSide, glowCol, uGlowWeight);
    gl_FragColor = vec4(color, 1.0);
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

// World-space vertical mirror reflection shader for textured skins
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

// World-space vertical mirror reflection shader for solid 3D logo bars
const REFL_SOLID_VERTEX = /* glsl */ `
  varying float vWorldY;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldY = worldPos.y;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const REFL_SOLID_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uFloorY;
  uniform float uOpacity;

  varying float vWorldY;

  void main() {
    float verticalFade = smoothstep(uFloorY - 2.3, uFloorY - 0.05, vWorldY);
    float alpha = verticalFade * verticalFade * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

// C2-continuous quintic smootherstep (zero acceleration snap at start & end!)
function smootherstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Frame-rate-independent exponential damping (identical silky feel on 60Hz, 120Hz, 144Hz)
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

// Pre-bakes each face texture ONCE (zero per-frame GPU texture upload stalls!)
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

// Quintic C2 dwell-and-turn across Acts 1 (0°) -> Act 2 (-90°) -> Act 3 (-180°)
function computeCubeTurnIndex(p: number): number {
  const step1 = smootherstep(0.16, 0.31, p);
  const step2 = smootherstep(0.41, 0.56, p);
  return step1 + step2;
}

function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  // Soft studio slate dome (never pitch black!) so machined charcoal surfaces always separate cleanly from #141416
  envScene.background = new THREE.Color(0x32363e);

  const stripMatBright = new THREE.MeshBasicMaterial({ color: 0xfffcf5, side: THREE.DoubleSide });
  const stripMatBeige = new THREE.MeshBasicMaterial({ color: 0xe8d7bd, side: THREE.DoubleSide });
  const stripMatSoft = new THREE.MeshBasicMaterial({ color: 0x9aa0aa, side: THREE.DoubleSide });

  const topStrip = new THREE.Mesh(new THREE.PlaneGeometry(16, 4.5), stripMatBright);
  topStrip.position.set(1.5, 5.5, 5.0);
  topStrip.lookAt(0, 0, 0);
  envScene.add(topStrip);

  const frontSoftbox = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), stripMatSoft);
  frontSoftbox.position.set(-1.5, 0.5, 9.5);
  frontSoftbox.lookAt(0, 0, 0);
  envScene.add(frontSoftbox);

  const diagStrip = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 14), stripMatBeige);
  diagStrip.position.set(-6.0, 2.2, 5.5);
  diagStrip.lookAt(0, 0, 0);
  envScene.add(diagStrip);

  const rightAccent = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 12), stripMatBright);
  rightAccent.position.set(6.8, -0.5, 5.5);
  rightAccent.lookAt(0, 0, 0);
  envScene.add(rightAccent);

  const lowerFill = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.2), stripMatSoft);
  lowerFill.position.set(0, -5.2, 5.5);
  lowerFill.lookAt(0, 0, 0);
  envScene.add(lowerFill);

  const envRT = pmrem.fromScene(envScene, 0.04);
  disposeObjectResources(envScene);
  pmrem.dispose();
  return envRT;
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
  const { section, stage, canvas, beats: beatEls, skipButton, onActiveBeatChange } = elements;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 767px)').matches;

  const beats: StoryBeat[] = [
    { el: beatEls[0], start: -0.02, peakIn: 0.0, peakOut: 0.17, end: 0.25, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
    { el: beatEls[1], start: 0.23, peakIn: 0.3, peakOut: 0.43, end: 0.5, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
    { el: beatEls[2], start: 0.48, peakIn: 0.55, peakOut: 0.67, end: 0.74, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
    { el: beatEls[3], start: 0.74, peakIn: 0.85, peakOut: 1.02, end: 1.08, lastAlpha: -1, lastY: 999, lastInteractive: null, lastHidden: null },
  ];

  let lastNotifiedBeat = prefersReducedMotion ? 3 : 0;
  let lastSkipAlpha = -1;
  let lastSkipInteractive: boolean | null = null;

  let activeScrollTween: gsap.core.Tween | null = null;
  let clearScrollInterrupt: (() => void) | null = null;

  const cancelSmoothScroll = (): void => {
    if (activeScrollTween) {
      activeScrollTween.kill();
      activeScrollTween = null;
    }
    if (clearScrollInterrupt) {
      clearScrollInterrupt();
      clearScrollInterrupt = null;
    }
  };

  const smoothScrollToY = (targetY: number, onDone?: () => void): void => {
    cancelSmoothScroll();
    if (prefersReducedMotion) {
      window.scrollTo({ top: targetY, behavior: 'auto' });
      onDone?.();
      return;
    }

    const dist = Math.abs(targetY - window.scrollY);
    const duration = Math.min(1.15, Math.max(0.55, dist / 1800));

    const interrupt = (): void => cancelSmoothScroll();
    window.addEventListener('wheel', interrupt, { passive: true, once: true });
    window.addEventListener('touchstart', interrupt, { passive: true, once: true });
    clearScrollInterrupt = () => {
      window.removeEventListener('wheel', interrupt);
      window.removeEventListener('touchstart', interrupt);
    };

    activeScrollTween = gsap.to(window, {
      duration,
      ease: 'power3.inOut',
      scrollTo: { y: targetY, autoKill: false },
      onUpdate: () => {
        ScrollTrigger.update();
      },
      onComplete: () => {
        cancelSmoothScroll();
        ScrollTrigger.update();
        onDone?.();
      },
    });
  };

  const goToBeat = (beatIndex: number): void => {
    const stop = BEAT_SCROLL_STOPS[beatIndex];
    if (stop === undefined) return;
    const navH = getNavHeight();
    const sectionTop = section.getBoundingClientRect().top + window.scrollY - navH;
    const scrollable = Math.max(0, section.offsetHeight - window.innerHeight + navH);
    smoothScrollToY(Math.round(sectionTop + scrollable * stop));
  };

  const scrollToHero = (): void => {
    const heroEl = document.getElementById('home');
    if (!heroEl) return;
    const navH = getNavHeight();
    const targetY = Math.max(
      0,
      Math.round(heroEl.getBoundingClientRect().top + window.scrollY - navH)
    );
    smoothScrollToY(targetY, () => {
      heroEl.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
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

      // Dirty-checked DOM writes: zero wasted style/attribute mutations per frame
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

    if (dominantBeat !== lastNotifiedBeat) {
      lastNotifiedBeat = dominantBeat;
      onActiveBeatChange(dominantBeat);
    }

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
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    updateBeatsUI(prefersReducedMotion ? 0.96 : 0);
    return { goToBeat, scrollToHero, destroy: () => cancelSmoothScroll() };
  }

  const getStageSize = (): { width: number; height: number } => ({
    width: Math.max(1, stage.clientWidth || 520),
    height: Math.max(1, stage.clientHeight || 520),
  });

  // Cap DPR at 1.5 for locked 60/120fps across high-DPI displays with zero sharpness loss
  const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
  const initialSize = getStageSize();
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(initialSize.width, initialSize.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const studioEnvRT = createStudioEnvMap(renderer);
  scene.environment = studioEnvRT.texture;

  const camera = new THREE.PerspectiveCamera(
    isMobile ? 42 : 36,
    initialSize.width / initialSize.height,
    0.1,
    100
  );
  camera.position.set(0, 0.35, isMobile ? 8.2 : 8.1);
  camera.lookAt(0, -0.32, 0);

  // Studio softbox lighting + gliding specular glint for high-contrast metallic logo visibility
  const hemiLight = new THREE.HemisphereLight(0xf8f5ee, 0x454954, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffdf8, 2.2);
  keyLight.position.set(4.0, 5.8, 9.0);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xefe9dd, 1.35);
  fillLight.position.set(-5.0, -2.0, 8.5);
  scene.add(fillLight);

  const glintLight = new THREE.PointLight(0xfffaf0, 0, 18, 1.35);
  glintLight.position.set(2.5, 1.5, 3.4);
  scene.add(glintLight);

  const beigeRimLight = new THREE.PointLight(0xd8c3a5, 10, 22, 1.45);
  beigeRimLight.position.set(4.2, -1.0, 4.8);
  scene.add(beigeRimLight);

  // 1. Subtle Undulating Particle-Mesh Wave Ribbon in Background
  const waveCols = isMobile ? 38 : 60;
  const waveRows = isMobile ? 12 : 18;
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

  // 2. Pre-baked 1024px Cube Face Textures (uploaded ONCE, animated on GPU!)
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

  // 3. Unified 24-Piece Fracturing Cube → Sculpted 3D REAL LOOM Emblem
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

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const quadrantGeos: Record<string, THREE.PlaneGeometry> = {
    '0-0': createQuadrantPlaneGeometry(0, 0),
    '1-0': createQuadrantPlaneGeometry(1, 0),
    '0-1': createQuadrantPlaneGeometry(0, 1),
    '1-1': createQuadrantPlaneGeometry(1, 1),
  };

  const matCharcoal3D = new THREE.MeshPhysicalMaterial({
    color: 0x676c76,
    emissive: 0x2a2d34,
    emissiveIntensity: 0.58,
    metalness: 0.56,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.65,
  });

  const matTeal3D = new THREE.MeshPhysicalMaterial({
    color: 0x16aba4,
    emissive: 0x16aba4,
    emissiveIntensity: 0.34,
    metalness: 0.28,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.4,
  });

  const sharedSkinTimeUniform = { value: 0 };
  const sharedSideGlowWeightUniform = { value: prefersReducedMotion ? 1.0 : 0.0 };

  // Luminous glowing extruded side walls (+X, -X, +Y, -Y) paired with glossy clearcoat front/back (+Z, -Z)
  const matCharcoalSideGlow = new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(0x16aba4) },
      uEdgeColor: { value: new THREE.Color(0x7efcf4) },
      uTime: sharedSkinTimeUniform,
      uGlowWeight: sharedSideGlowWeightUniform,
    },
    vertexShader: SIDE_GLOW_VERTEX_SHADER,
    fragmentShader: SIDE_GLOW_FRAGMENT_SHADER,
  });

  const matTealSideGlow = new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(0x4bf4eb) },
      uEdgeColor: { value: new THREE.Color(0xf2fffd) },
      uTime: sharedSkinTimeUniform,
      uGlowWeight: sharedSideGlowWeightUniform,
    },
    vertexShader: SIDE_GLOW_VERTEX_SHADER,
    fragmentShader: SIDE_GLOW_FRAGMENT_SHADER,
  });

  // BoxGeometry material order: [+X, -X, +Y, -Y, +Z (front), -Z (back)]
  const charcoalBlockMats: THREE.Material[] = [
    matCharcoalSideGlow,
    matCharcoalSideGlow,
    matCharcoalSideGlow,
    matCharcoalSideGlow,
    matCharcoal3D,
    matCharcoal3D,
  ];

  const tealBlockMats: THREE.Material[] = [
    matTealSideGlow,
    matTealSideGlow,
    matTealSideGlow,
    matTealSideGlow,
    matTeal3D,
    matTeal3D,
  ];

  const tileSlots = buildCubeTileSlots(cubeSize, tileThickness);
  const pairedPieces = pairTilesToBars(tileSlots, EMBLEM_3D_BARS, UNIT);

  const pieces: MorphPiece[] = pairedPieces.map(({ tile, bar, barIndex }, idx) => {
    const [x, y, w, h, zOff, isTeal] = bar;
    const depth = 0.22;
    const faceTex = orderedFaces[tile.faceIndex].texture;
    const quadGeo = quadrantGeos[`${tile.col}-${tile.row}`];

    // Keep interior touching faces of the 4 split L-stems non-glowing so L-corners show zero seam
    let blockMats: THREE.Material[] = isTeal ? tealBlockMats : charcoalBlockMats;
    if (barIndex === 1 || barIndex === 14) {
      blockMats = [...charcoalBlockMats];
      blockMats[2] = matCharcoal3D; // hidden +Y face touching top L-cap
    } else if (barIndex === 3 || barIndex === 16) {
      blockMats = [...charcoalBlockMats];
      blockMats[3] = matCharcoal3D; // hidden -Y face touching bottom L-cap
    }

    const root = new THREE.Group();
    const bodyMesh = new THREE.Mesh(unitBoxGeo, blockMats);

    const skinMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: faceTex },
        uTime: sharedSkinTimeUniform,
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
    skinMesh.position.z = 0.502;
    root.add(bodyMesh, skinMesh);
    scene.add(root);

    const reflRoot = new THREE.Group();
    const reflBodyMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(isTeal ? 0x16aba4 : 0x4c515a) },
        uFloorY: { value: yFloor },
        uOpacity: { value: 0 },
      },
      vertexShader: REFL_SOLID_VERTEX,
      fragmentShader: REFL_SOLID_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const reflBodyMesh = new THREE.Mesh(unitBoxGeo, reflBodyMat);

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
    reflSkinMesh.position.z = 0.502;
    reflRoot.add(reflBodyMesh, reflSkinMesh);
    reflectionRoot.add(reflRoot);

    const logoLocalPos = new THREE.Vector3(
      (x + w / 2 - 50) * UNIT,
      -(y + h / 2 - 50) * UNIT,
      zOff
    );
    const logoScale = new THREE.Vector3(w * UNIT, h * UNIT, depth);

    const angle = (idx / pairedPieces.length) * Math.PI * 2;
    const tumbleAxis = new THREE.Vector3(
      Math.cos(angle) * 0.7,
      Math.sin(angle * 1.3),
      Math.sin(angle) * 0.45
    ).normalize();

    return {
      root,
      bodyMesh,
      skinMesh,
      skinMat,
      reflRoot,
      reflBodyMat,
      reflSkinMesh,
      reflSkinMat,
      tile,
      logoLocalPos,
      logoScale,
      isTeal,
      stagger: (idx % 6) * 0.016 + (isTeal ? 0.02 : 0),
      explodeDist: 0.78 + (idx % 5) * 0.14,
      tumbleAxis,
      tumbleSign: idx % 2 === 0 ? 1 : -1,
    };
  });

  // Soft luminous backlight aura directly behind the Act 4 emblem so its full 3D silhouette pops cleanly
  const auraCanvas = document.createElement('canvas');
  auraCanvas.width = 256;
  auraCanvas.height = 256;
  const aCtx = auraCanvas.getContext('2d');
  if (aCtx) {
    const ag = aCtx.createRadialGradient(128, 128, 14, 128, 128, 124);
    ag.addColorStop(0, 'rgba(22, 171, 164, 0.42)');
    ag.addColorStop(0.42, 'rgba(216, 195, 165, 0.20)');
    ag.addColorStop(0.75, 'rgba(22, 171, 164, 0.06)');
    ag.addColorStop(1, 'rgba(20, 20, 22, 0)');
    aCtx.fillStyle = ag;
    aCtx.fillRect(0, 0, 256, 256);
  }
  const auraTex = new THREE.CanvasTexture(auraCanvas);
  const emblemBacklightMat = new THREE.MeshBasicMaterial({
    map: auraTex,
    transparent: true,
    opacity: prefersReducedMotion ? 0.92 : 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const emblemBacklight = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.8), emblemBacklightMat);
  emblemBacklight.position.set(0, 0.22, -0.9);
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
  const poolTex = new THREE.CanvasTexture(poolCanvas);
  const floorPool = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 5.6),
    new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  floorPool.rotation.x = -Math.PI / 2;
  floorPool.position.set(0, yFloor + 0.02, 0);
  scene.add(floorPool);

  // Re-bake textures ONCE once Montserrat finishes loading
  if ('fonts' in document) {
    void document.fonts.ready.then(() => {
      if (!destroyed) {
        orderedFaces.forEach((f) => f.redraw());
      }
    });
  }

  // 4. Liquid Frame-Rate-Independent Scroll Inertia & Pointer Damping
  let targetProgress = prefersReducedMotion ? 0.96 : 0;
  let midProgress = targetProgress;
  let smoothProgress = targetProgress;
  let pointerX = 0;
  let pointerY = 0;
  let smoothPtrX = 0;
  let smoothPtrY = 0;
  let isSectionVisible = true;
  let rafId = 0;
  let destroyed = false;

  let scrollTrigger: ScrollTrigger | null = null;
  if (!prefersReducedMotion) {
    scrollTrigger = ScrollTrigger.create({
      trigger: section,
      start: () => `top ${getNavHeight()}px`,
      end: 'bottom bottom',
      scrub: true,
      onUpdate: (self) => {
        targetProgress = self.progress;
      },
    });
    ScrollTrigger.refresh();
  }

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

  // Pre-allocated scratch math objects (zero GC pressure in animation loop)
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
  const worldNormal = new THREE.Vector3();
  const quatA = new THREE.Quaternion();
  const quatMid = new THREE.Quaternion();
  const tumbleQuat = new THREE.Quaternion();
  const scaleA = new THREE.Vector3(tileSize, tileSize, tileThickness);

  let startTimestamp = 0;
  let prevTimestamp = 0;

  const renderFrame = (elapsed: number, dt: number): void => {
    if (!renderer) return;

    if (prefersReducedMotion) {
      smoothProgress = targetProgress;
      smoothPtrX = 0;
      smoothPtrY = 0;
    } else {
      // Two-stage C2 exponential smoothing: eliminates notched mouse-wheel jumpiness completely!
      midProgress = damp(midProgress, targetProgress, 10.5, dt);
      smoothProgress = damp(smoothProgress, midProgress, 7.2, dt);
      smoothPtrX = damp(smoothPtrX, pointerX, 4.8, dt);
      smoothPtrY = damp(smoothPtrY, pointerY, 4.8, dt);
    }

    const p = smoothProgress;
    sharedSkinTimeUniform.value = elapsed;

    // Weightless cube float & quintic 90° turns
    const floatY = prefersReducedMotion ? 0 : Math.sin(elapsed * 1.05) * 0.085;
    cubeOrigin.set(0, 0.28 + floatY, 0);

    const turnIndex = computeCubeTurnIndex(p);
    const preBreakTwist = smootherstep(0.62, 0.76, p) * 0.24;
    const baseTiltX =
      0.27 + (prefersReducedMotion ? 0 : Math.sin(elapsed * 0.62) * 0.022) + smoothPtrY * 0.1;
    const baseTiltZ = prefersReducedMotion ? 0 : Math.cos(elapsed * 0.58) * 0.018;
    const spinYaw = -turnIndex * (Math.PI / 2) - 0.26 - preBreakTwist + smoothPtrX * 0.15;

    tiltQuat.setFromEuler(eulerScratch.set(baseTiltX, 0, baseTiltZ));
    spinQuat.setFromEuler(eulerScratch.set(0, spinYaw, 0));
    cubeQuat.copy(tiltQuat).multiply(spinQuat);

    // Logo pose (Act 4)
    logoOrigin.set(0, 0.22 + floatY * 0.7, 0);
    const logoRotY =
      (prefersReducedMotion ? -0.14 : Math.sin(elapsed * 0.5) * 0.13 - 0.1) + smoothPtrX * 0.16;
    const logoRotX =
      (prefersReducedMotion ? 0.05 : Math.cos(elapsed * 0.42) * 0.04 + 0.04) + smoothPtrY * 0.09;
    logoQuat.setFromEuler(eulerScratch.set(logoRotX, logoRotY, 0));

    // Glowing seams flare smoothly as the fracture starts, then dissolve
    const seamFlare = smootherstep(0.6, 0.67, p) * (1 - smootherstep(0.67, 0.73, p));
    const seamFade = 1 - smootherstep(0.64, 0.74, p);
    const showSeams = seamFade > 0.005;
    cubeSeamGroup.visible = showSeams;
    reflSeamGroup.visible = showSeams;
    if (showSeams) {
      const seamBurstScale = 1 + (1 - seamFade) * 0.14;
      cubeSeamGroup.position.copy(cubeOrigin);
      cubeSeamGroup.quaternion.copy(cubeQuat);
      cubeSeamGroup.scale.setScalar(seamBurstScale);

      reflSeamGroup.position.copy(cubeOrigin);
      reflSeamGroup.quaternion.copy(cubeQuat);
      reflSeamGroup.scale.setScalar(seamBurstScale);

      primaryEdgeMat.opacity =
        Math.min(1, 0.78 + Math.sin(elapsed * 1.5) * 0.1 + seamFlare * 0.4) * seamFade;
      outerEdgeMat.opacity = (0.34 + seamFlare * 0.45) * seamFade;
      reflEdgeMat.opacity = 0.2 * seamFade;
    }

    // Update all 24 unified cube-shard -> logo-bar pieces along lush quintic Bezier trajectories
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];

      posA.copy(piece.tile.localPos).applyQuaternion(cubeQuat).add(cubeOrigin);
      quatA.copy(cubeQuat).multiply(piece.tile.localQuat);
      posB.copy(piece.logoLocalPos).applyQuaternion(logoQuat).add(logoOrigin);

      // Wide, velvety fracture runway (0.64 -> 0.93)
      const m = smootherstep(0.64 + piece.stagger, 0.85 + piece.stagger * 0.9, p);

      if (m <= 0.0001) {
        piece.root.position.copy(posA);
        piece.root.quaternion.copy(quatA);
        piece.root.scale.copy(scaleA);

        piece.bodyMesh.visible = false;
        piece.skinMesh.visible = true;
        piece.skinMesh.scale.setScalar(1.002);
        piece.skinMat.uniforms.uOpacity.value = 1;

        piece.reflRoot.position.copy(posA);
        piece.reflRoot.quaternion.copy(quatA);
        piece.reflRoot.scale.copy(scaleA);
        piece.reflSkinMesh.visible = true;
        piece.reflSkinMat.uniforms.uOpacityScale.value = 1;
        piece.reflBodyMat.uniforms.uOpacity.value = 0;
      } else if (m >= 0.9999) {
        piece.root.position.copy(posB);
        piece.root.quaternion.copy(logoQuat);
        piece.root.scale.copy(piece.logoScale);

        piece.bodyMesh.visible = true;
        piece.skinMesh.visible = false;

        piece.reflRoot.position.copy(posB);
        piece.reflRoot.quaternion.copy(logoQuat);
        piece.reflRoot.scale.copy(piece.logoScale);
        piece.reflSkinMesh.visible = false;
        piece.reflBodyMat.uniforms.uOpacity.value = piece.isTeal ? 0.32 : 0.24;
      } else {
        piece.bodyMesh.visible = true;
        const seamRelax = 1.002 - 0.002 * smootherstep(0.0, 0.08, m);
        piece.skinMesh.scale.setScalar(seamRelax);

        worldNormal.copy(piece.tile.faceNormal).applyQuaternion(cubeQuat);
        posMid
          .copy(posA)
          .lerp(posB, 0.44)
          .addScaledVector(worldNormal, piece.explodeDist);

        // Quadratic Bezier arc with quintic m parameter for liquid acceleration & landing
        const inv = 1 - m;
        piece.root.position
          .set(0, 0, 0)
          .addScaledVector(posA, inv * inv)
          .addScaledVector(posMid, 2 * inv * m)
          .addScaledVector(posB, m * m);

        quatMid.copy(quatA).slerp(logoQuat, smootherstep(0.1, 0.94, m));
        const flipEnv = Math.sin(m * Math.PI);
        const flipAngle = flipEnv * flipEnv * 1.45 * piece.tumbleSign;
        tumbleQuat.setFromAxisAngle(piece.tumbleAxis, flipAngle);
        piece.root.quaternion.copy(quatMid).multiply(tumbleQuat);

        const shapeT = smootherstep(0.14, 0.92, m);
        piece.root.scale.lerpVectors(scaleA, piece.logoScale, shapeT);

        const skinAlpha = 1 - smootherstep(0.16, 0.56, m);
        piece.skinMesh.visible = skinAlpha > 0.005;
        piece.skinMat.uniforms.uOpacity.value = skinAlpha;

        piece.reflRoot.position.copy(piece.root.position);
        piece.reflRoot.quaternion.copy(piece.root.quaternion);
        piece.reflRoot.scale.copy(piece.root.scale);
        piece.reflSkinMesh.visible = skinAlpha > 0.005;
        piece.reflSkinMat.uniforms.uOpacityScale.value = skinAlpha;
        piece.reflBodyMat.uniforms.uOpacity.value =
          (1 - skinAlpha) * (piece.isTeal ? 0.32 : 0.24);
      }
    }

    // Sweeping specular studio glint + luminous extruded side-wall glow + soft backlight halo in Act 4
    const logoShineWeight = smootherstep(0.68, 0.88, p);
    sharedSideGlowWeightUniform.value = smootherstep(0.58, 0.86, p);
    emblemBacklightMat.opacity = logoShineWeight * 0.92;
    emblemBacklight.position.set(0, 0.22 + floatY * 0.5, -0.9);
    glintLight.position.set(
      Math.sin(elapsed * 0.9) * 3.6,
      Math.cos(elapsed * 0.68) * 2.2 + 0.5,
      3.4
    );
    glintLight.intensity = 26 * logoShineWeight;

    beigeRimLight.position.y = -1.0 + Math.cos(elapsed * 0.55) * 0.9;
    waveUniforms.uTime.value = elapsed;
    waveUniforms.uOpacityScale.value = 1 - smootherstep(0.72, 0.92, p) * 0.72;

    updateBeatsUI(p);
    renderer.render(scene, camera);
  };

  const handleResize = (): void => {
    if (!renderer || destroyed) return;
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

  const animate = (now: number): void => {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);
    if (!startTimestamp) {
      startTimestamp = now;
      prevTimestamp = now;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTimestamp) / 1000));
    prevTimestamp = now;
    if (!isSectionVisible) return;
    renderFrame((now - startTimestamp) / 1000, dt);
  };

  if (prefersReducedMotion) {
    renderFrame(0, 0.016);
  } else {
    rafId = requestAnimationFrame(animate);
  }

  return {
    goToBeat,
    scrollToHero,
    destroy: () => {
      destroyed = true;
      cancelSmoothScroll();
      if (rafId) cancelAnimationFrame(rafId);
      scrollTrigger?.kill();
      visObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      scene.environment = null;
      studioEnvRT.dispose();
      disposeObjectResources(scene);
      renderer?.dispose();
    },
  };
}
