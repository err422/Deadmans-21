import * as THREE from 'three';
import { createChipTexture, createPlaqueTexture } from './textures';

/**
 * Injects subtle PS1-era screen-space vertex snapping into structural PBR materials
 * via onBeforeCompile (zero post-processing framebuffer overhead; intentionally skipped
 * on text plaques, CRT glass, waiver paper, and card faces so legibility stays crisp).
 */
export function applyPs1Jitter(
  mat: THREE.MeshStandardMaterial,
  snapRes = 320
): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPs1Snap = { value: snapRes };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uPs1Snap;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        if (uPs1Snap > 10.0) {
          vec4 snapped = gl_Position;
          snapped.xyz = gl_Position.xyz / gl_Position.w;
          vec2 grid = vec2(uPs1Snap, uPs1Snap * 0.75);
          snapped.xy = floor(grid * snapped.xy + 0.5) / grid;
          snapped.xyz *= gl_Position.w;
          gl_Position = snapped;
        }`
      );
  };
  mat.customProgramCacheKey = () => `ps1_snap_${snapRes}`;
  return mat;
}

export interface DealerRigHandles {
  root: THREE.Group;
  headPivot: THREE.Group;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  leftFingers: THREE.Group[];
  rightFingers: THREE.Group[];
  leftEyeGlow: THREE.Mesh;
  rightEyeGlow: THREE.Mesh;
}

export interface VitalRackHandles {
  root: THREE.Group;
  filaments: THREE.Mesh[];
  glassTubes: THREE.Mesh[];
  glowLight: THREE.PointLight;
  setVitals: (count: number) => void;
}

export interface BellHandles {
  root: THREE.Group;
  plunger: THREE.Mesh;
  hitProxy: THREE.Mesh;
}

export interface ShoeHandles {
  root: THREE.Group;
  hitProxy: THREE.Mesh;
  ledgerProxy: THREE.Mesh;
  stackMesh: THREE.Mesh;
}

export interface LampHandles {
  pivot: THREE.Group;
  bulbMat: THREE.MeshStandardMaterial;
  spotLight: THREE.SpotLight;
  coneMat: THREE.ShaderMaterial;
}

export interface HydraulicRigHandles {
  root: THREE.Group;
  trayGroup: THREE.Group;
  leftDoorPivot: THREE.Group;
  rightDoorPivot: THREE.Group;
  pitMesh: THREE.Mesh;
  pitCablesGroup: THREE.Group;
  beaconPivot: THREE.Group;
  beaconLight: THREE.PointLight;
  pitLight: THREE.PointLight;
  incineratorProxy: THREE.Mesh;
  slamButtonProxy: THREE.Mesh;
  slamButtonPlunger: THREE.Mesh;
  slamButtonLight: THREE.PointLight;
}

export interface TableDressingHandles {
  root: THREE.Group;
  emberPos: THREE.Vector3;
  emberMesh: THREE.Mesh;
  crtGlowLight: THREE.PointLight;
}

export interface WaiverHandles {
  root: THREE.Group;
  sheetGroup: THREE.Group;
  penMesh: THREE.Mesh;
  hitProxy: THREE.Mesh;
}

export interface FallingChipItem {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  driftPhase: number;
}

export interface TitleChipsStageHandles {
  root: THREE.Group;
  chips: FallingChipItem[];
  spotLight: THREE.SpotLight;
  coneMat: THREE.ShaderMaterial;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
function getSoftShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(2, 3, 2, 0.92)');
  grad.addColorStop(0.55, 'rgba(2, 3, 2, 0.45)');
  grad.addColorStop(1, 'rgba(2, 3, 2, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

export function createContactShadow(width: number, depth: number, opacity = 0.62): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width * 1.25, depth * 1.25);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getSoftShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0025;
  return mesh;
}

/**
 * Custom Fresnel volumetric light cone shader for the overhead sodium lamp and Buckshot title shaft.
 */
function createVolumetricConeMaterial(colorHex: number, baseOpacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // Soft vertical fade near top bulb & wide bottom floor
        float verticalFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        // Smooth grazing Fresnel falloff so cylinder silhouette edges dissolve into fog
        float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.65);
        float alpha = verticalFade * edge * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Enclosed damp concrete basement room (grounded at y = 0) with conduit pipes,
 * electrical junction boxes, and rusty hanging cellar chains.
 */
export function buildBasementRoom(
  concreteMap: THREE.CanvasTexture,
  concreteBump: THREE.CanvasTexture,
  ps1Snap = 340
): THREE.Group {
  const group = new THREE.Group();

  const wallMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteMap,
      bumpMap: concreteBump,
      bumpScale: 0.032,
      roughness: 0.94,
      metalness: 0.04,
    }),
    ps1Snap
  );

  const floorMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x999d96,
      map: concreteMap,
      bumpMap: concreteBump,
      bumpScale: 0.025,
      roughness: 0.92,
      metalness: 0.06,
    }),
    ps1Snap
  );

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), wallMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.2;
  group.add(ceiling);

  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.4), wallMat);
  backWall.position.set(0, 1.6, -2.9);
  backWall.receiveShadow = true;
  group.add(backWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.4), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(3.55, 1.6, 0);
  rightWall.receiveShadow = true;
  group.add(rightWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.4), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-3.4, 1.6, 0);
  group.add(leftWall);

  const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.4), wallMat);
  frontWall.rotation.y = Math.PI;
  frontWall.position.set(0, 1.6, 3.3);
  group.add(frontWall);

  // Rusty overhead pipes, vertical conduit risers & steel junction boxes
  const pipeMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x2c2925,
      roughness: 0.68,
      metalness: 0.62,
    }),
    ps1Snap
  );
  const rustChainMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x3b2c22,
      roughness: 0.72,
      metalness: 0.68,
    }),
    ps1Snap
  );

  const hPipeGeo = new THREE.CylinderGeometry(0.044, 0.044, 8, 8);
  hPipeGeo.rotateZ(Math.PI / 2);
  for (const [py, pz] of [
    [2.95, -2.55],
    [2.78, -2.68],
    [2.42, -2.78],
  ]) {
    const pipe = new THREE.Mesh(hPipeGeo, pipeMat);
    pipe.position.set(0, py, pz);
    group.add(pipe);
  }

  // Vertical wall conduit & rusted fuse box behind left/right background
  const vPipeGeo = new THREE.CylinderGeometry(0.028, 0.028, 3.1, 8);
  for (const vx of [-1.75, 1.85]) {
    const vp = new THREE.Mesh(vPipeGeo, pipeMat);
    vp.position.set(vx, 1.55, -2.76);
    group.add(vp);
  }
  const fuseBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.14), pipeMat);
  fuseBox.position.set(-1.75, 1.72, -2.76);
  group.add(fuseBox);

  // Rusty hanging cellar chains dangling in background gloom behind & flanking the Dealer
  const linkGeo = new THREE.TorusGeometry(0.022, 0.006, 5, 10);
  const chainColumns: [number, number, number][] = [
    [-1.25, -1.78, 16],
    [1.34, -1.72, 18],
    [-0.92, -2.35, 14],
    [0.98, -2.38, 15],
  ];
  for (const [cx, cz, links] of chainColumns) {
    const chainGroup = new THREE.Group();
    chainGroup.position.set(cx, 3.12, cz);
    for (let k = 0; k < links; k++) {
      const link = new THREE.Mesh(linkGeo, rustChainMat);
      link.position.y = -k * 0.036;
      link.rotation.y = (k % 2) * (Math.PI * 0.5);
      chainGroup.add(link);
    }
    group.add(chainGroup);
  }

  // Concrete corner columns
  const colGeo = new THREE.BoxGeometry(0.32, 3.2, 0.32);
  const colPos: [number, number][] = [
    [-3.25, -2.75],
    [3.38, -2.75],
    [3.38, 2.2],
  ];
  for (const [cx, cz] of colPos) {
    const col = new THREE.Mesh(colGeo, wallMat);
    col.position.set(cx, 1.6, cz);
    group.add(col);
  }

  return group;
}

/**
 * Swinging overhead sodium-tungsten basement lamp with custom Fresnel volumetric light cone.
 */
export function buildHangingLamp(castShadow: boolean): LampHandles {
  const pivot = new THREE.Group();
  pivot.position.set(0, 3.18, -0.06);

  const cordMat = new THREE.MeshStandardMaterial({ color: 0x161614, roughness: 0.9 });
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.96, 8), cordMat);
  cord.position.y = -0.48;
  pivot.add(cord);

  const shadeProfile = [
    new THREE.Vector2(0.04, 0.14),
    new THREE.Vector2(0.09, 0.11),
    new THREE.Vector2(0.24, 0.01),
    new THREE.Vector2(0.25, 0.0),
    new THREE.Vector2(0.23, 0.0),
    new THREE.Vector2(0.07, 0.1),
  ];
  const shadeGeo = new THREE.LatheGeometry(shadeProfile, 18);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0x222621,
    roughness: 0.62,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  shade.position.y = -1.08;
  pivot.add(shade);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4aa,
    emissive: 0xffb85c,
    emissiveIntensity: 3.0,
    roughness: 0.2,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), bulbMat);
  bulb.position.y = -1.06;
  pivot.add(bulb);

  // Custom Fresnel volumetric sodium dust cone
  const coneGeo = new THREE.CylinderGeometry(0.18, 1.48, 2.25, 24, 1, true);
  const coneMat = createVolumetricConeMaterial(0xffc978, 0.085);
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.y = -2.18;
  pivot.add(cone);

  const spotLight = new THREE.SpotLight(0xffcb80, 15.0, 8.8, Math.PI * 0.37, 0.68, 1.5);
  spotLight.position.set(0, -1.08, 0);
  spotLight.target.position.set(0, -2.5, -0.05);
  if (castShadow) {
    spotLight.castShadow = true;
    spotLight.shadow.mapSize.set(1024, 1024);
    spotLight.shadow.bias = -0.0005;
    spotLight.shadow.normalBias = 0.02;
    spotLight.shadow.camera.near = 0.6;
    spotLight.shadow.camera.far = 5.5;
  }
  pivot.add(spotLight);
  pivot.add(spotLight.target);

  return { pivot, bulbMat, spotLight, coneMat };
}

/**
 * Heavy physical blackjack table grounded at y = 0, felt surface strictly at y = 0.78m,
 * with debt tally scratches etched along the dark mahogany perimeter rails.
 */
export function buildTableGroup(
  feltMap: THREE.CanvasTexture,
  feltBump: THREE.CanvasTexture,
  woodMap: THREE.CanvasTexture,
  woodBump: THREE.CanvasTexture,
  tallyWoodMap: THREE.CanvasTexture,
  tallyWoodBump: THREE.CanvasTexture,
  ps1Snap = 340
): THREE.Group {
  const group = new THREE.Group();

  const feltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: feltMap,
    bumpMap: feltBump,
    bumpScale: 0.014,
    roughness: 0.94,
    metalness: 0.02,
  });

  const woodMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: woodMap,
      bumpMap: woodBump,
      bumpScale: 0.018,
      roughness: 0.56,
      metalness: 0.08,
    }),
    ps1Snap
  );

  const tallyRailMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tallyWoodMap,
      bumpMap: tallyWoodBump,
      bumpScale: 0.026,
      roughness: 0.52,
      metalness: 0.08,
    }),
    ps1Snap
  );

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xa98541,
    roughness: 0.34,
    metalness: 0.85,
  });

  const feltSlab = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.06, 1.24), feltMat);
  feltSlab.position.set(0, 0.75, 0);
  feltSlab.receiveShadow = true;
  group.add(feltSlab);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 1.1), woodMat);
  apron.position.set(0, 0.65, 0);
  group.add(apron);

  const railHeight = 0.075;
  const railY = 0.778;
  const frontRail = new THREE.Mesh(new THREE.BoxGeometry(2.3, railHeight, 0.11), tallyRailMat);
  frontRail.position.set(0, railY, 0.655);
  frontRail.castShadow = true;
  frontRail.receiveShadow = true;
  group.add(frontRail);

  const backRail = new THREE.Mesh(new THREE.BoxGeometry(2.3, railHeight, 0.11), tallyRailMat);
  backRail.position.set(0, railY, -0.655);
  backRail.castShadow = true;
  backRail.receiveShadow = true;
  group.add(backRail);

  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, railHeight, 1.2), woodMat);
  leftRail.position.set(-1.095, railY, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  group.add(leftRail);

  const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, railHeight, 1.2), woodMat);
  rightRail.position.set(1.095, railY, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  group.add(rightRail);

  const bracketGeo = new THREE.BoxGeometry(0.13, 0.08, 0.13);
  const corners: [number, number][] = [
    [-1.095, -0.655],
    [1.095, -0.655],
    [-1.095, 0.655],
    [1.095, 0.655],
  ];
  for (const [cx, cz] of corners) {
    const b = new THREE.Mesh(bracketGeo, brassMat);
    b.position.set(cx, railY, cz);
    group.add(b);
  }

  const legGeo = new THREE.BoxGeometry(0.11, 0.72, 0.11);
  const legCoords: [number, number][] = [
    [-0.94, -0.49],
    [0.94, -0.49],
    [-0.94, 0.49],
    [0.94, 0.49],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, 0.36, lz);
    group.add(leg);
  }

  // Player's under-table dark wool coat sleeve & hidden lap tray
  const sleeveGroup = new THREE.Group();
  sleeveGroup.position.set(0, 0.52, 0.78);
  const clothMat = new THREE.MeshStandardMaterial({
    color: 0x131513,
    roughness: 0.97,
    metalness: 0.01,
  });
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 0.42, 12), clothMat);
  cuff.rotation.x = Math.PI * 0.44;
  cuff.rotation.z = -0.35;
  cuff.position.set(-0.42, -0.02, 0.14);
  sleeveGroup.add(cuff);

  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.024, 0.34), woodMat);
  shelf.position.set(0, -0.025, 0);
  sleeveGroup.add(shelf);

  const liner = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.008, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x111713, roughness: 0.96 })
  );
  liner.position.set(0, -0.01, 0);
  sleeveGroup.add(liner);

  group.add(sleeveGroup);
  return group;
}

/**
 * Grimy lived-in tabletop dressing:
 * - Heavy ceramic & brass ashtray with smoldering cigarette & glowing orange ember
 * - Spilled tarnished coins near the CRT
 * - Thick braided insulated power cables snaking off the back of CRT & Vital Rack
 * - Warm CRT amber phosphor glow light spilling onto the left felt
 */
export function buildTableDressing(): TableDressingHandles {
  const root = new THREE.Group();

  // 1. Grimy brass/ceramic ashtray + smoldering cigarette (right-front table corner, clear of cards & shoe)
  const ashGroup = new THREE.Group();
  ashGroup.position.set(0.88, 0.78, 0.43);
  ashGroup.add(createContactShadow(0.16, 0.16, 0.5));

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0x2f2d28,
    roughness: 0.44,
    metalness: 0.22,
  });
  const ashBase = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.026, 8), ceramicMat);
  ashBase.position.y = 0.013;
  ashBase.castShadow = true;
  ashGroup.add(ashBase);

  // Recessed dark ash bed
  const ashBed = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 0.006, 10),
    new THREE.MeshStandardMaterial({ color: 0x191a18, roughness: 0.98 })
  );
  ashBed.position.y = 0.024;
  ashGroup.add(ashBed);

  // Resting smoldering cigarette
  const cigGroup = new THREE.Group();
  cigGroup.position.set(0.018, 0.031, -0.01);
  cigGroup.rotation.y = -0.75;
  cigGroup.rotation.z = -0.08;

  const filter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 8),
    new THREE.MeshStandardMaterial({ color: 0xb67a3e, roughness: 0.82 })
  );
  filter.rotation.z = Math.PI / 2;
  filter.position.x = 0.028;
  cigGroup.add(filter);

  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.0044, 0.044, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.88 })
  );
  paper.rotation.z = Math.PI / 2;
  paper.position.x = -0.004;
  cigGroup.add(paper);

  const emberMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.0048, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0x54180a,
      emissive: 0xff4e1c,
      emissiveIntensity: 2.2,
      roughness: 0.6,
    })
  );
  emberMesh.position.x = -0.028;
  cigGroup.add(emberMesh);
  ashGroup.add(cigGroup);
  root.add(ashGroup);

  // World position of the smoldering tip for rising smoke wisps
  const emberPos = new THREE.Vector3(0.875, 0.822, 0.405);

  // 2. Spilled tarnished basement coins near left-front edge
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xa68544,
    roughness: 0.34,
    metalness: 0.86,
  });
  const coinGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.004, 12);
  const coinCoords: [number, number, number][] = [
    [-0.86, 0.34, 0],
    [-0.82, 0.39, 0],
    [-0.91, 0.41, 0],
    [-0.84, 0.35, 0.0045],
    [-0.76, 0.45, 0],
  ];
  for (const [cx, cz, dy] of coinCoords) {
    const coin = new THREE.Mesh(coinGeo, coinMat);
    coin.position.set(cx, 0.783 + dy, cz);
    root.add(coin);
  }

  // 3. Thick braided dark power cables snaking from CRT & Vital Rack off the back edge into shadow
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0x121412,
    roughness: 0.76,
    metalness: 0.18,
  });
  const crtCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.88, 0.86, -0.48),
    new THREE.Vector3(-0.96, 0.79, -0.58),
    new THREE.Vector3(-0.92, 0.81, -0.68),
    new THREE.Vector3(-0.95, 0.46, -0.78),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(crtCableCurve, 14, 0.011, 7, false), cableMat));

  const vitalCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.84, 0.82, -0.42),
    new THREE.Vector3(0.94, 0.79, -0.56),
    new THREE.Vector3(0.92, 0.81, -0.68),
    new THREE.Vector3(0.96, 0.44, -0.78),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(vitalCableCurve, 14, 0.01, 7, false), cableMat));

  // 4. Subtle warm CRT phosphor amber glow spill washing across the left felt
  const crtGlowLight = new THREE.PointLight(0xe5a23c, 0.95, 1.25, 2);
  crtGlowLight.position.set(-0.56, 0.96, -0.14);
  root.add(crtGlowLight);

  return { root, emberPos, emberMesh, crtGlowLight };
}

/**
 * Buckshot Roulette-style Hydraulic Rusted Steel Hatch & Pop-Up Rigging Tray
 * upgraded with recessed glowing red braided pit cables and a rotating hazard warning beacon!
 */
export function buildHydraulicTableRig(
  steelMap: THREE.CanvasTexture,
  steelBump: THREE.CanvasTexture,
  hazardTex: THREE.CanvasTexture,
  anisotropy: number,
  ps1Snap = 340
): HydraulicRigHandles {
  const root = new THREE.Group();
  root.position.set(0, 0, 0.04);

  const rustedSteelMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: steelMap,
      bumpMap: steelBump,
      bumpScale: 0.022,
      roughness: 0.56,
      metalness: 0.72,
    }),
    ps1Snap
  );

  const darkIronMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x161917,
      roughness: 0.62,
      metalness: 0.78,
    }),
    ps1Snap
  );

  const chromeRamMat = new THREE.MeshStandardMaterial({
    color: 0x7b827d,
    roughness: 0.28,
    metalness: 0.92,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xa27e3b,
    roughness: 0.34,
    metalness: 0.86,
  });

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hazardTex,
    roughness: 0.62,
    metalness: 0.3,
  });

  const seamW = 0.96;
  const seamD = 0.66;
  const trimThickness = 0.024;
  const trimY = 0.7815;

  const frontTrim = new THREE.Mesh(
    new THREE.BoxGeometry(seamW + 0.02, 0.006, trimThickness),
    darkIronMat
  );
  frontTrim.position.set(0, trimY, seamD / 2);
  root.add(frontTrim);

  const backTrim = new THREE.Mesh(
    new THREE.BoxGeometry(seamW + 0.02, 0.006, trimThickness),
    darkIronMat
  );
  backTrim.position.set(0, trimY, -seamD / 2);
  root.add(backTrim);

  // Heavy bolted iron side pocket rails flanking the pit so retracting shutters vanish cleanly inside
  const leftTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.014, seamD + 0.024),
    darkIronMat
  );
  leftTrim.position.set(-seamW / 2 - 0.004, trimY + 0.004, 0);
  root.add(leftTrim);

  const rightTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.014, seamD + 0.024),
    darkIronMat
  );
  rightTrim.position.set(seamW / 2 + 0.004, trimY + 0.004, 0);
  root.add(rightTrim);

  // Recessed black pit cavity
  const pitMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(seamW - 0.03, seamD - 0.03),
    new THREE.MeshBasicMaterial({ color: 0x030303 })
  );
  pitMesh.rotation.x = -Math.PI / 2;
  pitMesh.position.set(0, 0.783, 0);
  pitMesh.visible = false;
  root.add(pitMesh);

  // Recessed glowing red braided cables & spinning hazard warning beacon inside the open pit!
  const pitCablesGroup = new THREE.Group();
  const redCableMat = new THREE.MeshStandardMaterial({
    color: 0x5c1115,
    emissive: 0xd82028,
    emissiveIntensity: 0.9,
    roughness: 0.42,
  });
  for (const zOff of [-0.26, 0.26]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.43, 0.787, zOff),
      new THREE.Vector3(-0.16, 0.793, zOff * 0.94),
      new THREE.Vector3(0.16, 0.787, zOff * 1.02),
      new THREE.Vector3(0.43, 0.792, zOff),
    ]);
    pitCablesGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0085, 6, false), redCableMat));
  }
  pitCablesGroup.visible = false;
  root.add(pitCablesGroup);

  // Rotating compact warning beacon mounted on the rear-left pit lip
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.02, 12), darkIronMat);
  beaconBase.position.set(-0.42, 0.794, -0.27);
  pitCablesGroup.add(beaconBase);

  const beaconPivot = new THREE.Group();
  beaconPivot.position.set(-0.42, 0.818, -0.27);
  const beaconCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.026, 0.012),
    new THREE.MeshStandardMaterial({
      color: 0xffaa44,
      emissive: 0xff3b22,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    })
  );
  beaconPivot.add(beaconCore);
  const beaconDome = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.022, 0.034, 12),
    new THREE.MeshStandardMaterial({
      color: 0xff3a28,
      transparent: true,
      opacity: 0.42,
      roughness: 0.15,
      depthWrite: false,
    })
  );
  beaconPivot.add(beaconDome);
  pitCablesGroup.add(beaconPivot);

  const beaconLight = new THREE.PointLight(0xff4226, 0, 1.05, 2);
  beaconLight.position.set(0.08, 0.04, 0.06);
  beaconPivot.add(beaconLight);

  const pitLight = new THREE.PointLight(0xd9382a, 0, 1.4, 2);
  pitLight.position.set(0, 0.74, 0);
  root.add(pitLight);

  // Twin Split Rusted Iron Pocket Shutters (retract horizontally into side iron tracks — zero tabletop clipping!)
  const doorWidth = (seamW - 0.03) / 2;
  const doorDepth = seamD - 0.03;
  const doorGeo = new THREE.BoxGeometry(doorWidth, 0.014, doorDepth);

  const leftDoorPivot = new THREE.Group();
  leftDoorPivot.position.set(-(seamW / 2 - 0.015), 0.784, 0);
  const leftDoor = new THREE.Mesh(doorGeo, rustedSteelMat);
  leftDoor.position.set(doorWidth / 2, 0, 0);
  leftDoor.castShadow = true;
  leftDoorPivot.add(leftDoor);
  leftDoorPivot.visible = false;
  root.add(leftDoorPivot);

  const rightDoorPivot = new THREE.Group();
  rightDoorPivot.position.set(seamW / 2 - 0.015, 0.784, 0);
  const rightDoor = new THREE.Mesh(doorGeo, rustedSteelMat);
  rightDoor.position.set(-doorWidth / 2, 0, 0);
  rightDoor.castShadow = true;
  rightDoorPivot.add(rightDoor);
  rightDoorPivot.visible = false;
  root.add(rightDoorPivot);

  // Hydraulic Rising Rusted Steel Rigging Tray
  const trayGroup = new THREE.Group();
  trayGroup.position.set(0, 0.44, 0);
  trayGroup.visible = false;

  const trayW = 0.9;
  const trayD = 0.62;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(trayW, 0.036, trayD), rustedSteelMat);
  deck.position.y = 0;
  deck.castShadow = true;
  deck.receiveShadow = true;
  trayGroup.add(deck);

  const lipH = 0.044;
  const lipT = 0.022;
  const lipFront = new THREE.Mesh(new THREE.BoxGeometry(trayW + 0.02, lipH, lipT), darkIronMat);
  lipFront.position.set(0, 0.006, trayD / 2);
  trayGroup.add(lipFront);

  const lipBack = new THREE.Mesh(new THREE.BoxGeometry(trayW + 0.02, lipH, lipT), darkIronMat);
  lipBack.position.set(0, 0.006, -trayD / 2);
  trayGroup.add(lipBack);

  const lipLeft = new THREE.Mesh(new THREE.BoxGeometry(lipT, lipH, trayD), darkIronMat);
  lipLeft.position.set(-trayW / 2, 0.006, 0);
  trayGroup.add(lipLeft);

  const lipRight = new THREE.Mesh(new THREE.BoxGeometry(lipT, lipH, trayD), darkIronMat);
  lipRight.position.set(trayW / 2, 0.006, 0);
  trayGroup.add(lipRight);

  const ramGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.34, 12);
  const sleeveGeo = new THREE.CylinderGeometry(0.042, 0.046, 0.16, 12);
  for (const rx of [-0.32, 0.32]) {
    const ram = new THREE.Mesh(ramGeo, chromeRamMat);
    ram.position.set(rx, -0.18, 0);
    trayGroup.add(ram);

    const sleeve = new THREE.Mesh(sleeveGeo, darkIronMat);
    sleeve.position.set(rx, -0.24, 0);
    trayGroup.add(sleeve);
  }

  // Back Row: 3 Dark Green Felt Card Bays
  const padMat = new THREE.MeshStandardMaterial({ color: 0x102016, roughness: 0.96 });
  for (let i = 0; i < 3; i++) {
    const bx = -0.245 + i * 0.245;
    const bayFrame = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.008, 0.26), darkIronMat);
    bayFrame.position.set(bx, 0.02, -0.15);
    trayGroup.add(bayFrame);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.188, 0.01, 0.242), padMat);
    pad.position.set(bx, 0.022, -0.15);
    trayGroup.add(pad);

    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.012, 0.014), brassMat);
    clip.position.set(bx, 0.023, -0.275);
    trayGroup.add(clip);
  }

  for (const sx of [-0.3, -0.1]) {
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.012, 14), darkIronMat);
    mount.position.set(sx, 0.022, 0.145);
    trayGroup.add(mount);
  }

  // Front-Center-Right: Recessed Glowing Charcoal Card Incinerator Grate
  const incGroup = new THREE.Group();
  incGroup.position.set(0.105, 0.02, 0.145);

  const incRim = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.076, 0.024, 16), darkIronMat);
  incRim.position.y = 0.012;
  incGroup.add(incRim);

  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x45130a,
    emissive: 0xe34a1a,
    emissiveIntensity: 1.65,
    roughness: 0.85,
  });
  const embers = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.014, 14), emberMat);
  embers.position.y = 0.02;
  incGroup.add(embers);

  for (let b = -1; b <= 1; b++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.007, 0.009), darkIronMat);
    bar.position.set(0, 0.028, b * 0.025);
    incGroup.add(bar);
  }

  const incPlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.054),
    new THREE.MeshStandardMaterial({
      map: createPlaqueTexture('BURN CARD', 'PURGE SHOE', '#e35b61', anisotropy),
      roughness: 0.5,
    })
  );
  incPlaque.rotation.x = -Math.PI / 2;
  incPlaque.position.set(0, 0.004, 0.112);
  incGroup.add(incPlaque);

  const incineratorProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.11, 0.23),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  incineratorProxy.position.set(0, 0.045, 0.02);
  incGroup.add(incineratorProxy);
  trayGroup.add(incGroup);

  // Front-Right: Glowing Red Mechanical Slam Button inside Hazard Collar
  const slamGroup = new THREE.Group();
  slamGroup.position.set(0.32, 0.02, 0.145);

  const switchBox = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.032, 0.165), darkIronMat);
  switchBox.position.y = 0.016;
  slamGroup.add(switchBox);

  const hazardCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.08, 0.024, 16),
    hazardMat
  );
  hazardCollar.position.y = 0.04;
  slamGroup.add(hazardCollar);

  const redDomeMat = new THREE.MeshStandardMaterial({
    color: 0xb8141c,
    emissive: 0xe61c24,
    emissiveIntensity: 1.4,
    roughness: 0.24,
    metalness: 0.15,
  });
  const slamButtonPlunger = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.06, 0.04, 18),
    redDomeMat
  );
  slamButtonPlunger.position.y = 0.062;
  slamButtonPlunger.castShadow = true;
  slamGroup.add(slamButtonPlunger);

  const slamCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.054, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    redDomeMat
  );
  slamCap.scale.set(1, 0.45, 1);
  slamCap.position.y = 0.019;
  slamButtonPlunger.add(slamCap);

  const slamPlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.056),
    new THREE.MeshStandardMaterial({
      map: createPlaqueTexture('SLAM', 'NEXT ROUND', '#f06a70', anisotropy),
      roughness: 0.42,
    })
  );
  slamPlaque.rotation.x = -Math.PI / 2;
  slamPlaque.position.set(0, 0.004, 0.115);
  slamGroup.add(slamPlaque);

  const slamButtonLight = new THREE.PointLight(0xe6242c, 1.35, 0.65, 2);
  slamButtonLight.position.set(0, 0.14, 0);
  slamGroup.add(slamButtonLight);

  const slamButtonProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.21, 0.14, 0.24),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  slamButtonProxy.position.set(0, 0.06, 0.02);
  slamGroup.add(slamButtonProxy);
  trayGroup.add(slamGroup);

  root.add(trayGroup);

  return {
    root,
    trayGroup,
    leftDoorPivot,
    rightDoorPivot,
    pitMesh,
    pitCablesGroup,
    beaconPivot,
    beaconLight,
    pitLight,
    incineratorProxy,
    slamButtonProxy,
    slamButtonPlunger,
    slamButtonLight,
  };
}

/**
 * Sculpted multi-part Dealer seated across the far side of the table:
 * - Vertex-sculpted cracked porcelain mask (cheekbones, recessed orbital brow, pointed chin, bump cracks)
 * - Layered tattered dark wool hood & shoulder folds melting into cellar gloom
 * - Articulated 3-segment bony drumming fingers with knuckles resting on the scratched mahogany rail
 */
export function buildDealerRig(
  maskMap: THREE.CanvasTexture,
  maskBump: THREE.CanvasTexture,
  ps1Snap = 340
): DealerRigHandles {
  const root = new THREE.Group();
  root.position.set(0, 0, -0.96);

  const shadowCoatMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x050605,
      roughness: 0.98,
      metalness: 0.0,
    }),
    ps1Snap
  );

  const tatteredFoldMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x0a0b0a,
      roughness: 0.96,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    ps1Snap
  );

  const porcelainMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: maskMap,
      bumpMap: maskBump,
      bumpScale: 0.016,
      roughness: 0.34,
      metalness: 0.04,
    }),
    ps1Snap
  );

  const voidSocketMat = new THREE.MeshStandardMaterial({
    color: 0x010101,
    roughness: 1.0,
  });

  const paleSkinMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0xc2b298,
      roughness: 0.68,
      metalness: 0.02,
    }),
    ps1Snap
  );

  const nailMat = new THREE.MeshStandardMaterial({
    color: 0x2a241f,
    roughness: 0.45,
  });

  // High-backed dark chair swallowed by shadow behind dealer
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.12, 0.06), shadowCoatMat);
  chairBack.position.set(0, 0.85, -0.26);
  root.add(chairBack);

  // Tapered shrouded coat torso & layered tattered shoulder mantle
  const cloakBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.38, 0.76, 14),
    shadowCoatMat
  );
  cloakBody.scale.set(1.18, 1.0, 0.58);
  cloakBody.position.set(0, 0.78, -0.04);
  root.add(cloakBody);

  // Layered draped collar folds & jagged hanging hood tatters
  for (let i = -2; i <= 2; i++) {
    const fold = new THREE.Mesh(
      new THREE.ConeGeometry(0.12 - Math.abs(i) * 0.012, 0.34, 6),
      tatteredFoldMat
    );
    fold.position.set(i * 0.085, 0.98 - Math.abs(i) * 0.03, 0.01 - Math.abs(i) * 0.02);
    fold.rotation.z = -i * 0.22;
    fold.rotation.x = 0.14;
    root.add(fold);
  }

  // Head & Vertex-Sculpted Cracked Porcelain Mask framed by layered tattered hood cowl
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.24, 0.1);

  // Multi-layered tattered dark hood arch framing the porcelain face
  const hoodOuter = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), shadowCoatMat);
  hoodOuter.scale.set(1.08, 1.28, 0.92);
  hoodOuter.position.set(0, 0.03, -0.072);
  headPivot.add(hoodOuter);

  // Sculpted hood cowl arch overhanging brow & temples
  const hoodArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.168, 0.044, 8, 16, Math.PI * 1.18),
    tatteredFoldMat
  );
  hoodArch.position.set(0, 0.032, 0.042);
  hoodArch.rotation.z = -Math.PI * 0.09;
  hoodArch.scale.set(0.95, 1.24, 1.1);
  headPivot.add(hoodArch);

  // Vertex-sculpted anatomical porcelain mask geometry (prominent cheekbones, brow, tapered chin, hollow eye depressions)
  const maskGeo = new THREE.SphereGeometry(0.155, 24, 20);
  const pos = maskGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Taper lower jaw into an unsettling gaunt chin
    if (y < 0) {
      const chinT = Math.min(1, -y / 0.155);
      x *= 1 - chinT * 0.34;
      z *= 1 - chinT * 0.12;
      y *= 1.18;
    } else {
      y *= 1.16;
    }

    // Front face sculpting (+Z hemisphere)
    if (z > 0.02) {
      // Prominent sculpted cheekbones
      const cheekDistL = Math.hypot(x + 0.068, y + 0.008);
      const cheekDistR = Math.hypot(x - 0.068, y + 0.008);
      const cheekBoost = Math.max(0, 1 - Math.min(cheekDistL, cheekDistR) / 0.055) * 0.018;
      z += cheekBoost;

      // Raised solemn brow ridge
      const browDist = Math.abs(y - 0.078);
      if (browDist < 0.032 && Math.abs(x) < 0.095) {
        z += (1 - browDist / 0.032) * 0.012;
      }

      // Recessed orbital hollows around eye cavities
      const eyeL = Math.hypot(x + 0.048, y - 0.042);
      const eyeR = Math.hypot(x - 0.048, y - 0.042);
      const eyeIndent = Math.max(0, 1 - Math.min(eyeL, eyeR) / 0.044) * 0.024;
      z -= eyeIndent;
    }

    pos.setXYZ(i, x * 0.88, y, z * 0.68);
  }
  maskGeo.computeVertexNormals();

  const maskShell = new THREE.Mesh(maskGeo, porcelainMat);
  maskShell.position.set(0, 0.012, 0.088);
  maskShell.castShadow = true;
  headPivot.add(maskShell);

  // Sharp theatrical sculpted nose bridge
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.074, 6), porcelainMat);
  nose.rotation.x = Math.PI * 0.15;
  nose.position.set(0, 0.01, 0.194);
  headPivot.add(nose);

  // Sunken pitch-black eye cavities
  const eyeSocketGeo = new THREE.SphereGeometry(0.032, 10, 8);
  const leftEye = new THREE.Mesh(eyeSocketGeo, voidSocketMat);
  leftEye.scale.set(1.24, 0.58, 0.45);
  leftEye.rotation.z = -0.15;
  leftEye.position.set(-0.047, 0.052, 0.172);
  headPivot.add(leftEye);

  const rightEye = new THREE.Mesh(eyeSocketGeo, voidSocketMat);
  rightEye.scale.set(1.24, 0.58, 0.45);
  rightEye.rotation.z = 0.15;
  rightEye.position.set(0.047, 0.052, 0.172);
  headPivot.add(rightEye);

  // Pinpoint crimson inner eye glints (toggled by Dealer mood / low vitals)
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xf22e36 });
  const glintGeo = new THREE.SphereGeometry(0.0075, 6, 6);
  const leftEyeGlow = new THREE.Mesh(glintGeo, glintMat);
  leftEyeGlow.position.set(-0.047, 0.052, 0.188);
  leftEyeGlow.visible = false;
  headPivot.add(leftEyeGlow);

  const rightEyeGlow = new THREE.Mesh(glintGeo, glintMat);
  rightEyeGlow.position.set(0.047, 0.052, 0.188);
  rightEyeGlow.visible = false;
  headPivot.add(rightEyeGlow);

  // Thin curved eerie theatrical mouth slit + subtle stitched chin seam
  const mouthCenter = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.022), voidSocketMat);
  mouthCenter.position.set(0, -0.066, 0.166);
  headPivot.add(mouthCenter);

  const mouthL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.0085, 0.022), voidSocketMat);
  mouthL.position.set(-0.036, -0.06, 0.16);
  mouthL.rotation.z = -0.38;
  headPivot.add(mouthL);

  const mouthR = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.0085, 0.022), voidSocketMat);
  mouthR.position.set(0.036, -0.06, 0.16);
  mouthR.rotation.z = 0.38;
  headPivot.add(mouthR);

  root.add(headPivot);

  // Articulated Bony Hands with 3-joint drumming fingers resting on the far mahogany rail!
  const buildArticulatedHand = (
    side: -1 | 1
  ): { hand: THREE.Group; fingers: THREE.Group[] } => {
    const hGroup = new THREE.Group();
    hGroup.position.set(side * 0.28, 0.836, 0.31);

    // Tattered coat sleeve forearm disappearing back into gloom
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.062, 0.34, 10), shadowCoatMat);
    cuff.rotation.x = Math.PI * 0.46;
    cuff.position.set(side * 0.04, 0.022, -0.17);
    hGroup.add(cuff);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.06, 8), paleSkinMat);
    wrist.rotation.x = Math.PI * 0.5;
    wrist.position.set(0, 0.002, -0.036);
    hGroup.add(wrist);

    // Sculpted gaunt metacarpal palm with bony knuckle ridge
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.022, 0.088), paleSkinMat);
    palm.castShadow = true;
    hGroup.add(palm);

    const fingers: THREE.Group[] = [];
    const phalangeGeo1 = new THREE.CylinderGeometry(0.0065, 0.0078, 0.044, 6);
    phalangeGeo1.rotateX(Math.PI / 2);
    const phalangeGeo2 = new THREE.CylinderGeometry(0.0052, 0.0064, 0.036, 6);
    phalangeGeo2.rotateX(Math.PI / 2);
    const knuckleGeo = new THREE.SphereGeometry(0.0082, 6, 6);
    const nailGeo = new THREE.BoxGeometry(0.009, 0.003, 0.011);

    for (let f = 0; f < 4; f++) {
      const fRoot = new THREE.Group();
      const fx = -0.03 + f * 0.02;
      const lengthScale = f === 1 || f === 2 ? 1.08 : 0.94;
      fRoot.position.set(fx, 0.002, 0.042);

      // Knuckle sphere + proximal phalanx
      const kn1 = new THREE.Mesh(knuckleGeo, paleSkinMat);
      fRoot.add(kn1);

      const seg1 = new THREE.Mesh(phalangeGeo1, paleSkinMat);
      seg1.scale.z = lengthScale;
      seg1.position.set(0, -0.003, 0.02 * lengthScale);
      seg1.rotation.x = 0.16;
      seg1.castShadow = true;
      fRoot.add(seg1);

      // Middle knuckle + arched distal phalanx + dark fingernail
      const midPivot = new THREE.Group();
      midPivot.position.set(0, -0.009, 0.04 * lengthScale);
      midPivot.rotation.x = 0.58;

      const kn2 = new THREE.Mesh(knuckleGeo, paleSkinMat);
      kn2.scale.setScalar(0.84);
      midPivot.add(kn2);

      const seg2 = new THREE.Mesh(phalangeGeo2, paleSkinMat);
      seg2.position.set(0, -0.004, 0.018);
      seg2.castShadow = true;
      midPivot.add(seg2);

      const nail = new THREE.Mesh(nailGeo, nailMat);
      nail.position.set(0, 0.002, 0.034);
      midPivot.add(nail);

      fRoot.add(midPivot);
      hGroup.add(fRoot);
      fingers.push(fRoot);
    }

    // Opposable gaunt thumb
    const thumb = new THREE.Mesh(phalangeGeo1, paleSkinMat);
    thumb.position.set(-side * 0.048, -0.004, 0.018);
    thumb.rotation.y = side * 0.48;
    thumb.rotation.x = 0.25;
    hGroup.add(thumb);

    return { hand: hGroup, fingers };
  };

  const left = buildArticulatedHand(-1);
  const right = buildArticulatedHand(1);
  root.add(left.hand);
  root.add(right.hand);

  return {
    root,
    headPivot,
    leftHand: left.hand,
    rightHand: right.hand,
    leftFingers: left.fingers,
    rightFingers: right.fingers,
    leftEyeGlow,
    rightEyeGlow,
  };
}

/**
 * Heavy bolted-on 3D CRT Debt Monitor sitting on the left-rear corner of the table.
 */
export function buildCrtMonitor(crtTexture: THREE.CanvasTexture, ps1Snap = 340): THREE.Group {
  const group = new THREE.Group();
  group.position.set(-0.78, 0.78, -0.34);
  group.rotation.y = 0.44;

  const casingMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x1d201d,
      roughness: 0.68,
      metalness: 0.35,
    }),
    ps1Snap
  );
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x101210,
    roughness: 0.55,
    metalness: 0.4,
  });
  const knobMat = new THREE.MeshStandardMaterial({
    color: 0x8d723c,
    roughness: 0.35,
    metalness: 0.8,
  });

  group.add(createContactShadow(0.56, 0.46, 0.55));

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.32), casingMat);
  body.position.set(0, 0.19, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const rear = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.2), casingMat);
  rear.position.set(0, 0.17, -0.22);
  group.add(rear);

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 0.04), bezelMat);
  bezel.position.set(0, 0.19, 0.152);
  group.add(bezel);

  // Crisp un-jittered matte-phosphor CRT screen so numerals stay tack sharp without lamp specular wash
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: crtTexture,
    emissive: 0xffffff,
    emissiveMap: crtTexture,
    emissiveIntensity: 0.96,
    roughness: 0.52,
    metalness: 0.02,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.29), screenMat);
  screen.position.set(0, 0.2, 0.174);
  group.add(screen);

  for (let i = 0; i < 2; i++) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.022, 10), knobMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.12 + i * 0.05, 0.036, 0.174);
    group.add(knob);
  }

  return group;
}

/**
 * Wired 3-bulb Analog Vital Tubes mounted on the right-rear table corner.
 */
export function buildVitalRack(ps1Snap = 340): VitalRackHandles {
  const root = new THREE.Group();
  root.position.set(0.76, 0.78, -0.34);
  root.rotation.y = -0.38;

  root.add(createContactShadow(0.46, 0.22, 0.5));

  const ironMat = applyPs1Jitter(
    new THREE.MeshStandardMaterial({
      color: 0x1c201d,
      roughness: 0.55,
      metalness: 0.72,
    }),
    ps1Snap
  );
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x9c7b3d,
    roughness: 0.32,
    metalness: 0.86,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.16), ironMat);
  base.position.y = 0.03;
  base.castShadow = true;
  root.add(base);

  const filaments: THREE.Mesh[] = [];
  const glassTubes: THREE.Mesh[] = [];

  for (let i = 0; i < 3; i++) {
    const x = -0.12 + i * 0.12;

    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.035, 12), brassMat);
    socket.position.set(x, 0.075, 0);
    root.add(socket);

    const filMat = new THREE.MeshStandardMaterial({
      color: 0x9c0a12,
      emissive: 0xd9141e,
      emissiveIntensity: 1.35,
      roughness: 0.28,
    });
    const filament = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.13, 10), filMat);
    filament.position.set(x, 0.155, 0);
    root.add(filament);
    filaments.push(filament);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xff8a8e,
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.12,
      depthWrite: false,
    });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.165, 12), glassMat);
    glass.position.set(x, 0.165, 0);
    root.add(glass);
    glassTubes.push(glass);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.02, 12), brassMat);
    cap.position.set(x, 0.25, 0);
    root.add(cap);
  }

  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.012, 0.012), brassMat);
  bar.position.set(0, 0.265, 0);
  root.add(bar);

  const glowLight = new THREE.PointLight(0xe01c26, 1.8, 1.3, 2);
  glowLight.position.set(0, 0.22, 0.08);
  root.add(glowLight);

  const setVitals = (count: number) => {
    filaments.forEach((f, idx) => {
      const alive = idx < count;
      const mat = f.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = alive ? 1.35 : 0;
      mat.color.setHex(alive ? 0x9c0a12 : 0x1e1818);
      glassTubes[idx].rotation.z = alive ? 0 : idx % 2 === 0 ? 0.09 : -0.08;
      (glassTubes[idx].material as THREE.MeshStandardMaterial).opacity = alive ? 0.24 : 0.11;
    });
    glowLight.intensity = count > 0 ? 0.6 + count * 0.45 : 0;
  };

  return { root, filaments, glassTubes, glowLight, setVitals };
}

/**
 * Tarnished Brass Service Bell on the felt (click to STAND!).
 */
export function buildBrassBell(): BellHandles {
  const root = new THREE.Group();
  root.position.set(-0.64, 0.78, 0.16);

  root.add(createContactShadow(0.2, 0.2, 0.5));

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc2994a,
    roughness: 0.28,
    metalness: 0.88,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x181a18,
    roughness: 0.7,
    metalness: 0.4,
  });

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.088, 0.018, 18), baseMat);
  rim.position.y = 0.009;
  root.add(rim);

  const domeProfile = [
    new THREE.Vector2(0.078, 0.016),
    new THREE.Vector2(0.074, 0.044),
    new THREE.Vector2(0.056, 0.072),
    new THREE.Vector2(0.025, 0.084),
    new THREE.Vector2(0.0, 0.086),
  ];
  const dome = new THREE.Mesh(new THREE.LatheGeometry(domeProfile, 20), brassMat);
  dome.castShadow = true;
  root.add(dome);

  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.024, 12), brassMat);
  plunger.position.y = 0.095;
  root.add(plunger);

  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.105, 0.14, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = 0.065;
  root.add(hitProxy);

  return { root, plunger, hitProxy };
}

/**
 * Physical Shared Card Shoe on the right side of the felt (click to DEAL / HIT),
 * outfitted with a live mechanical drum counter showing remaining & rigged card counts.
 */
export function buildCardShoe(
  cardBackTex: THREE.CanvasTexture,
  counterTex: THREE.CanvasTexture,
  anisotropy: number
): ShoeHandles {
  const root = new THREE.Group();
  root.position.set(0.71, 0.78, 0.08);
  root.rotation.y = -0.22;

  root.add(createContactShadow(0.28, 0.42, 0.5));

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x151816,
    roughness: 0.5,
    metalness: 0.62,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xa68342,
    roughness: 0.34,
    metalness: 0.85,
  });

  const wallGeo = new THREE.BoxGeometry(0.016, 0.125, 0.32);
  const leftWall = new THREE.Mesh(wallGeo, bodyMat);
  leftWall.position.set(-0.095, 0.064, 0);
  leftWall.castShadow = true;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(wallGeo, bodyMat);
  rightWall.position.set(0.095, 0.064, 0);
  rightWall.castShadow = true;
  root.add(rightWall);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.125, 0.02), bodyMat);
  backWall.position.set(0, 0.064, -0.155);
  root.add(backWall);

  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.014, 0.34), bodyMat);
  basePlate.position.set(0, 0.007, 0.01);
  root.add(basePlate);

  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.19, 10), brassMat);
  roller.rotation.z = Math.PI / 2;
  roller.position.set(0, 0.032, 0.158);
  root.add(roller);

  // Diegetic angled mechanical drum counter bolted onto the inner-left side of the shoe facing player
  const counterBox = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.062, 0.145), bodyMat);
  counterBox.position.set(-0.106, 0.072, 0.04);
  root.add(counterBox);

  const counterFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.135, 0.052),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: counterTex,
      emissive: 0xffffff,
      emissiveMap: counterTex,
      emissiveIntensity: 0.25,
      roughness: 0.38,
    })
  );
  counterFace.rotation.y = -Math.PI / 2;
  counterFace.position.set(-0.116, 0.072, 0.04);
  root.add(counterFace);

  // Physical card stack inside shoe
  const cardEdgeMat = new THREE.MeshStandardMaterial({ color: 0xcabfa3, roughness: 0.8 });
  const cardTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cardBackTex,
    roughness: 0.55,
  });
  const stackMesh = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.09, 0.23), [
    cardEdgeMat,
    cardEdgeMat,
    cardTopMat,
    cardEdgeMat,
    cardEdgeMat,
    cardEdgeMat,
  ]);
  stackMesh.position.set(0, 0.056, 0.02);
  stackMesh.rotation.x = 0.22;
  root.add(stackMesh);

  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.17, 0.38),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.set(0, 0.08, 0.01);
  root.add(hitProxy);

  const ledgerPlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.065),
    new THREE.MeshStandardMaterial({
      map: createPlaqueTexture('SHOE ODDS', 'PRESS [I]', '#95cc8d', anisotropy),
      roughness: 0.45,
    })
  );
  ledgerPlaque.rotation.x = -Math.PI / 2;
  ledgerPlaque.position.set(0, 0.006, 0.24);
  root.add(ledgerPlaque);

  const ledgerProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.05, 0.09),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  ledgerProxy.position.set(0, 0.02, 0.24);
  root.add(ledgerProxy);

  return { root, hitProxy, ledgerProxy, stackMesh };
}

/**
 * Heavy stamped brass Double-Down coin sitting on the felt.
 */
export function buildDoubleCoin(anisotropy: number): { root: THREE.Group; hitProxy: THREE.Mesh } {
  const root = new THREE.Group();
  root.position.set(-0.56, 0.78, 0.34);

  root.add(createContactShadow(0.14, 0.14, 0.42));

  const tex = createChipTexture('×2', '#7a5920', '#e8c16d', anisotropy);
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0x997434,
    roughness: 0.3,
    metalness: 0.85,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughness: 0.35,
    metalness: 0.65,
  });

  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.018, 8), [
    sideMat,
    topMat,
    sideMat,
  ]);
  coin.position.y = 0.009;
  coin.castShadow = true;
  root.add(coin);

  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.06, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = 0.03;
  root.add(hitProxy);

  return { root, hitProxy };
}

/**
 * Stacked 3D casino clay chips for physical betting on the felt.
 */
export function buildChipStack(
  chipCount: number,
  label: string,
  baseHex: string,
  stripeHex: string,
  anisotropy: number
): { root: THREE.Group; hitProxy: THREE.Mesh } {
  const root = new THREE.Group();
  root.add(createContactShadow(0.14, 0.14, 0.45));

  const topTex = createChipTexture(label, baseHex, stripeHex, anisotropy);
  const sideMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.62,
    metalness: 0.12,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: topTex,
    roughness: 0.55,
    metalness: 0.1,
  });

  const geo = new THREE.CylinderGeometry(0.052, 0.052, 0.012, 16);
  for (let i = 0; i < chipCount; i++) {
    const chip = new THREE.Mesh(geo, [sideMat, topMat, sideMat]);
    chip.position.set(
      (i % 2 === 0 ? 1 : -1) * 0.002 * (i % 3),
      0.006 + i * 0.0125,
      (i % 3 === 0 ? -1 : 1) * 0.0018
    );
    chip.rotation.y = i * 0.45;
    chip.castShadow = i === chipCount - 1;
    root.add(chip);
  }

  const totalH = Math.max(0.05, chipCount * 0.0125 + 0.03);
  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, totalH, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = totalH * 0.5;
  root.add(hitProxy);

  return { root, hitProxy };
}

/**
 * Physical Brass Stamp Press resting on the Hydraulic Table Rig with animated slam handle pivot.
 */
export function buildStampPress(
  badge: string,
  accentHex: string,
  anisotropy: number
): { root: THREE.Group; pressPivot: THREE.Group; hitProxy: THREE.Mesh } {
  const root = new THREE.Group();
  root.add(createContactShadow(0.18, 0.18, 0.45));

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.52 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb38b42,
    roughness: 0.3,
    metalness: 0.85,
  });

  const pressPivot = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.13), brassMat);
  base.position.y = 0.0125;
  pressPivot.add(base);

  const handleProfile = [
    new THREE.Vector2(0.03, 0.025),
    new THREE.Vector2(0.018, 0.065),
    new THREE.Vector2(0.036, 0.115),
    new THREE.Vector2(0.032, 0.145),
    new THREE.Vector2(0.0, 0.155),
  ];
  const handle = new THREE.Mesh(new THREE.LatheGeometry(handleProfile, 14), woodMat);
  pressPivot.add(handle);
  root.add(pressPivot);

  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.07),
    new THREE.MeshStandardMaterial({
      map: createPlaqueTexture('STAMP', badge, accentHex, anisotropy),
      roughness: 0.42,
    })
  );
  plaque.rotation.x = -Math.PI / 2;
  plaque.position.set(0, 0.006, 0.11);
  root.add(plaque);

  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.18, 0.24),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.set(0, 0.08, 0.03);
  root.add(hitProxy);

  return { root, pressPivot, hitProxy };
}

/**
 * Buckshot-style physical Debt Waiver ("GENERAL RELEASE OF LIABILITY") resting on the felt
 * with an antique fountain pen ready for signature during INTRO_WAIVER.
 */
export function buildDebtWaiver(waiverTex: THREE.CanvasTexture): WaiverHandles {
  const root = new THREE.Group();
  root.position.set(0, 0.785, 0.06);
  root.visible = false;

  const sheetGroup = new THREE.Group();
  sheetGroup.add(createContactShadow(0.42, 0.52, 0.46));

  // Thin dark rusted steel clipboard backing
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.39, 0.006, 0.49),
    new THREE.MeshStandardMaterial({ color: 0x1a1c19, roughness: 0.72, metalness: 0.5 })
  );
  board.position.y = 0.003;
  sheetGroup.add(board);

  // Brass top clip
  const clip = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.016, 0.036),
    new THREE.MeshStandardMaterial({ color: 0x9b7a3c, roughness: 0.36, metalness: 0.82 })
  );
  clip.position.set(0, 0.012, -0.22);
  sheetGroup.add(clip);

  // Crisp un-jittered paper sheet
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.35, 0.44),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: waiverTex,
      roughness: 0.84,
      metalness: 0.02,
    })
  );
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(0, 0.0085, 0.008);
  sheetGroup.add(paper);

  // Resting dark fountain pen beside the signature line
  const penMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.006, 0.16, 8),
    new THREE.MeshStandardMaterial({ color: 0x141514, roughness: 0.35, metalness: 0.4 })
  );
  penMesh.rotation.z = Math.PI / 2;
  penMesh.rotation.y = 0.35;
  penMesh.position.set(0.18, 0.016, 0.15);
  sheetGroup.add(penMesh);

  root.add(sheetGroup);

  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.1, 0.56),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = 0.04;
  root.add(hitProxy);

  return { root, sheetGroup, penMesh, hitProxy };
}

/**
 * Buckshot Roulette-inspired Title Void Stage:
 * Pitch-black industrial void pierced by a stark overhead spotlight cone while weathered
 * 3D casino clay poker chips tumble endlessly downward across deep parallax layers.
 */
export function buildTitleChipsStage(
  anisotropy: number,
  chipCount: number
): TitleChipsStageHandles {
  const root = new THREE.Group();
  root.visible = false;

  // Stark overhead cold-amber industrial spotlight cutting through dark void
  const spotLight = new THREE.SpotLight(0xffe1b0, 26, 16, Math.PI * 0.34, 0.72, 1.2);
  spotLight.position.set(0, 4.2, 0.6);
  spotLight.target.position.set(0, -1.0, -0.4);
  root.add(spotLight);
  root.add(spotLight.target);

  // Subtle crimson under-rim glow deep in the pit below
  const rimLight = new THREE.PointLight(0xb82228, 3.2, 9, 1.6);
  rimLight.position.set(0.8, -2.2, -1.8);
  root.add(rimLight);

  // Tall moody volumetric beam in the center of the void
  const coneGeo = new THREE.CylinderGeometry(0.35, 2.8, 7.2, 24, 1, true);
  const coneMat = createVolumetricConeMaterial(0xdac8a4, 0.062);
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.set(0, 0.6, -1.0);
  root.add(cone);

  // 4 distinct casino chip denominations with worn clay decals
  const styles: [string, string, string][] = [
    ['$25', '#21402c', '#dbd2ba'],
    ['$50', '#7e5218', '#f0ca7d'],
    ['$100', '#202422', '#cfc8b4'],
    ['$500', '#7c1a20', '#f0a6aa'],
  ];

  const chipMaterials = styles.map(([label, base, stripe]) => {
    const tex = createChipTexture(label, base, stripe, anisotropy);
    const sideMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(base),
      roughness: 0.52,
      metalness: 0.14,
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      roughness: 0.44,
      metalness: 0.14,
    });
    return [sideMat, topMat, topMat];
  });

  const chipGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.034, 20);
  const chips: FallingChipItem[] = [];

  for (let i = 0; i < chipCount; i++) {
    const mats = chipMaterials[i % chipMaterials.length];
    const mesh = new THREE.Mesh(chipGeo, mats);

    // Distribute across deep foreground, midground, and background layers
    const depthBand = i % 3;
    const z = depthBand === 0 ? -0.35 - Math.random() * 0.7 : depthBand === 1 ? -1.25 - Math.random() * 1.1 : -2.6 - Math.random() * 1.6;
    const spreadX = depthBand === 0 ? 1.8 : depthBand === 1 ? 2.6 : 3.6;
    const x = (Math.random() - 0.5) * 2 * spreadX;
    const y = -2.8 + Math.random() * 6.0;
    const scale = depthBand === 0 ? 1.05 + Math.random() * 0.25 : 0.85 + Math.random() * 0.35;

    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    root.add(mesh);

    chips.push({
      mesh,
      x,
      y,
      z,
      fallSpeed: 0.32 + Math.random() * 0.42 + (depthBand === 0 ? 0.18 : 0),
      rotSpeedX: (Math.random() - 0.5) * 1.35,
      rotSpeedY: (Math.random() - 0.5) * 1.15,
      rotSpeedZ: (Math.random() - 0.5) * 1.25,
      driftPhase: Math.random() * Math.PI * 2,
    });
  }

  return { root, chips, spotLight, coneMat };
}
