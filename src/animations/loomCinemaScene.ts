import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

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
  readonly destroy: () => void;
}

interface StoryBeat {
  readonly el: HTMLElement;
  readonly start: number;
  readonly peakIn: number;
  readonly peakOut: number;
  readonly end: number;
}

interface FaceConfig {
  readonly indexTag: string;
  readonly body: string;
  readonly highlight: string;
  readonly footer: string;
  readonly motif: 'threads' | 'weave' | 'architecture' | 'emblem';
  readonly tintPrimary: string;
  readonly tintSecondary: string;
}

interface AnimatedFace {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly draw: (time: number) => void;
}

type EmblemBar = readonly [x: number, y: number, w: number, h: number, zOffset: number, isTeal: boolean];

interface LogoPieceEntry {
  readonly mesh: THREE.Mesh;
  readonly reflMesh: THREE.Mesh;
  readonly targetPos: THREE.Vector3;
  readonly startPos: THREE.Vector3;
}

// Scroll progress anchor for each clickable pagination dot (centered in each act's dwell plateau)
const BEAT_SCROLL_STOPS = [0.0, 0.38, 0.65, 0.96] as const;

const EMBLEM_3D_BARS: readonly EmblemBar[] = [
  // Outer left corner brackets & center notch
  [12, 4, 14, 10, 0.0, false],
  [12, 4, 8, 28, 0.0, false],
  [12, 48, 8, 7, 0.0, false],
  [12, 69, 8, 27, 0.0, false],
  [12, 86, 14, 10, 0.0, false],
  // Inner vertical charcoal strands
  [30, 4, 10, 28, -0.02, false],
  [30, 48, 10, 48, -0.02, false],
  [44, 4, 4, 10, -0.04, false],
  [44, 86, 4, 10, -0.04, false],
  [52, 4, 10, 28, -0.02, false],
  [52, 48, 10, 7, -0.02, false],
  [52, 69, 10, 27, -0.02, false],
  [66, 86, 4, 10, -0.04, false],
  // Outer right corner brackets & center notch
  [84, 4, 14, 10, 0.0, false],
  [90, 4, 8, 28, 0.0, false],
  [90, 48, 8, 7, 0.0, false],
  [90, 69, 8, 27, 0.0, false],
  [84, 86, 14, 10, 0.0, false],
  // Horizontal charcoal weave segments (depth-layered)
  [4, 58, 22, 9, 0.06, false],
  [44, 58, 25, 9, 0.06, false],
  [85, 58, 15, 9, 0.06, false],
  // Signature extruded teal horizontal & continuous vertical strands
  [4, 36, 65, 9, 0.14, true],
  [85, 36, 15, 9, 0.14, true],
  [72, 4, 10, 92, 0.22, true],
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
    body: 'Software freelancing & digital solutions—weaving visions into form.',
    highlight: 'weaving visions into form.',
    footer: 'REAL LOOM STUDIOS',
    motif: 'emblem',
    tintPrimary: 'rgba(22, 171, 164, 0.30)',
    tintSecondary: 'rgba(216, 195, 165, 0.18)',
  },
];

// Subtle undulating dotted particle-wave ribbon behind the cube (echoing CRYPTIO's wave backdrop)
const WAVE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aPhase;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float wave1 = sin(pos.x * 0.72 + uTime * 0.55 + aPhase) * 0.52;
    float wave2 = cos(pos.z * 0.85 - uTime * 0.42 + pos.x * 0.35) * 0.34;
    pos.y += wave1 + wave2;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float edgeFade = 1.0 - smoothstep(2.4, 5.2, abs(pos.x));
    float crest = 0.5 + 0.5 * sin(pos.x * 0.72 + uTime * 0.55 + aPhase);
    gl_PointSize = (1.6 + crest * 1.4) * uPixelRatio;

    vColor = aColor;
    vAlpha = edgeFade * (0.2 + crest * 0.32);
  }
`;

const WAVE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d2 = dot(c, c);
    if (d2 > 0.25) discard;
    float soft = exp(-d2 * 16.0);
    gl_FragColor = vec4(vColor, soft * vAlpha);
  }
`;

// World-space vertical mirror reflection shader (fades smoothly into the glossy dark floor with zero seam)
const REFL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vWorldY;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldY = worldPos.y;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const REFL_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFloorY;
  uniform float uOpacityScale;

  varying vec2 vUv;
  varying float vWorldY;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    // Brightest right beneath the cube, fading seamlessly to transparent downward
    float verticalFade = smoothstep(uFloorY - 2.3, uFloorY - 0.05, vWorldY);
    float alpha = verticalFade * verticalFade * 0.38 * uOpacityScale;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(tex.rgb * 0.92, alpha);
  }
`;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function getNavHeight(): number {
  const navbar = document.querySelector<HTMLElement>('[data-navbar]');
  return navbar?.getBoundingClientRect().height || 72;
}

function drawEmblemMark(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  size: number,
  glowPhase: number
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
      ctx.shadowBlur = 10 + Math.sin(glowPhase * 1.8) * 4;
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
  ctx.strokeStyle = 'rgba(22, 171, 164, 0.42)';
  ctx.lineWidth = 2;

  // Inner subtle box border
  ctx.strokeStyle = 'rgba(243, 240, 233, 0.1)';
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  // Bright corner ticks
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

function createSideFace(config: FaceConfig, maxAnisotropy: number, resolution: number): AnimatedFace {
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

  const draw = (time: number): void => {
    const S = resolution;
    ctx.clearRect(0, 0, S, S);

    // 1. Rich obsidian dark base
    const baseGrad = ctx.createLinearGradient(0, 0, S, S);
    baseGrad.addColorStop(0, '#13151A');
    baseGrad.addColorStop(0.55, '#191B20');
    baseGrad.addColorStop(1, '#101216');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, S, S);

    // 2. Soft moving luminous aura inside the cube face (Cinema4D glow feel)
    const gx1 = S * (0.28 + Math.sin(time * 0.55) * 0.14);
    const gy1 = S * (0.3 + Math.cos(time * 0.45) * 0.12);
    const aura1 = ctx.createRadialGradient(gx1, gy1, 10, gx1, gy1, S * 0.62);
    aura1.addColorStop(0, config.tintPrimary);
    aura1.addColorStop(1, 'rgba(20, 20, 22, 0)');
    ctx.fillStyle = aura1;
    ctx.fillRect(0, 0, S, S);

    const gx2 = S * (0.74 + Math.cos(time * 0.48) * 0.12);
    const gy2 = S * (0.72 + Math.sin(time * 0.52) * 0.12);
    const aura2 = ctx.createRadialGradient(gx2, gy2, 10, gx2, gy2, S * 0.55);
    aura2.addColorStop(0, config.tintSecondary);
    aura2.addColorStop(1, 'rgba(20, 20, 22, 0)');
    ctx.fillStyle = aura2;
    ctx.fillRect(0, 0, S, S);

    // 3. Per-act live animated geometric motif inside the box
    ctx.save();
    if (config.motif === 'threads') {
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        const yBase = S * (0.2 + i * 0.1);
        ctx.strokeStyle =
          i % 3 === 0 ? 'rgba(216, 195, 165, 0.22)' : 'rgba(22, 171, 164, 0.26)';
        ctx.lineWidth = i % 3 === 0 ? 1.5 : 2;
        for (let x = 0; x <= S; x += 28) {
          const y =
            yBase +
            Math.sin(x * 0.009 + time * 1.1 + i * 0.9) * 32 +
            Math.cos(x * 0.005 - time * 0.7 + i) * 16;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (config.motif === 'weave') {
      const step = S / 8;
      ctx.lineWidth = 1.5;
      for (let i = 1; i < 8; i++) {
        const shift = Math.sin(time * 0.8 + i * 0.7) * 14;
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
      // Subtle glowing intersection sparks
      for (let k = 0; k < 6; k++) {
        const px = S * (0.2 + ((k * 0.17 + time * 0.03) % 0.65));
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
      // Animated glowing wireframe rings inside the box
      const pulse = 1 + Math.sin(time * 1.1) * 0.04;
      ctx.strokeStyle = 'rgba(22, 171, 164, 0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(S * 0.5, S * 0.5, S * 0.28 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(216, 195, 165, 0.22)';
      ctx.strokeRect(S * 0.24, S * 0.24, S * 0.52, S * 0.52);
    } else {
      // Emblem face: subtle sweeping light sheen
      const sweepX = S * (0.5 + Math.sin(time * 0.7) * 0.45);
      const sheen = ctx.createLinearGradient(sweepX - 180, 0, sweepX + 180, S);
      sheen.addColorStop(0, 'rgba(22, 171, 164, 0)');
      sheen.addColorStop(0.5, 'rgba(22, 171, 164, 0.14)');
      sheen.addColorStop(1, 'rgba(22, 171, 164, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, S, S);
    }
    ctx.restore();

    // 4. Crisp architectural inner frame & corner brackets
    drawCornerBrackets(ctx, S);

    // 5. Crisp story copy cleanly framed INSIDE the cube face (no headline duplication)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top chapter tag inside the box
    ctx.fillStyle = '#D8C3A5';
    ctx.font = `700 ${Math.round(S * 0.027)}px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(config.indexTag, S / 2, S * 0.16);

    if (config.motif === 'emblem') {
      // Woven REAL LOOM mark + concise story tagline inside Face 4
      drawEmblemMark(ctx, S / 2, S * 0.37, S * 0.23, time);
      drawStyledParagraph(
        ctx,
        config.body,
        config.highlight,
        S / 2,
        S * 0.62,
        S * 0.72,
        Math.round(S * 0.044),
        Math.round(S * 0.064)
      );
    } else {
      // Full act story copy cleanly word-wrapped inside the cube face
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
    }

    // Divider line + subtle bottom descriptor inside the box
    ctx.fillStyle = 'rgba(22, 171, 164, 0.55)';
    ctx.fillRect(S * 0.42, S * 0.78, S * 0.16, 2);

    ctx.fillStyle = '#C9C5BC';
    ctx.font = `600 ${Math.round(S * 0.024)}px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(config.footer, S / 2, S * 0.85);
    ctx.restore();

    texture.needsUpdate = true;
  };

  draw(0);
  return { canvas, ctx, texture, draw };
}

function createCapFace(
  isTop: boolean,
  maxAnisotropy: number,
  resolution: number
): AnimatedFace {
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

  const draw = (time: number): void => {
    const S = resolution;
    ctx.clearRect(0, 0, S, S);

    const bg = ctx.createRadialGradient(S * 0.5, S * 0.5, 20, S * 0.5, S * 0.5, S * 0.72);
    bg.addColorStop(0, isTop ? '#1A2628' : '#15161B');
    bg.addColorStop(1, '#0F1115');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    // Subtle starry digital micro-dots on top face (like CRYPTIO's "ART" top face)
    const grid = S / 8;
    ctx.fillStyle = 'rgba(22, 171, 164, 0.28)';
    for (let x = 1; x < 8; x++) {
      for (let y = 1; y < 8; y++) {
        const pulse = 0.4 + 0.6 * Math.sin(time * 0.9 + x * 0.8 + y * 0.6);
        ctx.globalAlpha = 0.18 + pulse * 0.25;
        ctx.fillRect(x * grid - 1.5, y * grid - 1.5, 3, 3);
      }
    }
    ctx.globalAlpha = 1;

    drawCornerBrackets(ctx, S);

    if (isTop) {
      // Centered symmetric REAL LOOM woven mark on the top face (looks sharp from all 4 cube rotations)
      drawEmblemMark(ctx, S / 2, S / 2, S * 0.36, time);
    }

    texture.needsUpdate = true;
  };

  draw(0);
  return { canvas, ctx, texture, draw };
}

// Computes smooth dwell-and-turn yaw angle (0 -> -90° -> -180° -> -270°) aligned with the 4 beats
function computeCubeTurnIndex(p: number): number {
  const step1 = smoothstep(0.19, 0.32, p);
  const step2 = smoothstep(0.46, 0.59, p);
  const step3 = smoothstep(0.72, 0.86, p);
  return step1 + step2 + step3;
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

  const beats: readonly StoryBeat[] = [
    { el: beatEls[0], start: -0.02, peakIn: 0.0, peakOut: 0.19, end: 0.26 },
    { el: beatEls[1], start: 0.24, peakIn: 0.31, peakOut: 0.46, end: 0.53 },
    { el: beatEls[2], start: 0.51, peakIn: 0.58, peakOut: 0.72, end: 0.79 },
    { el: beatEls[3], start: 0.77, peakIn: 0.85, peakOut: 1.02, end: 1.08 },
  ];

  let lastNotifiedBeat = prefersReducedMotion ? 3 : 0;

  const updateBeatsUI = (p: number): void => {
    if (prefersReducedMotion) return;

    let dominantBeat = 0;
    let maxAlpha = -1;

    beats.forEach((b, idx) => {
      let alpha = 0;
      if (p >= b.start && p <= b.end) {
        if (p < b.peakIn) {
          alpha = smoothstep(b.start, b.peakIn, p);
        } else if (p <= b.peakOut) {
          alpha = 1;
        } else {
          alpha = 1 - smoothstep(b.peakOut, b.end, p);
        }
      }

      if (alpha > maxAlpha) {
        maxAlpha = alpha;
        dominantBeat = idx;
      }

      const yOffset = p < b.peakIn ? (1 - alpha) * 20 : -(1 - alpha) * 14;
      b.el.style.opacity = alpha.toFixed(3);
      b.el.style.transform = `translate3d(0, ${yOffset.toFixed(1)}px, 0)`;
      b.el.style.pointerEvents = alpha > 0.45 ? 'auto' : 'none';
      b.el.setAttribute('aria-hidden', alpha < 0.2 ? 'true' : 'false');
    });

    if (dominantBeat !== lastNotifiedBeat) {
      lastNotifiedBeat = dominantBeat;
      onActiveBeatChange(dominantBeat);
    }

    const skipAlpha = 1 - smoothstep(0.76, 0.88, p);
    skipButton.style.opacity = skipAlpha.toFixed(3);
    skipButton.style.pointerEvents = skipAlpha > 0.15 ? 'auto' : 'none';
  };

  const goToBeat = (beatIndex: number): void => {
    const stop = BEAT_SCROLL_STOPS[beatIndex];
    if (stop === undefined) return;
    const navH = getNavHeight();
    const sectionTop = section.getBoundingClientRect().top + window.scrollY - navH;
    const scrollable = Math.max(0, section.offsetHeight - window.innerHeight + navH);
    window.scrollTo({
      top: Math.round(sectionTop + scrollable * stop),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    updateBeatsUI(prefersReducedMotion ? 0.96 : 0);
    return { goToBeat, destroy: () => undefined };
  }

  const getStageSize = (): { width: number; height: number } => ({
    width: Math.max(1, stage.clientWidth || 520),
    height: Math.max(1, stage.clientHeight || 520),
  });

  const pixelRatio = Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2);
  const initialSize = getStageSize();
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(initialSize.width, initialSize.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    isMobile ? 42 : 36,
    initialSize.width / initialSize.height,
    0.1,
    100
  );
  camera.position.set(0, 0.35, isMobile ? 8.2 : 8.1);
  camera.lookAt(0, -0.32, 0);

  // Studio lights for crisp specular depth on the cube edges
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.82);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xf3f0e9, 1.35);
  keyLight.position.set(4.5, 6.5, 7.0);
  scene.add(keyLight);

  const tealRimLight = new THREE.PointLight(0x16aba4, 16, 18, 1.4);
  tealRimLight.position.set(-4.2, 2.2, 4.5);
  scene.add(tealRimLight);

  const beigeRimLight = new THREE.PointLight(0xd8c3a5, 10, 18, 1.5);
  beigeRimLight.position.set(4.4, -1.2, 4.2);
  scene.add(beigeRimLight);

  // 1. Subtle Undulating Particle-Mesh Wave Ribbon in Background
  const waveCols = isMobile ? 42 : 68;
  const waveRows = isMobile ? 14 : 20;
  const waveCount = waveCols * waveRows;
  const wavePos = new Float32Array(waveCount * 3);
  const wavePhase = new Float32Array(waveCount);
  const waveCol = new Float32Array(waveCount * 3);
  const colTeal = new THREE.Color(0x16aba4);
  const colAqua = new THREE.Color(0x7ef7f0);
  const colBeige = new THREE.Color(0xd8c3a5);

  let idx = 0;
  for (let r = 0; r < waveRows; r++) {
    const v = r / (waveRows - 1) - 0.5;
    for (let c = 0; c < waveCols; c++) {
      const u = c / (waveCols - 1) - 0.5;
      const i3 = idx * 3;
      wavePos[i3] = u * 9.8;
      wavePos[i3 + 1] = -0.35 + v * 2.2;
      wavePos[i3 + 2] = -3.4 + v * 2.8;
      wavePhase[idx] = r * 0.28 + c * 0.06;

      const mixCol = r % 5 === 0 ? colBeige : c % 3 === 0 ? colAqua : colTeal;
      waveCol[i3] = mixCol.r;
      waveCol[i3 + 1] = mixCol.g;
      waveCol[i3 + 2] = mixCol.b;
      idx++;
    }
  }

  const waveGeo = new THREE.BufferGeometry();
  waveGeo.setAttribute('position', new THREE.BufferAttribute(wavePos, 3));
  waveGeo.setAttribute('aPhase', new THREE.BufferAttribute(wavePhase, 1));
  waveGeo.setAttribute('aColor', new THREE.BufferAttribute(waveCol, 3));

  const waveUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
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

  // 2. Dynamic Text-Mapped 3D Cube Faces (1024px desktop / 512px mobile for razor-sharp body copy)
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const faceRes = isMobile ? 512 : 1024;

  const faceAct1 = createSideFace(SIDE_FACES[0], maxAniso, faceRes);
  const faceAct2 = createSideFace(SIDE_FACES[1], maxAniso, faceRes);
  const faceAct3 = createSideFace(SIDE_FACES[2], maxAniso, faceRes);
  const faceAct4 = createSideFace(SIDE_FACES[3], maxAniso, faceRes);
  const faceTop = createCapFace(true, maxAniso, faceRes);
  const faceBottom = createCapFace(false, maxAniso, faceRes);
  const allFaces: readonly AnimatedFace[] = [
    faceAct1,
    faceAct2,
    faceAct3,
    faceAct4,
    faceTop,
    faceBottom,
  ];

  // BoxGeometry material order: [+X (Right=Act2), -X (Left=Act4), +Y (Top), -Y (Bottom), +Z (Front=Act1), -Z (Back=Act3)]
  const cubeFaceTextures = [
    faceAct2.texture,
    faceAct4.texture,
    faceTop.texture,
    faceBottom.texture,
    faceAct1.texture,
    faceAct3.texture,
  ];

  const cubeSize = 2.65;
  const cubeGeo = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
  const cubeMaterials = cubeFaceTextures.map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.42,
        roughness: 0.22,
        metalness: 0.2,
        transparent: true,
        opacity: 1,
      })
  );

  // Glowing thin electric-teal edges hugging the cube seams (signature CRYPTIO Cinema4D detail)
  const edgesGeo = new THREE.EdgesGeometry(cubeGeo);
  const primaryEdgeMat = new THREE.LineBasicMaterial({
    color: 0x5af3eb,
    transparent: true,
    opacity: 0.88,
  });
  const outerGlowEdgesGeo = new THREE.EdgesGeometry(
    new THREE.BoxGeometry(cubeSize * 1.012, cubeSize * 1.012, cubeSize * 1.012)
  );
  const outerEdgeMat = new THREE.LineBasicMaterial({
    color: 0x16aba4,
    transparent: true,
    opacity: 0.34,
  });

  // Main cube hierarchy: outer tilt -> inner Y spin (zero gimbal wobble!)
  const cubeTiltGroup = new THREE.Group();
  const cubeSpinGroup = new THREE.Group();
  const mainCubeMesh = new THREE.Mesh(cubeGeo, cubeMaterials);
  const mainEdges = new THREE.LineSegments(edgesGeo, primaryEdgeMat);
  const outerEdges = new THREE.LineSegments(outerGlowEdgesGeo, outerEdgeMat);
  cubeSpinGroup.add(mainCubeMesh, mainEdges, outerEdges);
  cubeTiltGroup.add(cubeSpinGroup);
  scene.add(cubeTiltGroup);

  // 3. Exact Cinema4D Glossy Floor Mirror Reflection underneath the cube
  const yFloor = -1.62;
  const reflectionRoot = new THREE.Group();
  reflectionRoot.position.y = yFloor * 2;
  reflectionRoot.scale.set(1, -1, 1);
  scene.add(reflectionRoot);

  const reflTiltGroup = new THREE.Group();
  const reflSpinGroup = new THREE.Group();
  const reflMaterials = cubeFaceTextures.map(
    (tex) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: tex },
          uFloorY: { value: yFloor },
          uOpacityScale: { value: 1.0 },
        },
        vertexShader: REFL_VERTEX_SHADER,
        fragmentShader: REFL_FRAGMENT_SHADER,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
      })
  );
  const reflCubeMesh = new THREE.Mesh(cubeGeo, reflMaterials);
  const reflEdgeMat = new THREE.LineBasicMaterial({
    color: 0x16aba4,
    transparent: true,
    opacity: 0.2,
  });
  const reflEdges = new THREE.LineSegments(edgesGeo, reflEdgeMat);
  reflSpinGroup.add(reflCubeMesh, reflEdges);
  reflTiltGroup.add(reflSpinGroup);
  reflectionRoot.add(reflTiltGroup);

  // 3b. Act 4: Real Sculpted 3D Extruded REAL LOOM Emblem (Dark Charcoal + Bright Extruded Teal)
  const logoGroup = new THREE.Group();
  scene.add(logoGroup);

  const reflLogoGroup = new THREE.Group();
  reflectionRoot.add(reflLogoGroup);

  const matCharcoal3D = new THREE.MeshStandardMaterial({
    color: 0x26282c,
    emissive: 0x0b0c0f,
    emissiveIntensity: 0.35,
    metalness: 0.62,
    roughness: 0.3,
  });

  const matTeal3D = new THREE.MeshStandardMaterial({
    color: 0x16aba4,
    emissive: 0x16aba4,
    emissiveIntensity: 0.38,
    metalness: 0.24,
    roughness: 0.26,
  });

  const matReflCharcoal3D = new THREE.MeshBasicMaterial({
    color: 0x232529,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  const matReflTeal3D = new THREE.MeshBasicMaterial({
    color: 0x16aba4,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });

  const UNIT = 0.033;
  const logoPieces: LogoPieceEntry[] = EMBLEM_3D_BARS.map(([x, y, w, h, zOff, isTeal], idx) => {
    const depth = isTeal ? 0.24 : 0.18;
    const geo = new THREE.BoxGeometry(w * UNIT, h * UNIT, depth);
    const mesh = new THREE.Mesh(geo, isTeal ? matTeal3D : matCharcoal3D);
    const reflMesh = new THREE.Mesh(geo, isTeal ? matReflTeal3D : matReflCharcoal3D);

    const targetPos = new THREE.Vector3(
      (x + w / 2 - 50) * UNIT,
      -(y + h / 2 - 50) * UNIT,
      zOff
    );

    const dirAngle = (idx / EMBLEM_3D_BARS.length) * Math.PI * 2;
    const startPos = new THREE.Vector3(
      targetPos.x + Math.cos(dirAngle) * 2.2,
      targetPos.y + Math.sin(dirAngle) * 1.9,
      targetPos.z - 2.4 + (idx % 3) * 0.8
    );

    mesh.position.copy(startPos);
    mesh.scale.setScalar(0.001);
    reflMesh.position.copy(startPos);
    reflMesh.scale.setScalar(0.001);
    logoGroup.add(mesh);
    reflLogoGroup.add(reflMesh);

    return { mesh, reflMesh, targetPos, startPos };
  });
  logoGroup.visible = false;
  reflLogoGroup.visible = false;

  // Soft glossy glow pool sitting directly on the floor plane under the cube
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

  // Re-render all faces once Montserrat font finishes loading
  if ('fonts' in document) {
    void document.fonts.ready.then(() => {
      if (!destroyed) {
        allFaces.forEach((f) => f.draw(0));
      }
    });
  }

  // 4. Scroll Choreography & Pointer Tilt
  let targetProgress = prefersReducedMotion ? 0.96 : 0;
  let smoothProgress = targetProgress;
  let pointerX = 0;
  let pointerY = 0;
  let smoothPtrX = 0;
  let smoothPtrY = 0;
  let isSectionVisible = true;
  let rafId = 0;
  let destroyed = false;
  let lastFaceRedraw = -1;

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

  const clock = new THREE.Clock();

  const renderFrame = (elapsed: number): void => {
    if (!renderer) return;

    smoothProgress += (targetProgress - smoothProgress) * (prefersReducedMotion ? 1 : 0.14);
    smoothPtrX += ((prefersReducedMotion ? 0 : pointerX) - smoothPtrX) * 0.065;
    smoothPtrY += ((prefersReducedMotion ? 0 : pointerY) - smoothPtrY) * 0.065;

    const p = smoothProgress;

    // Redraw animated cube face textures at ~24fps to keep the GPU silk-smooth at 60fps
    if (!prefersReducedMotion && elapsed - lastFaceRedraw > 0.042) {
      lastFaceRedraw = elapsed;
      const activeIdx = Math.round(computeCubeTurnIndex(p));
      // Always animate the visible active face, top face, and next adjacent face
      allFaces[activeIdx]?.draw(elapsed);
      allFaces[Math.min(3, activeIdx + 1)]?.draw(elapsed);
      faceTop.draw(elapsed);
    }

    // Acts 1-3: 3D Cube with story copy inside each face; Act 4: Cube dissolves into sculpted 3D REAL LOOM emblem
    const cubeFadeOut = 1 - smoothstep(0.71, 0.84, p);
    const logoAppear = smoothstep(0.74, 0.91, p);

    // Weightless Cinema4D float + crisp 90° dwell-and-turn spin across Acts 1 -> 3
    const floatY = prefersReducedMotion ? 0 : Math.sin(elapsed * 1.15) * 0.09;
    const cubeY = 0.28 + floatY;
    const turnIndex = computeCubeTurnIndex(p);

    const baseTiltX =
      0.27 + (prefersReducedMotion ? 0 : Math.sin(elapsed * 0.7) * 0.025) + smoothPtrY * 0.11;
    const baseTiltZ = prefersReducedMotion ? 0 : Math.cos(elapsed * 0.65) * 0.02;
    const spinYaw = -turnIndex * (Math.PI / 2) - 0.26 + smoothPtrX * 0.16;

    const showCube = cubeFadeOut > 0.01;
    cubeTiltGroup.visible = showCube;
    reflTiltGroup.visible = showCube;
    if (showCube) {
      const cubeScale = 0.72 + cubeFadeOut * 0.28;
      cubeTiltGroup.position.set(0, cubeY, 0);
      cubeTiltGroup.rotation.set(baseTiltX, 0, baseTiltZ);
      cubeTiltGroup.scale.setScalar(cubeScale);
      cubeSpinGroup.rotation.set(0, spinYaw, 0);

      cubeMaterials.forEach((m) => {
        m.opacity = cubeFadeOut;
      });
      primaryEdgeMat.opacity = (0.78 + Math.sin(elapsed * 1.6) * 0.14) * cubeFadeOut;
      outerEdgeMat.opacity = 0.34 * cubeFadeOut;

      reflTiltGroup.position.copy(cubeTiltGroup.position);
      reflTiltGroup.rotation.copy(cubeTiltGroup.rotation);
      reflTiltGroup.scale.copy(cubeTiltGroup.scale);
      reflSpinGroup.rotation.copy(cubeSpinGroup.rotation);
      reflMaterials.forEach((m) => {
        m.uniforms.uOpacityScale.value = cubeFadeOut;
      });
      reflEdgeMat.opacity = 0.2 * cubeFadeOut;
    }

    // Act 4: Sculpted 3D extruded dark-charcoal & teal REAL LOOM emblem weaves into lock-in
    const showLogo = logoAppear > 0.005;
    logoGroup.visible = showLogo;
    reflLogoGroup.visible = showLogo;
    if (showLogo) {
      logoPieces.forEach((piece, idx) => {
        const stagger = (idx / logoPieces.length) * 0.14;
        const localT = smoothstep(0.72 + stagger * 0.55, 0.89 + stagger * 0.35, p);
        const s = Math.max(0.001, localT);
        piece.mesh.position.lerpVectors(piece.startPos, piece.targetPos, localT);
        piece.mesh.rotation.x = (1 - localT) * 0.65;
        piece.mesh.rotation.y = (1 - localT) * 0.85;
        piece.mesh.scale.setScalar(s);

        piece.reflMesh.position.copy(piece.mesh.position);
        piece.reflMesh.rotation.copy(piece.mesh.rotation);
        piece.reflMesh.scale.copy(piece.mesh.scale);
      });

      const logoY = 0.22 + floatY * 0.7;
      const logoRotY =
        (prefersReducedMotion ? -0.14 : Math.sin(elapsed * 0.55) * 0.14 - 0.1) +
        smoothPtrX * 0.18;
      const logoRotX =
        (prefersReducedMotion ? 0.05 : Math.cos(elapsed * 0.45) * 0.045 + 0.04) +
        smoothPtrY * 0.1;

      logoGroup.position.set(0, logoY, 0);
      logoGroup.rotation.set(logoRotX, logoRotY, 0);
      reflLogoGroup.position.copy(logoGroup.position);
      reflLogoGroup.rotation.copy(logoGroup.rotation);

      matReflCharcoal3D.opacity = 0.22 * logoAppear;
      matReflTeal3D.opacity = 0.28 * logoAppear;
    }

    // Ambient rim light sweep
    tealRimLight.position.x = -3.8 + Math.sin(elapsed * 0.7) * 1.4;
    beigeRimLight.position.y = -1.0 + Math.cos(elapsed * 0.6) * 1.0;

    waveUniforms.uTime.value = elapsed;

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
      renderFrame(0);
    }
  };

  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(stage);

  const animate = (): void => {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);
    if (!isSectionVisible) return;
    renderFrame(clock.getElapsedTime());
  };

  if (prefersReducedMotion) {
    allFaces.forEach((f) => f.draw(0));
    renderFrame(0);
  } else {
    animate();
  }

  return {
    goToBeat,
    destroy: () => {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      scrollTrigger?.kill();
      visObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      disposeObjectResources(scene);
      renderer?.dispose();
    },
  };
}
