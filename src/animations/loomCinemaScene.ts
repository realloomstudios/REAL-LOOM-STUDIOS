import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export interface LoomCinemaElements {
  readonly section: HTMLElement;
  readonly sticky: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly beats: readonly [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  readonly hudLabel: HTMLElement;
  readonly hudFill: HTMLElement;
  readonly hudCue: HTMLElement;
}

export interface LoomCinemaController {
  readonly destroy: () => void;
}

interface ThreadEntry {
  readonly curve: THREE.CatmullRomCurve3;
  readonly tubeGeo: THREE.TubeGeometry;
  readonly tubeMat: THREE.MeshStandardMaterial;
  readonly totalIndices: number;
  readonly packet: THREE.Mesh;
  readonly offset: number;
  readonly speed: number;
  readonly baseOpacity: number;
}

interface ModulePlaneEntry {
  readonly group: THREE.Group;
  readonly baseY: number;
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
  readonly label: string;
  readonly interactive?: boolean;
}

type EmblemBar = readonly [
  x: number,
  y: number,
  w: number,
  h: number,
  zOffset: number,
  isTeal: boolean,
];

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

interface ModuleConfig {
  readonly pos: readonly [number, number, number];
  readonly rot: readonly [number, number, number];
  readonly w: number;
  readonly h: number;
}

const MODULE_CONFIGS: readonly ModuleConfig[] = [
  { pos: [-2.6, 0.9, 0.9], rot: [0.1, 0.55, 0], w: 1.45, h: 0.92 },
  { pos: [2.7, -0.45, 0.75], rot: [-0.08, -0.62, 0], w: 1.55, h: 0.98 },
  { pos: [0.2, 2.25, -1.1], rot: [0.35, 0.12, 0], w: 1.4, h: 0.85 },
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function createGlowSpriteTexture(): THREE.CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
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
          if ('map' in mat && mat.map instanceof THREE.Texture) {
            mat.map.dispose();
          }
          mat.dispose();
        }
      });
    }
  });
}

export function initLoomCinema(elements: LoomCinemaElements): LoomCinemaController {
  const { section, sticky, canvas, beats: beatEls, hudLabel, hudFill, hudCue } = elements;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 767px)').matches;

  const beats: readonly StoryBeat[] = [
    {
      el: beatEls[0],
      start: -0.01,
      peakIn: 0.0,
      peakOut: 0.16,
      end: 0.23,
      label: '01 / The Beginning',
    },
    {
      el: beatEls[1],
      start: 0.23,
      peakIn: 0.29,
      peakOut: 0.42,
      end: 0.48,
      label: '02 / The Connection',
    },
    {
      el: beatEls[2],
      start: 0.48,
      peakIn: 0.54,
      peakOut: 0.67,
      end: 0.73,
      label: '03 / Digital Formation',
    },
    {
      el: beatEls[3],
      start: 0.74,
      peakIn: 0.82,
      peakOut: 0.98,
      end: 1.05,
      label: '04 / REAL LOOM',
      interactive: true,
    },
  ];

  const updateBeatsUI = (p: number): void => {
    if (prefersReducedMotion) {
      hudLabel.textContent = beats[3].label;
      hudFill.style.transform = 'scaleX(1)';
      return;
    }

    let currentChapter = beats[0].label;

    beats.forEach((b) => {
      let alpha = 0;
      if (p >= b.start && p <= b.end) {
        if (p < b.peakIn) {
          alpha = smoothstep(b.start, b.peakIn, p);
        } else if (p <= b.peakOut) {
          alpha = 1;
        } else {
          alpha = 1 - smoothstep(b.peakOut, b.end, p);
        }
        if (alpha > 0.35) currentChapter = b.label;
      }
      const yOffset = p < b.peakIn ? (1 - alpha) * 26 : -(1 - alpha) * 18;
      b.el.style.opacity = alpha.toFixed(3);
      b.el.style.transform = `translate3d(0, ${yOffset.toFixed(1)}px, 0)`;
      if (b.interactive) {
        b.el.style.pointerEvents = alpha > 0.4 ? 'auto' : 'none';
      }
    });

    hudLabel.textContent = currentChapter;
    hudFill.style.transform = `scaleX(${p.toFixed(4)})`;
    hudCue.style.opacity = p > 0.08 ? '0' : '1';
  };

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile,
      powerPreference: 'high-performance',
    });
  } catch {
    updateBeatsUI(prefersReducedMotion ? 0.92 : 0);
    return { destroy: () => undefined };
  }

  const getViewportSize = (): { width: number; height: number } => ({
    width: Math.max(1, sticky.clientWidth || window.innerWidth),
    height: Math.max(1, sticky.clientHeight || window.innerHeight - getNavHeight()),
  });

  const initialSize = getViewportSize();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(initialSize.width, initialSize.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141416);
  scene.fog = new THREE.FogExp2(0x141416, 0.036);

  const camera = new THREE.PerspectiveCamera(
    isMobile ? 54 : 44,
    initialSize.width / initialSize.height,
    0.1,
    100
  );
  camera.position.set(0, -1.0, 13.5);

  // 1. Architectural lighting rig
  const hemiLight = new THREE.HemisphereLight(0xf3f0e9, 0x1f1f21, 0.6);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xf3f0e9, 2.3);
  keyLight.position.set(7, 10, 9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  const tealRimLight = new THREE.PointLight(0x16aba4, 18, 26, 1.4);
  tealRimLight.position.set(-5, 2.5, 4);
  scene.add(tealRimLight);

  const sweepLight = new THREE.PointLight(0x16aba4, 22, 20, 1.5);
  sweepLight.position.set(6, -2, 5);
  scene.add(sweepLight);

  // Subtle architectural floor reference grid
  const floorGrid = new THREE.GridHelper(44, 36, 0x16aba4, 0x2a2a2e);
  floorGrid.position.y = -4.6;
  const gridMaterials = Array.isArray(floorGrid.material)
    ? floorGrid.material
    : [floorGrid.material];
  gridMaterials.forEach((mat) => {
    mat.transparent = true;
    mat.opacity = 0.22;
  });
  scene.add(floorGrid);

  // 2. Floating digital particles (atmospheric depth)
  const particleCount = isMobile ? 260 : 620;
  const pPositions = new Float32Array(particleCount * 3);
  const pColors = new Float32Array(particleCount * 3);
  const colTeal = new THREE.Color(0x16aba4);
  const colPaper = new THREE.Color(0xf3f0e9);

  for (let i = 0; i < particleCount; i++) {
    const radius = 3.5 + Math.random() * 14;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 12;
    pPositions[i * 3] = Math.cos(theta) * radius;
    pPositions[i * 3 + 1] = y;
    pPositions[i * 3 + 2] = Math.sin(theta) * radius - 1.5;

    const c = Math.random() > 0.35 ? colTeal : colPaper;
    pColors[i * 3] = c.r;
    pColors[i * 3 + 1] = c.g;
    pColors[i * 3 + 2] = c.b;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  particleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));

  const glowTexture = createGlowSpriteTexture();
  const particleMat = new THREE.PointsMaterial({
    size: isMobile ? 0.14 : 0.12,
    map: glowTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // 3. Act 1 & Act 2: Glowing 3D digital threads + live data packets
  const threadsGroup = new THREE.Group();
  scene.add(threadsGroup);

  const threadCount = isMobile ? 12 : 18;
  const threadEntries: ThreadEntry[] = [];
  const packetGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const packetMatTeal = new THREE.MeshBasicMaterial({ color: 0x3ef0e7 });
  const packetMatPaper = new THREE.MeshBasicMaterial({ color: 0xf3f0e9 });

  for (let i = 0; i < threadCount; i++) {
    const angle = (i / threadCount) * Math.PI * 2;
    const isTeal = i % 3 !== 0;
    const outerR = 7.5 + (i % 4) * 1.1;
    const midR = 2.1 + (i % 3) * 0.45;
    const ySpread = ((i % 5) - 2) * 1.35;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(
        Math.cos(angle) * outerR,
        ySpread - 2.6,
        Math.sin(angle) * outerR + 3.0
      ),
      new THREE.Vector3(
        Math.cos(angle + 0.55) * (outerR * 0.62),
        ySpread * 0.6,
        Math.sin(angle + 0.55) * (outerR * 0.62)
      ),
      new THREE.Vector3(
        Math.cos(angle + 1.35) * midR,
        -ySpread * 0.35,
        Math.sin(angle + 1.35) * midR
      ),
      new THREE.Vector3(
        Math.cos(angle + 2.25) * (midR * 0.52),
        ySpread * 0.25,
        Math.sin(angle + 2.25) * (midR * 0.52)
      ),
      new THREE.Vector3(Math.cos(angle + 3.0) * 0.45, ((i % 3) - 1) * 0.45, 0),
    ]);

    const tubularSegments = isMobile ? 56 : 84;
    const radialSegments = 6;
    const radius = isTeal ? 0.022 : 0.015;
    const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
    const totalIndices = tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count;
    tubeGeo.setDrawRange(0, 0);

    const baseOpacity = isTeal ? 0.92 : 0.65;
    const tubeMat = new THREE.MeshStandardMaterial({
      color: isTeal ? 0x16aba4 : 0xf3f0e9,
      emissive: isTeal ? 0x16aba4 : 0xdad5c9,
      emissiveIntensity: isTeal ? 0.95 : 0.35,
      roughness: 0.25,
      metalness: 0.4,
      transparent: true,
      opacity: baseOpacity,
    });

    const mesh = new THREE.Mesh(tubeGeo, tubeMat);
    threadsGroup.add(mesh);

    const packet = new THREE.Mesh(packetGeo, isTeal ? packetMatTeal : packetMatPaper);
    threadsGroup.add(packet);

    threadEntries.push({
      curve,
      tubeGeo,
      tubeMat,
      totalIndices,
      packet,
      offset: (i / threadCount) * 0.28,
      speed: 0.18 + (i % 4) * 0.05,
      baseOpacity,
    });
  }

  // 4. Act 3: Digital Formation (Architectural Lattice, AI Nodes, UI Planes)
  const formationGroup = new THREE.Group();
  scene.add(formationGroup);

  const outerCoreGeo = new THREE.IcosahedronGeometry(2.35, 1);
  const outerEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(outerCoreGeo),
    new THREE.LineBasicMaterial({ color: 0x16aba4, transparent: true, opacity: 0.42 })
  );
  formationGroup.add(outerEdges);

  const innerBoxGeo = new THREE.BoxGeometry(2.15, 2.15, 2.15, 3, 3, 3);
  const innerEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(innerBoxGeo),
    new THREE.LineBasicMaterial({ color: 0xf3f0e9, transparent: true, opacity: 0.22 })
  );
  formationGroup.add(innerEdges);

  const icoPos = outerCoreGeo.attributes.position;
  const uniqueVerts: THREE.Vector3[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < icoPos.count; i++) {
    const vx = icoPos.getX(i);
    const vy = icoPos.getY(i);
    const vz = icoPos.getZ(i);
    const key = `${vx.toFixed(2)},${vy.toFixed(2)},${vz.toFixed(2)}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueVerts.push(new THREE.Vector3(vx, vy, vz));
    }
  }
  outerCoreGeo.dispose();
  innerBoxGeo.dispose();

  const nodeInstanced = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.06, 10, 10),
    new THREE.MeshStandardMaterial({
      color: 0x16aba4,
      emissive: 0x16aba4,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    }),
    uniqueVerts.length
  );
  const dummy = new THREE.Object3D();
  uniqueVerts.forEach((v, idx) => {
    dummy.position.copy(v);
    dummy.updateMatrix();
    nodeInstanced.setMatrixAt(idx, dummy.matrix);
  });
  nodeInstanced.instanceMatrix.needsUpdate = true;
  formationGroup.add(nodeInstanced);

  const modulePlanes: ModulePlaneEntry[] = [];
  MODULE_CONFIGS.forEach((cfg) => {
    const cardGroup = new THREE.Group();
    const planeGeo = new THREE.PlaneGeometry(cfg.w, cfg.h);
    const pane = new THREE.Mesh(
      planeGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0x232428,
        metalness: 0.2,
        roughness: 0.15,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    const border = new THREE.LineSegments(
      new THREE.EdgesGeometry(planeGeo),
      new THREE.LineBasicMaterial({ color: 0x16aba4, transparent: true, opacity: 0.75 })
    );

    for (let row = 0; row < 3; row++) {
      const barW = cfg.w * (0.65 - row * 0.14);
      const bar = new THREE.Mesh(
        new THREE.PlaneGeometry(barW, 0.045),
        new THREE.MeshBasicMaterial({
          color: row === 0 ? 0x16aba4 : 0xf3f0e9,
          transparent: true,
          opacity: row === 0 ? 0.9 : 0.45,
          side: THREE.DoubleSide,
        })
      );
      bar.position.set(-cfg.w * 0.36 + barW / 2, 0.2 - row * 0.18, 0.01);
      cardGroup.add(bar);
    }

    cardGroup.add(pane, border);
    cardGroup.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    cardGroup.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
    formationGroup.add(cardGroup);
    modulePlanes.push({ group: cardGroup, baseY: cfg.pos[1] });
  });

  formationGroup.scale.setScalar(0.001);

  // 5. Act 4: Sculpted 3D REAL LOOM Woven Emblem
  const logoGroup = new THREE.Group();
  logoGroup.position.y = 0.65;
  scene.add(logoGroup);

  const matCharcoal = new THREE.MeshStandardMaterial({
    color: 0x36373a,
    metalness: 0.72,
    roughness: 0.28,
  });

  const matTeal = new THREE.MeshStandardMaterial({
    color: 0x16aba4,
    emissive: 0x16aba4,
    emissiveIntensity: 0.75,
    metalness: 0.35,
    roughness: 0.22,
  });

  const UNIT = 0.029;
  const logoPieces: LogoPieceEntry[] = EMBLEM_BARS.map(([x, y, w, h, zOff, isTeal], idx) => {
    const depth = isTeal ? 0.18 : 0.15;
    const geo = new THREE.BoxGeometry(w * UNIT, h * UNIT, depth);
    const mesh = new THREE.Mesh(geo, isTeal ? matTeal : matCharcoal);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const targetPos = new THREE.Vector3(
      (x + w / 2 - 50) * UNIT,
      -(y + h / 2 - 50) * UNIT,
      zOff
    );

    const dirAngle = (idx / EMBLEM_BARS.length) * Math.PI * 2;
    const startPos = new THREE.Vector3(
      targetPos.x + Math.cos(dirAngle) * 3.8,
      targetPos.y + Math.sin(dirAngle) * 2.6,
      targetPos.z - 4.2 + (idx % 3) * 1.4
    );

    mesh.position.copy(startPos);
    mesh.scale.setScalar(0.001);
    logoGroup.add(mesh);

    return { mesh, targetPos, startPos };
  });

  // 6. Scroll choreography & camera interpolation
  let targetProgress = prefersReducedMotion ? 0.92 : 0;
  let smoothProgress = targetProgress;
  let pointerX = 0;
  let pointerY = 0;
  let isCanvasVisible = true;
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
      if (entry) isCanvasVisible = entry.isIntersecting;
    },
    { threshold: 0.01 }
  );
  visObserver.observe(section);

  const onPointerMove = (e: PointerEvent): void => {
    pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
    pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  const camPosA = new THREE.Vector3(0, -1.1, 13.8);
  const camPosB = new THREE.Vector3(5.4, 1.3, 9.2);
  const camPosC = new THREE.Vector3(-4.8, 2.6, 8.6);
  const camPosD = new THREE.Vector3(0, 0.25, isMobile ? 9.6 : 7.8);
  const currentCamPos = new THREE.Vector3();
  const lookTarget = new THREE.Vector3(0, 0.15, 0);
  const clock = new THREE.Clock();

  const renderFrame = (elapsed: number): void => {
    if (!renderer) return;

    smoothProgress += (targetProgress - smoothProgress) * (prefersReducedMotion ? 1 : 0.085);
    const p = smoothProgress;

    // 1) Camera path across Acts 1 -> 2 -> 3 -> 4
    if (p < 0.33) {
      currentCamPos.lerpVectors(camPosA, camPosB, smoothstep(0.0, 0.33, p));
    } else if (p < 0.68) {
      currentCamPos.lerpVectors(camPosB, camPosC, smoothstep(0.33, 0.68, p));
    } else {
      currentCamPos.lerpVectors(camPosC, camPosD, smoothstep(0.68, 0.92, p));
    }

    const px = prefersReducedMotion ? 0 : pointerX;
    const py = prefersReducedMotion ? 0 : pointerY;

    camera.position.set(
      currentCamPos.x + px * 0.45,
      currentCamPos.y - py * 0.32,
      currentCamPos.z
    );
    lookTarget.set(0, smoothstep(0.68, 0.9, p) * 0.45, 0);
    camera.lookAt(lookTarget);

    // 2) Act 1 & 2: Glowing threads weave inward, then dissolve into core
    const threadFadeOut = 1 - smoothstep(0.72, 0.88, p);
    threadsGroup.rotation.y = elapsed * 0.14 + p * 1.9;
    threadEntries.forEach((entry) => {
      const drawPct = smoothstep(0.0, 0.56, p + 0.16 - entry.offset);
      const count = Math.floor(entry.totalIndices * drawPct);
      entry.tubeGeo.setDrawRange(0, count);
      entry.tubeMat.opacity = entry.baseOpacity * threadFadeOut;

      const t = (elapsed * entry.speed + entry.offset * 3) % 1;
      const clampedT = Math.min(t, Math.max(0.01, drawPct));
      entry.curve.getPointAt(clampedT, entry.packet.position);
      entry.packet.visible = drawPct > 0.05 && threadFadeOut > 0.05;
      entry.packet.scale.setScalar(threadFadeOut);
    });

    // 3) Act 3: Digital Formation rises & rotates, then condenses for Brand Reveal
    const formIn = smoothstep(0.38, 0.6, p);
    const formOut = 1 - smoothstep(0.68, 0.82, p);
    const formScale = Math.max(0.001, formIn * formOut);
    formationGroup.scale.setScalar(formScale);
    formationGroup.rotation.y = elapsed * 0.22 + p * 2.4;
    formationGroup.rotation.x = Math.sin(elapsed * 0.4) * 0.14;

    modulePlanes.forEach((m, idx) => {
      m.group.position.y = m.baseY + Math.sin(elapsed * 1.3 + idx * 1.8) * 0.12;
    });

    // 4) Act 4: Sculpted 3D REAL LOOM Emblem weaves into lock-in
    const logoAppear = smoothstep(0.69, 0.88, p);
    logoPieces.forEach((piece, idx) => {
      const stagger = (idx / logoPieces.length) * 0.18;
      const localT = smoothstep(0.68 + stagger * 0.5, 0.87 + stagger * 0.3, p);
      piece.mesh.position.lerpVectors(piece.startPos, piece.targetPos, localT);
      piece.mesh.rotation.x = (1 - localT) * 0.9;
      piece.mesh.rotation.y = (1 - localT) * 1.2;
      piece.mesh.scale.setScalar(Math.max(0.001, localT));
    });

    logoGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.14 * logoAppear + px * 0.18 * logoAppear;
    logoGroup.rotation.x = Math.cos(elapsed * 0.5) * 0.05 * logoAppear + py * 0.1 * logoAppear;

    // Sweeping teal specular light across emblem during reveal
    sweepLight.position.x = Math.sin(elapsed * 0.9) * 5.5;
    sweepLight.position.y = Math.cos(elapsed * 0.7) * 3.0 + 0.5;
    sweepLight.intensity = 14 + logoAppear * 16;

    // 5) Particle field slow cosmic drift
    particles.rotation.y = elapsed * 0.03 + p * 0.45;
    particles.rotation.x = p * 0.18;

    // 6) Sync typography overlay & progress HUD
    updateBeatsUI(p);

    renderer.render(scene, camera);
  };

  const handleResize = (): void => {
    if (!renderer || destroyed) return;
    const { width, height } = getViewportSize();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (prefersReducedMotion) {
      renderFrame(0);
    }
  };

  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(sticky);

  const animate = (): void => {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);
    if (!isCanvasVisible) return;
    renderFrame(clock.getElapsedTime());
  };

  if (prefersReducedMotion) {
    renderFrame(0);
  } else {
    animate();
  }

  return {
    destroy: () => {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      scrollTrigger?.kill();
      visObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      disposeObjectResources(scene);
      glowTexture?.dispose();
      renderer?.dispose();
    },
  };
}
