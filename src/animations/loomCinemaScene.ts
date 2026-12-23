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
  readonly motif: 'threads' | 'weave' | 'architecture' | 'peek';
  readonly tintPrimary: string;
  readonly tintSecondary: string;
}

interface AnimatedFace {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly draw: (time: number) => void;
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
  readonly faceIndex: number; // 0: +Z (Act1), 1: +X (Act2), 2: -Z (Act3), 3: -X (Peek), 4: +Y (Top), 5: -Y (Bottom)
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
  readonly skinMat: THREE.MeshStandardMaterial;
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

// Scroll progress anchors for each clickable pagination dot
const BEAT_SCROLL_STOPS = [0.0, 0.38, 0.65, 0.96] as const;

// Exact 24 non-overlapping bars of the REAL LOOM woven mark (all flush on z = 0 so top/bottom edges align cleanly in perspective)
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
  // Signature extruded teal horizontal & continuous vertical strands (exact same Z-plane for flush top/bottom alignment)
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

    const baseGrad = ctx.createLinearGradient(0, 0, S, S);
    baseGrad.addColorStop(0, '#13151A');
    baseGrad.addColorStop(0.55, '#191B20');
    baseGrad.addColorStop(1, '#101216');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, S, S);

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
      const pulse = 1 + Math.sin(time * 1.1) * 0.04;
      ctx.strokeStyle = 'rgba(22, 171, 164, 0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(S * 0.5, S * 0.5, S * 0.28 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(216, 195, 165, 0.22)';
      ctx.strokeRect(S * 0.24, S * 0.24, S * 0.52, S * 0.52);
    } else {
      // Clean dark woven architectural peek face (no competing flat text before the box breaks into the 3D logo)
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
      drawEmblemMark(ctx, S / 2, S / 2, S * 0.34, time);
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
      drawEmblemMark(ctx, S / 2, S / 2, S * 0.36, time);
    }

    texture.needsUpdate = true;
  };

  draw(0);
  return { canvas, ctx, texture, draw };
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

  // Matches BoxGeometry face order cleanly: 0:+Z(Act1), 1:+X(Act2), 2:-Z(Act3), 3:-X(Peek), 4:+Y(Top), 5:-Y(Bottom)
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

// Pairs the 24 cube tiles 1-to-1 with the 24 REAL LOOM bars by nearest spatial proximity at the Act 3 break angle
function pairTilesToBars(
  tiles: readonly CubeTileSlot[],
  bars: readonly EmblemBar[],
  unit: number
): Array<{ readonly tile: CubeTileSlot; readonly bar: EmblemBar; readonly barIndex: number }> {
  const breakCubeQuat = new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(0.27, 0, 0))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI - 0.26, 0)));

  const tileWorldAtBreak = tiles.map((t) => t.localPos.clone().applyQuaternion(breakCubeQuat));

  // Assign the 3 hero teal bars first so they burst straight from the prominent front-facing Act 3 / top tiles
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
      // Slight preference for front-facing tiles when assigning teal signature bars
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

// Dwell-and-turn across Acts 1 (0°) -> Act 2 (-90°) -> Act 3 (-180°), then hold steady as the cube breaks into the 3D logo
function computeCubeTurnIndex(p: number): number {
  const step1 = smoothstep(0.19, 0.32, p);
  const step2 = smoothstep(0.46, 0.59, p);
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
    { el: beatEls[2], start: 0.51, peakIn: 0.58, peakOut: 0.71, end: 0.78 },
    { el: beatEls[3], start: 0.77, peakIn: 0.86, peakOut: 1.02, end: 1.08 },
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

  // Balanced neutral studio lighting (even charcoal tone across top & bottom, zero cyan stain on charcoal bars)
  const hemiLight = new THREE.HemisphereLight(0xf3f0e9, 0x2e3036, 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xf3f0e9, 1.55);
  keyLight.position.set(4.5, 6.0, 8.5);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xeae6dc, 0.95);
  fillLight.position.set(-5.0, -3.0, 7.5);
  scene.add(fillLight);

  const beigeRimLight = new THREE.PointLight(0xd8c3a5, 7, 20, 1.5);
  beigeRimLight.position.set(4.2, -1.0, 4.5);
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

  // 2. Dynamic 1024px Animated Textures for the 6 Cube Faces
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const faceRes = isMobile ? 512 : 1024;

  const faceAct1 = createSideFace(SIDE_FACES[0], maxAniso, faceRes);
  const faceAct2 = createSideFace(SIDE_FACES[1], maxAniso, faceRes);
  const faceAct3 = createSideFace(SIDE_FACES[2], maxAniso, faceRes);
  const facePeek = createSideFace(SIDE_FACES[3], maxAniso, faceRes);
  const faceTop = createCapFace(true, maxAniso, faceRes);
  const faceBottom = createCapFace(false, maxAniso, faceRes);

  // Indexed to match CubeTileSlot.faceIndex: 0:+Z(Act1), 1:+X(Act2), 2:-Z(Act3), 3:-X(Peek), 4:+Y(Top), 5:-Y(Bottom)
  const orderedFaces: readonly AnimatedFace[] = [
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

  // Glowing outer wireframe seams around the intact cube (flare & snap away as the box cracks open)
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

  // Shared unit cube geometry + 4 UV-remapped quadrant skins (reused across all 24 pieces)
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const quadrantGeos: Record<string, THREE.PlaneGeometry> = {
    '0-0': createQuadrantPlaneGeometry(0, 0),
    '1-0': createQuadrantPlaneGeometry(1, 0),
    '0-1': createQuadrantPlaneGeometry(0, 1),
    '1-1': createQuadrantPlaneGeometry(1, 1),
  };

  // Sculpted 3D REAL LOOM bar materials (uniform brand charcoal #36373A & clean extruded teal #16ABA4)
  const matCharcoal3D = new THREE.MeshStandardMaterial({
    color: 0x36373a,
    emissive: 0x141518,
    emissiveIntensity: 0.4,
    metalness: 0.34,
    roughness: 0.42,
  });

  const matTeal3D = new THREE.MeshStandardMaterial({
    color: 0x16aba4,
    emissive: 0x16aba4,
    emissiveIntensity: 0.34,
    metalness: 0.22,
    roughness: 0.28,
  });

  const tileSlots = buildCubeTileSlots(cubeSize, tileThickness);
  const pairedPieces = pairTilesToBars(tileSlots, EMBLEM_3D_BARS, UNIT);

  const pieces: MorphPiece[] = pairedPieces.map(({ tile, bar }, idx) => {
    const [x, y, w, h, zOff, isTeal] = bar;
    const depth = 0.22;
    const faceTex = orderedFaces[tile.faceIndex].texture;
    const quadGeo = quadrantGeos[`${tile.col}-${tile.row}`];

    // Main morphing piece: solid 3D bar body + textured quadrant skin flush on +Z
    const root = new THREE.Group();
    const bodyMesh = new THREE.Mesh(unitBoxGeo, isTeal ? matTeal3D : matCharcoal3D);

    const skinMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      emissiveMap: faceTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.2,
      transparent: true,
      opacity: 1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const skinMesh = new THREE.Mesh(quadGeo, skinMat);
    skinMesh.position.z = 0.502;
    root.add(bodyMesh, skinMesh);
    scene.add(root);

    // Mirrored twin inside reflectionRoot with world-space vertical floor fade
    const reflRoot = new THREE.Group();
    const reflBodyMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(isTeal ? 0x16aba4 : 0x222428) },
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

    // Deterministic organic crack stagger & tumble axis per shard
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
      stagger: (idx % 6) * 0.018 + (isTeal ? 0.025 : 0),
      explodeDist: 0.72 + (idx % 5) * 0.14,
      tumbleAxis,
      tumbleSign: idx % 2 === 0 ? 1 : -1,
    };
  });

  // Soft glossy glow pool sitting directly on the floor plane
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

  if ('fonts' in document) {
    void document.fonts.ready.then(() => {
      if (!destroyed) {
        orderedFaces.forEach((f) => f.draw(0));
      }
    });
  }

  // 4. Scroll Choreography & Pointer Parallax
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

  // Reusable scratch math objects (zero per-frame GC allocation)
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

  const clock = new THREE.Clock();

  const renderFrame = (elapsed: number): void => {
    if (!renderer) return;

    smoothProgress += (targetProgress - smoothProgress) * (prefersReducedMotion ? 1 : 0.14);
    smoothPtrX += ((prefersReducedMotion ? 0 : pointerX) - smoothPtrX) * 0.065;
    smoothPtrY += ((prefersReducedMotion ? 0 : pointerY) - smoothPtrY) * 0.065;

    const p = smoothProgress;

    // Redraw animated cube face textures while cube faces are visible
    if (!prefersReducedMotion && p < 0.85 && elapsed - lastFaceRedraw > 0.042) {
      lastFaceRedraw = elapsed;
      const activeIdx = Math.min(2, Math.round(computeCubeTurnIndex(p)));
      orderedFaces[activeIdx]?.draw(elapsed);
      orderedFaces[Math.min(3, activeIdx + 1)]?.draw(elapsed);
      faceTop.draw(elapsed);
    }

    // Cube parent pose (Acts 1–3)
    const floatY = prefersReducedMotion ? 0 : Math.sin(elapsed * 1.15) * 0.09;
    cubeOrigin.set(0, 0.28 + floatY, 0);

    const turnIndex = computeCubeTurnIndex(p);
    const preBreakTwist = smoothstep(0.68, 0.78, p) * 0.22;
    const baseTiltX =
      0.27 + (prefersReducedMotion ? 0 : Math.sin(elapsed * 0.7) * 0.025) + smoothPtrY * 0.11;
    const baseTiltZ = prefersReducedMotion ? 0 : Math.cos(elapsed * 0.65) * 0.02;
    const spinYaw = -turnIndex * (Math.PI / 2) - 0.26 - preBreakTwist + smoothPtrX * 0.16;

    tiltQuat.setFromEuler(eulerScratch.set(baseTiltX, 0, baseTiltZ));
    spinQuat.setFromEuler(eulerScratch.set(0, spinYaw, 0));
    cubeQuat.copy(tiltQuat).multiply(spinQuat);

    // Logo parent pose (Act 4)
    logoOrigin.set(0, 0.22 + floatY * 0.7, 0);
    const logoRotY =
      (prefersReducedMotion ? -0.14 : Math.sin(elapsed * 0.55) * 0.14 - 0.1) + smoothPtrX * 0.18;
    const logoRotX =
      (prefersReducedMotion ? 0.05 : Math.cos(elapsed * 0.45) * 0.045 + 0.04) + smoothPtrY * 0.1;
    logoQuat.setFromEuler(eulerScratch.set(logoRotX, logoRotY, 0));

    // Glowing cube seams flare briefly right as the box cracks, then dissolve cleanly
    const seamFlare = smoothstep(0.66, 0.72, p) * (1 - smoothstep(0.72, 0.76, p));
    const seamFade = 1 - smoothstep(0.7, 0.77, p);
    const showSeams = seamFade > 0.01;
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
        Math.min(1, 0.78 + Math.sin(elapsed * 1.6) * 0.12 + seamFlare * 0.4) * seamFade;
      outerEdgeMat.opacity = (0.34 + seamFlare * 0.45) * seamFade;
      reflEdgeMat.opacity = 0.2 * seamFade;
    }

    // Update all 24 unified cube-shard -> logo-bar pieces (ZERO separate popping objects!)
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];

      // Start pose: exact airtight quadrant on the glowing 3D cube
      posA.copy(piece.tile.localPos).applyQuaternion(cubeQuat).add(cubeOrigin);
      quatA.copy(cubeQuat).multiply(piece.tile.localQuat);

      // End pose: exact sculpted 3D bar in the REAL LOOM emblem
      posB.copy(piece.logoLocalPos).applyQuaternion(logoQuat).add(logoOrigin);

      // Per-piece break progress (0 = intact cube tile, 1 = locked 3D logo bar)
      const m = smoothstep(0.7 + piece.stagger, 0.87 + piece.stagger * 0.75, p);

      if (m <= 0.0001) {
        // Locked cleanly into the solid airtight cube (zero edge overlap / zero teal bleed)
        piece.root.position.copy(posA);
        piece.root.quaternion.copy(quatA);
        piece.root.scale.copy(scaleA);

        piece.bodyMesh.visible = false;
        piece.skinMesh.visible = true;
        piece.skinMesh.scale.setScalar(1.002);
        piece.skinMat.opacity = 1;

        piece.reflRoot.position.copy(posA);
        piece.reflRoot.quaternion.copy(quatA);
        piece.reflRoot.scale.copy(scaleA);
        piece.reflSkinMesh.visible = true;
        piece.reflSkinMat.uniforms.uOpacityScale.value = 1;
        piece.reflBodyMat.uniforms.uOpacity.value = 0;
      } else if (m >= 0.9999) {
        // Locked cleanly into the sculpted 3D REAL LOOM emblem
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
        // Fracturing outward along face normal, flipping mid-air, and morphing proportions directly into logo bar!
        piece.bodyMesh.visible = true;
        piece.skinMesh.scale.setScalar(1.0);
        worldNormal.copy(piece.tile.faceNormal).applyQuaternion(cubeQuat);
        posMid
          .copy(posA)
          .lerp(posB, 0.42)
          .addScaledVector(worldNormal, piece.explodeDist);

        // Quadratic Bezier arc: posA -> posMid (cracked outward) -> posB (logo lock-in)
        const inv = 1 - m;
        piece.root.position
          .set(0, 0, 0)
          .addScaledVector(posA, inv * inv)
          .addScaledVector(posMid, 2 * inv * m)
          .addScaledVector(posB, m * m);

        // Smooth orientation blend + sculptural mid-air flip that resolves cleanly at m=1
        quatMid.copy(quatA).slerp(logoQuat, smoothstep(0.12, 0.92, m));
        const flipAngle = Math.sin(m * Math.PI) * 1.35 * piece.tumbleSign;
        tumbleQuat.setFromAxisAngle(piece.tumbleAxis, flipAngle);
        piece.root.quaternion.copy(quatMid).multiply(tumbleQuat);

        // First break off as a crisp square shard (0..0.18), then stretch & extrude into exact logo bar shape
        const shapeT = smoothstep(0.16, 0.9, m);
        piece.root.scale.lerpVectors(scaleA, piece.logoScale, shapeT);

        // Fade front text skin away mid-flip so the sculpted dark-charcoal / extruded teal bar emerges cleanly
        const skinAlpha = 1 - smoothstep(0.18, 0.56, m);
        piece.skinMesh.visible = skinAlpha > 0.01;
        piece.skinMat.opacity = skinAlpha;

        // Mirror every fracturing & morphing shard in real time on the glossy floor!
        piece.reflRoot.position.copy(piece.root.position);
        piece.reflRoot.quaternion.copy(piece.root.quaternion);
        piece.reflRoot.scale.copy(piece.root.scale);
        piece.reflSkinMesh.visible = skinAlpha > 0.01;
        piece.reflSkinMat.uniforms.uOpacityScale.value = skinAlpha;
        piece.reflBodyMat.uniforms.uOpacity.value =
          (1 - skinAlpha) * (piece.isTeal ? 0.32 : 0.24);
      }
    }

    // Ambient rim light motion & gentle wave softening during Act 4 logo lock-in
    beigeRimLight.position.y = -1.0 + Math.cos(elapsed * 0.6) * 1.0;

    waveUniforms.uTime.value = elapsed;
    waveUniforms.uOpacityScale.value = 1 - smoothstep(0.76, 0.92, p) * 0.72;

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
    orderedFaces.forEach((f) => f.draw(0));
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
