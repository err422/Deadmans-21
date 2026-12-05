import * as THREE from 'three';
import { ARCHETYPE_CATALOG, HOUSE_CURSES, IS_RED_SUIT, STAMP_CATALOG, SUIT_SYMBOLS } from '../game/catalog';
import { evaluateHand, isCardMarkedVisible } from '../game/evaluator';
import type { CardInstance, RunState } from '../game/types';

function configureColorTexture(tex: THREE.CanvasTexture, anisotropy: number, repeat = false): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function configureDataTexture(tex: THREE.CanvasTexture, repeat = false): THREE.CanvasTexture {
  tex.colorSpace = THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic fast noise helper for PS1-style weathered grain */
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createFeltTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base stained dark emerald-charcoal felt
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 30, w * 0.5, h * 0.5, w * 0.65);
  grad.addColorStop(0, '#193125');
  grad.addColorStop(0.55, '#112219');
  grad.addColorStop(1, '#09110d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Grimy PS1 felt grain + stains
  for (let i = 0; i < 4200; i++) {
    const x = hash2(i, 1) * w;
    const y = hash2(i, 2) * h;
    const a = 0.03 + hash2(i, 3) * 0.07;
    ctx.fillStyle = i % 2 === 0 ? `rgba(215, 200, 165, ${a})` : `rgba(0, 0, 0, ${a * 1.4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Cigarette burns & worn grease smudges
  const stains = [
    [130, 120, 26],
    [375, 220, 32],
    [260, 290, 20],
    [95, 285, 16],
  ];
  for (const [sx, sy, sr] of stains) {
    const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr);
    sg.addColorStop(0, 'rgba(8, 6, 4, 0.58)');
    sg.addColorStop(0.45, 'rgba(32, 24, 14, 0.25)');
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint tarnished brass blackjack table markings
  ctx.strokeStyle = 'rgba(196, 158, 86, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.08, h * 0.52, Math.PI * 0.16, Math.PI * 0.84);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(196, 158, 86, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.08, h * 0.44, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();

  // Subtle betting circle in center
  ctx.strokeStyle = 'rgba(205, 165, 90, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.63, 28, 0, Math.PI * 2);
  ctx.stroke();

  // Felt micro-bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = hash2(i, 7) * 256;
    const y = hash2(i, 8) * 256;
    const v = 90 + Math.floor(hash2(i, 9) * 80);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false),
    bumpMap: configureDataTexture(new THREE.CanvasTexture(bumpCanvas), true),
  };
}

export function createWoodTextures(anisotropy: number, darkTone = true): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = darkTone ? '#251711' : '#322217';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.14) * 8 + Math.sin(y * 0.04) * 14;
    const shade = Math.floor(14 * hash2(y, 3) + wave * 0.4);
    const r = Math.max(10, (darkTone ? 38 : 54) + shade);
    const g = Math.max(8, (darkTone ? 23 : 36) + Math.floor(shade * 0.7));
    const b = Math.max(6, (darkTone ? 16 : 24) + Math.floor(shade * 0.5));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, 256, 1.5);
  }

  // Scratches & aged scuffs
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  for (let i = 0; i < 45; i++) {
    const y = hash2(i, 11) * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + (hash2(i, 12) - 0.5) * 6);
    ctx.stroke();
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 105 + Math.floor(hash2(y, 17) * 50);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(0, y, 256, 2);
  }

  const map = configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, true);
  map.repeat.set(2, 2);
  const bumpMap = configureDataTexture(new THREE.CanvasTexture(bumpCanvas), true);
  bumpMap.repeat.set(2, 2);
  return { map, bumpMap };
}

export function createConcreteTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b1d1a';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4500; i++) {
    const x = hash2(i, 21) * 256;
    const y = hash2(i, 22) * 256;
    const v = 18 + Math.floor(hash2(i, 23) * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v - 1})`;
    ctx.fillRect(x, y, 3, 3);
  }

  // Damp water streaks
  for (let i = 0; i < 14; i++) {
    const x = hash2(i, 25) * 256;
    ctx.fillStyle = 'rgba(6, 8, 6, 0.35)';
    ctx.fillRect(x, 0, 6 + hash2(i, 26) * 14, 256);
  }

  // Panel seam lines
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 124);
  ctx.strokeRect(2, 130, 252, 124);

  const map = configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, true);
  map.repeat.set(3, 2);

  const bumpMap = configureDataTexture(new THREE.CanvasTexture(canvas), true);
  bumpMap.repeat.set(3, 2);
  return { map, bumpMap };
}

export function createPorcelainMaskTexture(anisotropy: number): THREE.CanvasTexture {
  return createPorcelainMaskTextures(anisotropy).map;
}

export function createPorcelainMaskTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, 512, 512);

  // Aged bone-ivory ceramic glaze with subtle cheek shading
  const grad = ctx.createRadialGradient(256, 224, 34, 256, 256, 265);
  grad.addColorStop(0, '#f2ebda');
  grad.addColorStop(0.58, '#d5c7ac');
  grad.addColorStop(0.86, '#9c8b70');
  grad.addColorStop(1, '#584c3c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Grime, soot speckles & crazed ceramic micro-pitting
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 31) * 512;
    const y = hash2(i, 32) * 512;
    const a = 0.04 + hash2(i, 33) * 0.09;
    ctx.fillStyle = `rgba(34, 24, 16, ${a})`;
    ctx.fillRect(x, y, 2.5, 2.5);
    const bv = 128 + Math.floor((hash2(i, 34) - 0.5) * 44);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 3, 3);
  }

  // Hollow soot bruising around eye areas & faint cheek tears
  const bruises: [number, number, number][] = [
    [194, 226, 46],
    [318, 226, 46],
  ];
  for (const [bx, by, br] of bruises) {
    const bg = ctx.createRadialGradient(bx, by, 6, bx, by, br);
    bg.addColorStop(0, 'rgba(18, 14, 12, 0.52)');
    bg.addColorStop(1, 'rgba(18, 14, 12, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep sculpted porcelain hairline & branching fracture relief (painted onto BOTH albedo & bump!)
  const cracks: [number, number][][] = [
    [[302, 54], [292, 118], [316, 164], [306, 214], [326, 256]],
    [[316, 164], [356, 188], [380, 214]],
    [[196, 250], [174, 304], [192, 352], [182, 396]],
    [[174, 304], [134, 324]],
    [[334, 266], [364, 314], [350, 362]],
    [[254, 364], [248, 424], [262, 468]],
  ];
  for (const pts of cracks) {
    // Dark recessed crack seam
    ctx.strokeStyle = 'rgba(20, 14, 10, 0.84)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.stroke();

    // Subtle porcelain chip highlight next to crack
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + 2, pts[0][1] + 1);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0] + 2, pts[k][1] + 1);
    ctx.stroke();

    // Deep groove on bump map
    bCtx.strokeStyle = '#181818';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) bCtx.lineTo(pts[k][0], pts[k][1]);
    bCtx.stroke();
  }

  // Dark stitched chin suture marks along lower jaw
  ctx.strokeStyle = 'rgba(24, 16, 14, 0.82)';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 6; i++) {
    const sx = 204 + i * 21;
    const sy = 378 + Math.sin(i * 0.7) * 5;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 11);
    ctx.lineTo(sx + 3, sy + 11);
    ctx.stroke();
  }

  return {
    map: configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false),
    bumpMap: configureDataTexture(new THREE.CanvasTexture(bumpCanvas), false),
  };
}

/**
 * Mahogany table rail etched with desperate prisoner-style debt tally scratches!
 */
export function createTallyWoodTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#251711';
  ctx.fillRect(0, 0, 512, 128);

  for (let y = 0; y < 128; y++) {
    const shade = Math.floor(14 * hash2(y, 5) + Math.sin(y * 0.16) * 6);
    ctx.fillStyle = `rgb(${38 + shade},${23 + Math.floor(shade * 0.7)},${16 + Math.floor(shade * 0.5)})`;
    ctx.fillRect(0, y, 512, 1.5);
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 128;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, 512, 128);

  // Etched 5-bar debt tally clusters scratched into the dark varnish
  const clusters = [68, 124, 184, 340, 396];
  for (const cx of clusters) {
    const baseY = 36 + (hash2(cx, 7) - 0.5) * 14;
    for (let t = 0; t < 4; t++) {
      const tx = cx + t * 9;
      ctx.strokeStyle = 'rgba(186, 158, 118, 0.52)';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(tx, baseY);
      ctx.lineTo(tx + (hash2(tx, 9) - 0.5) * 3, baseY + 34);
      ctx.stroke();

      bCtx.strokeStyle = '#222222';
      bCtx.lineWidth = 2.5;
      bCtx.beginPath();
      bCtx.moveTo(tx, baseY);
      bCtx.lineTo(tx, baseY + 34);
      bCtx.stroke();
    }
    // Diagonal 5th slash
    ctx.strokeStyle = 'rgba(196, 168, 126, 0.58)';
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(cx - 5, baseY + 28);
    ctx.lineTo(cx + 34, baseY + 6);
    ctx.stroke();
    bCtx.strokeStyle = '#1a1a1a';
    bCtx.beginPath();
    bCtx.moveTo(cx - 5, baseY + 28);
    bCtx.lineTo(cx + 34, baseY + 6);
    bCtx.stroke();
  }

  return {
    map: configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false),
    bumpMap: configureDataTexture(new THREE.CanvasTexture(bumpCanvas), false),
  };
}

/** Soft wispy translucent radial smoke/steam sprite texture */
export function createSmokePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(225, 222, 212, 0.65)');
  g.addColorStop(0.45, 'rgba(190, 188, 178, 0.28)');
  g.addColorStop(1, 'rgba(140, 140, 132, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Diegetic 3D Debt Waiver ("GENERAL RELEASE OF LIABILITY") resting on the table during INTRO_WAIVER.
 * Animates a real jagged ink signature across the dotted line when signed!
 */
export class WaiverPaperController {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private lastSigProgress = -1;
  private lastSeed = '';

  constructor(anisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 640;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = configureColorTexture(new THREE.CanvasTexture(this.canvas), anisotropy, false);
    this.render(0, 'D4K-92M');
  }

  public render(sigProgress: number, runSeed: string): void {
    const quantized = Math.round(sigProgress * 20) / 20;
    if (quantized === this.lastSigProgress && runSeed === this.lastSeed) return;
    this.lastSigProgress = quantized;
    this.lastSeed = runSeed;

    const ctx = this.ctx;
    const w = 512;
    const h = 640;

    // Yellowed damp basement paper (balanced luminance under overhead sodium spotlight)
    const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 30, w * 0.5, h * 0.5, h * 0.62);
    g.addColorStop(0, '#dad0b4');
    g.addColorStop(0.72, '#c3b28e');
    g.addColorStop(1, '#9b8764');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Paper speckles & coffee-ring stain
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(48, 34, 18, ${0.03 + hash2(i, 61) * 0.05})`;
      ctx.fillRect(hash2(i, 62) * w, hash2(i, 63) * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(72, 46, 20, 0.16)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(412, 118, 54, 0, Math.PI * 2);
    ctx.stroke();

    // Double industrial form border
    ctx.strokeStyle = '#191613';
    ctx.lineWidth = 3.2;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.lineWidth = 1.4;
    ctx.strokeRect(32, 32, w - 64, h - 64);

    // Header stamp
    ctx.fillStyle = '#110f0d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '800 38px "Barlow Condensed", sans-serif';
    ctx.fillText('GENERAL RELEASE OF LIABILITY', w * 0.5, 52);

    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#383026';
    ctx.fillText(`BASEMENT TABLE 04 // LEDGER SEED: ${runSeed}`, w * 0.5, 98);

    ctx.strokeStyle = '#191613';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(48, 128);
    ctx.lineTo(w - 48, 128);
    ctx.stroke();

    // Typewriter body clauses
    ctx.textAlign = 'left';
    ctx.fillStyle = '#14110e';
    ctx.font = '700 17px "IBM Plex Mono", monospace';
    const lines = [
      '1. THE UNDERSIGNED AGREES TO PLAY',
      '   FOUR (4) HANDS PER DEBT ROUND.',
      '',
      '2. FAILURE TO MEET THE CRT QUOTA',
      '   FORFEITS ONE (1) VITAL FILAMENT.',
      '',
      '3. THE HOUSE IS NOT LIABLE FOR',
      '   RIGGED SHOES, CURSED STAMPS, OR',
      '   ITEMS CONCEALED IN YOUR SLEEVE.',
      '',
      '4. WHEN ALL THREE BULBS GO DARK,',
      '   THE CHAIR REMAINS OCCUPIED.',
    ];
    lines.forEach((line, i) => {
      ctx.fillText(line, 54, 152 + i * 26);
    });

    // Red "NO REFUND" rubber stamp angled on right
    ctx.save();
    ctx.translate(372, 418);
    ctx.rotate(-0.22);
    ctx.strokeStyle = 'rgba(164, 24, 28, 0.72)';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(-72, -22, 144, 44);
    ctx.fillStyle = 'rgba(164, 24, 28, 0.76)';
    ctx.font = '800 22px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BINDING', 0, 2);
    ctx.restore();

    // Signature dotted line
    ctx.fillStyle = '#181613';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('X', 54, 520);
    ctx.strokeStyle = '#221f1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(82, 544);
    ctx.lineTo(w - 58, 544);
    ctx.stroke();

    ctx.fillStyle = '#5a5042';
    ctx.font = '600 14px "IBM Plex Mono", monospace';
    ctx.fillText('DEBTOR SIGNATURE  (CLICK OR PRESS SPACE)', 82, 554);

    // Animated jagged ink scrawl signature as sigProgress goes 0 -> 1
    if (quantized > 0) {
      const pts: [number, number][] = [
        [92, 536],
        [108, 496],
        [120, 538],
        [136, 512],
        [154, 536],
        [176, 502],
        [192, 534],
        [218, 516],
        [244, 532],
        [272, 506],
        [298, 534],
        [342, 524],
        [392, 530],
      ];
      const maxSeg = Math.max(1, Math.floor(quantized * (pts.length - 1)));
      ctx.strokeStyle = '#151218';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i <= maxSeg; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

/**
 * Physical mechanical tally counter mounted right on the Card Shoe casing.
 */
export class ShoeCounterController {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private lastKey = '';

  constructor(anisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 96;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = configureColorTexture(new THREE.CanvasTexture(this.canvas), anisotropy, false);
    this.update(27, 4);
  }

  public update(remaining: number, riggedCount: number): void {
    const key = `${remaining}:${riggedCount}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.fillStyle = '#101210';
    ctx.fillRect(0, 0, 256, 96);

    ctx.strokeStyle = '#9e7c3e';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 88);

    // Split flip-drum background windows
    ctx.fillStyle = '#060706';
    ctx.fillRect(16, 18, 108, 60);
    ctx.fillRect(134, 18, 106, 60);
    ctx.strokeStyle = '#383d36';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 18, 108, 60);
    ctx.strokeRect(134, 18, 106, 60);

    // Center mechanical flip seam
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(16, 47, 108, 2);
    ctx.fillRect(134, 47, 106, 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9a9382';
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillText('SHOE', 70, 29);
    ctx.fillText('RIGGED', 187, 29);

    ctx.fillStyle = '#f2e8d0';
    ctx.font = '800 36px "IBM Plex Mono", monospace';
    ctx.fillText(String(remaining).padStart(2, '0'), 70, 58);

    ctx.fillStyle = riggedCount > 0 ? '#e8b354' : '#8d8676';
    ctx.fillText(String(riggedCount).padStart(2, '0'), 187, 58);

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export function createRustedSteelTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Dark weathered gunmetal steel base
  ctx.fillStyle = '#252926';
  ctx.fillRect(0, 0, 256, 256);

  // Brushed metallic striations & grime
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 41) * 256;
    const y = hash2(i, 42) * 256;
    const v = 24 + Math.floor(hash2(i, 43) * 32);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 1})`;
    ctx.fillRect(x, y, 6 + hash2(i, 44) * 14, 1.5);
  }

  // Oxidized rust blotches around edges & seams
  for (let i = 0; i < 42; i++) {
    const x = hash2(i, 46) * 256;
    const y = hash2(i, 47) * 256;
    const r = 6 + hash2(i, 48) * 22;
    const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, 'rgba(92, 42, 22, 0.45)');
    grad.addColorStop(1, 'rgba(92, 42, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Welded steel panel border & corner rivets
  ctx.strokeStyle = 'rgba(10, 12, 10, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 248);

  ctx.fillStyle = '#3d423e';
  const rivets = [
    [16, 16], [128, 16], [240, 16],
    [16, 240], [128, 240], [240, 240],
    [16, 128], [240, 128],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const map = configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, true);
  const bumpMap = configureDataTexture(new THREE.CanvasTexture(canvas), true);
  return { map, bumpMap };
}

export function createHazardCollarTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181917';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = '#c98e2b';
  for (let x = -64; x < 320; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 18, 64);
    ctx.lineTo(x + 42, 0);
    ctx.lineTo(x + 24, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Grime weathering over hazard stripes
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 51) * 256;
    const y = hash2(i, 52) * 64;
    ctx.fillStyle = `rgba(12, 10, 8, ${0.15 + hash2(i, 53) * 0.3})`;
    ctx.fillRect(x, y, 3, 2);
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, true);
}

export function createChipTexture(
  label: string,
  baseHex: string,
  stripeHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  // Radial clay stripes
  ctx.save();
  ctx.translate(64, 64);
  ctx.fillStyle = stripeHex;
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.fillRect(-7, -64, 14, 18);
  }
  ctx.restore();

  // Inner weathered bone inlay
  ctx.beginPath();
  ctx.arc(64, 64, 38, 0, Math.PI * 2);
  ctx.fillStyle = '#ddd3ba';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#3b3326';
  ctx.stroke();

  ctx.fillStyle = '#141310';
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 66);

  return configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false);
}

export function createPlaqueTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#151814';
  ctx.fillRect(0, 0, 256, 96);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 86);

  ctx.fillStyle = accentHex;
  ctx.font = '700 32px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 38);

  ctx.fillStyle = '#b9b09a';
  ctx.font = '600 15px "IBM Plex Mono", monospace';
  ctx.fillText(subtitle, 128, 70);

  return configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false);
}

/**
 * High-contrast procedural Playing Card Face texture rendered cleanly onto 3D cards.
 */
export function createCardFaceTexture(card: CardInstance, anisotropy: number): THREE.CanvasTexture {
  const w = 320;
  const h = 448;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const meta = ARCHETYPE_CATALOG[card.archetype];
  const isCustom = meta.isCustom;
  const suitChar = SUIT_SYMBOLS[card.suit];
  const isRed = IS_RED_SUIT[card.suit];

  const accentHex =
    meta.accent === 'crimson'
      ? '#e3555b'
      : meta.accent === 'phosphor'
        ? '#97cc90'
        : '#e8b354';

  // Cardstock surface
  if (isCustom) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.5, h * 0.65);
    g.addColorStop(0, '#222723');
    g.addColorStop(1, '#101311');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, h * 0.68);
    g.addColorStop(0, '#efe8d5');
    g.addColorStop(1, '#cfc3a7');
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, w, h);

  // Subtle grunge grain
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 41) * w;
    const y = hash2(i, 42) * h;
    ctx.fillStyle = isCustom ? 'rgba(255,245,220,0.03)' : 'rgba(55,40,20,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Border frame
  ctx.strokeStyle = isCustom ? accentHex : card.stamps.length > 0 ? '#b68630' : '#857960';
  ctx.lineWidth = isCustom ? 8 : 5;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  if (isCustom) {
    ctx.strokeStyle = 'rgba(235, 224, 198, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, w - 40, h - 40);
  }

  const inkColor = isCustom ? accentHex : isRed ? '#a81c22' : '#181714';

  // Top-left index
  ctx.fillStyle = inkColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '800 58px "Barlow Condensed", sans-serif';
  ctx.fillText(card.rank, 26, 22);
  ctx.font = '700 38px serif';
  ctx.fillText(suitChar, 28, 82);

  // Bottom-right inverted index
  ctx.save();
  ctx.translate(w - 26, h - 22);
  ctx.rotate(Math.PI);
  ctx.fillStyle = inkColor;
  ctx.font = '800 44px "Barlow Condensed", sans-serif';
  ctx.fillText(card.rank, 0, 0);
  ctx.restore();

  // Center motif
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (isCustom) {
    // Decorative emblem ring
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, 62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.font = '800 66px "Barlow Condensed", sans-serif';
    ctx.fillText(card.rank, w * 0.5, h * 0.44);

    ctx.fillStyle = '#f2ead6';
    ctx.font = '800 34px "Barlow Condensed", sans-serif';
    ctx.fillText(meta.name.toUpperCase(), w * 0.5, h * 0.65);

    // Bold Balatro tag bar
    ctx.fillStyle = 'rgba(8, 10, 8, 0.85)';
    ctx.fillRect(36, h * 0.72, w - 72, 42);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2;
    ctx.strokeRect(36, h * 0.72, w - 72, 42);

    ctx.fillStyle = accentHex;
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.fillText(meta.shortTag, w * 0.5, h * 0.72 + 22);
  } else {
    ctx.fillStyle = inkColor;
    ctx.font = '700 132px serif';
    ctx.fillText(suitChar, w * 0.5, h * 0.5);
  }

  // Stamp seals along top-right & bottom-left
  card.stamps.forEach((stamp, idx) => {
    const sMeta = STAMP_CATALOG[stamp];
    const bg =
      sMeta.accent === 'crimson'
        ? '#451216'
        : sMeta.accent === 'phosphor'
          ? '#152b19'
          : '#3a270c';
    const fg =
      sMeta.accent === 'crimson'
        ? '#f59fa3'
        : sMeta.accent === 'phosphor'
          ? '#a8dca2'
          : '#f4ca78';
    const bx = w - 122;
    const by = 26 + idx * 42;
    ctx.fillStyle = bg;
    ctx.fillRect(bx, by, 96, 34);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(bx, by, 96, 34);
    ctx.fillStyle = fg;
    ctx.font = '700 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sMeta.badge, bx + 48, by + 18);
  });

  return configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false);
}

/**
 * Procedural occult antique brass-eye card back.
 * If `markedCard` is visible through the back, paints glowing green ink bleed right on the back!
 */
export function createCardBackTexture(
  anisotropy: number,
  markedCard?: CardInstance
): THREE.CanvasTexture {
  const w = 320;
  const h = 448;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181612';
  ctx.fillRect(0, 0, w, h);

  // Outer weathered brass border
  ctx.strokeStyle = '#7c6538';
  ctx.lineWidth = 7;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = '#473c26';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  // Diamond lattice filigree
  ctx.strokeStyle = 'rgba(155, 126, 68, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2, 34);
  ctx.lineTo(w - 34, h / 2);
  ctx.lineTo(w / 2, h - 34);
  ctx.lineTo(34, h / 2);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w / 2, 74);
  ctx.lineTo(w - 64, h / 2);
  ctx.lineTo(w / 2, h - 74);
  ctx.lineTo(64, h / 2);
  ctx.closePath();
  ctx.stroke();

  // Central occult brass eye
  ctx.strokeStyle = '#b4924c';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.28, h * 0.5);
  ctx.quadraticCurveTo(w * 0.5, h * 0.38, w * 0.72, h * 0.5);
  ctx.quadraticCurveTo(w * 0.5, h * 0.62, w * 0.28, h * 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#b4924c';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 9, 0, Math.PI * 2);
  ctx.fill();

  // If Marked / X-Ray, bleed rank right through the back!
  if (markedCard && isCardMarkedVisible(markedCard)) {
    ctx.fillStyle = 'rgba(9, 22, 12, 0.78)';
    ctx.fillRect(36, 122, w - 72, 204);
    ctx.strokeStyle = '#92cf8b';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 122, w - 72, 204);

    ctx.fillStyle = '#92cf8b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.fillText('MARKED BACK', w * 0.5, 154);

    ctx.fillStyle = '#d3f2ce';
    ctx.font = '800 96px "Barlow Condensed", sans-serif';
    ctx.fillText(`${markedCard.rank}${SUIT_SYMBOLS[markedCard.suit]}`, w * 0.5, 238);
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy, false);
}

/**
 * Live 3D CRT Monitor screen canvas controller mounted directly on the table!
 */
export class CrtDisplayController {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;

  constructor(anisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 384;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = configureColorTexture(new THREE.CanvasTexture(this.canvas), anisotropy, false);
  }

  public update(state: RunState, glitchIntensity = 0): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Deep phosphor monitor background
    ctx.fillStyle = '#090d09';
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.5, h * 0.5, 24, w * 0.5, h * 0.5, w * 0.65);
    glow.addColorStop(0, glitchIntensity > 0.2 ? 'rgba(180, 36, 40, 0.28)' : 'rgba(216, 154, 60, 0.14)');
    glow.addColorStop(1, 'rgba(4, 6, 4, 0.96)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const quotaMet = state.chips >= state.debtQuota;
    const primaryAmber = '#e5a847';
    const phosphorGreen = '#95cc8d';
    const crimson = '#e85258';

    // Top status strip
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = primaryAmber;
    ctx.fillText(`ROUND ${state.cycle}`, 26, 22);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#c8bfa8';
    ctx.fillText(`HAND ${state.handInCycle} / ${state.handsPerCycle}`, w - 26, 22);

    ctx.strokeStyle = 'rgba(229, 168, 71, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(26, 56);
    ctx.lineTo(w - 26, 56);
    ctx.stroke();

    // Bankroll & Debt Quota big tabular figures
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9b9482';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText('BANKROLL', 26, 72);

    ctx.fillStyle = quotaMet ? phosphorGreen : '#f0e8d4';
    ctx.font = '800 64px "Barlow Condensed", sans-serif';
    ctx.fillText(`$${state.chips.toLocaleString()}`, 26, 94);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#9b9482';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText('DEBT QUOTA', w - 26, 72);

    ctx.fillStyle = primaryAmber;
    ctx.font = '800 58px "Barlow Condensed", sans-serif';
    ctx.fillText(`$${state.debtQuota.toLocaleString()}`, w - 26, 98);

    // Phosphor quota bar
    const pct = Math.min(1, state.chips / Math.max(1, state.debtQuota));
    ctx.fillStyle = '#19201a';
    ctx.fillRect(26, 170, w - 52, 18);
    ctx.fillStyle = quotaMet ? phosphorGreen : primaryAmber;
    ctx.fillRect(26, 170, Math.round((w - 52) * pct), 18);

    // Live hand pot / multiplier / result readout
    const pEval = evaluateHand(state.playerHand, { isPlayer: true });
    ctx.fillStyle = '#111712';
    ctx.fillRect(26, 206, w - 52, 92);
    ctx.strokeStyle =
      state.phase === 'HAND_RESULT' && state.lastResolution
        ? state.lastResolution.netChips > 0
          ? phosphorGreen
          : state.lastResolution.outcome === 'PUSH'
            ? '#888270'
            : crimson
        : 'rgba(229, 168, 71, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 206, w - 52, 92);

    ctx.textAlign = 'center';
    if (state.phase === 'GAME_OVER') {
      ctx.fillStyle = crimson;
      ctx.font = '800 44px "Barlow Condensed", sans-serif';
      ctx.fillText('VITALS FLATLINED', w * 0.5, 224);
      ctx.font = '600 19px "IBM Plex Mono", monospace';
      ctx.fillText(`REACHED ROUND ${state.cycle}`, w * 0.5, 272);
    } else if (state.phase === 'BENCH') {
      ctx.fillStyle = phosphorGreen;
      ctx.font = '800 40px "Barlow Condensed", sans-serif';
      ctx.fillText('RIG DEPLOYED', w * 0.5, 224);
      ctx.fillStyle = '#c8bfa8';
      ctx.font = '600 18px "IBM Plex Mono", monospace';
      ctx.fillText('RIG SHOE · SLAM RED BUTTON', w * 0.5, 270);
    } else if (state.phase === 'HAND_RESULT' && state.lastResolution) {
      ctx.fillStyle =
        state.lastResolution.netChips > 0
          ? phosphorGreen
          : state.lastResolution.outcome === 'PUSH'
            ? '#e8e0cc'
            : crimson;
      ctx.font = '800 38px "Barlow Condensed", sans-serif';
      ctx.fillText(state.lastResolution.headline, w * 0.5, 218);
      ctx.font = '600 18px "IBM Plex Mono", monospace';
      ctx.fillText(state.lastResolution.subline.slice(0, 38), w * 0.5, 266);
    } else {
      ctx.fillStyle = primaryAmber;
      ctx.font = '800 38px "Barlow Condensed", sans-serif';
      const multStr = pEval.payoutMultiplier > 1 ? ` · ×${pEval.payoutMultiplier}` : '';
      ctx.fillText(`POT $${state.currentWager}${multStr}`, w * 0.5, 218);

      ctx.fillStyle = '#c8bfa8';
      ctx.font = '600 18px "IBM Plex Mono", monospace';
      const handInfo =
        state.playerHand.length > 0
          ? `YOU: ${pEval.displayLabel} · SLEEVE: ${state.sleeveCards.length}`
          : `MIN ANTE $${state.minAnte} · SHOE: ${state.drawPile.length}`;
      ctx.fillText(handInfo, w * 0.5, 266);
    }

    // Bottom house curse line
    const curse = HOUSE_CURSES[state.activeCurse];
    ctx.textAlign = 'left';
    ctx.fillStyle = state.activeCurse === 'NONE' ? '#8c887a' : '#e08952';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText(
      state.activeCurse === 'NONE' ? 'RULES: STANDARD' : `CURSE: ${curse.name.toUpperCase()}`,
      26,
      324
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = quotaMet ? phosphorGreen : '#c7bfa8';
    ctx.fillText(quotaMet ? 'QUOTA MET' : `NEED $${state.debtQuota - state.chips}`, w - 26, 324);

    // Scanlines etched right on the CRT glass
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5);
    }

    // Glitch static bar if shocked
    if (glitchIntensity > 0.15) {
      ctx.fillStyle = 'rgba(232, 82, 88, 0.35)';
      ctx.fillRect(0, Math.floor(Math.random() * h), w, 24);
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
