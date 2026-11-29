/**
 * Three.js Studio PBR & Holographic Acoustic Field Controller for the Sri Yantra
 *
 * Builds the entire composite 3D Sri Yantra monument procedurally from exact solver data:
 *  - 3-tier Bhupura square sanctuary plinth with 4 cardinal T-gates
 *  - Trivalaya concentric machined brass moldings
 *  - Sculpted 16-petal (Shodashadala) & 8-petal (Ashtadala) beveled lotus rings
 *  - 9 primary interlocking Shiva (platinum) & Shakti (gold/bronze) beveled triangle frames
 *  - 43 raycastable individual sub-triangle chamber facets across 5 Avarana tiers
 *  - Instanced Marma Sthana triple-intersection precision pins
 *  - Faceted golden Bindu summit core
 *  - GPU GLSL multi-source Cymatic wave surface + 3D volumetric standing-wave shells
 *  - 2,400 acoustic-levitation particles migrating dynamically into Chladni nodal minima
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  PrimaryTriangle,
  SriYantraSolution,
  SubTriangle,
} from '../math/sriYantraSolver';
import { AudioTelemetry } from '../audio/sriYantraAudio';
import {
  CYMATIC_FRAGMENT_SHADER,
  CYMATIC_VERTEX_SHADER,
  MAX_EMITTERS,
  VOLUMETRIC_SHELL_FRAGMENT_SHADER,
  VOLUMETRIC_SHELL_VERTEX_SHADER,
} from './sriYantraShaders';

export type ProjectionMode = 'planar' | 'meru' | 'spherical' | 'exploded';
export type HologramMode = 'off' | 'cymatic' | 'particles' | 'full';
export type FieldStyle = 'array' | 'bowl';
export type PhaseMode = 0 | 1 | 2;
export type EmitterSet = 'marmas' | 'apexes' | 'subcentroids';
export type CameraPreset = 'iso' | 'top' | 'side' | 'low';

export interface SceneConfig {
  projection: ProjectionMode;
  hologram: HologramMode;
  fieldStyle: FieldStyle;
  showBlueprint: boolean;
  elevation: number; // 0..1
  constructionStep: number; // 0..8
  wavenumber: number; // 6..36
  waveAmplitude: number; // 0..0.6
  phaseMode: PhaseMode;
  emitterSet: EmitterSet;
  mutedIds: Set<string>;
  soloId: string | null;
  highlightedSubIndex: number | null;
  highlightedPrimaryId: string | null;
}

export interface HoverPickInfo {
  subTriangle: SubTriangle;
  clientX: number;
  clientY: number;
}

const YANTRA_SCALE = 2.0; // Unit circle R=1 maps to world radius 2.0
const UP_AXIS = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|WARP|Mesa OffScreen/i.test(renderer);
  } catch {
    return false;
  }
}

/** Build a soft circular glow sprite texture procedurally (no external files) */
function createParticleGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 250, 232, 1.0)');
  grad.addColorStop(0.28, 'rgba(235, 198, 118, 0.85)');
  grad.addColorStop(0.65, 'rgba(130, 178, 224, 0.22)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Build a radial contact shadow texture under the plinth */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0.0, 'rgba(2, 4, 9, 0.82)');
  grad.addColorStop(0.58, 'rgba(2, 4, 9, 0.42)');
  grad.addColorStop(1.0, 'rgba(2, 4, 9, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a 2D Bhupura silhouette with 4 symmetric cardinal T-shaped portals.
 * Half-size `s`, neck half-width `n`, neck depth `nd`, T-cap half-width `tw`, T-cap depth `td`.
 */
function createBhupuraShape(
  s: number,
  n: number,
  nd: number,
  tw: number,
  td: number
): THREE.Shape {
  const pts: [number, number][] = [
    // Start top-right corner, go CCW around perimeter
    [s, s],
    [n, s],
    [n, s + nd],
    [tw, s + nd],
    [tw, s + nd + td],
    [-tw, s + nd + td],
    [-tw, s + nd],
    [-n, s + nd],
    [-n, s],
    [-s, s],
    [-s, n],
    [-s - nd, n],
    [-s - nd, tw],
    [-s - nd - td, tw],
    [-s - nd - td, -tw],
    [-s - nd, -tw],
    [-s - nd, -n],
    [-s, -n],
    [-s, -s],
    [-n, -s],
    [-n, -s - nd],
    [-tw, -s - nd],
    [-tw, -s - nd - td],
    [tw, -s - nd - td],
    [tw, -s - nd],
    [n, -s - nd],
    [n, -s],
    [s, -s],
    [s, -n],
    [s + nd, -n],
    [s + nd, -tw],
    [s + nd + td, -tw],
    [s + nd + td, tw],
    [s + nd, tw],
    [s + nd, n],
    [s, n],
  ];

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  return shape;
}

/** Create an ogee pointed lotus petal 2D shape oriented along +Y from y=0 to y=length */
function createLotusPetalShape(halfWidth: number, length: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(
    halfWidth * 0.92,
    length * 0.16,
    halfWidth * 1.15,
    length * 0.62,
    0,
    length
  );
  s.bezierCurveTo(
    -halfWidth * 1.15,
    length * 0.62,
    -halfWidth * 0.92,
    length * 0.16,
    0,
    0
  );
  s.closePath();
  return s;
}

/**
 * Create a hollow mitered triangular frame shape for one primary triangle
 * so bevels and metallic reflections stay seamless at every vertex.
 */
function createTriangleFrameShape(
  tri: PrimaryTriangle,
  scale: number,
  barThickness: number
): THREE.Shape {
  const v0 = new THREE.Vector2(0, tri.a * scale);
  const v1 = new THREE.Vector2(-tri.w * scale, tri.b * scale);
  const v2 = new THREE.Vector2(tri.w * scale, tri.b * scale);

  // Ensure CCW winding for outer contour
  const cross = (v1.x - v0.x) * (v2.y - v0.y) - (v1.y - v0.y) * (v2.x - v0.x);
  const outer = cross > 0 ? [v0, v1, v2] : [v0, v2, v1];

  const shape = new THREE.Shape();
  shape.moveTo(outer[0].x, outer[0].y);
  shape.lineTo(outer[1].x, outer[1].y);
  shape.lineTo(outer[2].x, outer[2].y);
  shape.closePath();

  // Compute exact incenter and inward parallel offset for the inner cutout
  const aLen = outer[1].distanceTo(outer[2]);
  const bLen = outer[2].distanceTo(outer[0]);
  const cLen = outer[0].distanceTo(outer[1]);
  const perim = aLen + bLen + cLen;
  const area = Math.abs(cross) * 0.5;
  const inradius = (2 * area) / Math.max(1e-5, perim);

  if (inradius > barThickness * 1.45) {
    const cx = (aLen * outer[0].x + bLen * outer[1].x + cLen * outer[2].x) / perim;
    const cy = (aLen * outer[0].y + bLen * outer[1].y + cLen * outer[2].y) / perim;
    const shrink = Math.max(0.15, 1 - barThickness / inradius);
    const inner = outer.map(
      (v) => new THREE.Vector2(cx + (v.x - cx) * shrink, cy + (v.y - cy) * shrink)
    );
    const hole = new THREE.Path();
    // CW winding for hole
    hole.moveTo(inner[0].x, inner[0].y);
    hole.lineTo(inner[2].x, inner[2].y);
    hole.lineTo(inner[1].x, inner[1].y);
    hole.closePath();
    shape.holes.push(hole);
  }

  return shape;
}

interface PrimaryMeshEntry {
  tri: PrimaryTriangle;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  currentY: number;
}

interface SubMeshEntry {
  sub: SubTriangle;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  currentY: number;
  currentTiltX: number;
  currentTiltZ: number;
}

export class SriYantraSceneController {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envRT: THREE.WebGLRenderTarget;

  private rootGroup: THREE.Group;
  private bhupuraGroup: THREE.Group;
  private trivalayaGroup: THREE.Group;
  private outerCircleMesh: THREE.Mesh;
  private lotus8Group: THREE.Group;
  private lotus16Group: THREE.Group;
  private primaryGroup: THREE.Group;
  private subTrianglesGroup: THREE.Group;
  private blueprintGroup: THREE.Group;
  private marmaMesh: THREE.InstancedMesh | null = null;
  private binduGroup: THREE.Group;
  private binduCoreMat: THREE.MeshStandardMaterial;

  // Holographic field objects
  private hologramGroup: THREE.Group;
  private cymaticPlane: THREE.Mesh;
  private cymaticMaterial: THREE.ShaderMaterial;
  private volumetricShells: { mesh: THREE.Mesh; material: THREE.ShaderMaterial }[] = [];
  private particlePoints: THREE.Points;
  private particleCount: number;
  private particlePositions: Float32Array;
  private particleVelocities: Float32Array;
  private particleColors: Float32Array;
  private particleGeometry: THREE.BufferGeometry;
  private particleTexture: THREE.CanvasTexture;

  private primaryEntries: PrimaryMeshEntry[] = [];
  private subEntries: SubMeshEntry[] = [];

  private currentSolution: SriYantraSolution;
  private config: SceneConfig;
  private getAudioTelemetry: () => AudioTelemetry;
  private onHoverSub: (info: HoverPickInfo | null) => void;
  private onClickSub: (sub: SubTriangle) => void;

  // Emitter buffers for GPU & CPU particle solver
  private emitterVecs: THREE.Vector3[] = [];
  private activeEmitterCount = 0;

  // Camera transition state
  private cameraTargetPos: THREE.Vector3 | null = null;
  private cameraTargetLook: THREE.Vector3 | null = null;

  // Pointer picking
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2(-99, -99);
  private hoveredSubIndex: number | null = null;
  private pointerDownPos = { x: 0, y: 0 };

  // Lifecycle & loop
  private disposed = false;
  private contextLost = false;
  private rafId: number | null = null;
  private pauseTimerId: number | null = null;
  private lastFrameTime = performance.now();
  private elapsedTime = 0;
  private smoothedAudio = 0;
  private resizeObserver: ResizeObserver;

  // Reusable scratch objects (zero per-frame GC)
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);

  constructor(options: {
    container: HTMLElement;
    initialSolution: SriYantraSolution;
    initialConfig: SceneConfig;
    getAudioTelemetry: () => AudioTelemetry;
    onHoverSub: (info: HoverPickInfo | null) => void;
    onClickSub: (sub: SubTriangle) => void;
  }) {
    this.container = options.container;
    this.currentSolution = options.initialSolution;
    this.config = { ...options.initialConfig, mutedIds: new Set(options.initialConfig.mutedIds) };
    this.getAudioTelemetry = options.getAudioTelemetry;
    this.onHoverSub = options.onHoverSub;
    this.onClickSub = options.onClickSub;

    this.isSoftwareGl = detectSoftwareGl();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // Scene & Studio Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0B0E14');
    this.scene.fog = new THREE.FogExp2('#0B0E14', 0.036);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.72;
    pmrem.dispose();

    // Camera (elevated three-quarter architectural hero angle)
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 80);
    this.camera.position.set(0.0, 5.4, 7.2);
    this.camera.lookAt(0, 0.5, 0);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 18.5;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0.45, 0);
    this.controls.addEventListener('start', () => {
      this.cameraTargetPos = null;
      this.cameraTargetLook = null;
    });

    // Dedicated raycaster layer 1 for the 43 sub-triangles
    this.raycaster.layers.set(1);

    // Lighting rig (warm key, cool skylight fill, crisp gold-white rim)
    this.setupLighting();

    // Scene Hierarchy
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.bhupuraGroup = this.buildBhupura();
    this.rootGroup.add(this.bhupuraGroup);

    const { trivalaya, innerCircle } = this.buildTrivalaya();
    this.trivalayaGroup = trivalaya;
    this.outerCircleMesh = innerCircle;
    this.rootGroup.add(this.trivalayaGroup);
    this.rootGroup.add(this.outerCircleMesh);

    this.lotus16Group = this.buildLotusRing(16, 2.42, 0.50, 0.17, '#CFA34F', 0.23);
    this.lotus8Group = this.buildLotusRing(8, 1.98, 0.47, 0.28, '#B87D3B', 0.26);
    this.rootGroup.add(this.lotus16Group);
    this.rootGroup.add(this.lotus8Group);

    this.primaryGroup = new THREE.Group();
    this.subTrianglesGroup = new THREE.Group();
    this.blueprintGroup = new THREE.Group();
    this.rootGroup.add(this.blueprintGroup);
    this.rootGroup.add(this.subTrianglesGroup);
    this.rootGroup.add(this.primaryGroup);

    const { binduGroup, binduCoreMat } = this.buildBindu();
    this.binduGroup = binduGroup;
    this.binduCoreMat = binduCoreMat;
    this.rootGroup.add(this.binduGroup);

    // Pre-allocate emitter vectors
    for (let i = 0; i < MAX_EMITTERS; i++) {
      this.emitterVecs.push(new THREE.Vector3(0, 0, 1));
    }

    // Holographic Acoustic Field
    this.hologramGroup = new THREE.Group();
    this.scene.add(this.hologramGroup);

    const { plane, material } = this.buildCymaticPlane();
    this.cymaticPlane = plane;
    this.cymaticMaterial = material;
    this.hologramGroup.add(this.cymaticPlane);

    this.buildVolumetricShells();

    this.particleCount = this.isSoftwareGl ? 1100 : 2400;
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particleVelocities = new Float32Array(this.particleCount * 3);
    this.particleColors = new Float32Array(this.particleCount * 3);
    this.particleTexture = createParticleGlowTexture();
    this.particleGeometry = new THREE.BufferGeometry();
    this.particlePoints = this.buildParticles();
    this.hologramGroup.add(this.particlePoints);

    // Populate exact solved Sri Yantra geometry
    this.rebuildYantraGeometry(this.currentSolution);
    this.updateEmitters();
    this.resetParticles();
    this.syncVisibility();

    // Events & Resize
    this.renderer.setSize(width, height, false);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.bindEvents();

    // Start animation loop
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#DCE8F8', '#151924', 0.65);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFF3DC', 2.4);
    key.position.set(5.5, 9.5, 5.0);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 22;
      const d = 5.6;
      key.shadow.camera.left = -d;
      key.shadow.camera.right = d;
      key.shadow.camera.top = d;
      key.shadow.camera.bottom = -d;
      key.shadow.bias = -0.0005;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#7FB8E6', 1.25);
    rim.position.set(-6.0, 4.5, -5.5);
    this.scene.add(rim);

    const warmUnder = new THREE.PointLight('#D4A853', 1.4, 9.5, 1.8);
    warmUnder.position.set(0, 1.8, 0);
    this.scene.add(warmUnder);

    // Subtle grounded contact shadow beneath the Bhupura plinth
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 11.5),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.34;
    this.scene.add(shadowPlane);
  }

  private buildBhupura(): THREE.Group {
    const group = new THREE.Group();

    const slateMat = new THREE.MeshStandardMaterial({
      color: '#151B26',
      metalness: 0.22,
      roughness: 0.72,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#C99A45',
      metalness: 0.88,
      roughness: 0.25,
    });

    const tiers = [
      { s: 3.48, n: 0.42, nd: 0.34, tw: 0.92, td: 0.26, depth: 0.14, y: -0.31 },
      { s: 3.31, n: 0.36, nd: 0.28, tw: 0.78, td: 0.21, depth: 0.11, y: -0.18 },
      { s: 3.16, n: 0.30, nd: 0.22, tw: 0.64, td: 0.16, depth: 0.08, y: -0.08 },
    ];

    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const shape = createBhupuraShape(t.s, t.n, t.nd, t.tw, t.td);
      const geom = new THREE.ExtrudeGeometry(shape, {
        depth: t.depth,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.016,
        bevelSegments: 2,
      });
      geom.rotateX(-Math.PI / 2);

      const mesh = new THREE.Mesh(geom, slateMat);
      mesh.position.y = t.y;
      mesh.receiveShadow = !this.isSoftwareGl;
      mesh.castShadow = !this.isSoftwareGl;
      group.add(mesh);

      // Fine brass top accent wire outline for each Bhupura terrace
      const edges = new THREE.EdgesGeometry(geom, 32);
      const lineMat = new THREE.LineBasicMaterial({
        color: i === 2 ? '#D4A853' : '#7A6438',
        transparent: true,
        opacity: i === 2 ? 0.65 : 0.32,
      });
      const outline = new THREE.LineSegments(edges, lineMat);
      outline.position.y = t.y + 0.004;
      group.add(outline);
    }

    // Precision recessed central obsidian dais disc inside Bhupura
    const daisGeom = new THREE.CylinderGeometry(3.04, 3.12, 0.09, 64);
    const daisMesh = new THREE.Mesh(daisGeom, slateMat);
    daisMesh.position.y = -0.025;
    daisMesh.receiveShadow = !this.isSoftwareGl;
    group.add(daisMesh);

    // Subtle inlaid brass bezel around the dais
    const bezelGeom = new THREE.TorusGeometry(3.04, 0.016, 10, 84);
    bezelGeom.rotateX(Math.PI / 2);
    const bezelMesh = new THREE.Mesh(bezelGeom, trimMat);
    bezelMesh.position.y = 0.02;
    group.add(bezelMesh);

    return group;
  }

  private buildTrivalaya(): { trivalaya: THREE.Group; innerCircle: THREE.Mesh } {
    const trivalaya = new THREE.Group();
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#D4A853',
      metalness: 0.9,
      roughness: 0.22,
    });

    const outerRadii = [2.95, 3.01, 3.07];
    for (let i = 0; i < outerRadii.length; i++) {
      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(outerRadii[i], i === 1 ? 0.017 : 0.011, 10, 96),
        brassMat
      );
      torus.rotation.x = Math.PI / 2;
      torus.position.y = 0.032;
      trivalaya.add(torus);
    }

    // Exact unit-circle bounding ring (R = YANTRA_SCALE = 2.0) visible from Step 0
    const innerCircle = new THREE.Mesh(
      new THREE.TorusGeometry(YANTRA_SCALE, 0.018, 12, 96),
      new THREE.MeshStandardMaterial({
        color: '#E0BA6B',
        metalness: 0.92,
        roughness: 0.2,
      })
    );
    innerCircle.rotation.x = Math.PI / 2;
    innerCircle.position.y = 0.035;

    return { trivalaya, innerCircle };
  }

  private buildLotusRing(
    count: number,
    innerRadius: number,
    petalLength: number,
    halfWidth: number,
    colorHex: string,
    roughness: number
  ): THREE.Group {
    const group = new THREE.Group();
    const petalShape = createLotusPetalShape(halfWidth, petalLength);
    const petalGeom = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    // Lay petal flat on XZ pointing along +Z initially
    petalGeom.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      metalness: 0.85,
      roughness,
    });

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.rotation.y = angle;

      const mesh = new THREE.Mesh(petalGeom, mat);
      // Since petal points along -Z after rotateX(-PI/2), offset along -Z
      mesh.position.set(0, 0, -innerRadius);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      pivot.add(mesh);
      group.add(pivot);
    }

    // Subtle inner collar ring connecting lotus bases
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(innerRadius + 0.015, 0.014, 10, 72),
      mat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.025;
    group.add(collar);

    return group;
  }

  private buildBindu(): {
    binduGroup: THREE.Group;
    binduCoreMat: THREE.MeshStandardMaterial;
  } {
    const binduGroup = new THREE.Group();

    const binduCoreMat = new THREE.MeshStandardMaterial({
      color: '#F5D487',
      emissive: '#D4A853',
      emissiveIntensity: 0.45,
      metalness: 0.92,
      roughness: 0.14,
    });

    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.088, 3), binduCoreMat);
    sphere.castShadow = !this.isSoftwareGl;
    binduGroup.add(sphere);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.008, 10, 48),
      new THREE.MeshStandardMaterial({
        color: '#F0CE7D',
        metalness: 0.94,
        roughness: 0.16,
      })
    );
    halo.rotation.x = Math.PI / 2;
    binduGroup.add(halo);

    return { binduGroup, binduCoreMat };
  }

  private buildCymaticPlane(): {
    plane: THREE.Mesh;
    material: THREE.ShaderMaterial;
  } {
    const segs = this.isSoftwareGl ? 82 : 144;
    const geom = new THREE.PlaneGeometry(11.4, 11.4, segs, segs);
    const emittersInit = Array.from({ length: MAX_EMITTERS }, () => new THREE.Vector3(0, 0, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: CYMATIC_VERTEX_SHADER,
      fragmentShader: CYMATIC_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uWavenumber: { value: this.config.wavenumber * 0.5 },
        uAmplitude: { value: this.config.waveAmplitude },
        uOpacity: { value: 0.82 },
        uAudioBoost: { value: 0 },
        uPhaseMode: { value: this.config.phaseMode },
        uFieldStyle: { value: this.config.fieldStyle === 'bowl' ? 1 : 0 },
        uEmitterCount: { value: 12 },
        uEmitters: { value: emittersInit },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const plane = new THREE.Mesh(geom, material);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.05;
    plane.renderOrder = 2;
    return { plane, material };
  }

  private buildVolumetricShells(): void {
    const radii = [2.15, 2.85, 3.55];
    for (let i = 0; i < radii.length; i++) {
      // Upper hemisphere acoustic standing-wave dome
      const geom = new THREE.SphereGeometry(
        radii[i],
        this.isSoftwareGl ? 32 : 56,
        this.isSoftwareGl ? 18 : 28,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.52
      );
      const material = new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_SHELL_VERTEX_SHADER,
        fragmentShader: VOLUMETRIC_SHELL_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uWavenumber: { value: this.config.wavenumber },
          uOpacity: { value: 0.24 - i * 0.045 },
          uAudioBoost: { value: 0 },
          uShellIndex: { value: i },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geom, material);
      mesh.position.y = 0.04;
      mesh.renderOrder = 3 + i;
      this.hologramGroup.add(mesh);
      this.volumetricShells.push({ mesh, material });
    }
  }

  private buildParticles(): THREE.Points {
    this.particleGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.particlePositions, 3)
    );
    this.particleGeometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this.particleColors, 3)
    );

    const mat = new THREE.PointsMaterial({
      size: this.isSoftwareGl ? 0.095 : 0.085,
      map: this.particleTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    const pts = new THREE.Points(this.particleGeometry, mat);
    pts.renderOrder = 6;
    pts.frustumCulled = false;
    return pts;
  }

  public resetParticles(): void {
    for (let i = 0; i < this.particleCount; i++) {
      // Uniform disk distribution over radius 0.08..4.5
      const r = Math.sqrt(Math.random()) * 4.45;
      const theta = Math.random() * Math.PI * 2;
      const i3 = i * 3;
      this.particlePositions[i3] = Math.cos(theta) * r;
      this.particlePositions[i3 + 1] = 0.22 + Math.random() * 0.45;
      this.particlePositions[i3 + 2] = Math.sin(theta) * r;

      this.particleVelocities[i3] = 0;
      this.particleVelocities[i3 + 1] = 0;
      this.particleVelocities[i3 + 2] = 0;

      // Initial gold-cerulean shimmer gradient
      const t = Math.min(1, r / 4.4);
      this.particleColors[i3] = 0.92 - t * 0.35;
      this.particleColors[i3 + 1] = 0.76 - t * 0.08;
      this.particleColors[i3 + 2] = 0.42 + t * 0.44;
    }
    const posAttr = this.particleGeometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.particleGeometry.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  /** Dispose and rebuild the 9 primary triangles, 43 sub-triangles, and Marma pins from solved math */
  private rebuildYantraGeometry(solution: SriYantraSolution): void {
    // Clear previous primaries
    for (const entry of this.primaryEntries) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      this.primaryGroup.remove(entry.mesh);
    }
    this.primaryEntries = [];

    // Clear previous sub-triangles
    for (const entry of this.subEntries) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      this.subTrianglesGroup.remove(entry.mesh);
    }
    this.subEntries = [];

    // Clear previous Marma instanced mesh
    if (this.marmaMesh) {
      this.marmaMesh.geometry.dispose();
      (this.marmaMesh.material as THREE.Material).dispose();
      this.rootGroup.remove(this.marmaMesh);
      this.marmaMesh = null;
    }

    // 1. Build 9 Primary Interlocking Triangle Frames
    for (const tri of solution.triangles) {
      const barThickness = tri.tier >= 4 ? 0.026 : tri.tier === 3 ? 0.036 : 0.048;
      const shape = createTriangleFrameShape(tri, YANTRA_SCALE, barThickness);
      const geom = new THREE.ExtrudeGeometry(shape, {
        depth: 0.068,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      geom.rotateX(-Math.PI / 2);

      const isShiva = tri.polarity === 'shiva';
      const material = new THREE.MeshStandardMaterial({
        color: isShiva ? '#CBD6E2' : '#D9AA52',
        metalness: isShiva ? 0.91 : 0.89,
        roughness: isShiva ? 0.21 : 0.23,
        emissive: isShiva ? '#3A5878' : '#7A5418',
        emissiveIntensity: 0.08,
      });

      const mesh = new THREE.Mesh(geom, material);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      this.primaryGroup.add(mesh);

      this.primaryEntries.push({
        tri,
        mesh,
        material,
        currentY: 0.05,
      });
    }

    // 2. Build 43 Individual Sub-Triangle Chamber Facets (raycastable on layer 1)
    const tierPalette = [
      '#D9AE59', // 0: Central Trikona (luminous antique gold)
      '#A87B42', // 1: Ashtara 8 (warm burnished bronze)
      '#6E5742', // 2: Antardashara 10 (dark architectural bronze)
      '#3B4657', // 3: Bahirdashara 10 (slate pewter)
      '#242C3A', // 4: Chaturdashara 14 (deep anodized obsidian)
    ];

    for (const sub of solution.subTriangles) {
      const cx = sub.centroid[0] * YANTRA_SCALE;
      const cy = sub.centroid[1] * YANTRA_SCALE;

      // Inset each sub-triangle slightly toward its centroid for clean architectural shadow seams
      const inset = 0.91;
      const shape = new THREE.Shape();
      for (let i = 0; i < sub.vertices.length; i++) {
        const vx = sub.vertices[i][0] * YANTRA_SCALE;
        const vy = sub.vertices[i][1] * YANTRA_SCALE;
        const lx = (vx - cx) * inset;
        const ly = (vy - cy) * inset;
        if (i === 0) shape.moveTo(lx, ly);
        else shape.lineTo(lx, ly);
      }
      shape.closePath();

      const depth = 0.045 + (4 - sub.ringTier) * 0.012;
      const geom = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.008,
        bevelSegments: 1,
      });
      geom.rotateX(-Math.PI / 2);

      const baseColor = new THREE.Color(tierPalette[sub.ringTier] || tierPalette[4]);
      const material = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        metalness: 0.68 - sub.ringTier * 0.06,
        roughness: 0.30 + sub.ringTier * 0.06,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
      });

      const mesh = new THREE.Mesh(geom, material);
      mesh.position.set(cx, 0.03, -cy);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      mesh.layers.enable(1); // Enable dedicated raycast layer 1
      mesh.userData = { subTriangle: sub };
      this.subTrianglesGroup.add(mesh);

      this.subEntries.push({
        sub,
        mesh,
        material,
        baseColor,
        currentY: 0.03,
        currentTiltX: 0,
        currentTiltZ: 0,
      });
    }

    // 3. Build Instanced Marma Sthana Concurrency Nodes
    if (solution.marmas.length > 0) {
      const pinGeom = new THREE.OctahedronGeometry(0.034, 1);
      const pinMat = new THREE.MeshStandardMaterial({
        color: '#F7E2AF',
        emissive: '#E5B454',
        emissiveIntensity: 0.55,
        metalness: 0.85,
        roughness: 0.18,
      });
      const inst = new THREE.InstancedMesh(pinGeom, pinMat, solution.marmas.length);
      inst.frustumCulled = false;
      this.marmaMesh = inst;
      this.rootGroup.add(inst);
      this.updateMarmaTransforms(0);
      inst.computeBoundingSphere();
    }

    // 4. Rebuild Sulba Sutra Rope-and-Peg Compass & Equal-Area Construction Blueprint
    this.rebuildBlueprint(solution);
  }

  /**
   * Build the Sulba Sutra drafting blueprint flush on the plinth:
   *  - Bilateral symmetry axis (x = 0) & equator (y = 0)
   *  - Solved horizontal concurrency baselines y = ±s, ±t, ±b(D1)
   *  - Baudhayana equal-area square (half-side = R * √π / 2, matching exact area πR² of the circle)
   *  - Circumscribed tangent square (half-side = R) & polar compass construction arcs
   */
  private rebuildBlueprint(solution: SriYantraSolution): void {
    while (this.blueprintGroup.children.length > 0) {
      const child = this.blueprintGroup.children[0];
      this.blueprintGroup.remove(child);
      if (child instanceof THREE.Line || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    const yPlane = 0.056;
    const R = YANTRA_SCALE;

    const addSegments = (pts: number[], color: string, opacity: number) => {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      const segs = new THREE.LineSegments(geom, mat);
      segs.renderOrder = 1;
      this.blueprintGroup.add(segs);
    };

    // 1. Bilateral axis & equatorial meridian
    const axisLen = R * 1.48;
    addSegments(
      [
        0, yPlane, -axisLen, 0, yPlane, axisLen,
        -axisLen, yPlane, 0, axisLen, yPlane, 0,
      ],
      '#94A3B8',
      0.34
    );

    // 2. Solved horizontal concurrency baselines ±s, ±t, ±b(D1)
    const levels = [
      solution.sParam,
      -solution.sParam,
      solution.analysis.solvedT,
      -solution.analysis.solvedT,
      solution.analysis.solvedBD1,
      -solution.analysis.solvedBD1,
    ];
    const basePts: number[] = [];
    for (const yMath of levels) {
      const span = Math.sqrt(Math.max(0.05, 1 - yMath * yMath)) * R * 1.12;
      const wz = -yMath * R;
      basePts.push(-span, yPlane, wz, span, yPlane, wz);
    }
    addSegments(basePts, '#D4A853', 0.44);

    // 3. Baudhayana Sulba Sutra equal-area square: half-side = R * √π / 2 (area = πR²)
    const halfEq = R * (Math.sqrt(Math.PI) / 2);
    addSegments(
      [
        -halfEq, yPlane, -halfEq, halfEq, yPlane, -halfEq,
        halfEq, yPlane, -halfEq, halfEq, yPlane, halfEq,
        halfEq, yPlane, halfEq, -halfEq, yPlane, halfEq,
        -halfEq, yPlane, halfEq, -halfEq, yPlane, -halfEq,
      ],
      '#7FB8E6',
      0.56
    );

    // 4. Circumscribed tangent square (half-side = R) & subtle compass arcs from poles (0, ±R)
    addSegments(
      [
        -R, yPlane, -R, R, yPlane, -R,
        R, yPlane, -R, R, yPlane, R,
        R, yPlane, R, -R, yPlane, R,
        -R, yPlane, R, -R, yPlane, -R,
      ],
      '#64748B',
      0.26
    );

    const arcPts: number[] = [];
    const arcSteps = 44;
    for (const poleSign of [-1, 1]) {
      const cz = poleSign * R;
      const startAng = poleSign > 0 ? Math.PI + 0.35 : 0.35;
      const endAng = poleSign > 0 ? Math.PI * 2 - 0.35 : Math.PI - 0.35;
      for (let i = 0; i < arcSteps; i++) {
        const a0 = startAng + ((endAng - startAng) * i) / arcSteps;
        const a1 = startAng + ((endAng - startAng) * (i + 1)) / arcSteps;
        arcPts.push(
          Math.cos(a0) * R, yPlane, cz + Math.sin(a0) * R,
          Math.cos(a1) * R, yPlane, cz + Math.sin(a1) * R
        );
      }
    }
    addSegments(arcPts, '#D4A853', 0.25);
  }

  /** Synchronize emitter coordinates for both GPU shaders and CPU particle attraction */
  private updateEmitters(): void {
    const sol = this.currentSolution;
    const list: { x: number; y: number; polarity: number }[] = [];

    if (this.config.emitterSet === 'marmas') {
      const triples = sol.marmas.filter((m) => m.kind === 'triple');
      const source = triples.length > 0 ? triples : sol.marmas;
      for (const m of source.slice(0, MAX_EMITTERS)) {
        list.push({
          x: m.x * YANTRA_SCALE,
          y: m.y * YANTRA_SCALE,
          polarity: m.y >= 0 ? 1 : -1,
        });
      }
    } else if (this.config.emitterSet === 'apexes') {
      for (const t of sol.triangles) {
        list.push({
          x: 0,
          y: t.a * YANTRA_SCALE,
          polarity: t.polarity === 'shiva' ? 1 : -1,
        });
      }
      // Include equatorial corners for rich bilateral wave emission
      for (const t of sol.triangles.slice(0, 6)) {
        if (list.length + 2 <= MAX_EMITTERS) {
          list.push({
            x: t.w * YANTRA_SCALE,
            y: t.b * YANTRA_SCALE,
            polarity: t.polarity === 'shiva' ? 1 : -1,
          });
          list.push({
            x: -t.w * YANTRA_SCALE,
            y: t.b * YANTRA_SCALE,
            polarity: t.polarity === 'shiva' ? 1 : -1,
          });
        }
      }
    } else {
      // Sub-triangle centroids sampled evenly across concentric rings
      const step = Math.max(1, Math.floor(sol.subTriangles.length / MAX_EMITTERS));
      for (let i = 0; i < sol.subTriangles.length && list.length < MAX_EMITTERS; i += step) {
        const s = sol.subTriangles[i];
        list.push({
          x: s.centroid[0] * YANTRA_SCALE,
          y: s.centroid[1] * YANTRA_SCALE,
          polarity: s.pointingUp ? 1 : -1,
        });
      }
    }

    this.activeEmitterCount = Math.max(1, Math.min(MAX_EMITTERS, list.length));
    const shaderUniformArr = this.cymaticMaterial.uniforms.uEmitters.value as THREE.Vector3[];

    for (let i = 0; i < MAX_EMITTERS; i++) {
      if (i < list.length) {
        this.emitterVecs[i].set(list[i].x, list[i].y, list[i].polarity);
        shaderUniformArr[i].copy(this.emitterVecs[i]);
      } else {
        this.emitterVecs[i].set(0, 0, 1);
        shaderUniformArr[i].set(0, 0, 1);
      }
    }
    this.cymaticMaterial.uniforms.uEmitterCount.value = this.activeEmitterCount;
  }

  /** Compute target vertical elevation for any radial coordinate r (in unit-circle units) and tier */
  private computeTargetElevation(
    radiusUnit: number,
    tier0to4: number, // 0 = outermost, 4 = innermost
    isPrimary: boolean
  ): number {
    const elev = this.config.elevation;
    const mode = this.config.projection;

    if (mode === 'planar') {
      return 0.04 + (isPrimary ? 0.032 : 0.0) + tier0to4 * 0.012 * elev;
    }

    if (mode === 'meru') {
      // Stepped Maha Meru pyramidal profile rising dramatically toward the Bindu
      const tierLift = 0.24 + tier0to4 * 0.30;
      const radialBoost = Math.pow(Math.max(0, 1 - radiusUnit * 0.85), 1.35) * 0.32;
      return 0.06 + (tierLift + radialBoost + (isPrimary ? 0.045 : 0)) * elev;
    }

    if (mode === 'spherical') {
      // Kurma spherical hemisphere dome projection
      const clampedR = Math.min(1.55, radiusUnit);
      const dome = Math.cos((clampedR / 1.65) * (Math.PI * 0.5)) * 1.85;
      return 0.05 + (dome + (isPrimary ? 0.05 : 0)) * elev;
    }

    // 'exploded': clear vertical axial separation of every structural layer
    return 0.14 + (tier0to4 * 0.54 + (isPrimary ? 0.26 : 0)) * elev;
  }

  private updateMarmaTransforms(dt: number): void {
    if (!this.marmaMesh) return;
    const marmas = this.currentSolution.marmas;
    const pulse = 1.0 + this.smoothedAudio * 0.55;
    for (let i = 0; i < marmas.length; i++) {
      const m = marmas[i];
      const r = Math.hypot(m.x, m.y);
      // Approximate tier from radius so Marma pins ride precisely on the 3D Meru pyramid
      const approxTier = Math.max(0, Math.min(4, Math.round((1 - r) * 4.2)));
      const targetY = this.computeTargetElevation(r, approxTier, true) + 0.07;

      this.tmpPos.set(m.x * YANTRA_SCALE, targetY, -m.y * YANTRA_SCALE);
      const s = (m.kind === 'triple' ? 1.05 : 0.72) * pulse;
      this.tmpScale.set(s, s, s);
      this.tmpQuat.setFromAxisAngle(
        UP_AXIS,
        this.elapsedTime * 0.9 + i * 0.4
      );
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.marmaMesh.setMatrixAt(i, this.tmpMat4);
    }
    void dt;
    this.marmaMesh.instanceMatrix.needsUpdate = true;
  }

  private syncVisibility(): void {
    const step = this.config.constructionStep;
    this.bhupuraGroup.visible = step >= 8;
    this.trivalayaGroup.visible = step >= 8;
    this.lotus16Group.visible = step >= 7;
    this.lotus8Group.visible = step >= 7;
    this.subTrianglesGroup.visible = step >= 6;
    if (this.marmaMesh) {
      this.marmaMesh.visible = step >= 6;
    }
    this.binduGroup.visible = step >= 5;

    for (const entry of this.primaryEntries) {
      entry.mesh.visible = entry.tri.step <= step;
    }

    const holo = this.config.hologram;
    this.cymaticPlane.visible = holo === 'cymatic' || holo === 'full';
    this.particlePoints.visible = holo === 'particles' || holo === 'full';
    for (const sh of this.volumetricShells) {
      sh.mesh.visible = holo === 'full';
    }
    this.blueprintGroup.visible = this.config.showBlueprint;
  }

  /** Update solver geometry when sParam or concurrency perturbation changes */
  public setSolution(solution: SriYantraSolution): void {
    this.currentSolution = solution;
    this.rebuildYantraGeometry(solution);
    this.updateEmitters();
    this.syncVisibility();
  }

  /** Update visual / holographic / acoustic state without recreating WebGL context */
  public updateConfig(next: Partial<SceneConfig>): void {
    const prevEmitter = this.config.emitterSet;
    this.config = {
      ...this.config,
      ...next,
      mutedIds: next.mutedIds ? new Set(next.mutedIds) : this.config.mutedIds,
    };

    if (next.emitterSet && next.emitterSet !== prevEmitter) {
      this.updateEmitters();
    }

    this.cymaticMaterial.uniforms.uWavenumber.value = this.config.wavenumber * 0.5;
    this.cymaticMaterial.uniforms.uAmplitude.value = this.config.waveAmplitude;
    this.cymaticMaterial.uniforms.uPhaseMode.value = this.config.phaseMode;
    this.cymaticMaterial.uniforms.uFieldStyle.value = this.config.fieldStyle === 'bowl' ? 1 : 0;

    for (const sh of this.volumetricShells) {
      sh.material.uniforms.uWavenumber.value = this.config.wavenumber;
    }

    this.syncVisibility();
  }

  /** Smoothly animate camera to a curated architectural viewpoint */
  public setCameraPreset(preset: CameraPreset): void {
    if (preset === 'iso') {
      this.cameraTargetPos = new THREE.Vector3(0.0, 5.4, 7.2);
      this.cameraTargetLook = new THREE.Vector3(0, 0.48, 0);
    } else if (preset === 'top') {
      this.cameraTargetPos = new THREE.Vector3(0.0, 10.6, 0.08);
      this.cameraTargetLook = new THREE.Vector3(0, 0.1, 0);
    } else if (preset === 'side') {
      this.cameraTargetPos = new THREE.Vector3(7.8, 2.35, 0.0);
      this.cameraTargetLook = new THREE.Vector3(0, 0.72, 0);
    } else {
      this.cameraTargetPos = new THREE.Vector3(3.6, 2.1, 5.2);
      this.cameraTargetLook = new THREE.Vector3(0, 0.65, 0);
    }
  }

  /** Evaluate standing-wave intensity |Psi(x, y)|^2 at world-plane (px, py) for particle gradient */
  private evalWaveIntensitySq(px: number, py: number, k: number): number {
    if (this.config.fieldStyle === 'bowl') {
      const r = Math.hypot(px, py);
      const theta = Math.atan2(py, px);
      const kr = k * 0.62 * r;
      const radDecay = 1 / Math.sqrt(1 + 0.55 * kr);
      const j0 = Math.cos(kr - 0.785398) * radDecay;
      const azOrder = this.config.phaseMode === 1 ? 9 : 8;
      const spin = this.config.phaseMode === 2 ? this.elapsedTime * 0.9 : 0;
      const radialCore = Math.min(1, r / 0.75);
      const jM = Math.cos(kr - azOrder * 1.570796 - 0.785398) * radDecay * radialCore;
      const spatial = (0.48 * j0 + 0.78 * jM * Math.cos(azOrder * theta - spin)) * 1.45;
      return spatial * spatial;
    }

    let re = 0;
    let im = 0;
    const n = this.activeEmitterCount;
    const phaseMode = this.config.phaseMode;
    for (let i = 0; i < n; i++) {
      const em = this.emitterVecs[i];
      const dx = px - em.x;
      const dy = py - em.y;
      const d = Math.hypot(dx, dy);
      const atten = 1 / (1 + 0.85 * d);
      let phase = 0;
      if (phaseMode === 1) phase = em.z * 1.5707963;
      else if (phaseMode === 2) phase = Math.atan2(em.y, em.x) * 3.0;
      const arg = k * d + phase;
      re += Math.cos(arg) * atten;
      im += Math.sin(arg) * atten;
    }
    return (re * re + im * im) / Math.max(1, n);
  }

  /** Step acoustic-levitation particles toward Chladni nodal minima + vertical standing-wave lift */
  private updateParticles(dt: number, audioBoost: number): void {
    if (!this.particlePoints.visible) return;
    const k = this.config.wavenumber * 0.5;
    const eps = 0.045;
    const attract = 2.4 * (1 + audioBoost * 1.3);
    const damping = Math.exp(-3.4 * dt);
    const isMeru = this.config.projection !== 'planar';

    for (let i = 0; i < this.particleCount; i++) {
      const i3 = i * 3;
      let wx = this.particlePositions[i3];
      let wy = this.particlePositions[i3 + 1];
      let wz = this.particlePositions[i3 + 2];

      // Convert world (wx, wz) to math-plane (px, py) where py = -wz
      const px = wx;
      const py = -wz;

      // Numerical gradient of standing-wave envelope |Psi|^2
      const v0 = this.evalWaveIntensitySq(px, py, k);
      const vx = this.evalWaveIntensitySq(px + eps, py, k);
      const vy = this.evalWaveIntensitySq(px, py + eps, k);
      const gx = (vx - v0) / eps;
      const gy = (vy - v0) / eps;

      // Particles migrate downhill into Chladni nodal valleys (where |Psi|^2 is minimal)
      // with tiny thermal jitter proportional to local wave energy
      const jitter = (0.04 + v0 * 0.25 + audioBoost * 0.28) * dt;
      const jx = (Math.sin(i * 12.9898 + this.elapsedTime * 7.3) * 0.5) * jitter;
      const jz = (Math.cos(i * 78.233 + this.elapsedTime * 6.7) * 0.5) * jitter;

      this.particleVelocities[i3] = (this.particleVelocities[i3] - gx * attract * dt) * damping + jx;
      this.particleVelocities[i3 + 2] =
        (this.particleVelocities[i3 + 2] + gy * attract * dt) * damping + jz;

      wx += this.particleVelocities[i3] * dt;
      wz += this.particleVelocities[i3 + 2] * dt;

      // Keep particles softly confined within the acoustic basin R < 4.7
      const r = Math.hypot(wx, wz);
      if (r > 4.65) {
        const pull = (4.65 / r) * 0.96;
        wx *= pull;
        wz *= pull;
        this.particleVelocities[i3] *= -0.35;
        this.particleVelocities[i3 + 2] *= -0.35;
      }

      // Levitation target height follows local Maha Meru contour + acoustic wave harmonic lift
      const rUnit = r / YANTRA_SCALE;
      const baseHeight = isMeru
        ? Math.max(0.16, (1.65 - rUnit * 0.72) * this.config.elevation)
        : 0.16;
      const waveLift =
        Math.sin(k * r * 0.65 - this.elapsedTime * 2.2) *
        (0.14 + this.config.waveAmplitude * 0.75 + audioBoost * 0.45) *
        Math.max(0, 1 - r / 5.2);
      const targetY = Math.max(0.11, baseHeight + waveLift + 0.18);
      wy = THREE.MathUtils.damp(wy, targetY, 4.5, dt);

      this.particlePositions[i3] = wx;
      this.particlePositions[i3 + 1] = wy;
      this.particlePositions[i3 + 2] = wz;

      // Color particles gold along settled Chladni nodal lines, cerulean in high-energy antinodes
      const nodal = Math.max(0, Math.min(1, 1 - v0 * 2.2));
      this.particleColors[i3] = 0.42 + nodal * 0.54;
      this.particleColors[i3 + 1] = 0.66 + nodal * 0.19;
      this.particleColors[i3 + 2] = 0.88 - nodal * 0.44;
    }

    const posAttr = this.particleGeometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.particleGeometry.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  private stepAnimation(dt: number): void {
    this.elapsedTime += dt;

    // Poll live Web Audio FFT telemetry
    const telemetry = this.getAudioTelemetry();
    const targetAudio = telemetry.active ? Math.min(1, telemetry.rms * 2.6 + telemetry.bass * 0.5) : 0;
    this.smoothedAudio = THREE.MathUtils.damp(this.smoothedAudio, targetAudio, 8.0, dt);

    // Smooth camera preset animation
    if (this.cameraTargetPos && this.cameraTargetLook) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.cameraTargetPos.x, 5.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.cameraTargetPos.y, 5.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.cameraTargetPos.z, 5.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.cameraTargetLook.x, 5.5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.cameraTargetLook.y, 5.5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.cameraTargetLook.z, 5.5, dt);
      if (this.camera.position.distanceTo(this.cameraTargetPos) < 0.02) {
        this.cameraTargetPos = null;
        this.cameraTargetLook = null;
      }
    }
    this.controls.update();

    const mode = this.config.projection;
    const elev = this.config.elevation;

    // 1. Animate Lotus Rings & Bounding Circle Elevation
    const l16TargetY =
      mode === 'planar' ? 0.03 : mode === 'meru' ? 0.08 + 0.12 * elev : mode === 'spherical' ? 0.06 + 0.16 * elev : 0.04;
    const l8TargetY =
      mode === 'planar' ? 0.04 : mode === 'meru' ? 0.12 + 0.25 * elev : mode === 'spherical' ? 0.12 + 0.44 * elev : 0.08 + 0.24 * elev;
    this.lotus16Group.position.y = THREE.MathUtils.damp(this.lotus16Group.position.y, l16TargetY, 6, dt);
    this.lotus8Group.position.y = THREE.MathUtils.damp(this.lotus8Group.position.y, l8TargetY, 6, dt);
    this.outerCircleMesh.position.y = THREE.MathUtils.damp(
      this.outerCircleMesh.position.y,
      l8TargetY + 0.02,
      6,
      dt
    );

    // 2. Animate 9 Primary Interlocking Triangles
    for (const entry of this.primaryEntries) {
      const targetY = this.computeTargetElevation(entry.tri.cornerRadius * 0.72, entry.tri.tier, true);
      entry.currentY = THREE.MathUtils.damp(entry.currentY, targetY, 6.5, dt);
      entry.mesh.position.y = entry.currentY;

      // Visual audio mute/solo/highlight feedback
      const isMuted =
        this.config.mutedIds.has(entry.tri.id) ||
        (this.config.soloId !== null && this.config.soloId !== entry.tri.id);
      const isHighlighted = this.config.highlightedPrimaryId === entry.tri.id;

      const targetEmissive = isHighlighted
        ? 0.75
        : isMuted
          ? 0.0
          : 0.08 + this.smoothedAudio * 0.42;
      entry.material.emissiveIntensity = THREE.MathUtils.damp(
        entry.material.emissiveIntensity,
        targetEmissive,
        9.0,
        dt
      );
      entry.material.opacity = isMuted ? 0.34 : 1.0;
      entry.material.transparent = isMuted;
    }

    // 3. Animate 43 Sub-Triangle Chambers (elevation + spherical tilt + hover/sweep highlight)
    for (const entry of this.subEntries) {
      // Invert ringTier (0 = center, 4 = outer) to heightTier (4 = center, 0 = outer)
      const heightTier = 4 - entry.sub.ringTier;
      const targetY = this.computeTargetElevation(entry.sub.radius, heightTier, false);
      entry.currentY = THREE.MathUtils.damp(entry.currentY, targetY, 6.5, dt);
      entry.mesh.position.y = entry.currentY;

      // Subtle tangent pitch in spherical Kurma dome mode
      let targetTiltX = 0;
      let targetTiltZ = 0;
      if (mode === 'spherical') {
        const slope = entry.sub.radius * 0.42 * elev;
        targetTiltX = -entry.sub.centroid[1] * slope;
        targetTiltZ = -entry.sub.centroid[0] * slope;
      }
      entry.currentTiltX = THREE.MathUtils.damp(entry.currentTiltX, targetTiltX, 6.5, dt);
      entry.currentTiltZ = THREE.MathUtils.damp(entry.currentTiltZ, targetTiltZ, 6.5, dt);
      entry.mesh.rotation.x = entry.currentTiltX;
      entry.mesh.rotation.z = entry.currentTiltZ;

      const isActive =
        this.hoveredSubIndex === entry.sub.index ||
        this.config.highlightedSubIndex === entry.sub.index;

      if (isActive) {
        entry.material.emissive.set('#E6B85C');
        entry.material.emissiveIntensity = THREE.MathUtils.damp(
          entry.material.emissiveIntensity,
          0.85,
          14,
          dt
        );
      } else {
        entry.material.emissive.set('#4D3B1A');
        entry.material.emissiveIntensity = THREE.MathUtils.damp(
          entry.material.emissiveIntensity,
          this.smoothedAudio * 0.24 * (1 - entry.sub.ringTier * 0.14),
          8,
          dt
        );
      }
    }

    // 4. Animate Marma Pins & Bindu Summit Core
    this.updateMarmaTransforms(dt);

    const binduTargetY = this.computeTargetElevation(0, 4, true) + (mode === 'planar' ? 0.12 : 0.32 * elev + 0.12);
    this.binduGroup.position.y = THREE.MathUtils.damp(this.binduGroup.position.y, binduTargetY, 6.5, dt);
    this.binduGroup.rotation.y += dt * 0.55;
    const binduScale = 1.0 + Math.sin(this.elapsedTime * 2.6) * 0.04 + this.smoothedAudio * 0.28;
    this.binduGroup.scale.setScalar(binduScale);
    this.binduCoreMat.emissiveIntensity = 0.45 + this.smoothedAudio * 1.1;

    // 5. Update Holographic Shaders & Cymatic Particles
    if (this.cymaticPlane.visible) {
      this.cymaticMaterial.uniforms.uTime.value = this.elapsedTime;
      this.cymaticMaterial.uniforms.uAudioBoost.value = this.smoothedAudio;
    }

    for (const sh of this.volumetricShells) {
      if (sh.mesh.visible) {
        sh.material.uniforms.uTime.value = this.elapsedTime;
        sh.material.uniforms.uAudioBoost.value = this.smoothedAudio;
        sh.mesh.rotation.y = this.elapsedTime * (0.06 + sh.material.uniforms.uShellIndex.value * 0.025);
      }
    }

    this.updateParticles(dt, this.smoothedAudio);
  }

  private renderFrame = (): void => {
    this.rafId = null;
    if (this.disposed || this.contextLost) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.stepAnimation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDrawSoftwarePaced();
    } else {
      this.scheduleNextFrame();
    }
  };

  /**
   * Software WebGL pacing: wait for GL command fence completion before queuing next frame
   * so headless/software renderers stay completely responsive to user clicks and HUD interactions.
   */
  private afterDrawSoftwarePaced(): void {
    const gl = this.renderer.getContext();
    const schedulePause = () => {
      if (this.disposed || this.contextLost) return;
      this.pauseTimerId = window.setTimeout(() => {
        this.pauseTimerId = null;
        this.scheduleNextFrame();
      }, 80);
    };

    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        const pollFence = () => {
          if (this.disposed || this.contextLost) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
            gl.deleteSync(sync);
            schedulePause();
          } else {
            this.rafId = requestAnimationFrame(pollFence);
          }
        };
        this.rafId = requestAnimationFrame(pollFence);
        return;
      }
    }
    schedulePause();
  }

  private scheduleNextFrame(): void {
    if (this.disposed || this.contextLost || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private pickSubTriangle(clientX: number, clientY: number): SubTriangle | null {
    if (!this.subTrianglesGroup.visible) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.subTrianglesGroup.children, false);
    if (hits.length > 0) {
      return (hits[0].object.userData?.subTriangle as SubTriangle) ?? null;
    }
    return null;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const picked = this.pickSubTriangle(e.clientX, e.clientY);
    if (picked) {
      this.hoveredSubIndex = picked.index;
      this.renderer.domElement.style.cursor = 'pointer';
      this.onHoverSub({ subTriangle: picked, clientX: e.clientX, clientY: e.clientY });
    } else if (this.hoveredSubIndex !== null) {
      this.hoveredSubIndex = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.onHoverSub(null);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6) return; // Ignore orbit drags
    const picked = this.pickSubTriangle(e.clientX, e.clientY);
    if (picked) {
      this.onClickSub(picked);
    }
  };

  private handlePointerLeave = (): void => {
    if (this.hoveredSubIndex !== null) {
      this.hoveredSubIndex = null;
      this.onHoverSub(null);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.pauseTimerId !== null) {
      window.clearTimeout(this.pauseTimerId);
      this.pauseTimerId = null;
    }
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.dispose();
    this.envRT.dispose();
    this.particleTexture.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
