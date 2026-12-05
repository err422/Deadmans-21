import * as THREE from 'three';
import { ARCHETYPE_CATALOG, IS_RED_SUIT, STAMP_CATALOG, SUIT_SYMBOLS } from '../game/catalog';
import { isCardMarkedVisible } from '../game/evaluator';
import type { CardInstance, CardStamp, Suit } from '../game/types';

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function configureColorTexture(tex: THREE.CanvasTexture, anisotropy: number): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function configureDataTexture(tex: THREE.CanvasTexture): THREE.CanvasTexture {
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a physical rounded-corner 3D playing card mesh with layered paper edge thickness
 * and subtle organic cardstock curl + corner dog-ear warp.
 * Material groups:
 *   0 = cream/aged layered paper edge rim
 *   1 = front card face (+Y)
 *   2 = back card surface (-Y)
 */
export function createRemodeledCardGeometry(
  curlAmount = 0.0022,
  dogEarCorner: -1 | 0 | 1 = 1
): THREE.BufferGeometry {
  const w = 0.165;
  const d = 0.232;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const r = 0.0135;
  const thick = 0.0042;
  const halfT = thick * 0.5;

  // Build rounded rectangle contour in XZ (clockwise when viewed from +Y)
  const perimeter: [number, number][] = [];
  const cornerSteps = 4;
  const corners: [number, number, number, number][] = [
    [hw - r, -hd + r, -Math.PI * 0.5, 0],
    [hw - r, hd - r, 0, Math.PI * 0.5],
    [-hw + r, hd - r, Math.PI * 0.5, Math.PI],
    [-hw + r, -hd + r, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cz, a0, a1] of corners) {
    for (let s = 0; s <= cornerSteps; s++) {
      const a = a0 + ((a1 - a0) * s) / cornerSteps;
      perimeter.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }

  // Subtle organic paper bend height offset as a function of normalized (nx, nz) in [-1, 1]
  const bendY = (x: number, z: number): number => {
    const nx = x / hw;
    const nz = z / hd;
    // Gentle card bow (center sits ~1-2mm slightly arched like real handled cardstock)
    let y = (1 - nx * nx * 0.65 - nz * nz * 0.35) * curlAmount;
    // Subtle corner dog-ear bend on one corner
    if (dogEarCorner !== 0) {
      const dx = dogEarCorner > 0 ? Math.max(0, nx - 0.52) : Math.max(0, -nx - 0.52);
      const dz = Math.max(0, nz - 0.55);
      y += dx * dz * curlAmount * 4.2;
    }
    return y;
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const edgeIndices: number[] = [];
  const topIndices: number[] = [];
  const botIndices: number[] = [];

  // 1. Subdivided top (+Y) and bottom (-Y) faces using ring interpolation from center to perimeter
  //    so curl/bend is smooth across the face without faceted creases!
  const rings = 4;
  const pCount = perimeter.length;

  const buildCap = (isTop: boolean) => {
    const baseIdx = positions.length / 3;
    const ny = isTop ? 1 : -1;
    const yOff = isTop ? halfT : -halfT;

    // Center vertex
    positions.push(0, yOff + bendY(0, 0), 0);
    normals.push(0, ny, 0);
    uvs.push(0.5, 0.5);

    // Concentric rings out to rounded perimeter
    for (let ring = 1; ring <= rings; ring++) {
      const t = ring / rings;
      for (let i = 0; i < pCount; i++) {
        const px = perimeter[i][0] * t;
        const pz = perimeter[i][1] * t;
        positions.push(px, yOff + bendY(px, pz), pz);
        normals.push(0, ny, 0);
        const uRaw = px / w + 0.5;
        const vRaw = 1 - (pz / d + 0.5);
        uvs.push(isTop ? uRaw : 1 - uRaw, vRaw);
      }
    }

    const target = isTop ? topIndices : botIndices;
    // Center fan
    for (let i = 0; i < pCount; i++) {
      const next = (i + 1) % pCount;
      const a = baseIdx;
      const b = baseIdx + 1 + i;
      const c = baseIdx + 1 + next;
      if (isTop) {
        target.push(a, c, b);
      } else {
        target.push(a, b, c);
      }
    }
    // Outer ring quads
    for (let ring = 1; ring < rings; ring++) {
      const r0 = baseIdx + 1 + (ring - 1) * pCount;
      const r1 = baseIdx + 1 + ring * pCount;
      for (let i = 0; i < pCount; i++) {
        const next = (i + 1) % pCount;
        const a = r0 + i;
        const b = r0 + next;
        const c = r1 + next;
        const dd = r1 + i;
        if (isTop) {
          target.push(a, b, c, a, c, dd);
        } else {
          target.push(a, c, b, a, dd, c);
        }
      }
    }
  };

  buildCap(true);
  buildCap(false);

  // 2. Layered cardstock rim edge connecting top and bottom perimeters
  const edgeBase = positions.length / 3;
  for (let i = 0; i < pCount; i++) {
    const [px, pz] = perimeter[i];
    const [nx0, nz0] = perimeter[(i + 1) % pCount];
    const dx = nx0 - px;
    const dz = nz0 - pz;
    const len = Math.hypot(dx, dz) || 1;
    const outX = dz / len;
    const outZ = -dx / len;
    const by = bendY(px, pz);

    positions.push(px, halfT + by, pz);
    normals.push(outX, 0, outZ);
    uvs.push(i / pCount, 1);

    positions.push(px, -halfT + by, pz);
    normals.push(outX, 0, outZ);
    uvs.push(i / pCount, 0);
  }
  for (let i = 0; i < pCount; i++) {
    const next = (i + 1) % pCount;
    const t0 = edgeBase + i * 2;
    const b0 = t0 + 1;
    const t1 = edgeBase + next * 2;
    const b1 = t1 + 1;
    edgeIndices.push(t0, t1, b1, t0, b1, b0);
  }

  const allIndices = [...edgeIndices, ...topIndices, ...botIndices];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(allIndices);
  geo.addGroup(0, edgeIndices.length, 0);
  geo.addGroup(edgeIndices.length, topIndices.length, 1);
  geo.addGroup(edgeIndices.length + topIndices.length, botIndices.length, 2);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// CRISP VECTOR SUIT PIP RENDERER (Zero blurry system-font emoji/glyph drift)
// ---------------------------------------------------------------------------

function drawSuitPip(
  ctx: CanvasRenderingContext2D,
  suit: Suit,
  cx: number,
  cy: number,
  size: number,
  color: string,
  inverted = false
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (inverted) ctx.rotate(Math.PI);
  ctx.fillStyle = color;

  const s = size * 0.5;
  ctx.beginPath();
  if (suit === 'DIAMONDS') {
    ctx.moveTo(0, -s * 1.12);
    ctx.quadraticCurveTo(s * 0.35, -s * 0.32, s * 0.88, 0);
    ctx.quadraticCurveTo(s * 0.35, s * 0.32, 0, s * 1.12);
    ctx.quadraticCurveTo(-s * 0.35, s * 0.32, -s * 0.88, 0);
    ctx.quadraticCurveTo(-s * 0.35, -s * 0.32, 0, -s * 1.12);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'HEARTS') {
    ctx.moveTo(0, s * 1.02);
    ctx.bezierCurveTo(-s * 1.15, s * 0.28, -s * 1.05, -s * 0.92, -s * 0.45, -s * 0.92);
    ctx.bezierCurveTo(-s * 0.12, -s * 0.92, 0, -s * 0.58, 0, -s * 0.42);
    ctx.bezierCurveTo(0, -s * 0.58, s * 0.12, -s * 0.92, s * 0.45, -s * 0.92);
    ctx.bezierCurveTo(s * 1.05, -s * 0.92, s * 1.15, s * 0.28, 0, s * 1.02);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'SPADES') {
    ctx.moveTo(0, -s * 1.08);
    ctx.bezierCurveTo(s * 1.08, -s * 0.15, s * 1.02, s * 0.68, s * 0.44, s * 0.68);
    ctx.bezierCurveTo(s * 0.2, s * 0.68, s * 0.08, s * 0.52, s * 0.08, s * 0.42);
    ctx.lineTo(s * 0.26, s * 1.04);
    ctx.lineTo(-s * 0.26, s * 1.04);
    ctx.lineTo(-s * 0.08, s * 0.42);
    ctx.bezierCurveTo(-s * 0.08, s * 0.52, -s * 0.2, s * 0.68, -s * 0.44, s * 0.68);
    ctx.bezierCurveTo(-s * 1.02, s * 0.68, -s * 1.08, -s * 0.15, 0, -s * 1.08);
    ctx.closePath();
    ctx.fill();
  } else {
    // CLUBS: 3 clover lobes + tapered stem
    const r = s * 0.44;
    ctx.arc(0, -s * 0.46, r, 0, Math.PI * 2);
    ctx.arc(-s * 0.46, s * 0.16, r, 0, Math.PI * 2);
    ctx.arc(s * 0.46, s * 0.16, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, s * 0.1);
    ctx.lineTo(s * 0.1, s * 0.1);
    ctx.lineTo(s * 0.28, s * 1.02);
    ctx.lineTo(-s * 0.28, s * 1.02);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Authentic playing-card pip coordinate grids (nx in [-1, 1], ny in [-1, 1], inverted)
const PIP_LAYOUTS: Record<string, [number, number, boolean][]> = {
  '2': [
    [0, -0.78, false],
    [0, 0.78, true],
  ],
  '3': [
    [0, -0.78, false],
    [0, 0, false],
    [0, 0.78, true],
  ],
  '4': [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  '5': [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [0, 0, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  '6': [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [-0.56, 0, false],
    [0.56, 0, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  '7': [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [0, -0.39, false],
    [-0.56, 0, false],
    [0.56, 0, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  '8': [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [0, -0.39, false],
    [-0.56, 0, false],
    [0.56, 0, false],
    [0, 0.39, true],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  '9': [
    [-0.58, -0.82, false],
    [0.58, -0.82, false],
    [-0.58, -0.28, false],
    [0.58, -0.28, false],
    [0, 0, false],
    [-0.58, 0.28, true],
    [0.58, 0.28, true],
    [-0.58, 0.82, true],
    [0.58, 0.82, true],
  ],
  '10': [
    [-0.58, -0.82, false],
    [0.58, -0.82, false],
    [0, -0.55, false],
    [-0.58, -0.28, false],
    [0.58, -0.28, false],
    [-0.58, 0.28, true],
    [0.58, 0.28, true],
    [0, 0.55, true],
    [-0.58, 0.82, true],
    [0.58, 0.82, true],
  ],
};

// ---------------------------------------------------------------------------
// EERIE ENGRAVED WOODCUT COURT PORTRAITS (J, Q, K) & ORNATE ACES
// ---------------------------------------------------------------------------

function drawWoodcutCourtFace(
  ctx: CanvasRenderingContext2D,
  rank: 'J' | 'Q' | 'K',
  suit: Suit,
  w: number,
  h: number,
  inkColor: string
): void {
  const fx = 76;
  const fy = 74;
  const fw = w - 152;
  const fh = h - 148;

  // Inner antique woodcut court frame
  ctx.fillStyle = 'rgba(28, 24, 18, 0.08)';
  ctx.fillRect(fx, fy, fw, fh);
  ctx.strokeStyle = '#4a3d2a';
  ctx.lineWidth = 3;
  ctx.strokeRect(fx, fy, fw, fh);
  ctx.strokeStyle = 'rgba(138, 108, 56, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(fx + 6, fy + 6, fw - 12, fh - 12);

  // Subtle woodcut horizontal line engraving background inside court box
  ctx.strokeStyle = 'rgba(32, 26, 18, 0.14)';
  ctx.lineWidth = 1;
  for (let y = fy + 10; y < fy + fh - 10; y += 5) {
    ctx.beginPath();
    ctx.moveTo(fx + 8, y);
    ctx.lineTo(fx + fw - 8, y);
    ctx.stroke();
  }

  // Draw mirrored upper and lower half-bust portraits
  const drawHalfBust = (flip: boolean) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx + 6, fy + 6, fw - 12, fh - 12);
    ctx.clip();

    ctx.translate(w * 0.5, h * 0.5);
    if (flip) ctx.rotate(Math.PI);

    // Mantle / shoulders cloak
    ctx.fillStyle = inkColor;
    ctx.beginPath();
    ctx.moveTo(-78, 10);
    ctx.quadraticCurveTo(-68, -46, -24, -58);
    ctx.lineTo(24, -58);
    ctx.quadraticCurveTo(68, -46, 78, 10);
    ctx.closePath();
    ctx.fill();

    // Engraved tunic collar / rib hatching
    ctx.strokeStyle = '#e7ddc3';
    ctx.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 11, -52);
      ctx.lineTo(i * 15, 4);
      ctx.stroke();
    }
    // Tarnished gold trim V-collar
    ctx.strokeStyle = '#b98b3c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-30, -55);
    ctx.lineTo(0, -14);
    ctx.lineTo(30, -55);
    ctx.stroke();

    // Pale gaunt woodcut head
    ctx.fillStyle = '#e8dec5';
    ctx.strokeStyle = '#181512';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, -96, 26, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cheekbone engraving lines
    ctx.strokeStyle = 'rgba(24, 20, 16, 0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-18, -86);
    ctx.lineTo(-9, -76);
    ctx.moveTo(18, -86);
    ctx.lineTo(9, -76);
    ctx.stroke();

    // Hollow sunken dark eye sockets (eerie woodcut dread)
    ctx.fillStyle = '#14110f';
    ctx.beginPath();
    ctx.ellipse(-9, -98, 6.2, 4.2, -0.14, 0, Math.PI * 2);
    ctx.ellipse(9, -98, 6.2, 4.2, 0.14, 0, Math.PI * 2);
    ctx.fill();
    // Tiny hollow pinprick pupils
    ctx.fillStyle = '#e6dec9';
    ctx.fillRect(-9.8, -98.8, 2, 2);
    ctx.fillRect(8.2, -98.8, 2, 2);

    // Narrow nose & grimace line
    ctx.strokeStyle = '#181512';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -96);
    ctx.lineTo(-2, -84);
    ctx.lineTo(2, -84);
    ctx.moveTo(-10, -75);
    ctx.quadraticCurveTo(0, -78, 10, -75);
    ctx.stroke();

    // Distinct Crown / Headgear & Weapon per Court Rank
    if (rank === 'K') {
      // Jagged cracked skeletal monarch crown + vertical sword blade
      ctx.fillStyle = '#b98b3c';
      ctx.strokeStyle = '#181512';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-28, -124);
      ctx.lineTo(-32, -152);
      ctx.lineTo(-14, -138);
      ctx.lineTo(0, -160);
      ctx.lineTo(14, -138);
      ctx.lineTo(32, -152);
      ctx.lineTo(28, -124);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Woodcut beard lines
      ctx.strokeStyle = '#1a1714';
      ctx.lineWidth = 1.7;
      for (let b = -14; b <= 14; b += 4) {
        ctx.beginPath();
        ctx.moveTo(b, -72);
        ctx.lineTo(b * 0.8, -56);
        ctx.stroke();
      }
      // Iron sword held on right
      ctx.strokeStyle = '#33302b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(54, -22);
      ctx.lineTo(54, -148);
      ctx.moveTo(42, -48);
      ctx.lineTo(66, -48);
      ctx.stroke();
    } else if (rank === 'Q') {
      // Veiled widow-queen pointed tiara + black thorny rose
      ctx.fillStyle = '#1b1815';
      ctx.beginPath();
      ctx.moveTo(-36, -64);
      ctx.quadraticCurveTo(-38, -130, 0, -136);
      ctx.quadraticCurveTo(38, -130, 36, -64);
      ctx.lineTo(25, -80);
      ctx.quadraticCurveTo(22, -122, 0, -124);
      ctx.quadraticCurveTo(-22, -122, -25, -80);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#c49644';
      ctx.strokeStyle = '#181512';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, -126);
      ctx.lineTo(-12, -148);
      ctx.lineTo(0, -158);
      ctx.lineTo(12, -148);
      ctx.lineTo(22, -126);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Thorny rose held on right
      ctx.strokeStyle = '#181512';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(52, -14);
      ctx.lineTo(48, -94);
      ctx.stroke();
      ctx.fillStyle = '#9e1c22';
      ctx.beginPath();
      ctx.arc(48, -98, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // JACK: Crooked iron knave cap + notched halberd blade
      ctx.fillStyle = inkColor;
      ctx.strokeStyle = '#181512';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-32, -122);
      ctx.quadraticCurveTo(-6, -158, 36, -138);
      ctx.lineTo(26, -120);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Halberd pole & axe head on left
      ctx.strokeStyle = '#292520';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-54, -10);
      ctx.lineTo(-54, -156);
      ctx.stroke();
      ctx.fillStyle = '#5c5850';
      ctx.beginPath();
      ctx.moveTo(-54, -144);
      ctx.quadraticCurveTo(-28, -132, -54, -110);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Small suit emblem inside court corner
    drawSuitPip(ctx, suit, -58, -152, 24, inkColor, false);

    ctx.restore();
  };

  drawHalfBust(false);
  drawHalfBust(true);

  // Diagonal engraved waist sash dividing upper and lower portrait cleanly
  ctx.strokeStyle = '#4a3d2a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(fx, h * 0.5 + 16);
  ctx.lineTo(fx + fw, h * 0.5 - 16);
  ctx.stroke();
  ctx.strokeStyle = '#c49644';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(fx, h * 0.5 + 12);
  ctx.lineTo(fx + fw, h * 0.5 - 20);
  ctx.stroke();
}

function drawOrnateAce(
  ctx: CanvasRenderingContext2D,
  suit: Suit,
  w: number,
  h: number,
  inkColor: string
): void {
  const cx = w * 0.5;
  const cy = h * 0.5;

  // Fine engraved radiating sun/tarot lines behind centerpiece
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(138, 108, 56, 0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 62, Math.sin(a) * 62);
    ctx.lineTo(Math.cos(a) * (i % 2 === 0 ? 114 : 90), Math.sin(a) * (i % 2 === 0 ? 114 : 90));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Giant centerpiece suit
  drawSuitPip(ctx, suit, cx, cy, 138, inkColor, false);

  // Occult brass eye etched inside the Ace centerpiece
  ctx.save();
  ctx.translate(cx, cy + (suit === 'SPADES' ? 4 : -4));
  ctx.strokeStyle = '#e7ddc3';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.quadraticCurveTo(0, -18, 26, 0);
  ctx.quadraticCurveTo(0, 18, -26, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e7ddc3';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (suit === 'SPADES') {
    ctx.fillStyle = '#5c4e38';
    ctx.font = '700 15px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOUSE OF DEBT · TABLE 04', cx, h * 0.78);
  }
}

// ---------------------------------------------------------------------------
// ALL 11 BESPOKE HAND-DRAWN OCCULT HORROR ANOMALY ILLUSTRATIONS
// ---------------------------------------------------------------------------

function drawAnomalyIllustration(
  ctx: CanvasRenderingContext2D,
  archetype: Exclude<CardInstance['archetype'], 'STANDARD'>,
  cx: number,
  cy: number,
  accentHex: string
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle recessed engraved illustration vignette medallion
  const medGrad = ctx.createRadialGradient(0, 0, 14, 0, 0, 118);
  medGrad.addColorStop(0, 'rgba(255, 240, 210, 0.08)');
  medGrad.addColorStop(0.75, 'rgba(10, 12, 10, 0.35)');
  medGrad.addColorStop(1, 'rgba(6, 7, 6, 0)');
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();

  switch (archetype) {
    case 'PARASITE': {
      // Tarnished notched coin being coiled and bitten by a segmented pale leech/worm
      ctx.strokeStyle = '#b48f48';
      ctx.fillStyle = '#3a2f1a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 4, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(230, 198, 120, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 4, 44, 0, Math.PI * 2);
      ctx.stroke();

      // Coiled segmented pale-green parasite body weaving in front & behind coin
      const segs = 16;
      for (let i = 0; i < segs; i++) {
        const t = i / (segs - 1);
        const ang = -Math.PI * 0.85 + t * Math.PI * 2.15;
        const rad = 36 + Math.sin(t * Math.PI * 2) * 28;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad * 0.82;
        const sr = 12 + Math.sin(t * Math.PI) * 7;

        ctx.fillStyle = i % 2 === 0 ? '#87b881' : '#5e885b';
        ctx.strokeStyle = '#0e140e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(px, py, sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Toothed circular leech maw biting top edge
      ctx.fillStyle = '#180c0d';
      ctx.strokeStyle = '#b9e3b2';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(38, -36, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#efe6d0';
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(38 + Math.cos(a) * 15, -36 + Math.sin(a) * 15);
        ctx.lineTo(38 + Math.cos(a + 0.16) * 8, -36 + Math.sin(a + 0.16) * 8);
        ctx.lineTo(38 + Math.cos(a - 0.16) * 8, -36 + Math.sin(a - 0.16) * 8);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'HOLLOW_ZERO': {
      // Pitch-black void eclipse ring with skeletal pale fingers clawing out over the rim
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 66, Math.sin(a) * 66);
        ctx.lineTo(Math.cos(a) * (88 + (i % 3) * 10), Math.sin(a) * (88 + (i % 3) * 10));
        ctx.stroke();
      }
      ctx.fillStyle = '#040605';
      ctx.strokeStyle = '#c2f0bc';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 64, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 5 gaunt skeletal fingers reaching out of the black void gripping the bottom-right rim
      const fingerAngles = [0.25, 0.52, 0.8, 1.08, 1.38];
      for (const a of fingerAngles) {
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = '#dcd3bc';
        ctx.strokeStyle = '#090b09';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(42, -5, 42, 10, 4);
        ctx.fill();
        ctx.stroke();
        // Knuckle notch
        ctx.beginPath();
        ctx.moveTo(62, -5);
        ctx.lineTo(62, 5);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'CHAIN_FOUR': {
      // Four carved bone-white tally scratches bound diagonally behind heavy rusted iron chain links
      ctx.strokeStyle = '#e5dcc5';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (let i = -1.5; i <= 1.5; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 22 - 8, -74);
        ctx.lineTo(i * 22 + 8, 74);
        ctx.stroke();
      }

      // Heavy diagonal rusted iron chain links
      ctx.save();
      ctx.rotate(-0.55);
      for (let k = -2; k <= 2; k++) {
        const x = k * 42;
        ctx.strokeStyle = '#0b0c0a';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.roundRect(x - 24, -14, 48, 28, 13);
        ctx.stroke();

        ctx.strokeStyle = k % 2 === 0 ? '#d89a3c' : '#8b6a35';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.roundRect(x - 24, -14, 48, 28, 13);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'TWIN_SPLIT': {
      // Split dual-aspect cracked porcelain mask stitched vertically down the center
      // Left half (bone ivory, calm closed eye)
      ctx.fillStyle = '#e8dfc9';
      ctx.strokeStyle = '#121311';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 62, 82, 0, Math.PI * 0.5, Math.PI * 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Right half (tarnished amber-bronze, wide manic eye & grin)
      ctx.fillStyle = '#b98432';
      ctx.beginPath();
      ctx.ellipse(0, 0, 62, 82, 0, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Left hollow calm eye + tear
      ctx.fillStyle = '#0d0f0d';
      ctx.beginPath();
      ctx.ellipse(-25, -16, 15, 7, 0.15, 0, Math.PI * 2);
      ctx.fill();

      // Right staring eye + crimson pinpoint
      ctx.fillStyle = '#0d0f0d';
      ctx.beginPath();
      ctx.ellipse(25, -18, 15, 13, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8b354';
      ctx.beginPath();
      ctx.arc(25, -18, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Split mouth: solemn left, jagged smile right
      ctx.strokeStyle = '#0d0f0d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-34, 34);
      ctx.quadraticCurveTo(-18, 42, 0, 32);
      ctx.quadraticCurveTo(22, 18, 38, 42);
      ctx.stroke();

      // Vertical jagged center stitches
      ctx.strokeStyle = '#090a09';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -82);
      ctx.lineTo(0, 82);
      ctx.stroke();
      for (let sy = -64; sy <= 64; sy += 22) {
        ctx.beginPath();
        ctx.moveTo(-10, sy - 4);
        ctx.lineTo(10, sy + 4);
        ctx.stroke();
      }
      break;
    }

    case 'LEAD_WEIGHT': {
      // Taut top chain + heavy cracked cast-iron foundry "12" weight block
      ctx.strokeStyle = '#9e9788';
      ctx.lineWidth = 5;
      for (let y = -102; y <= -54; y += 20) {
        ctx.beginPath();
        ctx.roundRect(-8, y, 16, 22, 7);
        ctx.stroke();
      }
      // Top iron handle ring
      ctx.strokeStyle = '#7c766c';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, -44, 20, Math.PI, 0);
      ctx.stroke();

      // Heavy trapezoidal lead block
      ctx.fillStyle = '#2d3130';
      ctx.strokeStyle = '#c94c51';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-46, -34);
      ctx.lineTo(46, -34);
      ctx.lineTo(68, 68);
      ctx.lineTo(-68, 68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Stamped sunken "12"
      ctx.fillStyle = '#e3555b';
      ctx.font = '800 68px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('12', 0, 22);

      // Impact fractures beneath weight
      ctx.strokeStyle = 'rgba(227, 85, 91, 0.65)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-78, 76);
      ctx.lineTo(-28, 72);
      ctx.lineTo(-42, 92);
      ctx.moveTo(78, 78);
      ctx.lineTo(24, 72);
      ctx.lineTo(48, 94);
      ctx.stroke();
      break;
    }

    case 'MIRROR': {
      // Ornate tarnished silver oval hand-mirror with radial cracks & lone watching eye
      ctx.fillStyle = '#6c685e';
      ctx.strokeStyle = '#d89a3c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, -14, 58, 72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mirror handle
      ctx.fillStyle = '#8b6a35';
      ctx.fillRect(-10, 56, 20, 46);
      ctx.strokeRect(-10, 56, 20, 46);

      // Reflective silver-slate glass surface
      const mg = ctx.createLinearGradient(-46, -70, 46, 46);
      mg.addColorStop(0, '#c8d0cc');
      mg.addColorStop(0.5, '#5b6360');
      mg.addColorStop(1, '#262b29');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(0, -14, 48, 62, 0, 0, Math.PI * 2);
      ctx.fill();

      // Unblinking watching eye inside reflection
      ctx.fillStyle = '#efe6d0';
      ctx.strokeStyle = '#141614';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-30, -14);
      ctx.quadraticCurveTo(0, -34, 30, -14);
      ctx.quadraticCurveTo(0, 6, -30, -14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a81c22';
      ctx.beginPath();
      ctx.arc(0, -14, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#080908';
      ctx.beginPath();
      ctx.arc(0, -14, 5, 0, Math.PI * 2);
      ctx.fill();

      // Jagged spiderweb glass fracture lines
      ctx.strokeStyle = '#090b0a';
      ctx.lineWidth = 2.6;
      const shards: [number, number][] = [
        [-44, -46],
        [44, -50],
        [46, 12],
        [-38, 34],
        [10, 44],
        [-12, -72],
      ];
      for (const [sx, sy] of shards) {
        ctx.beginPath();
        ctx.moveTo(8, -22);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }
      break;
    }

    case 'GILDED_SEVEN': {
      // Radiant occult gold-leaf sunburst framing an ornate embossed numeral 7
      ctx.strokeStyle = '#e8b354';
      ctx.lineWidth = 3;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const rOut = i % 2 === 0 ? 96 : 68;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 34, Math.sin(a) * 34);
        ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        ctx.stroke();
      }
      ctx.fillStyle = '#2d220d';
      ctx.strokeStyle = '#f3cc7a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f4cb77';
      ctx.font = '800 94px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('7', 0, 5);
      break;
    }

    case 'BLOOD_ACE': {
      // Giant weeping crimson-black spade enclosing a hollow-eyed skull + arterial drips
      drawSuitPip(ctx, 'SPADES', 0, -4, 152, '#8e1218', false);

      // Pale bone skull embedded inside spade body
      ctx.fillStyle = '#ece3cc';
      ctx.strokeStyle = '#1a0608';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -16, 26, Math.PI, 0);
      ctx.lineTo(22, 6);
      ctx.lineTo(14, 24);
      ctx.lineTo(-14, 24);
      ctx.lineTo(-22, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hollow skull eye sockets + nasal cavity
      ctx.fillStyle = '#180507';
      ctx.beginPath();
      ctx.arc(-9, -12, 6.5, 0, Math.PI * 2);
      ctx.arc(9, -12, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(-4, 7);
      ctx.lineTo(4, 7);
      ctx.closePath();
      ctx.fill();

      // Arterial blood tears & lower drips
      ctx.fillStyle = '#d92128';
      const drips: [number, number, number][] = [
        [-9, -6, 28],
        [9, -6, 36],
        [-38, 36, 48],
        [34, 34, 54],
        [2, 54, 42],
      ];
      for (const [dx, dy, len] of drips) {
        ctx.beginPath();
        ctx.roundRect(dx - 3, dy, 6, len, 3);
        ctx.fill();
      }
      break;
    }

    case 'LOAN_SHARK': {
      // Serrated steel bear-trap / shark jaws clamped around crumpled bills
      // Crumpled bank note inside jaws
      ctx.fillStyle = '#62855f';
      ctx.strokeStyle = '#182417';
      ctx.lineWidth = 2.5;
      ctx.save();
      ctx.rotate(-0.14);
      ctx.fillRect(-44, -22, 88, 44);
      ctx.strokeRect(-44, -22, 88, 44);
      ctx.fillStyle = '#d8e8d2';
      ctx.font = '800 28px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$100', 0, 2);
      ctx.restore();

      // Upper & lower curved steel serrated jaws
      ctx.strokeStyle = '#d89a3c';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 12, 74, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -12, 74, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();

      // Jagged triangular steel teeth
      ctx.fillStyle = '#ece4d0';
      ctx.strokeStyle = '#151614';
      ctx.lineWidth = 2;
      for (let i = -3; i <= 3; i++) {
        const tx = i * 19;
        // Top teeth pointing down
        ctx.beginPath();
        ctx.moveTo(tx - 8, -46);
        ctx.lineTo(tx, -20);
        ctx.lineTo(tx + 8, -46);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Bottom teeth pointing up
        ctx.beginPath();
        ctx.moveTo(tx - 8, 46);
        ctx.lineTo(tx, 20);
        ctx.lineTo(tx + 8, 46);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'XRAY_JACK': {
      // Glowing phosphor-green medical radiograph bust of a crowned Jack
      ctx.fillStyle = '#07140c';
      ctx.strokeStyle = '#6cb565';
      ctx.lineWidth = 3;
      ctx.strokeRect(-72, -92, 144, 184);
      ctx.fillRect(-72, -92, 144, 184);

      // Skeletal skull & jaw radiograph
      ctx.strokeStyle = '#a4e89c';
      ctx.fillStyle = 'rgba(148, 224, 140, 0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -34, 30, Math.PI, 0);
      ctx.lineTo(24, -10);
      ctx.lineTo(16, 8);
      ctx.lineTo(-16, 8);
      ctx.lineTo(-24, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // X-ray crown outline
      ctx.beginPath();
      ctx.moveTo(-26, -58);
      ctx.lineTo(-30, -82);
      ctx.lineTo(-10, -68);
      ctx.lineTo(0, -86);
      ctx.lineTo(10, -68);
      ctx.lineTo(30, -82);
      ctx.lineTo(26, -58);
      ctx.stroke();

      // Glowing eye cavities
      ctx.fillStyle = '#061209';
      ctx.beginPath();
      ctx.arc(-11, -30, 8, 0, Math.PI * 2);
      ctx.arc(11, -30, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d8ffd4';
      ctx.beginPath();
      ctx.arc(-11, -30, 2.8, 0, Math.PI * 2);
      ctx.arc(11, -30, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Spine & glowing ribcage bars
      ctx.strokeStyle = '#97db90';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, 82);
      ctx.stroke();
      for (let r = 0; r < 4; r++) {
        const ry = 24 + r * 15;
        const rw = 44 - r * 5;
        ctx.beginPath();
        ctx.moveTo(-rw, ry);
        ctx.quadraticCurveTo(0, ry - 8, rw, ry);
        ctx.stroke();
      }
      break;
    }

    case 'SHORT_FUSE': {
      // Heavy cast-iron black-powder bomb + sizzling burning wick & orange-red sparks
      const bg = ctx.createRadialGradient(-18, -4, 8, 0, 14, 60);
      bg.addColorStop(0, '#5a5c58');
      bg.addColorStop(0.55, '#252725');
      bg.addColorStop(1, '#0e0f0e');
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#d46048';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 18, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Iron fuse collar
      ctx.fillStyle = '#3c3e3a';
      ctx.fillRect(-14, -46, 28, 16);
      ctx.strokeRect(-14, -46, 28, 16);

      // Coiled rope wick
      ctx.strokeStyle = '#cbb78c';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.bezierCurveTo(6, -78, 42, -88, 50, -60);
      ctx.stroke();

      // Burning white-amber-red spark star burst at wick tip
      ctx.save();
      ctx.translate(50, -60);
      ctx.strokeStyle = '#ff6b3d';
      ctx.lineWidth = 3.5;
      for (let s = 0; s < 10; s++) {
        const a = (s / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
        ctx.lineTo(Math.cos(a) * (s % 2 === 0 ? 28 : 16), Math.sin(a) * (s % 2 === 0 ? 28 : 16));
        ctx.stroke();
      }
      ctx.fillStyle = '#fff0a8';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// PHYSICAL CURSED STAMPS (Wax Seals, Gold Leaf Foil, Blood Smears, Ink Bleeds)
// ---------------------------------------------------------------------------

function applyPhysicalStamps(
  ctx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  stamps: CardStamp[],
  w: number,
  h: number
): void {
  if (stamps.length === 0) return;

  // 1. Surface-wide physical treatments first
  if (stamps.includes('GILDED')) {
    // Crinkled diagonal gold-leaf foil shimmer across cardstock
    ctx.save();
    const foilGrad = ctx.createLinearGradient(0, 0, w, h);
    foilGrad.addColorStop(0, 'rgba(248, 212, 118, 0.26)');
    foilGrad.addColorStop(0.28, 'rgba(255, 240, 180, 0.08)');
    foilGrad.addColorStop(0.52, 'rgba(235, 182, 74, 0.32)');
    foilGrad.addColorStop(0.76, 'rgba(255, 244, 195, 0.1)');
    foilGrad.addColorStop(1, 'rgba(218, 160, 56, 0.28)');
    ctx.fillStyle = foilGrad;
    ctx.fillRect(10, 10, w - 20, h - 20);

    // Metallic gilded corner leaf filigree
    ctx.strokeStyle = '#f2c96b';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.restore();

    // Paint glossy metallic low-roughness diagonal streaks onto roughness map!
    rCtx.fillStyle = '#383838';
    rCtx.fillRect(10, 10, w - 20, h - 20);
  }

  if (stamps.includes('PHANTOM')) {
    // Spectral pale misty ink wash around outer edges
    const mist = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.26, w * 0.5, h * 0.5, h * 0.56);
    mist.addColorStop(0, 'rgba(175, 232, 185, 0)');
    mist.addColorStop(1, 'rgba(165, 224, 178, 0.28)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);
  }

  if (stamps.includes('BLOOD')) {
    // Organic arterial blood thumbprint & smear along right border
    ctx.save();
    const smear = ctx.createRadialGradient(w - 58, h * 0.34, 4, w - 48, h * 0.36, 54);
    smear.addColorStop(0, 'rgba(130, 12, 16, 0.72)');
    smear.addColorStop(0.6, 'rgba(102, 10, 14, 0.36)');
    smear.addColorStop(1, 'rgba(90, 8, 12, 0)');
    ctx.fillStyle = smear;
    ctx.beginPath();
    ctx.ellipse(w - 48, h * 0.36, 36, 52, 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Subtle ridge lines inside blood thumbprint
    ctx.strokeStyle = 'rgba(55, 4, 6, 0.42)';
    ctx.lineWidth = 1.6;
    for (let r = 8; r <= 28; r += 5) {
      ctx.beginPath();
      ctx.ellipse(w - 52, h * 0.35, r * 0.75, r * 1.15, 0.2, 0, Math.PI * 1.6);
      ctx.stroke();
    }
    ctx.restore();

    // Wet blood has glossy low roughness
    rCtx.fillStyle = '#404040';
    rCtx.beginPath();
    rCtx.ellipse(w - 48, h * 0.36, 32, 46, 0.22, 0, Math.PI * 2);
    rCtx.fill();
  }

  // 2. Physical Wax / Ink Seals stamped along upper-right corner so player reads every stamp instantly
  stamps.forEach((stamp, idx) => {
    const sMeta = STAMP_CATALOG[stamp];
    const sx = w - 66;
    const sy = 62 + idx * 72;

    if (stamp === 'BLOOD' || stamp === 'ECHO') {
      // Raised scalloped physical sealing-wax medallion
      const isBlood = stamp === 'BLOOD';
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = isBlood ? '#881016' : '#8a5d16';
      ctx.strokeStyle = isBlood ? '#3a0608' : '#3a2408';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const rad = 30 + (i % 2 === 0 ? 4 : -1) + (hash2(i, idx + 3) - 0.5) * 3;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner stamped wax depression ring
      ctx.strokeStyle = isBlood ? '#f49ca1' : '#f7d586';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = isBlood ? '#ffe2e4' : '#fff0c8';
      ctx.font = '800 17px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sMeta.badge, 0, 1);
      ctx.restore();

      // Wax seal is glossy on roughness map
      rCtx.fillStyle = '#363636';
      rCtx.beginPath();
      rCtx.arc(sx, sy, 31, 0, Math.PI * 2);
      rCtx.fill();
    } else {
      // Angled distressed rubber-ink / gold-foil stamp seal
      ctx.save();
      ctx.translate(sx - 6, sy);
      ctx.rotate(-0.14 + idx * 0.08);
      const bg =
        sMeta.accent === 'phosphor' ? 'rgba(14, 36, 18, 0.9)' : 'rgba(54, 36, 10, 0.92)';
      const fg = sMeta.accent === 'phosphor' ? '#a6e59f' : '#f6cf7c';

      ctx.fillStyle = bg;
      ctx.fillRect(-46, -20, 92, 40);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(-46, -20, 92, 40);
      ctx.strokeRect(-41, -15, 82, 30);

      ctx.fillStyle = fg;
      ctx.font = '800 19px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sMeta.badge, 0, 1);
      ctx.restore();
    }
  });
}

// ---------------------------------------------------------------------------
// PUBLIC CARD FACE + ROUGHNESS PAIR GENERATOR
// ---------------------------------------------------------------------------

export function createRemodeledCardFaceTextures(
  card: CardInstance,
  anisotropy: number,
  isSleeved = false
): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 384;
  const h = 538;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 192;
  roughCanvas.height = 269;
  const rCtx = roughCanvas.getContext('2d')!;
  // Base matte linen cardstock roughness (~0.76)
  rCtx.fillStyle = '#c2c2c2';
  rCtx.fillRect(0, 0, 192, 269);
  rCtx.scale(0.5, 0.5);

  const meta = ARCHETYPE_CATALOG[card.archetype];
  const isCustom = meta.isCustom;
  const isRed = IS_RED_SUIT[card.suit];

  const accentHex =
    meta.accent === 'crimson'
      ? '#e8585e'
      : meta.accent === 'phosphor'
        ? '#9bd494'
        : '#ebb556';

  // 1. Cardstock base gradient
  if (isCustom) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 24, w * 0.5, h * 0.5, h * 0.66);
    g.addColorStop(0, '#222622');
    g.addColorStop(0.68, '#141715');
    g.addColorStop(1, '#0b0d0c');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.48, 36, w * 0.5, h * 0.5, h * 0.68);
    g.addColorStop(0, '#e6dac0');
    g.addColorStop(0.7, '#d4c3a0');
    g.addColorStop(1, '#b59e78');
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, w, h);

  // Subtle woven linen grain & age foxing speckles
  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 41) * w;
    const y = hash2(i, 42) * h;
    ctx.fillStyle = isCustom
      ? `rgba(240, 228, 200, ${0.02 + hash2(i, 43) * 0.03})`
      : `rgba(66, 46, 22, ${0.03 + hash2(i, 43) * 0.05})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Worn yellowed grime edge vignette
  const edgeGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.38, w * 0.5, h * 0.5, h * 0.62);
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  edgeGrad.addColorStop(1, isCustom ? 'rgba(0,0,0,0.45)' : 'rgba(65, 42, 16, 0.28)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  // Outer antique border frame
  ctx.strokeStyle = isCustom ? accentHex : '#7b6c52';
  ctx.lineWidth = isCustom ? 7 : 4;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  if (isCustom) {
    ctx.strokeStyle = 'rgba(236, 224, 198, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, w - 44, h - 44);
  }

  const inkColor = isCustom ? accentHex : isRed ? '#8b141a' : '#14120f';

  // 2. Crisp Top-Left & Inverted Bottom-Right Corner Indices
  const drawIndex = (flip: boolean) => {
    ctx.save();
    if (flip) {
      ctx.translate(w, h);
      ctx.rotate(Math.PI);
    }
    ctx.fillStyle = inkColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const rankFontSize = card.rank.length >= 3 ? 44 : 58;
    ctx.font = `800 ${rankFontSize}px "Barlow Condensed", sans-serif`;
    ctx.fillText(card.rank, 44, 24);
    drawSuitPip(ctx, card.suit, 44, 102, 32, inkColor, false);
    ctx.restore();
  };
  drawIndex(false);
  drawIndex(true);

  // 3. Centerpiece Artwork: Bespoke Anomaly Horror Art OR Authentic Pips / Woodcut Court / Ornate Ace
  if (isCustom && card.archetype !== 'STANDARD') {
    drawAnomalyIllustration(ctx, card.archetype, w * 0.5, h * 0.41, accentHex);

    // Engraved Title & Balatro Mechanic Tag Plate
    ctx.fillStyle = '#f2ead6';
    ctx.font = '800 38px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.name.toUpperCase(), w * 0.5, h * 0.725);

    ctx.fillStyle = 'rgba(6, 8, 7, 0.9)';
    ctx.fillRect(38, h * 0.775, w - 76, 48);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(38, h * 0.775, w - 76, 48);

    ctx.fillStyle = accentHex;
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText(meta.shortTag, w * 0.5, h * 0.775 + 25);
  } else if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') {
    drawWoodcutCourtFace(ctx, card.rank, card.suit, w, h, inkColor);
  } else if (card.rank === 'A') {
    drawOrnateAce(ctx, card.suit, w, h, inkColor);
  } else {
    // Authentic traditional playing-card pip layout (2–10)
    const layout = PIP_LAYOUTS[card.rank] ?? [[0, 0, false]];
    const pipSize = card.rank === '9' || card.rank === '10' ? 48 : 56;
    const areaW = 148;
    const areaH = 196;
    for (const [nx, ny, inv] of layout) {
      drawSuitPip(ctx, card.suit, w * 0.5 + nx * areaW * 0.5, h * 0.5 + ny * areaH * 0.5, pipSize, inkColor, inv);
    }
  }

  // 4. Physical Cursed Stamps (foil, blood smear, wax seals, ink stamps)
  applyPhysicalStamps(ctx, rCtx, card.stamps, w, h);

  // 5. Subtle cuff-wear diagonal fold crease on Hidden Sleeve cards
  if (isSleeved) {
    ctx.save();
    ctx.strokeStyle = isCustom ? 'rgba(230, 220, 195, 0.16)' : 'rgba(52, 38, 22, 0.26)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.08, h * 0.76);
    ctx.lineTo(w * 0.78, h * 0.12);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.09, h * 0.765);
    ctx.lineTo(w * 0.79, h * 0.125);
    ctx.stroke();

    // Soft dog-ear smudge at top-right corner
    const dg = ctx.createRadialGradient(w - 18, 18, 2, w - 18, 18, 56);
    dg.addColorStop(0, 'rgba(32, 24, 14, 0.32)');
    dg.addColorStop(1, 'rgba(32, 24, 14, 0)');
    ctx.fillStyle = dg;
    ctx.fillRect(w - 72, 0, 72, 72);
    ctx.restore();
  }

  return {
    map: configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy),
    roughnessMap: configureDataTexture(new THREE.CanvasTexture(roughCanvas)),
  };
}

// ---------------------------------------------------------------------------
// ORNATE TARNISHED BRASS-EYE CARD BACK + SLEEVE WEAR CREASES + MARKED BLEED
// ---------------------------------------------------------------------------

export function createRemodeledCardBackTexture(
  anisotropy: number,
  markedCard?: CardInstance,
  isSleeved = false
): THREE.CanvasTexture {
  const w = 384;
  const h = 538;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Dark aged leather-black backing
  ctx.fillStyle = '#14120f';
  ctx.fillRect(0, 0, w, h);

  // Fine cross-hatch engraving lattice
  ctx.strokeStyle = 'rgba(150, 120, 62, 0.14)';
  ctx.lineWidth = 1.2;
  for (let i = -h; i < w + h; i += 20) {
    ctx.beginPath();
    ctx.moveTo(i, 26);
    ctx.lineTo(i + h, h - 26);
    ctx.moveTo(i + h, 26);
    ctx.lineTo(i, h - 26);
    ctx.stroke();
  }

  // Ornate triple brass border frame
  ctx.strokeStyle = '#927640';
  ctx.lineWidth = 7;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.strokeStyle = '#5a4826';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(28, 28, w - 56, h - 56);
  ctx.strokeStyle = 'rgba(180, 146, 78, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 36, w - 72, h - 72);

  // Corner Victorian scalloped rosettes
  const cornerPts: [number, number][] = [
    [54, 54],
    [w - 54, 54],
    [54, h - 54],
    [w - 54, h - 54],
  ];
  for (const [rx, ry] of cornerPts) {
    ctx.strokeStyle = '#a88948';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rx, ry, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#7c6434';
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Concentric diamond filigree
  ctx.strokeStyle = 'rgba(176, 142, 74, 0.52)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 44);
  ctx.lineTo(w - 44, h * 0.5);
  ctx.lineTo(w * 0.5, h - 44);
  ctx.lineTo(44, h * 0.5);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.5, 92);
  ctx.lineTo(w - 82, h * 0.5);
  ctx.lineTo(w * 0.5, h - 92);
  ctx.lineTo(82, h * 0.5);
  ctx.closePath();
  ctx.stroke();

  // Central tarnished brass occult eye with sunburst rays
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.strokeStyle = 'rgba(198, 160, 82, 0.36)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    ctx.lineTo(cx + Math.cos(a) * (i % 2 === 0 ? 96 : 74), cy + Math.sin(a) * (i % 2 === 0 ? 96 : 74));
    ctx.stroke();
  }

  ctx.fillStyle = '#18140e';
  ctx.strokeStyle = '#caa252';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 78, cy);
  ctx.quadraticCurveTo(cx, cy - 52, cx + 78, cy);
  ctx.quadraticCurveTo(cx, cy + 52, cx - 78, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#d8b15e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#caa252';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();

  // Subtle scuff & sleeve wear fold creases
  if (isSleeved) {
    ctx.strokeStyle = 'rgba(225, 205, 165, 0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.1, h * 0.78);
    ctx.lineTo(w * 0.82, h * 0.14);
    ctx.stroke();
  }

  // Sickly phosphor-green chemical ink bleed right through the back if Marked / X-Ray!
  if (markedCard && isCardMarkedVisible(markedCard)) {
    const bleed = ctx.createRadialGradient(cx, cy, 18, cx, cy, 140);
    bleed.addColorStop(0, 'rgba(18, 52, 22, 0.92)');
    bleed.addColorStop(0.7, 'rgba(10, 28, 12, 0.72)');
    bleed.addColorStop(1, 'rgba(10, 28, 12, 0)');
    ctx.fillStyle = bleed;
    ctx.fillRect(32, 118, w - 64, 302);

    ctx.strokeStyle = '#92cf8b';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(48, 146, w - 96, 246);

    ctx.fillStyle = '#92cf8b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.fillText('MARKED INK BLEED', cx, 182);

    ctx.fillStyle = '#d7f7d2';
    ctx.font = '800 112px "Barlow Condensed", sans-serif';
    ctx.fillText(`${markedCard.rank}${SUIT_SYMBOLS[markedCard.suit]}`, cx, 286);
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), anisotropy);
}
