import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ARCHETYPE_CATALOG, STAMP_CATALOG } from '../game/catalog';
import { createCustomCard } from '../game/engine';
import { isCardMarkedVisible } from '../game/evaluator';
import type { BenchCardOffer, BenchStampOffer, CardInstance, RunState } from '../game/types';
import {
  createRemodeledCardBackTexture,
  createRemodeledCardFaceTextures,
  createRemodeledCardGeometry,
} from './cards';
import {
  buildBasementRoom,
  buildBrassBell,
  buildCardShoe,
  buildChipStack,
  buildCrtMonitor,
  buildDealerRig,
  buildDebtWaiver,
  buildDoubleCoin,
  buildHangingLamp,
  buildHydraulicTableRig,
  buildStampPress,
  buildTableDressing,
  buildTableGroup,
  buildTitleChipsStage,
  buildVitalRack,
  type BellHandles,
  type DealerRigHandles,
  type HydraulicRigHandles,
  type LampHandles,
  type ShoeHandles,
  type TableDressingHandles,
  type TitleChipsStageHandles,
  type VitalRackHandles,
  type WaiverHandles,
} from './props';
import {
  CrtDisplayController,
  ShoeCounterController,
  WaiverPaperController,
  createConcreteTextures,
  createFeltTextures,
  createHazardCollarTexture,
  createPorcelainMaskTextures,
  createRustedSteelTextures,
  createSmokePuffTexture,
  createTallyWoodTextures,
  createWoodTextures,
} from './textures';

export type CameraViewMode = 'TITLE' | 'WAIVER' | 'TABLE' | 'SLEEVE' | 'BENCH';

export type SceneAction =
  | { type: 'SIGN_WAIVER' }
  | { type: 'BET_MIN' }
  | { type: 'BET_ADD'; delta: number }
  | { type: 'BET_ALL_IN' }
  | { type: 'DEAL' }
  | { type: 'HIT' }
  | { type: 'STAND' }
  | { type: 'DOUBLE' }
  | { type: 'NEXT_HAND' }
  | { type: 'INSPECT_SHOE' }
  | { type: 'SLIP_SLEEVE'; cardId: string }
  | { type: 'BENCH_SELECT_CARD'; offer: BenchCardOffer }
  | { type: 'BENCH_SELECT_STAMP'; offer: BenchStampOffer }
  | { type: 'BENCH_SELECT_BURN' }
  | { type: 'BENCH_NEXT_ROUND' };

export interface HoverTargetInfo {
  id: string;
  title: string;
  subtitle?: string;
  accent?: 'amber' | 'crimson' | 'phosphor' | 'bone';
  clickable: boolean;
}

interface InteractableMeta {
  id: string;
  hoverInfo: HoverTargetInfo;
  action?: SceneAction;
  cardKey?: string;
}

interface CardVisualEntry {
  key: string;
  cardId: string;
  mesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  targetRot: THREE.Euler;
  flightStart: THREE.Vector3;
  flightProgress: number;
  arcHeight: number;
  flipProgress: number;
  hopAnim: number;
  hopColor: number;
  baseY: number;
  baseRotX: number;
  faceDown: boolean;
  canHoverLift: boolean;
  signature: string;
  zone: 'PLAYER' | 'DEALER' | 'SLEEVE' | 'BENCH';
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface AtmosphericPuff {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

interface DustMoteData {
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  scale: number;
}

// Reusable module-scope scratch math helpers (zero GC in render loop)
const _ndc = new THREE.Vector2();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3(0, 0.0, -1.0);
const _worldTmp = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function cardSignature(card: CardInstance, faceDown: boolean, isSleeved: boolean): string {
  const marked = faceDown && isCardMarkedVisible(card) ? 'M' : 'H';
  const sl = isSleeved ? 'SLV' : 'STD';
  return `${card.archetype}:${card.rank}:${card.suit}:${card.stamps.join(',')}:${faceDown ? marked : 'UP'}:${sl}`;
}

export class BasementScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private maxAnisotropy: number;

  private raycaster = new THREE.Raycaster();
  private interactables: THREE.Object3D[] = [];
  private interactableMeta = new WeakMap<THREE.Object3D, InteractableMeta>();

  // Top-level stage roots for clean instant swap between Buckshot Void Menu and Basement Table
  private basementRoot = new THREE.Group();
  private titleChipsStage: TitleChipsStageHandles;

  private crtDisplay: CrtDisplayController;
  private shoeCounter: ShoeCounterController;
  private waiverPaper: WaiverPaperController;
  private lamp: LampHandles;
  private tableDressing: TableDressingHandles;
  private dealer: DealerRigHandles;
  private vitalRack: VitalRackHandles;
  private bell: BellHandles;
  private shoe: ShoeHandles;
  private doubleCoin: { root: THREE.Group; hitProxy: THREE.Mesh };
  private hydraulicRig: HydraulicRigHandles;
  private debtWaiver: WaiverHandles;

  // Dynamic prop groups
  private bettingChipsGroup = new THREE.Group();
  private potStackGroup = new THREE.Group();
  private benchOffersGroup = new THREE.Group();
  private cardsGroup = new THREE.Group();
  private sleeveLight: THREE.PointLight;
  private stampPressPivots: THREE.Group[] = [];

  // Shared remodeled 3D card geometries & texture caches
  private cardGeos: THREE.BufferGeometry[];
  private cardEdgeMat: THREE.MeshStandardMaterial;
  private cardBackDefaultTex: THREE.CanvasTexture;
  private cardBackSleeveTex: THREE.CanvasTexture;
  private faceTextureCache = new Map<
    string,
    { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }
  >();
  private backTextureCache = new Map<string, THREE.CanvasTexture>();
  private cardEntries = new Map<string, CardVisualEntry>();

  // Pooled atmospheric & impact effects (zero GC)
  private sparks: SparkParticle[] = [];
  private puffs: AtmosphericPuff[] = [];
  private smokePuffTex: THREE.CanvasTexture;
  private nextSmokeTimer = 0.2;
  private dustMesh: THREE.InstancedMesh;
  private dustMotes: DustMoteData[] = [];

  // Runtime animation state
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private pointerX = 0;
  private pointerY = 0;
  private lastRaycastAt = 0;
  private hoveredId: string | null = null;
  private hoveredCardKey: string | null = null;
  private aspect = 16 / 9;
  private portraitFactor = 0;
  private touchActive = false;
  private touchDragged = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchLastX = 0;
  private touchLastY = 0;
  private lastTouchWasTap = false;
  private armedSleeveCardId: string | null = null;

  private viewMode: CameraViewMode = 'TITLE';
  private runState: RunState | null = null;
  private trauma = 0;
  private glitchTimer = 0;
  private lampBlackoutTimer = 0;
  private rigProgress = 0;
  private dealerPresence = 1;
  private slamButtonAnim = 0;
  private stampSlamAnim = 0;
  private potBounceAnim = 0;
  private bellPressAnim = 0;
  private dealerReachAnim = 0;
  private dealerTwitchAnim = 0;
  private waiverSigning = false;
  private waiverSignProgress = 0;
  private waiverDragAnim = 0;
  private prevVitals = 3;

  private onAction: (action: SceneAction) => void;
  private onHoverChange: (info: HoverTargetInfo | null) => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      initialViewMode?: CameraViewMode;
      onAction: (action: SceneAction) => void;
      onHoverChange: (info: HoverTargetInfo | null) => void;
    }
  ) {
    this.container = container;
    this.onAction = callbacks.onAction;
    this.onHoverChange = callbacks.onHoverChange;
    this.viewMode = callbacks.initialViewMode ?? 'TITLE';
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice =
      Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
      Math.min(window.innerWidth, window.innerHeight) < 768;

    const ps1Snap = this.isMobileDevice ? 280 : 340;
    const titleChipCount = this.isSoftwareGl ? 22 : this.isMobileDevice ? 22 : 34;
    const dustCount = this.isSoftwareGl ? 24 : this.isMobileDevice ? 36 : 75;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isMobileDevice ? 1.25 : 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040504);
    this.scene.fog = new THREE.FogExp2(0x040504, 0.2);

    // Studio environment reflections for brass, glass bulbs, gold leaf foil & clay chips
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    this.aspect = w / h;
    this.portraitFactor = THREE.MathUtils.clamp((1.15 - this.aspect) / 0.7, 0, 1);
    const initialFov = 48 + this.portraitFactor * 22;
    this.camera = new THREE.PerspectiveCamera(initialFov, this.aspect, 0.08, 22);
    if (this.viewMode === 'TITLE') {
      this.camera.position.set(0, 0.25, 2.55);
      _currentLookAt.set(0, 0.0, -1.0);
    } else if (this.viewMode === 'BENCH') {
      this.camera.position.set(0, 1.56 + this.portraitFactor * 0.36, 1.24 + this.portraitFactor * 0.62);
      _currentLookAt.set(0, 0.87 - this.portraitFactor * 0.04, 0.03);
    } else {
      this.camera.position.set(0, 1.5 + this.portraitFactor * 0.26, 1.24 + this.portraitFactor * 0.4);
      _currentLookAt.set(0, 0.94 - this.portraitFactor * 0.08, -0.26 + this.portraitFactor * 0.14);
    }
    this.camera.lookAt(_currentLookAt);

    // Cool basement ambient fill contrasting the warm overhead sodium lamp
    const hemi = new THREE.HemisphereLight(0x3a4742, 0x0b0c09, 0.44);
    this.scene.add(hemi);

    // 1. Buckshot Roulette-inspired Falling Poker Chips Void Stage (shown during TITLE)
    this.titleChipsStage = buildTitleChipsStage(this.maxAnisotropy, titleChipCount);
    this.titleChipsStage.root.visible = this.viewMode === 'TITLE';
    this.scene.add(this.titleChipsStage.root);

    // 2. Main Basement Cellar & Blackjack Table Stage
    this.basementRoot.visible = this.viewMode !== 'TITLE';
    this.scene.add(this.basementRoot);

    // Procedural textures
    const concrete = createConcreteTextures(this.maxAnisotropy);
    const felt = createFeltTextures(this.maxAnisotropy);
    const darkWood = createWoodTextures(this.maxAnisotropy, true);
    const tallyWood = createTallyWoodTextures(this.maxAnisotropy);
    const steel = createRustedSteelTextures(this.maxAnisotropy);
    const hazardTex = createHazardCollarTexture(this.maxAnisotropy);
    const maskTextures = createPorcelainMaskTextures(this.maxAnisotropy);
    this.smokePuffTex = createSmokePuffTexture();

    this.cardBackDefaultTex = createRemodeledCardBackTexture(this.maxAnisotropy, undefined, false);
    this.cardBackSleeveTex = createRemodeledCardBackTexture(this.maxAnisotropy, undefined, true);
    this.crtDisplay = new CrtDisplayController(this.maxAnisotropy);
    this.shoeCounter = new ShoeCounterController(this.maxAnisotropy);
    this.waiverPaper = new WaiverPaperController(this.maxAnisotropy);

    // Static architecture & hero composite props inside basementRoot
    this.basementRoot.add(buildBasementRoom(concrete.map, concrete.bumpMap, ps1Snap));
    this.lamp = buildHangingLamp(!this.isSoftwareGl);
    this.basementRoot.add(this.lamp.pivot);

    this.basementRoot.add(
      buildTableGroup(
        felt.map,
        felt.bumpMap,
        darkWood.map,
        darkWood.bumpMap,
        tallyWood.map,
        tallyWood.bumpMap,
        ps1Snap
      )
    );

    this.tableDressing = buildTableDressing();
    this.basementRoot.add(this.tableDressing.root);

    this.hydraulicRig = buildHydraulicTableRig(
      steel.map,
      steel.bumpMap,
      hazardTex,
      this.maxAnisotropy,
      ps1Snap
    );
    this.basementRoot.add(this.hydraulicRig.root);

    this.dealer = buildDealerRig(maskTextures.map, maskTextures.bumpMap, ps1Snap);
    this.basementRoot.add(this.dealer.root);

    this.basementRoot.add(buildCrtMonitor(this.crtDisplay.texture, ps1Snap));

    this.vitalRack = buildVitalRack(ps1Snap);
    this.basementRoot.add(this.vitalRack.root);

    this.bell = buildBrassBell();
    this.basementRoot.add(this.bell.root);

    this.shoe = buildCardShoe(this.cardBackDefaultTex, this.shoeCounter.texture, this.maxAnisotropy);
    this.basementRoot.add(this.shoe.root);

    this.doubleCoin = buildDoubleCoin(this.maxAnisotropy);
    this.basementRoot.add(this.doubleCoin.root);

    this.debtWaiver = buildDebtWaiver(this.waiverPaper.texture);
    this.basementRoot.add(this.debtWaiver.root);

    // Soft dim lap light beneath the table edge so Hidden Sleeve cards stay crisp without washing out parchment
    this.sleeveLight = new THREE.PointLight(0xe6b46c, 0.72, 1.35, 2);
    this.sleeveLight.position.set(0.0, 0.85, 1.0);
    this.basementRoot.add(this.sleeveLight);

    // Dynamic groups
    this.basementRoot.add(this.bettingChipsGroup);
    this.basementRoot.add(this.potStackGroup);
    this.basementRoot.add(this.cardsGroup);
    this.hydraulicRig.trayGroup.add(this.benchOffersGroup);

    // Shared remodeled 3D card mesh variants (rounded corners, layered paper rim, organic curl + dog-ear)
    this.cardGeos = [
      createRemodeledCardGeometry(0.0018, 1),
      createRemodeledCardGeometry(0.0026, -1),
      createRemodeledCardGeometry(0.0033, 1),
    ];
    this.cardEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xc8bc9e,
      roughness: 0.78,
      metalness: 0.02,
    });

    this.initBettingChipStacks();
    this.initSparkPool();
    this.initPuffPool();
    this.dustMesh = this.initDustMotes(dustCount);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.tick();
  }

  private initBettingChipStacks(): void {
    const specs: {
      x: number;
      z: number;
      count: number;
      label: string;
      base: string;
      stripe: string;
      id: string;
      title: string;
      sub: string;
      action: SceneAction;
      accent: HoverTargetInfo['accent'];
    }[] = [
      {
        x: -0.34,
        z: 0.42,
        count: 3,
        label: 'MIN',
        base: '#2b3b30',
        stripe: '#b8b09b',
        id: 'chip_min',
        title: 'Minimum Ante',
        sub: 'Reset wager to minimum ante',
        action: { type: 'BET_MIN' },
        accent: 'bone',
      },
      {
        x: -0.14,
        z: 0.44,
        count: 5,
        label: '+25',
        base: '#264631',
        stripe: '#e0d6be',
        id: 'chip_25',
        title: 'Toss +$25 Chip',
        sub: 'Click stack to add $25 to wager',
        action: { type: 'BET_ADD', delta: 25 },
        accent: 'phosphor',
      },
      {
        x: 0.08,
        z: 0.44,
        count: 6,
        label: '+50',
        base: '#7a521b',
        stripe: '#f0ca7d',
        id: 'chip_50',
        title: 'Toss +$50 Chip',
        sub: 'Click stack to add $50 to wager',
        action: { type: 'BET_ADD', delta: 50 },
        accent: 'amber',
      },
      {
        x: 0.3,
        z: 0.42,
        count: 8,
        label: 'ALL',
        base: '#6f1d22',
        stripe: '#f0a6aa',
        id: 'chip_all',
        title: 'Push All-In',
        sub: 'Risk your entire bankroll on this hand',
        action: { type: 'BET_ALL_IN' },
        accent: 'crimson',
      },
    ];

    for (const s of specs) {
      const stack = buildChipStack(s.count, s.label, s.base, s.stripe, this.maxAnisotropy);
      stack.root.position.set(s.x, 0.78, s.z);
      this.bettingChipsGroup.add(stack.root);
      this.interactableMeta.set(stack.hitProxy, {
        id: s.id,
        hoverInfo: {
          id: s.id,
          title: s.title,
          subtitle: s.sub,
          accent: s.accent,
          clickable: true,
        },
        action: s.action,
      });
      stack.hitProxy.userData.isBettingChip = true;
    }
  }

  private initSparkPool(): void {
    const geo = new THREE.BoxGeometry(0.012, 0.012, 0.012);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff8a4c });
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.basementRoot.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
      });
    }
  }

  private initPuffPool(): void {
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokePuffTex,
        color: 0xd8d4c8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.basementRoot.add(sprite);
      this.puffs.push({
        sprite,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        startScale: 0.03,
        endScale: 0.14,
        baseOpacity: 0.25,
      });
    }
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    colorHex: number,
    baseOpacity: number
  ): void {
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      if (p.life <= 0) {
        p.sprite.position.set(x, y, z);
        p.vel.set(vx, vy, vz);
        p.life = maxLife;
        p.maxLife = maxLife;
        p.startScale = startScale;
        p.endScale = endScale;
        p.baseOpacity = baseOpacity;
        const mat = p.sprite.material as THREE.SpriteMaterial;
        mat.color.setHex(colorHex);
        mat.opacity = baseOpacity;
        p.sprite.scale.setScalar(startScale);
        p.sprite.visible = true;
        return;
      }
    }
  }

  private burstHydraulicSteam(): void {
    for (const side of [-0.32, 0.32]) {
      for (let i = 0; i < 5; i++) {
        this.spawnPuff(
          side + (Math.random() - 0.5) * 0.08,
          0.8 + Math.random() * 0.04,
          0.04 + (Math.random() - 0.5) * 0.12,
          (side < 0 ? -0.22 : 0.22) + (Math.random() - 0.5) * 0.16,
          0.22 + Math.random() * 0.22,
          (Math.random() - 0.5) * 0.14,
          0.65 + Math.random() * 0.35,
          0.05,
          0.24,
          0xdcd9ce,
          0.28
        );
      }
    }
  }

  private burstBurnEmbers(worldX: number, worldY: number, worldZ: number): void {
    for (let i = 0; i < 8; i++) {
      this.spawnPuff(
        worldX + (Math.random() - 0.5) * 0.07,
        worldY,
        worldZ + (Math.random() - 0.5) * 0.07,
        (Math.random() - 0.5) * 0.14,
        0.24 + Math.random() * 0.25,
        (Math.random() - 0.5) * 0.14,
        0.7 + Math.random() * 0.4,
        0.025,
        0.11,
        i % 2 === 0 ? 0xff7030 : 0x5c524a,
        i % 2 === 0 ? 0.55 : 0.32
      );
    }
  }

  private initDustMotes(count: number): THREE.InstancedMesh {
    const geo = new THREE.PlaneGeometry(0.0085, 0.0085);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffdfad,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const m: DustMoteData = {
        baseX: (Math.random() - 0.5) * 2.1,
        baseY: 0.92 + Math.random() * 1.55,
        baseZ: -0.75 + Math.random() * 1.45,
        phase: Math.random() * Math.PI * 2,
        speed: 0.3 + Math.random() * 0.55,
        scale: 0.65 + Math.random() * 0.9,
      };
      this.dustMotes.push(m);
      _dummy.position.set(m.baseX, m.baseY, m.baseZ);
      _dummy.scale.setScalar(m.scale);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.basementRoot.add(inst);
    return inst;
  }

  public burstVitalSparks(vitalIndex: number): void {
    const basePos = _worldTmp.set(0.76 + (-0.12 + vitalIndex * 0.12), 0.96, -0.34);
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      p.mesh.position.copy(basePos);
      p.mesh.visible = true;
      p.vel.set(
        (Math.random() - 0.5) * 1.4,
        0.5 + Math.random() * 1.3,
        (Math.random() - 0.5) * 1.4
      );
      p.maxLife = 0.35 + Math.random() * 0.45;
      p.life = p.maxLife;
    }
  }

  public triggerShake(heavy: boolean): void {
    this.trauma = Math.min(1, this.trauma + (heavy ? 0.85 : 0.38));
    if (heavy) {
      this.glitchTimer = 0.42;
    }
  }

  /**
   * Triggers a Balatro-style 3D card hop & emissive glint pulse when a combo beat scores!
   */
  public hopCard(cardId: string, accent: 'amber' | 'crimson' | 'phosphor' | 'bone' = 'amber'): void {
    const hex =
      accent === 'crimson'
        ? 0xd6363c
        : accent === 'phosphor'
          ? 0x7bc975
          : accent === 'bone'
            ? 0xe8dec5
            : 0xf2b144;

    for (const entry of this.cardEntries.values()) {
      if (entry.cardId === cardId && (entry.zone === 'PLAYER' || entry.zone === 'DEALER')) {
        entry.hopAnim = 1.0;
        entry.hopColor = hex;
      }
    }
  }

  /**
   * Animates the antique pen signing the Buckshot Debt Waiver before the Dealer pulls it away.
   */
  public playWaiverSignAnim(): void {
    if (this.waiverSigning) return;
    this.waiverSigning = true;
    this.waiverSignProgress = 0.05;
    this.dealerReachAnim = 0.85;
  }

  public setViewMode(mode: CameraViewMode): void {
    const prevMode = this.viewMode;
    this.viewMode = mode;

    const isTitle = mode === 'TITLE';
    this.titleChipsStage.root.visible = isTitle;
    this.basementRoot.visible = !isTitle;

    if (prevMode === 'TITLE' && !isTitle) {
      // Snap camera cleanly into the seated cellar chair + brief sodium lamp click-on blackout!
      const pf = this.portraitFactor;
      if (mode === 'WAIVER') {
        this.camera.position.set(0, 1.5 + pf * 0.24, 1.2 + pf * 0.38);
        _currentLookAt.set(0, 0.9 - pf * 0.04, -0.1);
      } else if (mode === 'BENCH') {
        this.camera.position.set(0, 1.56 + pf * 0.36, 1.24 + pf * 0.62);
        _currentLookAt.set(0, 0.87 - pf * 0.04, 0.03);
      } else {
        this.camera.position.set(0, 1.5 + pf * 0.26, 1.24 + pf * 0.4);
        _currentLookAt.set(0, 0.94 - pf * 0.08, -0.26 + pf * 0.14);
      }
      this.camera.lookAt(_currentLookAt);
      this.lampBlackoutTimer = mode === 'WAIVER' ? 0.22 : 0.08;
    } else if (!isTitle && prevMode !== 'TITLE') {
      // Keep smooth camera damping between WAIVER / TABLE / SLEEVE / BENCH
    } else if (isTitle && prevMode !== 'TITLE') {
      this.camera.position.set(0, 0.25, 2.55);
      _currentLookAt.set(0, 0, -1.0);
      this.camera.lookAt(_currentLookAt);
    }
  }

  public syncState(state: RunState): void {
    const prev = this.runState;
    this.runState = state;

    if (prev && prev.phase !== state.phase) {
      this.hoveredId = null;
      this.hoveredCardKey = null;
      this.armedSleeveCardId = null;
      this.renderer.domElement.style.cursor = 'default';
      this.onHoverChange(null);
    }

    // Debt Waiver visibility & reset when entering INTRO_WAIVER
    if (state.phase === 'INTRO_WAIVER') {
      if (!prev || prev.phase !== 'INTRO_WAIVER') {
        this.waiverSigning = false;
        this.waiverSignProgress = 0;
        this.waiverDragAnim = 0;
        this.waiverPaper.render(0, state.runSeed);
        this.debtWaiver.sheetGroup.position.set(0, 0, 0);
        this.debtWaiver.sheetGroup.rotation.set(0, 0, 0);
      }
      this.debtWaiver.root.visible = true;
    } else if (prev && prev.phase === 'INTRO_WAIVER' && state.phase === 'BETTING') {
      // Smoothly pull signed waiver back into the Dealer's shadow
      this.waiverSigning = false;
      this.waiverSignProgress = 1;
      this.waiverPaper.render(1, state.runSeed);
      this.waiverDragAnim = 1.0;
      this.dealerReachAnim = 1.0;
      this.debtWaiver.root.visible = true;
    } else if (this.waiverDragAnim <= 0) {
      this.debtWaiver.root.visible = false;
    }

    // Trigger brief 140ms overhead lamp blackout blink + mechanical impact recoil + piston steam on hatch open/close!
    if (!prev && state.phase === 'BENCH') {
      this.rigProgress = 1.0;
      this.dealerPresence = 0.0;
      this.dealer.root.visible = false;
      this.hydraulicRig.pitMesh.visible = true;
      this.hydraulicRig.pitCablesGroup.visible = true;
      this.hydraulicRig.trayGroup.visible = true;
      this.hydraulicRig.trayGroup.position.y = 0.855;
    } else if (prev && prev.phase !== 'BENCH' && state.phase === 'BENCH') {
      this.lampBlackoutTimer = 0.14;
      this.triggerShake(false);
      this.burstHydraulicSteam();
    } else if (prev && prev.phase === 'BENCH' && state.phase !== 'BENCH') {
      this.slamButtonAnim = 1.0;
      this.lampBlackoutTimer = 0.12;
      this.triggerShake(false);
      this.burstHydraulicSteam();
    } else if (
      prev &&
      prev.phase === 'BENCH' &&
      state.phase === 'BENCH' &&
      prev.bench &&
      state.bench &&
      state.bench.rerollCount > prev.bench.rerollCount
    ) {
      this.triggerShake(false);
      this.burstHydraulicSteam();
    }

    // Detect events for physical 3D prop choreography
    if (state.events.length > 0) {
      for (const ev of state.events) {
        if (ev.type === 'BELL_RING') {
          this.bellPressAnim = 1.0;
        } else if (ev.type === 'CARD_DEALT') {
          this.dealerReachAnim = 1.0;
        } else if (ev.type === 'SLEEVE_SLIPPED') {
          this.dealerTwitchAnim = 1.0;
          this.triggerShake(false);
        } else if (ev.type === 'VITAL_LOST') {
          this.triggerShake(true);
          this.burstVitalSparks(Math.max(0, state.vitals));
        } else if (ev.type === 'PLAYER_BUST') {
          this.triggerShake(true);
        } else if (ev.type === 'ALL_IN' || ev.type === 'BLACKJACK') {
          this.triggerShake(false);
          this.potBounceAnim = 1.0;
        } else if (ev.type === 'CHIP_BET') {
          this.potBounceAnim = 1.0;
        } else if (ev.type === 'STAMP_APPLIED') {
          this.stampSlamAnim = 1.0;
          this.triggerShake(false);
        } else if (ev.type === 'CARD_BURNED') {
          this.burstBurnEmbers(0.11, 0.9, 0.19);
        } else if (ev.type === 'SHORT_FUSE_BURN') {
          this.burstBurnEmbers(0.0, 0.82, 0.25);
        }
      }
    }

    if (state.vitals < this.prevVitals) {
      this.burstVitalSparks(Math.max(0, state.vitals));
    }
    this.prevVitals = state.vitals;

    // Update diegetic CRT, Vital Bulbs, and Shoe Mechanical Counter
    this.vitalRack.setVitals(state.vitals);
    this.crtDisplay.update(state, this.glitchTimer);
    const riggedCount = state.masterShoe.filter(
      (c) => c.archetype !== 'STANDARD' || c.stamps.length > 0
    ).length;
    this.shoeCounter.update(state.drawPile.length, riggedCount);

    // Update dealer crimson eyes
    const redEyes =
      state.dealerMood === 'INTRIGUED' ||
      state.dealerMood === 'LETHAL' ||
      state.vitals <= 1;
    this.dealer.leftEyeGlow.visible = redEyes;
    this.dealer.rightEyeGlow.visible = redEyes;

    // Shoe stack thickness scales with remaining cards
    const shoeRatio = Math.max(0.15, state.drawPile.length / Math.max(1, state.masterShoe.length));
    this.shoe.stackMesh.scale.y = shoeRatio;

    // Show betting chips during BETTING, Double coin during PLAYER_TURN
    this.bettingChipsGroup.visible = state.phase === 'BETTING';
    const canDouble =
      state.phase === 'PLAYER_TURN' &&
      !state.bustSaveWindow &&
      state.chips >= state.currentWager &&
      state.playerHand.length === 2;
    this.doubleCoin.root.visible = state.phase === 'PLAYER_TURN';
    this.doubleCoin.root.position.y = canDouble ? 0.78 : 0.772;

    // Rebuild center pot chip stack if wager changed
    if (!prev || prev.currentWager !== state.currentWager || prev.phase !== state.phase) {
      const showPot =
        state.phase !== 'TITLE' &&
        state.phase !== 'INTRO_WAIVER' &&
        state.phase !== 'BENCH';
      this.rebuildPotStack(state.currentWager, showPot);
    }

    // Reconcile physical 3D cards on felt, in sleeve, and on hydraulic rig
    this.reconcileCards(state);

    // Rebuild hydraulic rig stamp presses when entering BENCH or buying stamps
    if (
      state.phase === 'BENCH' &&
      (!prev || prev.phase !== 'BENCH' || prev.bench !== state.bench)
    ) {
      this.rebuildBenchProps(state);
    } else if (state.phase !== 'BENCH' && this.benchOffersGroup.children.length > 0) {
      this.clearGroup(this.benchOffersGroup);
      this.stampPressPivots = [];
    }

    // Rebuild flat interactables array for fast raycasting
    this.rebuildInteractables(state);
  }

  private rebuildPotStack(wager: number, visible: boolean): void {
    this.clearGroup(this.potStackGroup);
    if (!visible || wager <= 0) return;
    const count = Math.min(12, Math.max(2, Math.ceil(wager / 25)));
    const pot = buildChipStack(count, `$${wager}`, '#8f6926', '#f2cf7e', this.maxAnisotropy);
    pot.root.position.set(0, 0.78, 0.02);
    this.potStackGroup.add(pot.root);
  }

  private rebuildBenchProps(state: RunState): void {
    this.clearGroup(this.benchOffersGroup);
    this.stampPressPivots = [];
    if (!state.bench) return;

    state.bench.stampOffers.forEach((offer, idx) => {
      if (offer.purchased) return;
      const meta = STAMP_CATALOG[offer.stamp];
      const accentHex =
        meta.accent === 'crimson'
          ? '#e35b61'
          : meta.accent === 'phosphor'
            ? '#97cc90'
            : '#e8b354';
      const press = buildStampPress(meta.badge, accentHex, this.maxAnisotropy);
      press.root.scale.setScalar(0.72);
      press.root.position.set(-0.3 + idx * 0.2, 0.025, 0.145);
      this.benchOffersGroup.add(press.root);
      this.stampPressPivots.push(press.pressPivot);

      this.interactableMeta.set(press.hitProxy, {
        id: offer.offerId,
        hoverInfo: {
          id: offer.offerId,
          title: `${meta.name} (${meta.badge}) · $${offer.chipCost}`,
          subtitle: `${meta.description} Click to imprint a card.`,
          accent: meta.accent,
          clickable: true,
        },
        action: { type: 'BENCH_SELECT_STAMP', offer },
      });
    });
  }

  private getOrCreateFaceTextures(
    card: CardInstance,
    isSleeved: boolean
  ): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
    const key = `FACE_${cardSignature(card, false, isSleeved)}`;
    let pair = this.faceTextureCache.get(key);
    if (!pair) {
      pair = createRemodeledCardFaceTextures(card, this.maxAnisotropy, isSleeved);
      this.faceTextureCache.set(key, pair);
    }
    return pair;
  }

  private getOrCreateBackTexture(card: CardInstance, isSleeved: boolean): THREE.CanvasTexture {
    if (!isCardMarkedVisible(card)) {
      return isSleeved ? this.cardBackSleeveTex : this.cardBackDefaultTex;
    }
    const key = `BACK_${card.rank}_${card.suit}_${isSleeved ? 'SLV' : 'STD'}`;
    let tex = this.backTextureCache.get(key);
    if (!tex) {
      tex = createRemodeledCardBackTexture(this.maxAnisotropy, card, isSleeved);
      this.backTextureCache.set(key, tex);
    }
    return tex;
  }

  private reconcileCards(state: RunState): void {
    const activeKeys = new Set<string>();

    const upsertCard = (
      key: string,
      card: CardInstance,
      faceDown: boolean,
      targetPos: THREE.Vector3,
      targetRot: THREE.Euler,
      spawnPos: THREE.Vector3,
      zone: CardVisualEntry['zone'],
      canHoverLift: boolean,
      hoverInfo: HoverTargetInfo,
      action?: SceneAction
    ) => {
      activeKeys.add(key);
      const isSleeved = zone === 'SLEEVE' || Boolean(card.fromSleeve);
      const sig = cardSignature(card, faceDown, isSleeved);
      let entry = this.cardEntries.get(key);

      if (!entry) {
        const facePair = this.getOrCreateFaceTextures(card, isSleeved);
        const backTex = this.getOrCreateBackTexture(card, isSleeved);
        const isGilded = card.stamps.includes('GILDED');
        // 3 material groups matching createRemodeledCardGeometry: 0 = edge, 1 = front (+Y), 2 = back (-Y)
        const frontMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: facePair.map,
          roughnessMap: facePair.roughnessMap,
          roughness: 1.0,
          metalness: isGilded ? 0.45 : 0.05,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 0,
        });
        const backMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: backTex,
          roughness: 0.56,
          metalness: 0.14,
        });
        const mats = [this.cardEdgeMat, frontMat, backMat];

        // Pick subtle cardstock curvature variant deterministically per card ID
        const geoIdx =
          zone === 'SLEEVE'
            ? 2
            : Math.abs(card.id.charCodeAt(card.id.length - 1) || 0) % 2;
        const mesh = new THREE.Mesh(this.cardGeos[geoIdx], mats);
        mesh.position.copy(spawnPos);
        mesh.rotation.set(targetRot.x, targetRot.y, faceDown ? Math.PI : 0);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = true;
        this.cardsGroup.add(mesh);

        entry = {
          key,
          cardId: card.id,
          mesh,
          targetPos: targetPos.clone(),
          targetRot: targetRot.clone(),
          flightStart: spawnPos.clone(),
          flightProgress: zone === 'BENCH' ? 1 : 0,
          arcHeight: zone === 'BENCH' ? 0.02 : zone === 'SLEEVE' ? 0.045 : 0.135,
          flipProgress: 1,
          hopAnim: 0,
          hopColor: 0xf2b144,
          baseY: targetPos.y,
          baseRotX: targetRot.x,
          faceDown,
          canHoverLift,
          signature: sig,
          zone,
        };
        this.cardEntries.set(key, entry);
      } else {
        const wasFaceDown = entry.faceDown;
        entry.targetPos.copy(targetPos);
        entry.targetRot.copy(targetRot);
        entry.baseY = targetPos.y;
        entry.baseRotX = targetRot.x;
        entry.faceDown = faceDown;
        entry.canHoverLift = canHoverLift;
        entry.zone = zone;

        if (wasFaceDown && !faceDown) {
          // Trigger crisp 3D mid-air flip when Dealer reveals the hole card!
          entry.flipProgress = 0.001;
        }

        if (entry.signature !== sig) {
          entry.signature = sig;
          const mats = entry.mesh.material as THREE.MeshStandardMaterial[];
          const facePair = this.getOrCreateFaceTextures(card, isSleeved);
          mats[1].map = facePair.map;
          mats[1].roughnessMap = facePair.roughnessMap;
          mats[1].metalness = card.stamps.includes('GILDED') ? 0.45 : 0.05;
          mats[1].needsUpdate = true;
          mats[2].map = this.getOrCreateBackTexture(card, isSleeved);
          mats[2].needsUpdate = true;
        }
      }

      this.interactableMeta.set(entry.mesh, {
        id: key,
        hoverInfo,
        action,
        cardKey: key,
      });
    };

    const shoeSpawn = new THREE.Vector3(0.71, 0.86, 0.08);
    const sleeveSpawn = new THREE.Vector3(-0.22, 0.62, 0.72);

    // 1. Dealer Hand lying flat on upper felt
    const dLen = state.dealerHand.length;
    state.dealerHand.forEach((card, i) => {
      const faceDown = i === 1 && !state.dealerHoleRevealed;
      const spacing = Math.min(0.19, 0.82 / Math.max(1, dLen));
      const x = (i - (dLen - 1) / 2) * spacing;
      const jitterYaw = (((i * 37) % 7) - 3) * 0.014;
      const meta = ARCHETYPE_CATALOG[card.archetype];
      const marked = faceDown && isCardMarkedVisible(card);

      upsertCard(
        `dealer_${card.id}_${i}`,
        card,
        faceDown,
        new THREE.Vector3(x, 0.786 + i * 0.0028, -0.22),
        new THREE.Euler(0, jitterYaw, faceDown ? Math.PI : 0),
        shoeSpawn,
        'DEALER',
        !faceDown,
        {
          id: `dealer_${card.id}`,
          title: faceDown
            ? marked
              ? `Marked Hole Card · ${card.rank}`
              : 'Dealer Hole Card (Hidden)'
            : meta.isCustom
              ? `${meta.name} (${meta.shortTag})`
              : `${card.rank} of ${card.suit.toLowerCase()}`,
          subtitle: faceDown
            ? marked
              ? 'Marked ink bleeds through the cardstock.'
              : 'Revealed once you ring the bell.'
            : meta.isCustom
              ? meta.description
              : card.stamps.length > 0
                ? card.stamps
                    .map((s) => `${STAMP_CATALOG[s].name}: ${STAMP_CATALOG[s].badge}`)
                    .join(' · ')
                : 'Dealer hand card',
          accent: faceDown ? (marked ? 'phosphor' : 'bone') : meta.accent,
          clickable: false,
        }
      );
    });

    // 2. Player Hand lying flat on lower felt
    const pLen = state.playerHand.length;
    state.playerHand.forEach((card, i) => {
      const spacing = Math.min(0.19, 0.88 / Math.max(1, pLen));
      const x = (i - (pLen - 1) / 2) * spacing;
      const jitterYaw = (((i * 23) % 7) - 3) * 0.015;
      const meta = ARCHETYPE_CATALOG[card.archetype];

      upsertCard(
        `player_${card.id}_${i}`,
        card,
        false,
        new THREE.Vector3(x, 0.786 + i * 0.0028, 0.25),
        new THREE.Euler(0.04, jitterYaw, 0),
        card.fromSleeve ? sleeveSpawn : shoeSpawn,
        'PLAYER',
        true,
        {
          id: `player_${card.id}`,
          title: meta.isCustom
            ? `${meta.name} (${meta.shortTag})`
            : `${card.rank} of ${card.suit.toLowerCase()}`,
          subtitle:
            (meta.isCustom ? meta.description : 'Standard card') +
            (card.stamps.length > 0
              ? ` · Stamps: ${card.stamps.map((s) => `${STAMP_CATALOG[s].name} (${STAMP_CATALOG[s].badge})`).join(', ')}`
              : ''),
          accent: meta.accent,
          clickable: false,
        }
      );
    });

    // 3. Hidden Sleeve Cards tucked physically in the lap shelf under the near table lip!
    const sLen = state.sleeveCards.length;
    state.sleeveCards.forEach((card, i) => {
      const meta = ARCHETYPE_CATALOG[card.archetype];
      const canSlip =
        state.phase === 'PLAYER_TURN' && (!state.bustSaveWindow || card.archetype === 'PARASITE');
      const spread = 0.21;
      const x = (i - (sLen - 1) / 2) * spread;

      upsertCard(
        `sleeve_${card.id}`,
        card,
        false,
        new THREE.Vector3(x, 0.562 + i * 0.003, 0.78),
        new THREE.Euler(0.2, (i - (sLen - 1) / 2) * -0.07, 0),
        new THREE.Vector3(x, 0.52, 0.94),
        'SLEEVE',
        true,
        {
          id: `sleeve_${card.id}`,
          title: `${meta.isCustom ? meta.name : `${card.rank} (Rigged)`} · [${i + 1}]`,
          subtitle: canSlip
            ? `Click to slip onto felt (consumed on use) — ${meta.isCustom ? meta.description : card.stamps.map((s) => STAMP_CATALOG[s].description).join(' ')}`
            : `Tucked in Hidden Sleeve (${sLen}/3). Slip during your turn.`,
          accent: state.bustSaveWindow && card.archetype === 'PARASITE' ? 'phosphor' : meta.accent,
          clickable: canSlip,
        },
        canSlip ? { type: 'SLIP_SLEEVE', cardId: card.id } : undefined
      );
    });

    // 4. Center-Table Hydraulic Rig Draftable Custom Cards (riding up on the 3 steel felt bays!)
    if (state.phase === 'BENCH' && state.bench) {
      const rigOriginZ = this.hydraulicRig.root.position.z;
      const trayY = this.hydraulicRig.trayGroup.position.y;

      state.bench.cardOffers.forEach((offer, i) => {
        if (offer.purchased) return;
        const preview = createCustomCard(
          offer.offerId,
          offer.archetype,
          offer.suit,
          offer.bonusStamp ? [offer.bonusStamp] : []
        );
        const meta = ARCHETYPE_CATALOG[offer.archetype];
        const bonusMeta = offer.bonusStamp ? STAMP_CATALOG[offer.bonusStamp] : null;

        const wx = -0.245 + i * 0.245;
        const wz = rigOriginZ - 0.15;

        upsertCard(
          `bench_${offer.offerId}`,
          preview,
          false,
          new THREE.Vector3(wx, 0.893, wz),
          new THREE.Euler(0.03, 0, 0),
          new THREE.Vector3(wx, Math.max(0.52, trayY + 0.038), wz),
          'BENCH',
          true,
          {
            id: offer.offerId,
            title: `${meta.name} (${meta.shortTag})${bonusMeta ? ` · ${bonusMeta.badge}` : ''} · $${offer.chipCost}`,
            subtitle: `${meta.description}${bonusMeta ? ` Pre-stamped: ${bonusMeta.name} (${bonusMeta.description}).` : ''} Click to buy into Sleeve or Shared Shoe.`,
            accent: meta.accent,
            clickable: true,
          },
          { type: 'BENCH_SELECT_CARD', offer }
        );
      });
    }

    // Remove departed cards cleanly
    for (const [key, entry] of this.cardEntries.entries()) {
      if (!activeKeys.has(key)) {
        this.cardsGroup.remove(entry.mesh);
        const mats = entry.mesh.material as THREE.MeshStandardMaterial[];
        mats[1].dispose();
        mats[2].dispose();
        this.cardEntries.delete(key);
      }
    }
  }

  private rebuildInteractables(state: RunState): void {
    const list: THREE.Object3D[] = [];

    // Debt Waiver during INTRO_WAIVER
    if (state.phase === 'INTRO_WAIVER') {
      this.interactableMeta.set(this.debtWaiver.hitProxy, {
        id: 'debt_waiver',
        hoverInfo: {
          id: 'debt_waiver',
          title: 'General Release of Liability',
          subtitle: 'Click waiver or press [Space] to sign and begin Round 1.',
          accent: 'amber',
          clickable: true,
        },
        action: { type: 'SIGN_WAIVER' },
      });
      list.push(this.debtWaiver.hitProxy);
      this.interactables = list;
      return;
    }

    // Card Shoe (Deals during BETTING, Hits during PLAYER_TURN, Advances during HAND_RESULT)
    if (state.phase === 'BETTING') {
      this.interactableMeta.set(this.shoe.hitProxy, {
        id: 'shoe_deal',
        hoverInfo: {
          id: 'shoe_deal',
          title: `Deal Hand · Wager $${state.currentWager}`,
          subtitle: 'Click the shoe or press Space to deal.',
          accent: 'amber',
          clickable: true,
        },
        action: { type: 'DEAL' },
      });
      list.push(this.shoe.hitProxy);
    } else if (state.phase === 'PLAYER_TURN' && !state.bustSaveWindow) {
      this.interactableMeta.set(this.shoe.hitProxy, {
        id: 'shoe_hit',
        hoverInfo: {
          id: 'shoe_hit',
          title: 'Hit · Draw from Shared Shoe [H]',
          subtitle: `${state.drawPile.length} cards left in the shoe.`,
          accent: 'amber',
          clickable: true,
        },
        action: { type: 'HIT' },
      });
      list.push(this.shoe.hitProxy);
    } else if (state.phase === 'HAND_RESULT') {
      const toBench = Boolean(state.lastResolution?.quotaClearedNext);
      this.interactableMeta.set(this.shoe.hitProxy, {
        id: 'shoe_next',
        hoverInfo: {
          id: 'shoe_next',
          title: toBench ? 'Pop Open Table Rig [Space]' : 'Deal Next Hand [Space]',
          subtitle: toBench
            ? 'Quota met—open the hydraulic table hatch to rig your deck and restock your sleeve.'
            : 'Clear the felt and continue this round.',
          accent: 'phosphor',
          clickable: true,
        },
        action: { type: 'NEXT_HAND' },
      });
      list.push(this.shoe.hitProxy);
    }

    // Shoe Ledger Plaque (always available during table play)
    if (state.phase !== 'TITLE' && state.phase !== 'GAME_OVER') {
      this.interactableMeta.set(this.shoe.ledgerProxy, {
        id: 'shoe_ledger',
        hoverInfo: {
          id: 'shoe_ledger',
          title: `Inspect Shared Shoe (${state.drawPile.length}/${state.masterShoe.length}) [I]`,
          subtitle: 'Check remaining ranks, custom traps, and multipliers.',
          accent: 'phosphor',
          clickable: true,
        },
        action: { type: 'INSPECT_SHOE' },
      });
      list.push(this.shoe.ledgerProxy);
    }

    // Brass Bell (Click to STAND during PLAYER_TURN)
    if (state.phase === 'PLAYER_TURN' && !state.bustSaveWindow) {
      this.interactableMeta.set(this.bell.hitProxy, {
        id: 'bell_stand',
        hoverInfo: {
          id: 'bell_stand',
          title: 'Ring Brass Bell · Stand [S]',
          subtitle: 'Lock your hand and force the Dealer to reveal.',
          accent: 'amber',
          clickable: true,
        },
        action: { type: 'STAND' },
      });
      list.push(this.bell.hitProxy);
    }

    // Brass Double-Down Coin
    const canDouble =
      state.phase === 'PLAYER_TURN' &&
      !state.bustSaveWindow &&
      state.chips >= state.currentWager &&
      state.playerHand.length === 2;
    if (canDouble) {
      this.interactableMeta.set(this.doubleCoin.hitProxy, {
        id: 'double_coin',
        hoverInfo: {
          id: 'double_coin',
          title: `Double Down · Wager $${state.currentWager * 2} [D]`,
          subtitle: 'Double your pot, draw one card, and stand.',
          accent: 'amber',
          clickable: true,
        },
        action: { type: 'DOUBLE' },
      });
      list.push(this.doubleCoin.hitProxy);
    }

    // Betting chip stacks
    if (state.phase === 'BETTING') {
      this.bettingChipsGroup.traverse((obj) => {
        if (obj.userData.isBettingChip) {
          list.push(obj);
        }
      });
    }

    // Center-Table Hydraulic Rig props during BENCH
    if (state.phase === 'BENCH' && state.bench) {
      this.interactableMeta.set(this.hydraulicRig.incineratorProxy, {
        id: 'bench_burn',
        hoverInfo: {
          id: 'bench_burn',
          title: `Card Incinerator · $${state.bench.burnCost} (${state.bench.burnsRemaining} left)`,
          subtitle: 'Permanently burn an unwanted card out of the Shared Shoe.',
          accent: 'crimson',
          clickable: state.bench.burnsRemaining > 0 && state.chips >= state.bench.burnCost,
        },
        action: { type: 'BENCH_SELECT_BURN' },
      });
      list.push(this.hydraulicRig.incineratorProxy);

      this.interactableMeta.set(this.hydraulicRig.slamButtonProxy, {
        id: 'bench_return',
        hoverInfo: {
          id: 'bench_return',
          title: `Slam Red Button · Start Round ${state.cycle + 1} [Space]`,
          subtitle:
            'Retract the hydraulic steel tray, seal the hatch, and summon the Dealer back.',
          accent: 'crimson',
          clickable: true,
        },
        action: { type: 'BENCH_NEXT_ROUND' },
      });
      list.push(this.hydraulicRig.slamButtonProxy);

      this.benchOffersGroup.traverse((obj) => {
        if (this.interactableMeta.has(obj)) list.push(obj);
      });
    }

    // All active 3D cards (for hover-to-lift and Sleeve/Rig clicks)
    for (const entry of this.cardEntries.values()) {
      list.push(entry.mesh);
    }

    this.interactables = list;
  }

  private performRaycast(): InteractableMeta | null {
    if (this.interactables.length === 0 || this.viewMode === 'TITLE') return null;
    _ndc.set(this.pointerX, this.pointerY);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    if (hits.length === 0) return null;
    return this.interactableMeta.get(hits[0].object) ?? null;
  }

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    if (e.pointerType === 'touch') {
      if (!this.touchActive) return;
      const dx = e.clientX - this.touchLastX;
      const dy = e.clientY - this.touchLastY;
      this.touchLastX = e.clientX;
      this.touchLastY = e.clientY;

      if (Math.hypot(e.clientX - this.touchStartX, e.clientY - this.touchStartY) > 10) {
        this.touchDragged = true;
      }
      this.pointerX = THREE.MathUtils.clamp(this.pointerX + (dx / rect.width) * 1.4, -1, 1);
      this.pointerY = THREE.MathUtils.clamp(this.pointerY - (dy / rect.height) * 1.4, -1, 1);
      return;
    }

    this.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    const now = performance.now();
    if (now - this.lastRaycastAt < 40) return;
    this.lastRaycastAt = now;

    const hit = this.performRaycast();
    const nextId = hit ? hit.id : null;
    this.hoveredCardKey = hit?.cardKey ?? null;

    if (nextId !== this.hoveredId) {
      this.hoveredId = nextId;
      this.renderer.domElement.style.cursor = hit?.hoverInfo.clickable ? 'pointer' : 'default';
      this.onHoverChange(hit ? hit.hoverInfo : null);
    }
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      this.touchActive = true;
      this.touchDragged = false;
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
      this.touchLastX = e.clientX;
      this.touchLastY = e.clientY;
      return;
    }

    if (e.button !== 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    const hit = this.performRaycast();
    if (hit?.action && hit.hoverInfo.clickable) {
      this.onAction(hit.action);
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const wasDragged = this.touchDragged;
    this.touchActive = false;
    this.touchDragged = false;
    this.lastTouchWasTap = !wasDragged;
    if (wasDragged) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const tapX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const tapY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _ndc.set(tapX, tapY);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    const hit = hits.length > 0 ? (this.interactableMeta.get(hits[0].object) ?? null) : null;

    if (!hit) {
      if (this.hoveredId || this.hoveredCardKey) {
        this.hoveredId = null;
        this.hoveredCardKey = null;
        this.armedSleeveCardId = null;
        this.onHoverChange(null);
      }
      return;
    }

    // Touch-safe 2-tap on consumable Hidden Sleeve cards
    if (hit.action?.type === 'SLIP_SLEEVE' && hit.hoverInfo.clickable) {
      if (this.armedSleeveCardId === hit.action.cardId) {
        this.armedSleeveCardId = null;
        this.hoveredId = null;
        this.hoveredCardKey = null;
        this.onHoverChange(null);
        this.onAction(hit.action);
      } else {
        this.armedSleeveCardId = hit.action.cardId;
        this.hoveredId = hit.id;
        this.hoveredCardKey = hit.cardKey ?? null;
        this.onHoverChange({
          ...hit.hoverInfo,
          subtitle: `${hit.hoverInfo.subtitle} Tap again to slip onto felt.`,
        });
      }
      return;
    }

    if (hit.action && hit.hoverInfo.clickable) {
      this.armedSleeveCardId = null;
      this.onAction(hit.action);
      return;
    }

    if (hit.cardKey) {
      if (this.hoveredCardKey === hit.cardKey) {
        this.hoveredId = null;
        this.hoveredCardKey = null;
        this.onHoverChange(null);
      } else {
        this.hoveredId = hit.id;
        this.hoveredCardKey = hit.cardKey;
        this.onHoverChange(hit.hoverInfo);
      }
    }
  };

  private handlePointerCancel = () => {
    this.touchActive = false;
    this.touchDragged = false;
    this.lastTouchWasTap = false;
  };

  private handleTouchEnd = (e: TouchEvent) => {
    // Prevent mobile browsers from firing a delayed synthetic mouse `click` onto a newly-opened modal
    if (this.lastTouchWasTap) {
      e.preventDefault();
      this.lastTouchWasTap = false;
    }
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.aspect = w / h;
    this.portraitFactor = THREE.MathUtils.clamp((1.15 - this.aspect) / 0.7, 0, 1);
    this.camera.aspect = this.aspect;
    this.camera.fov = 48 + this.portraitFactor * 22;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.render(this.scene, this.camera);
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerCancel);
    dom.addEventListener('touchend', this.handleTouchEnd, { passive: false });
    window.addEventListener('resize', this.handleResize);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (sync) {
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, this.isSoftwareGl ? 0.18 : 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    const mx = THREE.MathUtils.clamp(this.pointerX, -1, 1);
    const my = THREE.MathUtils.clamp(this.pointerY, -1, 1);
    const pf = this.portraitFactor;

    // -------------------------------------------------------------------------
    // BRANCH A: BUCKSHOT ROULETTE FALLING CHIPS MAIN MENU STAGE
    // -------------------------------------------------------------------------
    if (this.viewMode === 'TITLE') {
      const chips = this.titleChipsStage.chips;
      for (let i = 0; i < chips.length; i++) {
        const c = chips[i];
        c.y -= c.fallSpeed * dt;
        if (c.y < -3.0) {
          c.y = 3.2 + (i % 5) * 0.18;
        }
        const swayX = Math.sin(this.elapsed * 0.65 + c.driftPhase) * 0.09;
        c.mesh.position.set(c.x + swayX, c.y, c.z);
        c.mesh.rotation.x += c.rotSpeedX * dt;
        c.mesh.rotation.y += c.rotSpeedY * dt;
        c.mesh.rotation.z += c.rotSpeedZ * dt;
      }

      // Subtle industrial spotlight hum flicker in the dark void
      const voidFlicker =
        Math.sin(this.elapsed * 16.4) * Math.sin(this.elapsed * 6.3) > 0.92 ? 0.78 : 1.0;
      this.titleChipsStage.spotLight.intensity = 26 * voidFlicker;
      this.titleChipsStage.coneMat.uniforms.uOpacity.value = 0.062 * voidFlicker;

      _targetCamPos.set(mx * 0.14, 0.25 + my * 0.08, 2.55);
      _targetLookAt.set(mx * 0.08, my * 0.05, -1.0);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, 4, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, 4, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, 4, dt);
      _currentLookAt.x = THREE.MathUtils.damp(_currentLookAt.x, _targetLookAt.x, 4, dt);
      _currentLookAt.y = THREE.MathUtils.damp(_currentLookAt.y, _targetLookAt.y, 4, dt);
      _currentLookAt.z = THREE.MathUtils.damp(_currentLookAt.z, _targetLookAt.z, 4, dt);
      this.camera.lookAt(_currentLookAt);

      this.renderer.render(this.scene, this.camera);
      if (this.isSoftwareGl) {
        this.afterDraw(this.tick);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
      return;
    }

    // -------------------------------------------------------------------------
    // BRANCH B: BASEMENT CELLAR & BLACKJACK TABLE STAGE
    // -------------------------------------------------------------------------

    // 1. Swinging sodium lamp, volumetric Fresnel cone & 1-Vital / All-In horror flicker
    const swing = Math.sin(this.elapsed * 0.85) * 0.045;
    this.lamp.pivot.rotation.z = swing;
    this.lamp.pivot.rotation.x = Math.cos(this.elapsed * 0.62) * 0.02;

    if (this.lampBlackoutTimer > 0) {
      this.lampBlackoutTimer = Math.max(0, this.lampBlackoutTimer - dt);
    }

    const lowVital = (this.runState?.vitals ?? 3) <= 1;
    const isAllIn = Boolean(
      this.runState &&
        this.runState.currentWager > 0 &&
        this.runState.chips === 0 &&
        (this.runState.phase === 'PLAYER_TURN' || this.runState.phase === 'DEALER_TURN')
    );
    const highDread = lowVital || isAllIn;
    const flickerSeed = Math.sin(this.elapsed * 19.3) * Math.sin(this.elapsed * 7.1);
    const flickerDrop =
      this.lampBlackoutTimer > 0
        ? 0.0
        : this.glitchTimer > 0
          ? 0.45
          : highDread && flickerSeed > 0.72
            ? 0.46
            : flickerSeed > 0.94
              ? 0.78
              : 1.0;

    this.lamp.spotLight.intensity = 14.5 * flickerDrop;
    this.lamp.bulbMat.emissiveIntensity = 3.0 * flickerDrop;
    this.lamp.spotLight.color.setHex(this.glitchTimer > 0.05 ? 0xff4d4d : 0xffcb80);
    this.lamp.coneMat.uniforms.uOpacity.value = 0.088 * flickerDrop;

    // Warm CRT amber glow spill onto left felt & ashtray cigarette ember breath
    this.tableDressing.crtGlowLight.intensity =
      (this.glitchTimer > 0 ? 0.35 : 0.72) + Math.sin(this.elapsed * 22.0) * 0.03;
    const emberMat = this.tableDressing.emberMesh.material as THREE.MeshStandardMaterial;
    emberMat.emissiveIntensity = 1.6 + Math.sin(this.elapsed * 1.9) * 0.45;

    if (this.glitchTimer > 0) {
      this.glitchTimer = Math.max(0, this.glitchTimer - dt);
      if (this.runState && this.glitchTimer === 0) {
        this.crtDisplay.update(this.runState, 0);
      }
    }

    // 1b. Debt Waiver signature ink animation & Dealer drag-away
    if (this.waiverSigning) {
      this.waiverSignProgress = Math.min(1, this.waiverSignProgress + dt * 2.4);
      this.waiverPaper.render(this.waiverSignProgress, this.runState?.runSeed ?? 'D4K-92M');
      // Animate fountain pen scribbling across the signature line
      this.debtWaiver.penMesh.position.set(
        -0.1 + this.waiverSignProgress * 0.24,
        0.022 + Math.sin(this.waiverSignProgress * 44) * 0.004,
        0.145 + Math.cos(this.waiverSignProgress * 32) * 0.009
      );
      this.debtWaiver.penMesh.rotation.z = Math.PI * 0.28;
    } else if (this.waiverDragAnim > 0) {
      this.waiverDragAnim = Math.max(0, this.waiverDragAnim - dt * 3.2);
      const slide = 1 - this.waiverDragAnim;
      // Lift smoothly over the felt as the Dealer pulls it back into shadow (never clip pen/clip through felt!)
      this.debtWaiver.sheetGroup.position.z = -slide * 0.92;
      this.debtWaiver.sheetGroup.position.y = slide * 0.018;
      this.debtWaiver.sheetGroup.rotation.y = slide * 0.16;
      if (slide > 0.72 || this.waiverDragAnim === 0) {
        this.waiverDragAnim = 0;
        this.debtWaiver.root.visible = false;
      }
    } else if (this.debtWaiver.root.visible) {
      this.debtWaiver.penMesh.position.set(0.18, 0.016, 0.15);
      this.debtWaiver.penMesh.rotation.z = Math.PI / 2;
    }

    // 1c. Hydraulic Table Hatch fast mechanical snap + pit cables + spinning beacon + Red Slam Button
    const isBenchPhase = this.runState?.phase === 'BENCH';
    const rigTarget = isBenchPhase ? 1 : 0;
    const rigLambda = isBenchPhase ? 16.5 : 15.5;
    this.rigProgress = THREE.MathUtils.damp(this.rigProgress, rigTarget, rigLambda, dt);
    if (Math.abs(this.rigProgress - rigTarget) < 0.018) {
      this.rigProgress = rigTarget;
    }

    const rigActive = this.rigProgress > 0.035;
    const doorOpen = Math.min(1, this.rigProgress * 2.0);
    const shutterScale = Math.max(0.04, 1 - doorOpen * 0.96);
    this.hydraulicRig.pitMesh.visible = rigActive;
    this.hydraulicRig.pitCablesGroup.visible = rigActive;
    this.hydraulicRig.leftDoorPivot.visible = rigActive && doorOpen < 0.98;
    this.hydraulicRig.rightDoorPivot.visible = rigActive && doorOpen < 0.98;
    this.hydraulicRig.trayGroup.visible = rigActive;

    this.hydraulicRig.leftDoorPivot.rotation.z = 0;
    this.hydraulicRig.rightDoorPivot.rotation.z = 0;
    this.hydraulicRig.leftDoorPivot.scale.x = shutterScale;
    this.hydraulicRig.rightDoorPivot.scale.x = shutterScale;

    const liftEase = Math.max(0, (this.rigProgress - 0.12) / 0.88);
    const trayY = 0.44 + liftEase * 0.415;
    this.hydraulicRig.trayGroup.position.y = trayY;
    this.hydraulicRig.pitLight.intensity = rigActive ? 1.45 * this.rigProgress : 0;

    // Rotating crimson warning beacon inside the pit lip
    if (rigActive) {
      this.hydraulicRig.beaconPivot.rotation.y += dt * 5.2;
      this.hydraulicRig.beaconLight.intensity =
        (1.1 + Math.sin(this.elapsed * 9.0) * 0.35) * this.rigProgress;
    } else {
      this.hydraulicRig.beaconLight.intensity = 0;
    }

    // Stamp press ink-slam recoil
    if (this.stampSlamAnim > 0) {
      this.stampSlamAnim = Math.max(0, this.stampSlamAnim - dt * 5.5);
      const dip = Math.sin(this.stampSlamAnim * Math.PI) * 0.022;
      for (let i = 0; i < this.stampPressPivots.length; i++) {
        this.stampPressPivots[i].position.y = -dip;
      }
    }

    // Red Slam Button mechanical plunger animation & steady ominous crimson glow
    if (this.slamButtonAnim > 0) {
      this.slamButtonAnim = Math.max(0, this.slamButtonAnim - dt * 5.2);
    }
    this.hydraulicRig.slamButtonPlunger.position.y =
      0.062 - Math.sin(this.slamButtonAnim * Math.PI) * 0.026;
    this.hydraulicRig.slamButtonLight.intensity = rigActive
      ? (1.2 + Math.sin(this.elapsed * 3.8) * 0.25) * this.rigProgress
      : 0;

    // Center pot stack spring-damped chip clink bounce
    if (this.potBounceAnim > 0) {
      this.potBounceAnim = Math.max(0, this.potBounceAnim - dt * 6.5);
      const bounce = Math.sin(this.potBounceAnim * Math.PI) * 0.024;
      this.potStackGroup.position.y = bounce;
    } else {
      this.potStackGroup.position.y = 0;
    }

    // 2. Camera targets & subtle mouse-look parallax
    if (this.viewMode === 'WAIVER') {
      _targetCamPos.set(mx * 0.04, 1.5 + pf * 0.24 + my * 0.015, 1.2 + pf * 0.38);
      _targetLookAt.set(mx * 0.07, 0.9 - pf * 0.04 + my * 0.03, -0.1);
    } else if (this.viewMode === 'SLEEVE') {
      _targetCamPos.set(mx * 0.03, 0.96 + pf * 0.14 + my * 0.015, 1.18 + pf * 0.48);
      _targetLookAt.set(mx * 0.06, 0.49 - pf * 0.02 + my * 0.025, 0.77);
    } else if (this.viewMode === 'BENCH') {
      _targetCamPos.set(mx * 0.045, 1.56 + pf * 0.36 + my * 0.02, 1.24 + pf * 0.62);
      _targetLookAt.set(mx * 0.09, 0.87 - pf * 0.04 + my * 0.04, 0.03);
    } else {
      _targetCamPos.set(mx * 0.055, 1.5 + pf * 0.26 + my * 0.02, 1.24 + pf * 0.4);
      _targetLookAt.set(mx * 0.12, 0.94 - pf * 0.08 + my * 0.06, -0.26 + pf * 0.14);
    }

    // Decaying trauma*trauma camera shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0) {
      const mag = this.trauma * this.trauma * 0.06;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }

    const camLambda = this.viewMode === 'SLEEVE' ? 11.0 : 8.0;
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      _targetCamPos.x + shakeX,
      camLambda,
      dt
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      _targetCamPos.y + shakeY,
      camLambda,
      dt
    );
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      _targetCamPos.z,
      camLambda,
      dt
    );

    _currentLookAt.x = THREE.MathUtils.damp(_currentLookAt.x, _targetLookAt.x, camLambda, dt);
    _currentLookAt.y = THREE.MathUtils.damp(_currentLookAt.y, _targetLookAt.y, camLambda, dt);
    _currentLookAt.z = THREE.MathUtils.damp(_currentLookAt.z, _targetLookAt.z, camLambda, dt);
    this.camera.lookAt(_currentLookAt);

    // 3. Sculpted Dealer acting: sinking into darkness during BENCH, leaning closer at 1-Vital/All-In, drumming fingers!
    const presenceTarget = isBenchPhase ? 0 : 1;
    this.dealerPresence = THREE.MathUtils.damp(
      this.dealerPresence,
      presenceTarget,
      isBenchPhase ? 4.4 : 5.8,
      dt
    );
    if (Math.abs(this.dealerPresence - presenceTarget) < 0.01) {
      this.dealerPresence = presenceTarget;
    }
    const retreat = 1 - this.dealerPresence;
    this.dealer.root.visible = this.dealerPresence > 0.06;

    const mood = this.runState?.dealerMood ?? 'IDLE';
    const predatoryLean = highDread || mood === 'LETHAL' ? 0.1 : mood === 'INTRIGUED' ? 0.05 : 0;
    this.dealer.root.position.z = -0.96 + predatoryLean * this.dealerPresence - retreat * 2.25;
    this.dealer.root.position.y = -retreat * 0.52;

    const leanZ = highDread || mood === 'INTRIGUED' || mood === 'LETHAL' ? 0.15 : 0;
    const breathY = Math.sin(this.elapsed * (highDread ? 2.1 : 1.4)) * 0.012;
    this.dealer.headPivot.position.y = THREE.MathUtils.damp(
      this.dealer.headPivot.position.y,
      1.24 + breathY - (leanZ > 0 ? 0.03 : 0),
      4,
      dt
    );
    this.dealer.headPivot.position.z = THREE.MathUtils.damp(
      this.dealer.headPivot.position.z,
      0.1 + leanZ,
      3.5,
      dt
    );

    if (this.dealerTwitchAnim > 0) {
      this.dealerTwitchAnim = Math.max(0, this.dealerTwitchAnim - dt * 3.2);
      this.dealer.headPivot.rotation.z =
        Math.sin(this.dealerTwitchAnim * 28) * 0.16 * this.dealerTwitchAnim;
      this.dealer.headPivot.rotation.y =
        Math.cos(this.dealerTwitchAnim * 20) * 0.14 * this.dealerTwitchAnim;
      this.dealer.headPivot.rotation.x = 0.06;
    } else {
      const lookYaw = mx * 0.16;
      const headPitch = highDread ? 0.12 : this.viewMode === 'WAIVER' ? 0.16 : 0.02;
      this.dealer.headPivot.rotation.y = THREE.MathUtils.damp(
        this.dealer.headPivot.rotation.y,
        lookYaw,
        3,
        dt
      );
      this.dealer.headPivot.rotation.x = THREE.MathUtils.damp(
        this.dealer.headPivot.rotation.x,
        headPitch,
        3,
        dt
      );
      this.dealer.headPivot.rotation.z = THREE.MathUtils.damp(
        this.dealer.headPivot.rotation.z,
        Math.sin(this.elapsed * 0.7) * 0.035,
        3,
        dt
      );
    }

    // Dealer dealing arm sweep + articulated bony finger drumming on the dark wood rail
    if (this.dealerReachAnim > 0) {
      this.dealerReachAnim = Math.max(0, this.dealerReachAnim - dt * 3.2);
    }
    const reachArc = Math.sin(this.dealerReachAnim * Math.PI);
    const handPullback = retreat * 0.28;
    this.dealer.rightHand.position.z = 0.31 + reachArc * 0.16 - handPullback;
    this.dealer.rightHand.position.y = 0.835 + reachArc * 0.032;
    this.dealer.rightHand.rotation.y = -reachArc * 0.24;
    this.dealer.leftHand.position.z = 0.31 - handPullback;
    this.dealer.leftHand.position.y = 0.835 + Math.max(0, Math.sin(this.elapsed * 2.4)) * 0.004;

    const drumFreq = highDread || mood === 'RATTLED' ? 6.2 : 3.6;
    const drumAmp = highDread ? 0.26 : 0.16;
    for (let f = 0; f < this.dealer.leftFingers.length; f++) {
      const waveL = Math.max(0, Math.sin(this.elapsed * drumFreq - f * 0.78));
      this.dealer.leftFingers[f].rotation.x = -waveL * drumAmp;
    }
    for (let f = 0; f < this.dealer.rightFingers.length; f++) {
      const waveR =
        this.dealerReachAnim > 0.05
          ? 0.25 * reachArc
          : Math.max(0, Math.sin(this.elapsed * (drumFreq * 0.72) + 1.4 - f * 0.85)) *
            (drumAmp * 0.65);
      this.dealer.rightFingers[f].rotation.x = -waveR;
    }

    // 4. Brass Bell plunger spring
    if (this.bellPressAnim > 0) {
      this.bellPressAnim = Math.max(0, this.bellPressAnim - dt * 5.0);
    }
    this.bell.plunger.position.y = 0.095 - Math.sin(this.bellPressAnim * Math.PI) * 0.014;

    // 5. Remodeled 3D cards: parabolic deal arcs, crisp 3D hole-card flips, Balatro combo hops & hover lift
    for (const entry of this.cardEntries.values()) {
      const isHovered = this.hoveredCardKey === entry.key && entry.canHoverLift;
      const liftY = isHovered ? (entry.zone === 'SLEEVE' ? 0.055 : 0.092) : 0;
      const liftTilt = isHovered ? (entry.zone === 'SLEEVE' ? 0.25 : 0.44) : 0;
      const targetZRot = entry.faceDown ? Math.PI : 0;

      const restingY = entry.zone === 'BENCH' ? trayY + 0.038 : entry.baseY;

      // Balatro combo trigger hop & brief gold/crimson emissive pulse
      let hopY = 0;
      let hopTilt = 0;
      if (entry.hopAnim > 0) {
        entry.hopAnim = Math.max(0, entry.hopAnim - dt * 3.8);
        const hopSin = Math.sin(entry.hopAnim * Math.PI);
        hopY = hopSin * 0.072;
        hopTilt = hopSin * 0.22;
        const mats = entry.mesh.material as THREE.MeshStandardMaterial[];
        mats[1].emissive.setHex(entry.hopColor);
        mats[1].emissiveIntensity = hopSin * 0.52;
      } else {
        const mats = entry.mesh.material as THREE.MeshStandardMaterial[];
        if (mats[1].emissiveIntensity > 0) {
          mats[1].emissiveIntensity = 0;
        }
      }

      // 3D hole-card flip mid-air lift
      let flipY = 0;
      if (entry.flipProgress < 1) {
        entry.flipProgress = Math.min(1, entry.flipProgress + dt * 3.8);
        flipY = Math.sin(entry.flipProgress * Math.PI) * 0.088;
      }

      // Parabolic flight arc on initial deal / sleeve slip
      if (entry.flightProgress < 1) {
        entry.flightProgress = Math.min(1, entry.flightProgress + dt * 3.8);
        const t = entry.flightProgress;
        const ease = t * t * (3 - 2 * t);
        const arc = 4 * ease * (1 - ease) * entry.arcHeight;
        entry.mesh.position.set(
          THREE.MathUtils.lerp(entry.flightStart.x, entry.targetPos.x, ease),
          THREE.MathUtils.lerp(entry.flightStart.y, restingY, ease) + arc + hopY + flipY,
          THREE.MathUtils.lerp(entry.flightStart.z, entry.targetPos.z, ease)
        );
      } else {
        const posLambda = entry.zone === 'BENCH' ? 18 : 11;
        entry.mesh.position.x = THREE.MathUtils.damp(
          entry.mesh.position.x,
          entry.targetPos.x,
          11,
          dt
        );
        entry.mesh.position.y = THREE.MathUtils.damp(
          entry.mesh.position.y,
          restingY + liftY + hopY + flipY,
          posLambda,
          dt
        );
        entry.mesh.position.z = THREE.MathUtils.damp(
          entry.mesh.position.z,
          entry.targetPos.z,
          11,
          dt
        );
      }

      entry.mesh.rotation.x = THREE.MathUtils.damp(
        entry.mesh.rotation.x,
        entry.baseRotX + liftTilt + hopTilt,
        12,
        dt
      );
      entry.mesh.rotation.y = THREE.MathUtils.damp(
        entry.mesh.rotation.y,
        entry.targetRot.y,
        11,
        dt
      );
      entry.mesh.rotation.z = THREE.MathUtils.damp(entry.mesh.rotation.z, targetZRot, 11, dt);
    }

    // 6. Continuous lazy cigarette smoke wisps rising from tabletop ceramic ashtray
    this.nextSmokeTimer -= dt;
    if (this.nextSmokeTimer <= 0) {
      this.nextSmokeTimer = 0.28 + Math.random() * 0.16;
      const e = this.tableDressing.emberPos;
      this.spawnPuff(
        e.x + (Math.random() - 0.5) * 0.008,
        e.y + 0.008,
        e.z + (Math.random() - 0.5) * 0.008,
        (Math.random() - 0.5) * 0.03,
        0.13 + Math.random() * 0.05,
        (Math.random() - 0.5) * 0.025,
        2.1 + Math.random() * 0.8,
        0.022,
        0.145,
        0xbcbab0,
        0.2
      );
    }

    // Update pooled smoke / steam / ash ember puffs
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
      } else {
        const progress = 1 - p.life / p.maxLife;
        p.sprite.position.addScaledVector(p.vel, dt);
        p.sprite.position.x += Math.sin(this.elapsed * 2.1 + i) * 0.014 * dt;
        const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, progress);
        p.sprite.scale.setScalar(scale);
        const fade = progress < 0.2 ? progress / 0.2 : (1 - progress) / 0.8;
        (p.sprite.material as THREE.SpriteMaterial).opacity = p.baseOpacity * fade;
      }
    }

    // 7. Drifting illuminated dust motes inside the sodium lamp cone
    for (let i = 0; i < this.dustMotes.length; i++) {
      const m = this.dustMotes[i];
      const t = this.elapsed * m.speed + m.phase;
      _dummy.position.set(
        m.baseX + Math.sin(t) * 0.08,
        m.baseY + Math.cos(t * 0.72) * 0.06,
        m.baseZ + Math.sin(t * 0.55) * 0.07
      );
      _dummy.quaternion.copy(this.camera.quaternion);
      _dummy.scale.setScalar(m.scale);
      _dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;

    // 8. Update pooled vital bulb spark particles
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
      } else {
        p.vel.y -= 4.2 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const s = p.life / p.maxLife;
        p.mesh.scale.setScalar(s);
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointercancel', this.handlePointerCancel);
    dom.removeEventListener('touchend', this.handleTouchEnd);
    window.removeEventListener('resize', this.handleResize);

    this.crtDisplay.dispose();
    this.shoeCounter.dispose();
    this.waiverPaper.dispose();
    this.smokePuffTex.dispose();
    this.cardBackDefaultTex.dispose();
    this.cardBackSleeveTex.dispose();
    for (const pair of this.faceTextureCache.values()) {
      pair.map.dispose();
      pair.roughnessMap.dispose();
    }
    this.faceTextureCache.clear();
    for (const tex of this.backTextureCache.values()) tex.dispose();
    this.backTextureCache.clear();
    for (const geo of this.cardGeos) geo.dispose();
    this.cardEdgeMat.dispose();

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
