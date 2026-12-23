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

interface LogoPieceEntry {
  readonly mesh: THREE.Mesh;
  readonly targetPos: THREE.Vector3;
  readonly startPos: THREE.Vector3;
}

interface StoryBeat {
  readonly el: HTMLElement;
  readonly start: number;
  readonly peakIn: number;
  readonly peakOut: number;
  readonly end: number;
}

interface OrbitRingEntry {
  readonly line: THREE.LineLoop;
  readonly material: THREE.LineBasicMaterial;
  readonly bead: THREE.Mesh;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly tiltZ: number;
  readonly speed: number;
  readonly phase: number;
}

type EmblemBar = readonly [
  x: number,
  y: number,
  w: number,
  h: number,
  zOffset: number,
  isTeal: boolean,
];

// Scroll progress anchor for each clickable pagination dot (centered in each act's plateau)
const BEAT_SCROLL_STOPS = [0.0, 0.38, 0.65, 0.96] as const;

// Exact geometric bars mapped from the 100x100 REAL LOOM woven mark
const EMBLEM_BARS: readonly EmblemBar[] = [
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
  [4, 58, 22, 9, 0.05, false],
  [44, 58, 25, 9, 0.05, false],
  [85, 58, 15, 9, 0.05, false],
  // Signature glowing teal horizontal & continuous vertical strands
  [4, 36, 65, 9, 0.11, true],
  [85, 36, 15, 9, 0.11, true],
  [72, 4, 10, 92, 0.18, true],
];

// Silky Particle Sphere Shader: morphs Cloud -> Fibonacci Woven Orb -> Ambient Emblem Halo
const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aSpherePos;
  attribute vec3 aHaloPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOrbBlend;
  uniform float uTension;
  uniform float uHaloBlend;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // 1. Loose airy cloud -> tightly woven Fibonacci holographic sphere
    vec3 basePos = mix(position, aSpherePos, uOrbBlend);

    // Subtle woven harmonic wave across the sphere surface during Acts 2-3
    float wave =
      sin(basePos.y * 3.8 + uTime * 0.95 + aSeed * 6.2831) * 0.065 +
      cos(basePos.x * 3.2 - uTime * 0.72 + aSeed * 3.1415) * 0.045;
    float radialBreath = (1.0 - uOrbBlend * 0.55) * 0.14 + uTension * 0.05;
    vec3 dir = normalize(basePos + vec3(0.0001));
    basePos += dir * wave * (0.45 + radialBreath * 4.0);

    // Gentle orbital drift in cloud state
    float driftAngle = uTime * (0.08 + aSeed * 0.06) * (1.0 - uOrbBlend * 0.6);
    float s = sin(driftAngle);
    float c = cos(driftAngle);
    basePos.xz = mat2(c, -s, s, c) * basePos.xz;

    // 2. Exhale gracefully into a soft outer halo during Act 4 emblem lock-in
    vec3 finalPos = mix(basePos, aHaloPos, uHaloBlend);

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.7 + 0.3 * sin(uTime * (1.4 + aSeed * 1.8) + aSeed * 12.566);
    float depthFade = clamp(10.5 / max(1.0, -mvPosition.z), 0.55, 1.45);
    gl_PointSize = aSize * uPixelRatio * depthFade * mix(1.0, 0.82, uHaloBlend);

    // Slightly soften halo dust so the metallic REAL LOOM emblem stays razor crisp
    vColor = aColor;
    vAlpha = twinkle * mix(0.88, 0.34, uHaloBlend);
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float distSq = dot(centered, centered);
    if (distSq > 0.25) discard;

    // Soft glowing pinpoint core with airy Gaussian falloff
    float glow = exp(-distSq * 22.0) + exp(-distSq * 7.5) * 0.42;
    gl_FragColor = vec4(vColor * 1.15, clamp(glow, 0.0, 1.0) * vAlpha);
  }
`;

// Silky Volumetric Fresnel Wisp Shell Shader (PYTIA-inspired translucent luminous ribbons)
const WISP_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uWaveAmp;
  uniform float uTension;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  varying float vWave;

  void main() {
    vLocalPos = position;
    float t = uTime * uFlowSpeed;

    // Smooth layered silk undulations hugging the orb surface
    float w1 = sin(position.y * 2.9 + position.x * 1.7 + t);
    float w2 = cos(position.z * 3.1 - position.y * 2.1 + t * 0.85);
    float w3 = sin((position.x - position.z) * 4.2 + t * 1.25);
    float disp = (w1 * 0.5 + w2 * 0.35 + w3 * 0.15) * uWaveAmp;

    // Add subtle woven longitude/latitude micro-tension in Act 3
    float weaveRipple = sin(position.x * 10.0) * sin(position.y * 10.0) * 0.025 * uTension;
    vec3 displaced = position + normal * (disp + weaveRipple);
    vWave = w1 * 0.5 + w2 * 0.5;

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const WISP_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uTension;
  uniform float uPhaseOffset;
  uniform vec3 uColorDeep;
  uniform vec3 uColorTeal;
  uniform vec3 uColorAqua;
  uniform vec3 uColorBeige;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  varying float vWave;

  void main() {
    float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
    float fresnel = pow(1.0 - ndotv, 2.35);

    // Flowing translucent silk ribbon streams wrapping the sphere
    vec3 p = normalize(vLocalPos);
    float t = uTime * 0.55 + uPhaseOffset;
    float swirlA = sin(p.y * 7.5 + sin(p.x * 4.2 + t) * 2.4 - t * 1.1);
    float swirlB = cos(p.x * 6.0 - cos(p.z * 4.8 - t * 0.8) * 2.2 + t * 0.9);
    float ribbon = smoothstep(0.08, 0.95, abs(swirlA * 0.6 + swirlB * 0.4));
    float fineStrands = pow(0.5 + 0.5 * sin(p.y * 22.0 + p.x * 14.0 + t * 1.6), 4.0);

    // Woven orthogonal filigree fades in gently during Act 3
    float weaveX = pow(0.5 + 0.5 * cos(p.x * 26.0 + t * 0.35), 8.0);
    float weaveY = pow(0.5 + 0.5 * cos(p.y * 26.0 - t * 0.35), 8.0);
    float weaveGrid = (weaveX + weaveY) * 0.42 * uTension;

    float intensity = fresnel * (0.58 + ribbon * 0.72) + fineStrands * fresnel * 0.55 + weaveGrid * (0.28 + fresnel * 0.72);

    vec3 col = mix(uColorDeep, uColorTeal, smoothstep(0.15, 0.75, ribbon + fresnel * 0.35));
    col = mix(col, uColorAqua, smoothstep(0.58, 1.0, fresnel + fineStrands * 0.4));
    col = mix(col, uColorBeige, clamp((vWave * 0.5 + 0.5) * 0.28 * fresnel + weaveGrid * 0.35, 0.0, 0.42));

    float alpha = clamp(intensity, 0.0, 1.0) * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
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

function disposeObjectResources(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();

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

    // Quietly fade the Skip cue once the finale arrives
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
    updateBeatsUI(prefersReducedMotion ? 0.94 : 0);
    return { goToBeat, destroy: () => undefined };
  }

  const getStageSize = (): { width: number; height: number } => ({
    width: Math.max(1, stage.clientWidth || 480),
    height: Math.max(1, stage.clientHeight || 480),
  });

  const pixelRatio = Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2);
  const initialSize = getStageSize();
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(initialSize.width, initialSize.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    isMobile ? 42 : 38,
    initialSize.width / initialSize.height,
    0.1,
    100
  );
  camera.position.set(0, 0, isMobile ? 8.6 : 9.0);

  // 1. Refined Studio Lighting Rig (for the sculpted metallic REAL LOOM emblem)
  const hemiLight = new THREE.HemisphereLight(0xf3f0e9, 0x2a2a2f, 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xf3f0e9, 2.8);
  keyLight.position.set(4.5, 6.5, 9.5);
  scene.add(keyLight);

  const frontFillLight = new THREE.DirectionalLight(0xd8c3a5, 1.25);
  frontFillLight.position.set(-4.5, 2.5, 8.0);
  scene.add(frontFillLight);

  const beigeFillLight = new THREE.PointLight(0xd8c3a5, 14, 24, 1.35);
  beigeFillLight.position.set(-5.0, -2.5, 5.5);
  scene.add(beigeFillLight);

  const sweepLight = new THREE.PointLight(0x16aba4, 18, 22, 1.4);
  sweepLight.position.set(4.5, 2.0, 5.5);
  scene.add(sweepLight);

  // Master floating sculpture group (gentle pointer parallax lives here)
  const rigGroup = new THREE.Group();
  scene.add(rigGroup);

  // 2. Silky Luminous Particle Orb (Single GPU Draw Call)
  const orbGroup = new THREE.Group();
  rigGroup.add(orbGroup);

  const particleCount = isMobile ? 1200 : 2400;
  const cloudPositions = new Float32Array(particleCount * 3);
  const spherePositions = new Float32Array(particleCount * 3);
  const haloPositions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const sizes = new Float32Array(particleCount);
  const seeds = new Float32Array(particleCount);

  const colTeal = new THREE.Color(0x16aba4);
  const colAqua = new THREE.Color(0x7ef7f0);
  const colBeige = new THREE.Color(0xd8c3a5);
  const colPaper = new THREE.Color(0xf3f0e9);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const orbRadius = 2.05;

  for (let i = 0; i < particleCount; i++) {
    const i3 = i * 3;
    const t = (i + 0.5) / particleCount;

    // Fibonacci sphere base + subtle radial shimmer depth
    const y = 1 - 2 * t;
    const ringR = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const shellJitter = 1.0 + (Math.random() - 0.5) * 0.14;
    const sx = Math.cos(theta) * ringR * orbRadius * shellJitter;
    const sy = y * orbRadius * shellJitter;
    const sz = Math.sin(theta) * ringR * orbRadius * shellJitter;

    spherePositions[i3] = sx;
    spherePositions[i3 + 1] = sy;
    spherePositions[i3 + 2] = sz;

    // Act 1 loose luminous cloud (kept comfortably inside the stage bounds)
    const cloudScale = 1.1 + Math.random() * 0.44;
    cloudPositions[i3] = sx * cloudScale + (Math.random() - 0.5) * 0.36;
    cloudPositions[i3 + 1] = sy * cloudScale + (Math.random() - 0.5) * 0.36;
    cloudPositions[i3 + 2] = sz * cloudScale + (Math.random() - 0.5) * 0.36;

    // Act 4 wide soft halo framing the sculpted REAL LOOM emblem
    const haloAngle = Math.random() * Math.PI * 2;
    const haloRadius = 2.05 + Math.random() * 1.1;
    const haloZ = (Math.random() - 0.5) * 2.2 - 0.8;
    haloPositions[i3] = Math.cos(haloAngle) * haloRadius;
    haloPositions[i3 + 1] = Math.sin(haloAngle) * haloRadius * 0.88;
    haloPositions[i3 + 2] = haloZ;

    // Color blend: primarily brand teal + luminous ice-aqua, dusted with warm beige & paper
    const r = Math.random();
    const chosen =
      r < 0.48 ? colTeal : r < 0.72 ? colAqua : r < 0.9 ? colBeige : colPaper;
    colors[i3] = chosen.r;
    colors[i3 + 1] = chosen.g;
    colors[i3 + 2] = chosen.b;

    // Mostly ultra-fine pinpoint stardust with occasional crisp highlights
    sizes[i] = Math.random() > 0.9 ? 4.4 + Math.random() * 2.2 : 1.7 + Math.random() * 1.9;
    seeds[i] = Math.random();
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(cloudPositions, 3));
  particleGeo.setAttribute('aSpherePos', new THREE.BufferAttribute(spherePositions, 3));
  particleGeo.setAttribute('aHaloPos', new THREE.BufferAttribute(haloPositions, 3));
  particleGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  particleGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const particleUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uOrbBlend: { value: 0 },
    uTension: { value: 0 },
    uHaloBlend: { value: 0 },
  };

  const particleMat = new THREE.ShaderMaterial({
    uniforms: particleUniforms,
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particleMesh = new THREE.Points(particleGeo, particleMat);
  orbGroup.add(particleMesh);

  // 3. Layered Silky Fresnel Energy Wisps (Translucent Flowing Shells)
  const wispUniformsInner = {
    uTime: { value: 0 },
    uFlowSpeed: { value: 0.72 },
    uWaveAmp: { value: 0.14 },
    uOpacity: { value: 0.2 },
    uTension: { value: 0 },
    uPhaseOffset: { value: 0.0 },
    uColorDeep: { value: new THREE.Color(0x0b5855) },
    uColorTeal: { value: new THREE.Color(0x16aba4) },
    uColorAqua: { value: new THREE.Color(0x8ff9f2) },
    uColorBeige: { value: new THREE.Color(0xd8c3a5) },
  };

  const wispUniformsOuter = {
    uTime: { value: 0 },
    uFlowSpeed: { value: -0.54 },
    uWaveAmp: { value: 0.2 },
    uOpacity: { value: 0.12 },
    uTension: { value: 0 },
    uPhaseOffset: { value: 2.3 },
    uColorDeep: { value: new THREE.Color(0x0c4c4a) },
    uColorTeal: { value: new THREE.Color(0x16aba4) },
    uColorAqua: { value: new THREE.Color(0x70efe7) },
    uColorBeige: { value: new THREE.Color(0xd8c3a5) },
  };

  const innerWispMesh = new THREE.Mesh(
    new THREE.SphereGeometry(orbRadius * 0.98, isMobile ? 44 : 68, isMobile ? 44 : 68),
    new THREE.ShaderMaterial({
      uniforms: wispUniformsInner,
      vertexShader: WISP_VERTEX_SHADER,
      fragmentShader: WISP_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );

  const outerWispMesh = new THREE.Mesh(
    new THREE.SphereGeometry(orbRadius * 1.07, isMobile ? 36 : 56, isMobile ? 36 : 56),
    new THREE.ShaderMaterial({
      uniforms: wispUniformsOuter,
      vertexShader: WISP_VERTEX_SHADER,
      fragmentShader: WISP_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    })
  );

  orbGroup.add(innerWispMesh, outerWispMesh);

  // 4. Hair-Thin Delicate Orbital Rings + Gliding Micro-Beads (Acts 2–3)
  const ringsGroup = new THREE.Group();
  orbGroup.add(ringsGroup);

  const ringSpecs = [
    { rx: 2.42, ry: 2.42, tx: 1.05, ty: 0.25, tz: 0.2, color: 0x16aba4, speed: 0.36, phase: 0.0 },
    { rx: 2.64, ry: 2.52, tx: 0.45, ty: 1.12, tz: -0.35, color: 0xd8c3a5, speed: -0.28, phase: 2.1 },
    { rx: 2.26, ry: 2.34, tx: -0.78, ty: 0.55, tz: 0.65, color: 0x7ef7f0, speed: 0.44, phase: 4.2 },
  ] as const;

  const beadGeo = new THREE.SphereGeometry(0.036, 10, 10);
  const orbitRings: OrbitRingEntry[] = ringSpecs.map((spec) => {
    const segments = 96;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * spec.rx, Math.sin(a) * spec.ry, 0));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0,
    });
    const line = new THREE.LineLoop(geo, mat);
    line.rotation.set(spec.tx, spec.ty, spec.tz);

    const beadMat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0,
    });
    const bead = new THREE.Mesh(beadGeo, beadMat);
    line.add(bead);
    ringsGroup.add(line);

    return {
      line,
      material: mat,
      bead,
      radiusX: spec.rx,
      radiusY: spec.ry,
      tiltX: spec.tx,
      tiltY: spec.ty,
      tiltZ: spec.tz,
      speed: spec.speed,
      phase: spec.phase,
    };
  });

  // 5. Act 4: Sculpted 3D REAL LOOM Woven Emblem
  const logoGroup = new THREE.Group();
  rigGroup.add(logoGroup);

  const matCharcoal = new THREE.MeshStandardMaterial({
    color: 0x62646b,
    emissive: 0x232428,
    emissiveIntensity: 0.45,
    metalness: 0.58,
    roughness: 0.26,
  });

  const matTeal = new THREE.MeshStandardMaterial({
    color: 0x16aba4,
    emissive: 0x16aba4,
    emissiveIntensity: 0.68,
    metalness: 0.35,
    roughness: 0.22,
  });

  const UNIT = 0.032;
  const logoPieces: LogoPieceEntry[] = EMBLEM_BARS.map(([x, y, w, h, zOff, isTeal], idx) => {
    const depth = isTeal ? 0.2 : 0.16;
    const geo = new THREE.BoxGeometry(w * UNIT, h * UNIT, depth);
    const mesh = new THREE.Mesh(geo, isTeal ? matTeal : matCharcoal);

    const targetPos = new THREE.Vector3(
      (x + w / 2 - 50) * UNIT,
      -(y + h / 2 - 50) * UNIT,
      zOff
    );

    const dirAngle = (idx / EMBLEM_BARS.length) * Math.PI * 2;
    const startPos = new THREE.Vector3(
      targetPos.x + Math.cos(dirAngle) * 2.4,
      targetPos.y + Math.sin(dirAngle) * 2.1,
      targetPos.z - 2.6 + (idx % 3) * 0.9
    );

    mesh.position.copy(startPos);
    mesh.scale.setScalar(0.001);
    logoGroup.add(mesh);

    return { mesh, targetPos, startPos };
  });

  // 6. Scroll Choreography, Pointer Parallax & Viewport Observers
  let targetProgress = prefersReducedMotion ? 0.94 : 0;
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

  const clock = new THREE.Clock();

  const renderFrame = (elapsed: number): void => {
    if (!renderer) return;

    smoothProgress += (targetProgress - smoothProgress) * (prefersReducedMotion ? 1 : 0.14);
    smoothPtrX += ((prefersReducedMotion ? 0 : pointerX) - smoothPtrX) * 0.06;
    smoothPtrY += ((prefersReducedMotion ? 0 : pointerY) - smoothPtrY) * 0.06;

    const p = smoothProgress;

    // Gentle camera zoom-in across Acts 1 -> 4
    const baseZ = isMobile ? 8.6 : 9.0;
    const finaleZ = isMobile ? 7.6 : 7.8;
    camera.position.z = baseZ + (finaleZ - baseZ) * smoothstep(0.62, 0.94, p);
    camera.lookAt(0, 0, 0);

    // Subtle tactile parallax across the sculpture rig
    rigGroup.rotation.y = smoothPtrX * 0.22;
    rigGroup.rotation.x = smoothPtrY * 0.14;

    // Phase weights (strictly non-overlapping progression)
    const orbTighten = smoothstep(0.04, 0.36, p);
    const wispBloom = smoothstep(0.14, 0.42, p);
    const weaveTension = smoothstep(0.46, 0.66, p) * (1 - smoothstep(0.72, 0.84, p));
    const finaleDissolve = smoothstep(0.7, 0.88, p);

    // 1) Update silky particle cloud
    particleUniforms.uTime.value = elapsed;
    particleUniforms.uOrbBlend.value = orbTighten;
    particleUniforms.uTension.value = weaveTension;
    particleUniforms.uHaloBlend.value = finaleDissolve;

    // 2) Update volumetric translucent silk wisps
    const wispPresence = (0.22 + wispBloom * 0.68) * (1 - finaleDissolve);
    wispUniformsInner.uTime.value = elapsed;
    wispUniformsInner.uOpacity.value = wispPresence * 0.78;
    wispUniformsInner.uTension.value = weaveTension;
    wispUniformsOuter.uTime.value = elapsed;
    wispUniformsOuter.uOpacity.value = wispPresence * 0.48;
    wispUniformsOuter.uTension.value = weaveTension;

    const wispExhaleScale = 1.0 + finaleDissolve * 0.42;
    innerWispMesh.scale.setScalar(wispExhaleScale);
    outerWispMesh.scale.setScalar(wispExhaleScale * 1.03);
    innerWispMesh.visible = wispPresence > 0.01;
    outerWispMesh.visible = wispPresence > 0.01;

    // Calm organic rotation of the orb
    orbGroup.rotation.y = elapsed * 0.14 + p * 1.45;
    orbGroup.rotation.x = Math.sin(elapsed * 0.28) * 0.12 + p * 0.22;

    // 3) Hair-thin orbital rings gently appear in Acts 2-3 and fade before Act 4
    const ringAlpha =
      smoothstep(0.24, 0.44, p) * (1 - smoothstep(0.68, 0.82, p));
    orbitRings.forEach((ring, idx) => {
      ring.material.opacity = ringAlpha * (idx === 1 ? 0.24 : 0.3);
      ring.line.visible = ringAlpha > 0.01;
      ring.line.rotation.z = ring.tiltZ + elapsed * ring.speed * 0.35 + p * 0.8;

      const beadAngle = elapsed * ring.speed + ring.phase;
      ring.bead.position.set(
        Math.cos(beadAngle) * ring.radiusX,
        Math.sin(beadAngle) * ring.radiusY,
        0
      );
      const bMat = ring.bead.material as THREE.MeshBasicMaterial;
      bMat.opacity = ringAlpha * 0.9;
    });

    // 4) Act 4: Sculpted 3D REAL LOOM Emblem crystallizes into crisp lock-in
    const logoAppear = smoothstep(0.72, 0.92, p);
    logoGroup.visible = logoAppear > 0.005;
    if (logoGroup.visible) {
      logoPieces.forEach((piece, idx) => {
        const stagger = (idx / logoPieces.length) * 0.14;
        const localT = smoothstep(0.7 + stagger * 0.6, 0.88 + stagger * 0.4, p);
        piece.mesh.position.lerpVectors(piece.startPos, piece.targetPos, localT);
        piece.mesh.rotation.x = (1 - localT) * 0.65;
        piece.mesh.rotation.y = (1 - localT) * 0.85;
        piece.mesh.scale.setScalar(Math.max(0.001, localT));
      });

      logoGroup.rotation.y = Math.sin(elapsed * 0.55) * 0.12 * logoAppear;
      logoGroup.rotation.x = Math.cos(elapsed * 0.42) * 0.04 * logoAppear;
    }

    // Sweeping teal specular glint over the emblem
    sweepLight.position.x = Math.sin(elapsed * 0.85) * 4.8;
    sweepLight.position.y = Math.cos(elapsed * 0.65) * 2.6 + 0.6;
    sweepLight.intensity = 12 + logoAppear * 16;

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
