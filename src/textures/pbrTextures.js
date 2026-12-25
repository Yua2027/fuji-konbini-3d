import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  createRng,
  hash2i,
  periodicFbm2D,
  periodicFbmAniso2D,
  periodicWarpedFbm2D,
  createPeriodicVoronoi,
  heightFieldToNormalCanvas,
} from './noise.js';

const JP_FONT =
  '"Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", "IPAGothic", sans-serif';
const LATIN_FONT = '"Inter", "Helvetica Neue", "Arial", sans-serif';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function finalizeTexture(canvas, { isColor = true, repeat = false, repeatX = false, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat || repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat || repeatX || anisotropy > 1) {
    tex.anisotropy = anisotropy;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to draw rounded rectangles safely across browsers.
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws vertical Japanese text (tategaki), properly rotating prolonged sound marks (ー/〜).
 */
function drawVerticalJapanese(ctx, text, x, startY, stepY, fillStyle, strokeStyle = null, strokeWidth = 0) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cy = startY + i * stepY;
    const rotate = ch === 'ー' || ch === '〜' || ch === '−' || ch === '-';
    ctx.save();
    ctx.translate(x, cy);
    if (rotate) ctx.rotate(Math.PI * 0.5);
    if (strokeStyle && strokeWidth > 0) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(ch, 0, 0);
    }
    ctx.fillStyle = fillStyle;
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Draws a minimal stylized Mount Fuji emblem used across FUJI MART signage.
 */
function drawFujiEmblem(ctx, cx, cy, size, { bgColor = '#ffffff', mountainColor = '#005ec4', snowColor = '#ffffff', accentColor = '#38bdf8', roseColor = '#f47296' } = {}) {
  ctx.save();
  ctx.translate(cx, cy);

  // Rounded badge circle or shield backing
  if (bgColor) {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = bgColor;
    ctx.fill();
  }

  // Dusk sky arc behind peak
  ctx.beginPath();
  ctx.arc(0, -size * 0.04, size * 0.36, Math.PI * 1.12, Math.PI * 1.88);
  ctx.strokeStyle = roseColor;
  ctx.lineWidth = size * 0.045;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -size * 0.04, size * 0.28, Math.PI * 1.18, Math.PI * 1.82);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = size * 0.035;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Iconic symmetrical concave Fuji silhouette
  const peakY = -size * 0.24;
  const baseY = size * 0.27;
  const halfBase = size * 0.42;
  const summitHalf = size * 0.065;

  ctx.beginPath();
  ctx.moveTo(-halfBase, baseY);
  ctx.quadraticCurveTo(-size * 0.17, size * 0.14, -summitHalf, peakY);
  ctx.lineTo(summitHalf, peakY);
  ctx.quadraticCurveTo(size * 0.17, size * 0.14, halfBase, baseY);
  ctx.closePath();
  ctx.fillStyle = mountainColor;
  ctx.fill();

  // Crisp 3-scallop snowcap
  const snowY = -size * 0.03;
  ctx.beginPath();
  ctx.moveTo(-summitHalf, peakY);
  ctx.lineTo(summitHalf, peakY);
  ctx.quadraticCurveTo(size * 0.11, -size * 0.11, size * 0.16, snowY);
  ctx.quadraticCurveTo(size * 0.08, -size * 0.075, size * 0.05, snowY + size * 0.02);
  ctx.quadraticCurveTo(0, -size * 0.07, -size * 0.05, snowY + size * 0.02);
  ctx.quadraticCurveTo(-size * 0.08, -size * 0.075, -size * 0.16, snowY);
  ctx.quadraticCurveTo(-size * 0.11, -size * 0.11, -summitHalf, peakY);
  ctx.closePath();
  ctx.fillStyle = snowColor;
  ctx.fill();

  ctx.restore();
}

/**
 * Sample a periodic low-resolution Float32Array grid with bilinear interpolation.
 */
function sampleGridBilinear(grid, gridSize, u, v) {
  const gx = u * gridSize;
  const gy = v * gridSize;
  const x0 = Math.floor(gx) & (gridSize - 1);
  const y0 = Math.floor(gy) & (gridSize - 1);
  const x1 = (x0 + 1) & (gridSize - 1);
  const y1 = (y0 + 1) & (gridSize - 1);
  const fx = gx - Math.floor(gx);
  const fy = gy - Math.floor(gy);
  const r0 = y0 * gridSize;
  const r1 = y1 * gridSize;
  const a = grid[r0 + x0];
  const b = grid[r0 + x1];
  const c = grid[r1 + x0];
  const d = grid[r1 + x1];
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// ============================================================================
// 1. ASPHALT (1024x1024, seamless): map, normalMap, roughnessMap, puddleMap
// ============================================================================
function createAsphaltTextures(anisotropy) {
  const W = 1024;
  const H = 1024;
  const LOW = 256; // Power-of-2 grid for smooth periodic low-frequency fields

  const basinLow = new Float32Array(LOW * LOW);
  const dampVarLow = new Float32Array(LOW * LOW);
  const crackZoneLow = new Float32Array(LOW * LOW);
  const oilFieldLow = new Float32Array(LOW * LOW);
  const undulLow = new Float32Array(LOW * LOW);
  const grainMedLow = new Float32Array(LOW * LOW);

  for (let y = 0; y < LOW; y++) {
    const v = y / LOW;
    const row = y * LOW;
    for (let x = 0; x < LOW; x++) {
      const u = x / LOW;
      // Multi-scale warped puddle basin field
      const bLarge = periodicWarpedFbm2D(u, v, 2, 4, 0.12, 101, 0.54);
      const bMed = periodicWarpedFbm2D(u, v, 4, 3, 0.06, 211, 0.5);
      basinLow[row + x] = bLarge * 0.68 + bMed * 0.32;

      dampVarLow[row + x] = periodicFbm2D(u, v, 4, 4, 307, 0.52);
      crackZoneLow[row + x] = periodicFbm2D(u, v, 2, 3, 419, 0.5);
      oilFieldLow[row + x] = periodicWarpedFbm2D(u, v, 4, 3, 0.09, 521, 0.48);
      undulLow[row + x] = periodicFbm2D(u, v, 4, 3, 613, 0.5);
      grainMedLow[row + x] = periodicFbm2D(u, v, 32, 2, 911, 0.55);
    }
  }

  // Exact quantile threshold so standing puddles cover ~32-34% naturally
  const hist = new Uint32Array(256);
  for (let i = 0; i < basinLow.length; i++) {
    hist[clamp(Math.floor(basinLow[i] * 255), 0, 255)]++;
  }
  const targetCount = Math.floor(basinLow.length * 0.36);
  let acc = 0;
  let qBin = 118;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= targetCount) {
      qBin = b;
      break;
    }
  }
  const puddleThreshold = qBin / 255;

  // Seamless periodic Voronoi crack networks (primary & secondary hairline cracks)
  const vorPrimary = createPeriodicVoronoi(4, 4, 733, 0.9);
  const vorHairline = createPeriodicVoronoi(9, 9, 857, 0.88);

  const albedoCanvas = makeCanvas(W, H);
  const roughCanvas = makeCanvas(W, H);
  const puddleCanvas = makeCanvas(W, H);

  const aCtx = albedoCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const pCtx = puddleCanvas.getContext('2d');

  const aImg = aCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const pImg = pCtx.createImageData(W, H);

  const aData = aImg.data;
  const rData = rImg.data;
  const pData = pImg.data;

  const heightField = new Float32Array(W * H);
  const waterFlatten = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;
    // Subtle periodic tire wear bands running horizontally/longitudinally
    const tireWave =
      Math.pow(0.5 + 0.5 * Math.cos(v * Math.PI * 4 - 0.8), 3.0) * 0.65 +
      Math.pow(0.5 + 0.5 * Math.cos(v * Math.PI * 4 + 1.3), 4.0) * 0.35;

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const p4 = idx * 4;

      const basin = sampleGridBilinear(basinLow, LOW, u, v);
      const dampVar = sampleGridBilinear(dampVarLow, LOW, u, v);
      const crackZone = sampleGridBilinear(crackZoneLow, LOW, u, v);
      const oilVal = sampleGridBilinear(oilFieldLow, LOW, u, v);
      const undul = sampleGridBilinear(undulLow, LOW, u, v);
      const grainMed = sampleGridBilinear(grainMedLow, LOW, u, v);

      // High-frequency seamless mineral aggregate
      const gx2 = (x >> 1) & 511;
      const gy2 = (y >> 1) & 511;
      const stoneClump = hash2i(gx2, gy2, 1031);
      const fineGrit = hash2i(x & 1023, y & 1023, 1217);
      const sparkle = hash2i(x & 1023, y & 1023, 1451);

      // Puddle mask with organic micro-perturbed shoreline and feathered damp halo
      const edgePerturb = (grainMed - 0.5) * 0.022;
      const puddleCore = smoothstep(puddleThreshold + 0.015, puddleThreshold - 0.024, basin + edgePerturb);
      const dampHalo = smoothstep(puddleThreshold + 0.125, puddleThreshold - 0.004, basin + edgePerturb * 1.4);
      // Combine standing puddle core (1.0) and feathered wet transition halo
      const puddleMask = clamp(puddleCore * 0.86 + dampHalo * 0.14 * smoothstep(0.15, 0.95, dampHalo), 0, 1);

      // Warped coordinates for organic meandering asphalt cracks (only evaluate where enabled)
      const crackEnable = smoothstep(0.44, 0.64, crackZone);
      const hairlineEnable = smoothstep(0.52, 0.74, dampVar);
      let tarBand = 0;
      let deepCrease = 0;
      let hairlineCrack = 0;

      if (crackEnable > 0.005 || hairlineEnable > 0.005) {
        const cwU = (((u + (dampVar - 0.5) * 0.045) % 1) + 1) % 1;
        const cwV = (((v + (undul - 0.5) * 0.045) % 1) + 1) % 1;
        if (crackEnable > 0.005) {
          const edge1 = vorPrimary(cwU, cwV);
          tarBand = (1 - smoothstep(0.006, 0.022, edge1)) * crackEnable;
          deepCrease = (1 - smoothstep(0.0, 0.0065, edge1)) * crackEnable;
        }
        if (hairlineEnable > 0.005) {
          const edge2 = vorHairline(cwU, cwV);
          hairlineCrack = (1 - smoothstep(0.0, 0.0045, edge2)) * hairlineEnable * 0.72;
        }
      }

      // Heightfield: surface undulation + stone aggregate + recessed cracks + subtle tar ridge
      const h =
        undul * 0.34 +
        grainMed * 0.28 +
        stoneClump * 0.22 +
        fineGrit * 0.16 -
        deepCrease * 0.42 -
        hairlineCrack * 0.28 +
        tarBand * 0.07;
      // Add ultra-subtle wind ripple inside standing puddles
      const waterRipple = Math.sin(u * Math.PI * 16 + v * Math.PI * 12) * 0.004;
      heightField[idx] = h + waterRipple * puddleCore;
      waterFlatten[idx] = smoothstep(0.35, 0.85, puddleCore);

      // Albedo: semi-dry weathered dark asphalt -> wet dark charcoal in damp/puddle zones
      let baseLum = 46 + grainMed * 16 + stoneClump * 12 + (fineGrit - 0.5) * 14;
      baseLum -= tireWave * 6.5;

      // Mineral quartz & granite speckles (warm & pale cool stone flecks)
      let r = baseLum * 0.96;
      let g = baseLum * 0.99;
      let b = baseLum * 1.05; // subtle cool dusk-slate asphalt tone

      if (sparkle > 0.91) {
        const fleck = (sparkle - 0.91) / 0.09;
        const warmFleck = hash2i(x, y, 1609) > 0.5;
        r += fleck * (warmFleck ? 48 : 34);
        g += fleck * (warmFleck ? 43 : 36);
        b += fleck * (warmFleck ? 35 : 42);
      } else if (sparkle < 0.08) {
        r *= 0.68;
        g *= 0.68;
        b *= 0.72;
      }

      // Wet-surface darkening physics (water lowers diffuse albedo dramatically)
      const wetness = clamp(dampHalo * 0.72 + puddleCore * 0.28 + (1 - dampVar) * 0.14, 0, 1);
      const wetDarken = lerp(1.0, 0.38, wetness);
      r *= wetDarken;
      g *= wetDarken;
      b *= lerp(1.0, 0.43, wetness);

      // Tar-sealed cracks: very dark bitumen pitch
      if (tarBand > 0.01) {
        const tb = tarBand * 0.88;
        r = lerp(r, 13, tb);
        g = lerp(g, 14, tb);
        b = lerp(b, 17, tb);
      }
      if (hairlineCrack > 0.01) {
        const hc = hairlineCrack * 0.75;
        r *= 1 - hc * 0.65;
        g *= 1 - hc * 0.65;
        b *= 1 - hc * 0.62;
      }

      // Subtle iridescent oil sheen spots in localized damp areas
      const oilMask = smoothstep(0.76, 0.87, oilVal) * smoothstep(0.25, 0.85, dampHalo);
      if (oilMask > 0.01) {
        const phase = oilVal * 42.0 + grainMed * 2.5;
        const iridR = 0.5 + 0.5 * Math.sin(phase);
        const iridG = 0.5 + 0.5 * Math.sin(phase + 2.094);
        const iridB = 0.5 + 0.5 * Math.sin(phase + 4.188);
        const oilStr = oilMask * 0.28;
        r = lerp(r, 20 + iridR * 58, oilStr);
        g = lerp(g, 24 + iridG * 56, oilStr);
        b = lerp(b, 34 + iridB * 68, oilStr);
      }

      aData[p4] = clamp(Math.round(r), 0, 255);
      aData[p4 + 1] = clamp(Math.round(g), 0, 255);
      aData[p4 + 2] = clamp(Math.round(b), 0, 255);
      aData[p4 + 3] = 255;

      // Roughness map: dramatic wet-to-dry contrast!
      // Semi-dry tarmac: 0.62 - 0.78
      // Damp halo around puddles: 0.18 - 0.32
      // Standing puddles: 0.03 - 0.06 (near mirror!)
      const dryRough = 0.67 + dampVar * 0.09 + (grainMed - 0.5) * 0.08 + (fineGrit - 0.5) * 0.04 - tireWave * 0.045;
      const dampRough = 0.22 + (grainMed - 0.5) * 0.08 + (fineGrit - 0.5) * 0.04;
      const puddleRough = 0.032 + fineGrit * 0.022;

      let rough = lerp(dryRough, dampRough, smoothstep(0.08, 0.82, dampHalo));
      rough = lerp(rough, puddleRough, smoothstep(0.22, 0.86, puddleCore));
      if (tarBand > 0.05) {
        rough = lerp(rough, 0.16 + fineGrit * 0.05, tarBand * 0.8);
      }
      if (oilMask > 0.02) {
        rough = lerp(rough, 0.11, oilMask * 0.7);
      }
      rough = clamp(rough + hairlineCrack * 0.1, 0.03, 0.82);

      const roughByte = clamp(Math.round(rough * 255), 0, 255);
      rData[p4] = roughByte;
      rData[p4 + 1] = roughByte;
      rData[p4 + 2] = roughByte;
      rData[p4 + 3] = 255;

      // Puddle mask (0.0 = dry/damp tarmac, 1.0 = standing water with soft damp halo)
      const puddleByte = clamp(Math.round(puddleMask * 255), 0, 255);
      pData[p4] = puddleByte;
      pData[p4 + 1] = puddleByte;
      pData[p4 + 2] = puddleByte;
      pData[p4 + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  pCtx.putImageData(pImg, 0, 0);

  const normalCanvas = heightFieldToNormalCanvas(heightField, W, H, 2.8, true, waterFlatten, 0.95);

  return {
    map: finalizeTexture(albedoCanvas, { isColor: true, repeat: true, anisotropy }),
    normalMap: finalizeTexture(normalCanvas, { isColor: false, repeat: true, anisotropy }),
    roughnessMap: finalizeTexture(roughCanvas, { isColor: false, repeat: true, anisotropy }),
    puddleMap: finalizeTexture(puddleCanvas, { isColor: false, repeat: true, anisotropy }),
  };
}

// ============================================================================
// 2. CONCRETE (512x512, seamless): map, normalMap, roughnessMap
// ============================================================================
function createConcreteTextures(anisotropy) {
  const W = 512;
  const H = 512;

  const albedoCanvas = makeCanvas(W, H);
  const roughCanvas = makeCanvas(W, H);
  const aCtx = albedoCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  const aImg = aCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const aData = aImg.data;
  const rData = rImg.data;
  const heightField = new Float32Array(W * H);

  const slabSize = 256; // 2x2 concrete sidewalk slabs seamlessly tiling
  const LOW = 128;
  const broadLow = new Float32Array(LOW * LOW);
  const dampLow = new Float32Array(LOW * LOW);
  const streakLow = new Float32Array(LOW * LOW);
  for (let y = 0; y < LOW; y++) {
    const v = y / LOW;
    const r0 = y * LOW;
    for (let x = 0; x < LOW; x++) {
      const u = x / LOW;
      broadLow[r0 + x] = periodicFbm2D(u, v, 4, 4, 2003, 0.52);
      dampLow[r0 + x] = periodicWarpedFbm2D(u, v, 4, 3, 0.08, 2111, 0.5);
      streakLow[r0 + x] = periodicFbmAniso2D(u, v, 16, 4, 3, 2207, 0.5);
    }
  }

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;
    const sy = y % slabSize;
    const distJointY = Math.min(sy, slabSize - sy);

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const p4 = idx * 4;
      const sx = x % slabSize;
      const distJointX = Math.min(sx, slabSize - sx);

      // Multi-scale concrete weathering & damp rain blotches
      const broad = sampleGridBilinear(broadLow, LOW, u, v);
      const dampBlotch = sampleGridBilinear(dampLow, LOW, u, v);
      const rainStreak = sampleGridBilinear(streakLow, LOW, u, v);
      const broom = hash2i(x >> 3, y & 511, 2311) * 0.5 + hash2i(x >> 2, y & 511, 2347) * 0.5;
      const grit = hash2i(x, y, 2417);
      const pore = hash2i(x, y, 2521);

      // Expansion joint grooves with slight organic edge wear
      const edgeJitter = (broad - 0.5) * 1.4;
      const jDist = Math.min(distJointX, distJointY) + edgeJitter;
      const jointGroove = 1 - smoothstep(1.2, 4.5, jDist);
      const jointBevel = 1 - smoothstep(3.5, 11.0, jDist);
      const jointDust = smoothstep(2.5, 9.0, jDist) * (1 - smoothstep(9.0, 26.0, jDist));

      // Per-slab subtle tonal offset
      const slabIdX = Math.floor(x / slabSize);
      const slabIdY = Math.floor(y / slabSize);
      const slabTint = (hash2i(slabIdX, slabIdY, 2609) - 0.5) * 11;

      // Heightfield
      let h =
        0.55 +
        (broad - 0.5) * 0.16 +
        (broom - 0.5) * 0.09 +
        (grit - 0.5) * 0.08 -
        jointGroove * 0.42 -
        jointBevel * 0.1;
      if (pore > 0.965) h -= 0.14; // tiny air bubble concrete pit
      heightField[idx] = h;

      // Albedo: weathered Japanese concrete (slightly damp post-rain)
      const dampness = smoothstep(0.45, 0.72, dampBlotch);
      let lum = 148 + slabTint + (broad - 0.5) * 26 + (broom - 0.5) * 10 + (grit - 0.5) * 14;
      // Subtle vertical rain streaks
      lum -= (1 - rainStreak) * 10;
      // Dusty lighter wear right beside expansion bevel
      lum += jointDust * 9 * (0.6 + 0.4 * broad);
      // Dark weathered grime & damp moss inside joint crevice
      const creviceDark = jointGroove * 0.58 + jointBevel * 0.14;
      lum *= 1 - creviceDark;
      // Wet blotch darkening
      lum *= lerp(1.0, 0.74, dampness);

      let r = lum * 0.99;
      let g = lum * 1.0;
      let b = lum * 0.98;

      // Faint greenish-brown moss/grime inside deep expansion joints
      if (jointGroove > 0.2) {
        r = lerp(r, 48, jointGroove * 0.45);
        g = lerp(g, 54, jointGroove * 0.45);
        b = lerp(b, 44, jointGroove * 0.45);
      }
      // Fine sand/aggregate speckles
      if (grit > 0.93) {
        r += 16;
        g += 15;
        b += 13;
      } else if (pore > 0.965) {
        r *= 0.72;
        g *= 0.73;
        b *= 0.75;
      }

      aData[p4] = clamp(Math.round(r), 0, 255);
      aData[p4 + 1] = clamp(Math.round(g), 0, 255);
      aData[p4 + 2] = clamp(Math.round(b), 0, 255);
      aData[p4 + 3] = 255;

      // Roughness: damp patches glossier (~0.34), weathered concrete (~0.72-0.84), crevices (~0.92)
      let rough = 0.74 + (broad - 0.5) * 0.12 + (grit - 0.5) * 0.08;
      rough = lerp(rough, 0.34 + (grit - 0.5) * 0.05, dampness * 0.85);
      rough = lerp(rough, 0.92, jointGroove);
      const rb = clamp(Math.round(clamp(rough, 0.18, 0.96) * 255), 0, 255);
      rData[p4] = rb;
      rData[p4 + 1] = rb;
      rData[p4 + 2] = rb;
      rData[p4 + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightFieldToNormalCanvas(heightField, W, H, 2.5, true);

  return {
    map: finalizeTexture(albedoCanvas, { isColor: true, repeat: true, anisotropy }),
    normalMap: finalizeTexture(normalCanvas, { isColor: false, repeat: true, anisotropy }),
    roughnessMap: finalizeTexture(roughCanvas, { isColor: false, repeat: true, anisotropy }),
  };
}

// ============================================================================
// 3. WALL PANEL (512x512, seamless): map, normalMap, roughnessMap
// ============================================================================
function createWallPanelTextures(anisotropy) {
  const W = 512;
  const H = 512;

  const albedoCanvas = makeCanvas(W, H);
  const roughCanvas = makeCanvas(W, H);
  const aCtx = albedoCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  const aImg = aCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const aData = aImg.data;
  const rData = rImg.data;
  const heightField = new Float32Array(W * H);

  // Modern Japanese konbini ALC / ceramic cladding: 2 cols x 4 rows per tile
  const cols = 2;
  const rows = 4;
  const panelW = W / cols; // 256
  const panelH = H / rows; // 128

  const LOW = 128;
  const broadLow = new Float32Array(LOW * LOW);
  const streakLow = new Float32Array(LOW * LOW);
  const stippleLow = new Float32Array(LOW * LOW);
  for (let y = 0; y < LOW; y++) {
    const v = y / LOW;
    const r0 = y * LOW;
    for (let x = 0; x < LOW; x++) {
      const u = x / LOW;
      broadLow[r0 + x] = periodicFbm2D(u, v, 4, 3, 3001, 0.5);
      streakLow[r0 + x] = periodicFbmAniso2D(u, v, 32, 4, 3, 3203, 0.55);
      stippleLow[r0 + x] = periodicFbm2D(u, v, 32, 2, 3109, 0.55);
    }
  }

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;
    const pRow = Math.floor(y / panelH);
    const localY = y - pRow * panelH; // 0 at top of panel, panelH-1 at bottom
    const distY = Math.min(localY, panelH - localY);

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const p4 = idx * 4;
      const pCol = Math.floor(x / panelW);
      const localX = x - pCol * panelW;
      const distX = Math.min(localX, panelW - localX);

      // Ceramic/composite micro-stipple and soft weathering
      const broad = sampleGridBilinear(broadLow, LOW, u, v);
      const stipple = sampleGridBilinear(stippleLow, LOW, u, v);
      const streakNoise = sampleGridBilinear(streakLow, LOW, u, v);
      const fine = hash2i(x, y, 3307);

      // Crisp panel joint caulking & slight bevel
      const jointDist = Math.min(distX, distY);
      const jointGroove = 1 - smoothstep(1.2, 3.2, jointDist);
      const panelBevel = 1 - smoothstep(2.5, 6.0, jointDist);

      // Per-panel subtle architectural variation
      const panelVar = (hash2i(pCol, pRow, 3407) - 0.5) * 9;

      // Authentic Japanese "amadare" (雨だれ) vertical rain-streak grime below horizontal joints
      const belowTopJoint = Math.exp(-localY / 26.0);
      const cornerFactor = Math.exp(-distX / 24.0) * 0.6 + 0.4;
      const streakPattern = smoothstep(0.46, 0.78, streakNoise);
      const amadare = belowTopJoint * streakPattern * cornerFactor * 0.85;

      // Splash dirt / moisture darkening toward bottom of the tile
      const bottomSplash = smoothstep(0.72, 1.0, v) * (0.45 + 0.55 * broad);
      // Slight darkening right above horizontal joint ledges
      const ledgeDirt = Math.exp(-(panelH - localY) / 10.0) * 0.25;

      // Heightfield: smooth ceramic panels with crisp V-grooves & micro-coat stipple
      heightField[idx] =
        0.65 +
        (stipple - 0.5) * 0.09 +
        (fine - 0.5) * 0.04 -
        jointGroove * 0.46 -
        panelBevel * 0.08;

      // Warm grey-ivory architectural panel color (#cfd2d1 range)
      let lum = 207 + panelVar + (broad - 0.5) * 10 + (stipple - 0.5) * 8 + (fine - 0.5) * 6;
      // Apply rain streaks & bottom splash grime
      lum -= amadare * 34;
      lum -= bottomSplash * 28;
      lum -= ledgeDirt * 16;

      let r = lum * 1.01;
      let g = lum * 1.0;
      let b = lum * 0.975; // subtle warm ivory architectural ceramic

      // Grime shifts slightly brownish-grey
      if (amadare > 0.05 || bottomSplash > 0.05) {
        const gMix = clamp(amadare * 0.5 + bottomSplash * 0.45, 0, 0.6);
        r = lerp(r, 98, gMix * 0.35);
        g = lerp(g, 96, gMix * 0.35);
        b = lerp(b, 92, gMix * 0.35);
      }

      // Dark grey silicone caulking inside panel joints
      if (jointGroove > 0.01) {
        r = lerp(r, 74, jointGroove * 0.88);
        g = lerp(g, 77, jointGroove * 0.88);
        b = lerp(b, 82, jointGroove * 0.88);
      }

      aData[p4] = clamp(Math.round(r), 0, 255);
      aData[p4 + 1] = clamp(Math.round(g), 0, 255);
      aData[p4 + 2] = clamp(Math.round(b), 0, 255);
      aData[p4 + 3] = 255;

      // Roughness: satin ceramic face (~0.48), damp streaks slightly shinier (~0.32), caulk matte (~0.84)
      let rough = 0.48 + (broad - 0.5) * 0.1 + (stipple - 0.5) * 0.06;
      rough = lerp(rough, 0.30, clamp(amadare * 0.7 + bottomSplash * 0.4, 0, 0.85));
      rough = lerp(rough, 0.84, jointGroove);
      const rb = clamp(Math.round(clamp(rough, 0.2, 0.92) * 255), 0, 255);
      rData[p4] = rb;
      rData[p4 + 1] = rb;
      rData[p4 + 2] = rb;
      rData[p4 + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightFieldToNormalCanvas(heightField, W, H, 2.2, true);

  return {
    map: finalizeTexture(albedoCanvas, { isColor: true, repeat: true, anisotropy }),
    normalMap: finalizeTexture(normalCanvas, { isColor: false, repeat: true, anisotropy }),
    roughnessMap: finalizeTexture(roughCanvas, { isColor: false, repeat: true, anisotropy }),
  };
}

// ============================================================================
// 4. FASCIA SIGN (2048x256): map, emissiveMap
// ============================================================================
function createFasciaSignTextures(anisotropy) {
  const W = 2048;
  const H = 256;

  function drawFascia(emissive) {
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');

    // Backlit acrylic palette (brighter & slightly cleaner saturation for HDR emissive)
    const cobaltDark = emissive ? '#0062e6' : '#0055b8';
    const cobaltMid = emissive ? '#0d7cff' : '#0066cc';
    const whiteBand = emissive ? '#f8fbff' : '#f4f7fb';
    const skyStripe = emissive ? '#4dd2ff' : '#38bdf8';
    const roseStripe = emissive ? '#ff7aa8' : '#f06595';

    // Top cobalt band
    const topGrad = ctx.createLinearGradient(0, 0, 0, 82);
    topGrad.addColorStop(0, cobaltDark);
    topGrad.addColorStop(0.5, cobaltMid);
    topGrad.addColorStop(1, cobaltDark);
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 82);

    // Upper accent pin-stripes (sky-blue + crisp gap + soft rose)
    ctx.fillStyle = skyStripe;
    ctx.fillRect(0, 82, W, 11);
    ctx.fillStyle = whiteBand;
    ctx.fillRect(0, 93, W, 5);
    ctx.fillStyle = roseStripe;
    ctx.fillRect(0, 98, W, 8);

    // Brilliant central white backlit stripe
    ctx.fillStyle = whiteBand;
    ctx.fillRect(0, 106, W, 94);

    // Lower accent pin-stripes
    ctx.fillStyle = roseStripe;
    ctx.fillRect(0, 200, W, 8);
    ctx.fillStyle = whiteBand;
    ctx.fillRect(0, 208, W, 5);
    ctx.fillStyle = skyStripe;
    ctx.fillRect(0, 213, W, 11);

    // Bottom cobalt band
    ctx.fillStyle = cobaltMid;
    ctx.fillRect(0, 224, W, 32);

    // Subtle internal LED fluorescent tube banding glow across the white/cobalt face
    const ledGrad = ctx.createLinearGradient(0, 0, 0, H);
    ledGrad.addColorStop(0, 'rgba(0, 10, 35, 0.16)');
    ledGrad.addColorStop(0.16, 'rgba(255, 255, 255, 0.08)');
    ledGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
    ledGrad.addColorStop(0.88, 'rgba(255, 255, 255, 0.07)');
    ledGrad.addColorStop(1, 'rgba(0, 10, 35, 0.22)');
    ctx.fillStyle = ledGrad;
    ctx.fillRect(0, 0, W, H);

    // Centerpiece: FUJI MART + stylized Fuji Emblem
    const centerX = W * 0.5;
    drawFujiEmblem(ctx, centerX - 315, 153, 86, {
      bgColor: emissive ? '#eef7ff' : '#ffffff',
      mountainColor: cobaltMid,
      snowColor: '#ffffff',
      accentColor: skyStripe,
      roseColor: roseStripe,
    });

    // Crisp cobalt typography on central white band
    ctx.save();
    ctx.font = `900 72px ${LATIN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = emissive ? '#004ec7' : '#004b9e';
    ctx.fillText('FUJI MART', centerX + 30, 155);
    ctx.restore();

    // Right flanking: 24H OPEN badge + Japanese sub-text
    ctx.save();
    roundRectPath(ctx, W - 490, 120, 212, 66, 12);
    ctx.fillStyle = cobaltMid;
    ctx.fill();
    ctx.strokeStyle = skyStripe;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = `800 36px ${LATIN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('24H OPEN', W - 384, 154);

    ctx.font = `700 28px ${JP_FONT}`;
    ctx.fillStyle = emissive ? '#1850b8' : '#0b468c';
    ctx.fillText('酒・たばこ・ATM', W - 150, 154, 230);
    ctx.restore();

    // Left flanking: Japanese store tagline + 24H badge for balanced storefront width
    ctx.save();
    roundRectPath(ctx, 278, 120, 212, 66, 12);
    ctx.fillStyle = cobaltMid;
    ctx.fill();
    ctx.strokeStyle = skyStripe;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = `800 36px ${LATIN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('24H OPEN', 384, 154);

    ctx.font = `700 28px ${JP_FONT}`;
    ctx.fillStyle = emissive ? '#1850b8' : '#0b468c';
    ctx.fillText('24時間営業', 148, 154, 220);
    ctx.restore();

    // Top cobalt band clean small repeating brand accent
    ctx.save();
    ctx.font = `700 22px ${JP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = emissive ? 'rgba(235, 247, 255, 0.92)' : 'rgba(235, 245, 255, 0.88)';
    ctx.fillText('富士マート  —  FRESH CONVENIENCE & COFFEE', centerX, 41);
    ctx.restore();

    // Realistic backlit acrylic vertical panel seam lines every 256px
    const panelCount = 8;
    for (let i = 1; i < panelCount; i++) {
      const sx = (W / panelCount) * i;
      // Soft diffuser dimming flanking the aluminum joiner strip
      const seamGlow = ctx.createLinearGradient(sx - 12, 0, sx + 12, 0);
      seamGlow.addColorStop(0, 'rgba(0,0,0,0)');
      seamGlow.addColorStop(0.5, emissive ? 'rgba(0, 12, 32, 0.42)' : 'rgba(0, 10, 24, 0.28)');
      seamGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = seamGlow;
      ctx.fillRect(sx - 12, 0, 24, H);

      ctx.fillStyle = emissive ? 'rgba(10, 18, 30, 0.72)' : 'rgba(20, 28, 40, 0.6)';
      ctx.fillRect(sx - 1.5, 0, 3, H);
    }

    // Crisp dark top & bottom aluminum extrusion trim shadow
    ctx.fillStyle = emissive ? 'rgba(0,0,0,0.85)' : 'rgba(15, 22, 32, 0.8)';
    ctx.fillRect(0, 0, W, 6);
    ctx.fillRect(0, H - 6, W, 6);

    return canvas;
  }

  return {
    map: finalizeTexture(drawFascia(false), { isColor: true, repeat: false, anisotropy }),
    emissiveMap: finalizeTexture(drawFascia(true), { isColor: true, repeat: false, anisotropy }),
  };
}

// ============================================================================
// 5. POLE SIGN TOP (512x512): map, emissiveMap
// ============================================================================
function createPoleSignTopTextures(anisotropy) {
  const W = 512;
  const H = 512;

  function drawSign(emissive) {
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');

    const cobalt = emissive ? '#0e7aff' : '#0062cc';
    const cobaltDeep = emissive ? '#0056d6' : '#004aa3';
    const white = emissive ? '#f7fbff' : '#f4f7fb';
    const sky = emissive ? '#4fd4ff' : '#38bdf8';
    const rose = emissive ? '#ff7aa8' : '#f06595';

    // Outer dark metallic lightbox frame
    ctx.fillStyle = emissive ? '#000000' : '#242a34';
    ctx.fillRect(0, 0, W, H);

    // Inner backlit acrylic panel
    ctx.save();
    roundRectPath(ctx, 16, 16, W - 32, H - 32, 18);
    ctx.clip();

    // Upper cobalt section with stylized Mt. Fuji crest
    const bgGrad = ctx.createRadialGradient(W * 0.5, 145, 25, W * 0.5, 150, 260);
    bgGrad.addColorStop(0, cobalt);
    bgGrad.addColorStop(1, cobaltDeep);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(16, 16, W - 32, 264);

    drawFujiEmblem(ctx, W * 0.5, 144, 210, {
      bgColor: 'rgba(255,255,255,0.12)',
      mountainColor: emissive ? '#0c68e6' : '#004b9e',
      snowColor: '#ffffff',
      accentColor: sky,
      roseColor: rose,
    });

    // Crisp white outline crest enhancement around Fuji peak
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(W * 0.5, 144, 105, 0, Math.PI * 2);
    ctx.stroke();

    // Accent stripes above white middle band
    ctx.fillStyle = sky;
    ctx.fillRect(16, 276, W - 32, 11);
    ctx.fillStyle = rose;
    ctx.fillRect(16, 287, W - 32, 8);

    // Brilliant white center typography band
    ctx.fillStyle = white;
    ctx.fillRect(16, 295, W - 32, 108);

    ctx.font = `900 74px ${LATIN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = emissive ? '#004ec7' : '#004a99';
    ctx.fillText('FUJI MART', W * 0.5, 349, W - 64);

    // Accent stripes below white band
    ctx.fillStyle = rose;
    ctx.fillRect(16, 403, W - 32, 8);
    ctx.fillStyle = sky;
    ctx.fillRect(16, 411, W - 32, 10);

    // Bottom 24H cobalt band
    ctx.fillStyle = cobalt;
    ctx.fillRect(16, 421, W - 32, 75);

    ctx.font = `900 46px ${LATIN_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('24H', W * 0.34, 458);

    ctx.font = `700 32px ${JP_FONT}`;
    ctx.fillStyle = '#e8f5ff';
    ctx.fillText('OPEN', W * 0.64, 458);

    // Subtle lightbox inner perimeter edge shadow
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, 140, W * 0.5, H * 0.5, 310);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0, 10, 28, 0.25)');
    ctx.fillStyle = vig;
    ctx.fillRect(16, 16, W - 32, H - 32);

    ctx.restore();

    // Inner bezel highlight stroke
    roundRectPath(ctx, 16, 16, W - 32, H - 32, 18);
    ctx.strokeStyle = emissive ? 'rgba(0,0,0,0.9)' : '#485260';
    ctx.lineWidth = 4;
    ctx.stroke();

    return canvas;
  }

  return {
    map: finalizeTexture(drawSign(false), { isColor: true, repeat: false, anisotropy }),
    emissiveMap: finalizeTexture(drawSign(true), { isColor: true, repeat: false, anisotropy }),
  };
}

// ============================================================================
// 6. POLE SIGN SUB (512x256): map, emissiveMap
// ============================================================================
function createPoleSignSubTextures(anisotropy) {
  const W = 512;
  const H = 256;

  function drawSub(emissive) {
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');

    // Outer frame
    ctx.fillStyle = emissive ? '#000000' : '#252c36';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    roundRectPath(ctx, 12, 12, W - 24, H - 24, 12);
    ctx.clip();

    // Backlit white acrylic base
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, 30, W * 0.5, H * 0.5, 290);
    grad.addColorStop(0, emissive ? '#ffffff' : '#f8f9fc');
    grad.addColorStop(1, emissive ? '#d8e6f8' : '#e4e8ef');
    ctx.fillStyle = grad;
    ctx.fillRect(12, 12, W - 24, H - 24);

    // Horizontal divider line
    ctx.fillStyle = emissive ? '#5898e0' : '#b8c4d4';
    ctx.fillRect(28, 130, W - 56, 3);

    // Top row: 酒・たばこ + ATM red badge
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // "酒・たばこ"
    ctx.font = `900 50px ${JP_FONT}`;
    ctx.fillStyle = emissive ? '#0f3d91' : '#092e6e';
    ctx.fillText('酒・たばこ', 184, 74, 295);

    // Red ATM pill badge
    roundRectPath(ctx, 344, 38, 132, 70, 12);
    ctx.fillStyle = emissive ? '#eb2838' : '#cc1e2c';
    ctx.fill();
    ctx.font = `900 44px ${LATIN_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ATM', 410, 74);

    // Bottom row: Blue P badge + 駐車場完備
    roundRectPath(ctx, 42, 152, 68, 68, 12);
    ctx.fillStyle = emissive ? '#0c68e0' : '#0055b8';
    ctx.fill();
    ctx.font = `900 48px ${LATIN_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('P', 76, 188);

    ctx.font = `900 54px ${JP_FONT}`;
    ctx.fillStyle = emissive ? '#123a82' : '#0a2a5e';
    ctx.textAlign = 'left';
    ctx.fillText('駐車場完備', 132, 188, 340);

    ctx.restore();

    // Inner frame edge
    roundRectPath(ctx, 12, 12, W - 24, H - 24, 12);
    ctx.strokeStyle = emissive ? 'rgba(0,0,0,0.85)' : '#444e5c';
    ctx.lineWidth = 4;
    ctx.stroke();

    return canvas;
  }

  return {
    map: finalizeTexture(drawSub(false), { isColor: true, repeat: false, anisotropy }),
    emissiveMap: finalizeTexture(drawSub(true), { isColor: true, repeat: false, anisotropy }),
  };
}

// ============================================================================
// 7. SHELF GOODS (1024x512): THREE.CanvasTexture
// ============================================================================
function createShelfGoodsTexture(anisotropy) {
  const W = 1024;
  const H = 512;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rng = createRng(7001);

  // Warm-white interior metal pegboard backwall
  ctx.fillStyle = '#e7e4dc';
  ctx.fillRect(0, 0, W, H);

  // Subtle pegboard dots
  ctx.fillStyle = 'rgba(130, 125, 118, 0.25)';
  for (let py = 12; py < H; py += 16) {
    for (let px = 12; px < W; px += 16) {
      ctx.fillRect(px, py, 2, 2);
    }
  }

  const tiers = 5;
  const tierH = H / tiers; // ~102.4px
  const railH = 17;

  const snackColors = [
    ['#d92b2b', '#ffd93d', '#ffffff'],
    ['#1e824c', '#c8f7c5', '#ffd700'],
    ['#e67e22', '#fff3cd', '#7a2e00'],
    ['#1f61b8', '#d6ecff', '#ffdd59'],
    ['#8e44ad', '#f5d0fe', '#ffffff'],
    ['#c0392b', '#1c1c1c', '#f1c40f'],
    ['#e84393', '#fff0f6', '#ffdd59'],
    ['#f39c12', '#ffffff', '#c0392b'],
  ];

  const prices = ['¥148', '¥172', '¥216', '¥138', '¥258', '¥198', '¥398', '¥498', '¥162', '¥128'];

  for (let t = 0; t < tiers; t++) {
    const topY = Math.round(t * tierH);
    const botY = Math.round((t + 1) * tierH);
    const shelfTopY = botY - railH;
    const itemAreaH = shelfTopY - topY;

    // Deep realistic cast shadow from upper shelf overhang
    const aoGrad = ctx.createLinearGradient(0, topY, 0, topY + 28);
    aoGrad.addColorStop(0, 'rgba(18, 22, 30, 0.56)');
    aoGrad.addColorStop(0.5, 'rgba(18, 22, 30, 0.22)');
    aoGrad.addColorStop(1, 'rgba(18, 22, 30, 0)');
    ctx.fillStyle = aoGrad;
    ctx.fillRect(0, topY, W, 28);

    // Populate each shelf tier with distinct authentic Japanese konbini products
    let x = 6;
    while (x < W - 10) {
      if (t === 0) {
        // Tier 1: Colorful potato chip foil bags & snack pouches
        const bw = 38 + Math.floor(rng() * 18);
        const bh = Math.round(itemAreaH * (0.76 + rng() * 0.16));
        const by = shelfTopY - bh;
        const pal = snackColors[Math.floor(rng() * snackColors.length)];

        // Shadow behind bag
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(x + 3, by + 3, bw, bh);

        // Foil bag body with pillow shading
        const bGrad = ctx.createLinearGradient(x, by, x + bw, by);
        bGrad.addColorStop(0, pal[0]);
        bGrad.addColorStop(0.32, pal[1]);
        bGrad.addColorStop(0.55, pal[0]);
        bGrad.addColorStop(1, '#1a1a1a');
        ctx.fillStyle = bGrad;
        roundRectPath(ctx, x, by, bw, bh, 4);
        ctx.fill();

        // Crimped top & bottom seal
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(x + 1, by + 1, bw - 2, 4);
        ctx.fillRect(x + 1, shelfTopY - 5, bw - 2, 4);

        // Center product emblem & graphic band
        ctx.fillStyle = pal[2];
        ctx.fillRect(x + 4, by + bh * 0.24, bw - 8, bh * 0.26);
        ctx.fillStyle = pal[0];
        ctx.fillRect(x + 7, by + bh * 0.3, bw - 14, bh * 0.12);

        // Specular foil highlight
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x + bw * 0.22, by + 6, 4, bh - 12);

        x += bw + 3;
      } else if (t === 1) {
        // Tier 2: Iconic Japanese cup noodles (tapered cups & bowls)
        const cw = 36 + Math.floor(rng() * 16);
        const ch = Math.round(itemAreaH * (0.68 + rng() * 0.18));
        const cy = shelfTopY - ch;
        const pal = snackColors[Math.floor(rng() * snackColors.length)];

        // Tapered cup polygon
        ctx.beginPath();
        ctx.moveTo(x + 1, cy + 5);
        ctx.lineTo(x + cw - 1, cy + 5);
        ctx.lineTo(x + cw - 5, shelfTopY);
        ctx.lineTo(x + 5, shelfTopY);
        ctx.closePath();

        const cGrad = ctx.createLinearGradient(x, cy, x + cw, cy);
        cGrad.addColorStop(0, '#c8c4bc');
        cGrad.addColorStop(0.35, '#ffffff');
        cGrad.addColorStop(0.8, '#e8e4dc');
        cGrad.addColorStop(1, '#9a968e');
        ctx.fillStyle = cGrad;
        ctx.fill();

        // Colorful cup noodle upper & center branding stripes
        ctx.fillStyle = pal[0];
        ctx.fillRect(x + 2, cy + 5, cw - 4, 12);
        ctx.fillRect(x + 5, cy + ch * 0.42, cw - 10, ch * 0.24);
        ctx.fillStyle = pal[1];
        ctx.fillRect(x + 7, cy + ch * 0.48, cw - 14, 7);

        // Lid rim
        ctx.fillStyle = '#f8f8f8';
        ctx.fillRect(x, cy, cw, 6);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(x, cy + 5, cw, 2);

        x += cw + 4;
      } else if (t === 2) {
        // Tier 3: Candy boxes, Pocky tall boxes, chocolate cartons
        const bw = 24 + Math.floor(rng() * 20);
        const bh = Math.round(itemAreaH * (0.64 + rng() * 0.26));
        const by = shelfTopY - bh;
        const pal = snackColors[Math.floor(rng() * snackColors.length)];

        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(x + 2, by + 2, bw, bh);

        ctx.fillStyle = pal[0];
        ctx.fillRect(x, by, bw, bh);

        // Diagonal stripe or bright front label
        ctx.fillStyle = pal[1];
        ctx.fillRect(x + 3, by + 6, bw - 6, bh * 0.34);
        ctx.fillStyle = pal[2];
        ctx.fillRect(x + 4, by + bh * 0.56, bw - 8, 5);
        ctx.fillRect(x + 4, by + bh * 0.68, bw - 10, 4);

        // Box edge highlight
        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        ctx.fillRect(x, by, 2, bh);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x + bw - 2, by, 2, bh);

        x += bw + 3;
      } else if (t === 3) {
        // Tier 4: Iconic Japanese triangular Onigiri & Sandwiches!
        const isSandwich = x > W * 0.68;
        if (!isSandwich) {
          const ow = 42;
          const oh = 44;
          const oy = shelfTopY - oh;
          const labelColor = ['#d92b2b', '#e67e22', '#2980b9', '#27ae60', '#c0392b'][Math.floor(rng() * 5)];

          // Dark nori triangle body
          ctx.beginPath();
          ctx.moveTo(x + ow * 0.5, oy);
          ctx.lineTo(x + ow - 2, shelfTopY);
          ctx.lineTo(x + 2, shelfTopY);
          ctx.closePath();
          ctx.fillStyle = '#1b241d';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // White film tear strip down center
          ctx.fillStyle = '#d92b2b';
          ctx.fillRect(x + ow * 0.5 - 2, oy + 4, 4, oh - 6);

          // Colorful circular/oval filling label (鮭, ツナマヨ, 梅)
          ctx.beginPath();
          ctx.ellipse(x + ow * 0.5, oy + oh * 0.62, 11, 8, 0, 0, Math.PI * 2);
          ctx.fillStyle = labelColor;
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x + ow * 0.5 - 6, oy + oh * 0.6, 12, 3);

          // Plastic wrap specular reflection
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.beginPath();
          ctx.moveTo(x + ow * 0.36, oy + 12);
          ctx.lineTo(x + ow * 0.24, shelfTopY - 8);
          ctx.stroke();

          x += ow + 2;
        } else {
          // Triangular konbini sandwiches (egg, ham, strawberry cream)
          const sw = 34;
          const sh = 58;
          const sy = shelfTopY - sh;
          ctx.fillStyle = '#faf6ee';
          ctx.fillRect(x, sy, sw, sh);
          // Filling stripe visible through clear wrapper
          ctx.fillStyle = ['#f5c542', '#e05669', '#52b788', '#d97742'][Math.floor(rng() * 4)];
          ctx.fillRect(x + 9, sy + 4, 7, sh - 8);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x + 16, sy + 4, 5, sh - 8);
          ctx.strokeStyle = 'rgba(180,200,220,0.65)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.5, sy + 0.5, sw - 1, sh - 1);
          x += sw + 4;
        }
      } else {
        // Tier 5 (bottom): Japanese Bento boxes (black/red trays with compartments)
        const bw = 72 + Math.floor(rng() * 24);
        const bh = 42 + Math.floor(rng() * 14);
        const by = shelfTopY - bh;

        // Bento black lacquer-style tray
        roundRectPath(ctx, x, by, bw, bh, 5);
        ctx.fillStyle = '#222428';
        ctx.fill();
        ctx.strokeStyle = '#991b1b';
        ctx.lineWidth = 2;
        ctx.stroke();

        // White rice compartment (left)
        ctx.fillStyle = '#f8f7f2';
        ctx.fillRect(x + 5, by + 6, bw * 0.42, bh - 12);
        // Red umeboshi plum in center of rice
        ctx.beginPath();
        ctx.arc(x + 5 + bw * 0.21, by + bh * 0.5, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#d62828';
        ctx.fill();

        // Savory entree compartments (karaage/salmon/greens)
        ctx.fillStyle = '#c97a2b';
        ctx.fillRect(x + bw * 0.52, by + 6, bw * 0.4, bh * 0.44);
        ctx.fillStyle = '#4f9d53';
        ctx.fillRect(x + bw * 0.52, by + bh * 0.56, bw * 0.18, bh * 0.32);
        ctx.fillStyle = '#e06d53';
        ctx.fillRect(x + bw * 0.74, by + bh * 0.56, bw * 0.18, bh * 0.32);

        // Clear plastic lid diagonal gloss streak
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(x + 8, by + 2);
        ctx.lineTo(x + 26, by + 2);
        ctx.lineTo(x + 12, by + bh - 2);
        ctx.lineTo(x + 2, by + bh - 2);
        ctx.closePath();
        ctx.fill();

        x += bw + 6;
      }
    }

    // Crisp metallic shelf lip & yellow/white Japanese price-tag rail
    ctx.fillStyle = '#d4d8de';
    ctx.fillRect(0, shelfTopY, W, railH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, shelfTopY, W, 2);
    ctx.fillStyle = '#7c8490';
    ctx.fillRect(0, botY - 2, W, 2);

    // Individual price tags along the rail
    for (let px = 14; px < W - 46; px += 62) {
      const isPromo = rng() > 0.72;
      ctx.fillStyle = isPromo ? '#ffe135' : '#ffffff';
      ctx.fillRect(px, shelfTopY + 2, 46, railH - 4);
      ctx.fillStyle = isPromo ? '#d92121' : '#182438';
      ctx.fillRect(px, shelfTopY + 2, isPromo ? 12 : 6, railH - 4);

      ctx.font = `800 10px ${LATIN_FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isPromo ? '#b81111' : '#141a24';
      ctx.fillText(prices[Math.floor(rng() * prices.length)], px + 44, shelfTopY + railH * 0.52);
    }
  }

  return finalizeTexture(canvas, { isColor: true, repeat: true, anisotropy });
}

// ============================================================================
// 8. DRINK COOLER (1024x512): map, emissiveMap
// ============================================================================
function createDrinkCoolerTextures(anisotropy) {
  const W = 1024;
  const H = 512;

  const mapCanvas = makeCanvas(W, H);
  const emCanvas = makeCanvas(W, H);
  const ctx = mapCanvas.getContext('2d');
  const eCtx = emCanvas.getContext('2d');

  // Bright chilled backwall interior
  ctx.fillStyle = '#e8f1f8';
  ctx.fillRect(0, 0, W, H);

  eCtx.fillStyle = '#b4d6f2';
  eCtx.fillRect(0, 0, W, H);

  const tiers = 6;
  const tierH = H / tiers; // ~85.3px
  const railH = 12;
  const rng = createRng(8009);

  // Authentic Japanese beverage rows:
  // 0: Green tea & barley tea PET bottles
  // 1: Blue sports drinks & clear mineral water
  // 2: Red cola & yellow/orange citrus drinks
  // 3: Canned & craft bottled coffee (gold, black, bronze, cream)
  // 4: Silver/gold/navy Japanese beer & chuhai cans
  // 5: Paper milk/tea cartons & iced café latte cups
  const rowSpecs = [
    {
      type: 'pet',
      items: [
        { body: '#1f7a3e', label: '#145a2c', cap: '#1b6e37', accent: '#c9e8a8' },
        { body: '#368f45', label: '#e8f5d8', cap: '#ffffff', accent: '#1e6e2d' },
        { body: '#6b3e1b', label: '#b86823', cap: '#4e2c11', accent: '#ffe4a8' },
      ],
    },
    {
      type: 'pet',
      items: [
        { body: '#d8f0ff', label: '#0068c8', cap: '#005bb5', accent: '#ffffff' },
        { body: '#e6f6ff', label: '#1898e0', cap: '#ffffff', accent: '#ccf0ff' },
        { body: '#eef8ff', label: '#55b8e8', cap: '#88d4f8', accent: '#ffffff' },
      ],
    },
    {
      type: 'pet',
      items: [
        { body: '#2a0c08', label: '#d61c24', cap: '#d61c24', accent: '#ffffff' },
        { body: '#ffd22b', label: '#ffbe0b', cap: '#ff9900', accent: '#ffffff' },
        { body: '#ff7b1c', label: '#f05a00', cap: '#ff7b1c', accent: '#fff4c2' },
      ],
    },
    {
      type: 'can',
      items: [
        { body: '#1c1d22', label: '#d4a644', cap: '#d8dce0', accent: '#ffffff' },
        { body: '#b88628', label: '#f5d27a', cap: '#dce0e6', accent: '#3a2208' },
        { body: '#3e2723', label: '#d7ccc8', cap: '#d8dce0', accent: '#f5b041' },
        { body: '#f0e6d2', label: '#6d4c41', cap: '#dce0e6', accent: '#3e2723' },
      ],
    },
    {
      type: 'can',
      items: [
        { body: '#cfd6de', label: '#1a202c', cap: '#e6ebf0', accent: '#cc1f26' },
        { body: '#d9a520', label: '#ffffff', cap: '#e6ebf0', accent: '#b8860b' },
        { body: '#12386e', label: '#f5d020', cap: '#e6ebf0', accent: '#ffffff' },
        { body: '#2da44e', label: '#fff3a0', cap: '#e6ebf0', accent: '#124e24' },
      ],
    },
    {
      type: 'carton',
      items: [
        { body: '#f5f8fc', label: '#0062c4', cap: '#ffffff', accent: '#7bc4ff' },
        { body: '#fff7e0', label: '#e07a1a', cap: '#fff7e0', accent: '#f5c542' },
        { body: '#f2e8dc', label: '#5c3a21', cap: '#d4b898', accent: '#ffffff' },
        { body: '#ffe8ee', label: '#e04878', cap: '#ffffff', accent: '#ff9eb8' },
      ],
    },
  ];

  for (let t = 0; t < tiers; t++) {
    const topY = Math.round(t * tierH);
    const botY = Math.round((t + 1) * tierH);
    const shelfY = botY - railH;
    const availH = shelfY - topY;
    const spec = rowSpecs[t];

    // Brilliant cool-white LED strip light glowing along underside of top lip
    const ledGrad = ctx.createLinearGradient(0, topY, 0, topY + 26);
    ledGrad.addColorStop(0, '#ffffff');
    ledGrad.addColorStop(0.22, 'rgba(230, 246, 255, 0.85)');
    ledGrad.addColorStop(1, 'rgba(230, 246, 255, 0)');
    ctx.fillStyle = ledGrad;
    ctx.fillRect(0, topY, W, 26);

    const emLedGrad = eCtx.createLinearGradient(0, topY, 0, topY + 34);
    emLedGrad.addColorStop(0, '#ffffff');
    emLedGrad.addColorStop(0.28, '#e8f6ff');
    emLedGrad.addColorStop(1, 'rgba(180, 214, 242, 0.15)');
    eCtx.fillStyle = emLedGrad;
    eCtx.fillRect(0, topY, W, 34);

    // Pack drinks tightly across the shelf
    let x = 8;
    let groupIdx = 0;
    let groupCount = 0;
    let curItem = spec.items[0];

    while (x < W - 12) {
      if (groupCount <= 0) {
        curItem = spec.items[groupIdx % spec.items.length];
        groupIdx++;
        groupCount = 3 + Math.floor(rng() * 4);
      }
      groupCount--;

      const w = spec.type === 'carton' ? 28 : spec.type === 'can' ? 21 : 23;
      const h =
        spec.type === 'carton'
          ? Math.round(availH * 0.82)
          : spec.type === 'can'
            ? Math.round(availH * 0.64)
            : Math.round(availH * 0.84);
      const y = shelfY - h;

      // Draw beverage on BOTH albedo and emissive (glowing backlit cooler look)
      for (let pass = 0; pass < 2; pass++) {
        const g = pass === 0 ? ctx : eCtx;
        g.save();
        if (pass === 1) g.globalAlpha = 0.82;

        if (spec.type === 'pet') {
          // Bottle neck & cap
          g.fillStyle = curItem.cap;
          g.fillRect(x + w * 0.3, y, w * 0.4, 7);
          // Shoulder taper
          g.beginPath();
          g.moveTo(x + w * 0.3, y + 7);
          g.lineTo(x + w * 0.7, y + 7);
          g.lineTo(x + w - 1, y + 18);
          g.lineTo(x + 1, y + 18);
          g.closePath();
          g.fillStyle = curItem.body;
          g.fill();
          // Cylindrical bottle body
          g.fillStyle = curItem.body;
          g.fillRect(x + 1, y + 18, w - 2, h - 18);
          // Wrap label
          g.fillStyle = curItem.label;
          g.fillRect(x + 1, y + 24, w - 2, h * 0.46);
          g.fillStyle = curItem.accent;
          g.fillRect(x + 3, y + 31, w - 6, 5);
        } else if (spec.type === 'can') {
          // Metallic top rim
          g.fillStyle = curItem.cap;
          g.fillRect(x + 2, y, w - 4, 4);
          // Can body
          g.fillStyle = curItem.body;
          g.fillRect(x + 1, y + 4, w - 2, h - 4);
          // Label band
          g.fillStyle = curItem.label;
          g.fillRect(x + 1, y + 12, w - 2, h * 0.38);
          g.fillStyle = curItem.accent;
          g.fillRect(x + 3, y + 18, w - 6, 4);
        } else {
          // Gable-top paper milk/juice carton
          g.fillStyle = curItem.body;
          g.fillRect(x + 1, y + 10, w - 2, h - 10);
          g.beginPath();
          g.moveTo(x + 1, y + 10);
          g.lineTo(x + w * 0.5, y);
          g.lineTo(x + w - 1, y + 10);
          g.closePath();
          g.fillStyle = curItem.cap;
          g.fill();
          g.fillStyle = curItem.label;
          g.fillRect(x + 2, y + 22, w - 4, h * 0.42);
          g.fillStyle = curItem.accent;
          g.fillRect(x + 4, y + 29, w - 8, 5);
        }

        // Crisp vertical cylindrical specular highlight
        g.fillStyle = 'rgba(255,255,255,0.42)';
        g.fillRect(x + 4, y + 10, 3, h - 14);
        // Right side subtle cylindrical shade
        g.fillStyle = 'rgba(0, 12, 28, 0.25)';
        g.fillRect(x + w - 4, y + 8, 3, h - 10);
        g.restore();
      }

      x += w + 3;
    }

    // Shelf deck & price rail (dark on emissive so LED strip pops!)
    ctx.fillStyle = '#cfd6de';
    ctx.fillRect(0, shelfY, W, railH);
    ctx.fillStyle = '#fff9d6';
    for (let px = 16; px < W - 40; px += 68) {
      ctx.fillRect(px, shelfY + 2, 38, railH - 4);
    }

    eCtx.fillStyle = '#0e131a';
    eCtx.fillRect(0, shelfY, W, railH);
    // Crisp white LED strip right below shelf rail (for next tier)
    eCtx.fillStyle = '#ffffff';
    eCtx.fillRect(0, topY, W, 5);
  }

  // Vertical glass-door metallic mullions (4 refrigerated door bays)
  for (let m = 1; m < 4; m++) {
    const mx = Math.round((W / 4) * m);
    ctx.fillStyle = '#2d343e';
    ctx.fillRect(mx - 6, 0, 12, H);
    ctx.fillStyle = '#7c8796';
    ctx.fillRect(mx - 2, 0, 4, H);

    eCtx.fillStyle = '#05070a';
    eCtx.fillRect(mx - 7, 0, 14, H);
  }

  // Outer cooler metal bezel
  ctx.strokeStyle = '#252b34';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  eCtx.strokeStyle = '#000000';
  eCtx.lineWidth = 12;
  eCtx.strokeRect(6, 6, W - 12, H - 12);

  return {
    map: finalizeTexture(mapCanvas, { isColor: true, repeat: true, anisotropy }),
    emissiveMap: finalizeTexture(emCanvas, { isColor: true, repeat: true, anisotropy }),
  };
}

// ============================================================================
// 9. MAGAZINES (1024x512): THREE.CanvasTexture
// ============================================================================
function createMagazinesTexture(anisotropy) {
  const W = 1024;
  const H = 512;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rng = createRng(9013);

  // Dark metallic magazine rack backing
  ctx.fillStyle = '#282d36';
  ctx.fillRect(0, 0, W, H);

  const rows = 3;
  const rowH = H / rows; // ~170px

  const palettes = [
    { bg: '#e63946', head: '#ffe600', accent: '#ffffff', sub: '#1d3557' },
    { bg: '#f8f9fa', head: '#e01e37', accent: '#111111', sub: '#0077b6' },
    { bg: '#00509d', head: '#ffd500', accent: '#ffffff', sub: '#ff4d6d' },
    { bg: '#ffbe0b', head: '#d00000', accent: '#111111', sub: '#ffffff' },
    { bg: '#1b1b2f', head: '#00f5d4', accent: '#f72585', sub: '#ffffff' },
    { bg: '#f4a261', head: '#264653', accent: '#ffffff', sub: '#e76f51' },
    { bg: '#e9ecef', head: '#d90429', accent: '#2b2d42', sub: '#ffba08' },
    { bg: '#2a9d8f', head: '#ffffff', accent: '#ffe66d', sub: '#264653' },
  ];

  const titles = ['JUMP', '週刊', 'MONO', 'VIVI', 'FUJI', 'CAR', 'GOURMET', 'COMIC', 'TRAVEL', 'NEWS'];

  for (let r = 0; r < rows; r++) {
    const topY = Math.round(r * rowH);
    const botY = Math.round((r + 1) * rowH);
    const shelfLipY = botY - 14;

    // Shelf shadow trough
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(0, topY, W, 16);

    let x = 10;
    while (x < W - 18) {
      // Mix wide glossy magazines & narrow thick manga spine stacks
      const isSpineStack = rng() > 0.84;
      if (isSpineStack) {
        const spineW = 14;
        const count = 3 + Math.floor(rng() * 3);
        for (let s = 0; s < count && x < W - 20; s++) {
          const pal = palettes[Math.floor(rng() * palettes.length)];
          const sh = Math.round(rowH * 0.78);
          const sy = shelfLipY - sh;
          ctx.fillStyle = pal.bg;
          ctx.fillRect(x, sy, spineW - 1, sh);
          ctx.fillStyle = pal.head;
          ctx.fillRect(x + 2, sy + 10, spineW - 5, 22);
          ctx.fillStyle = pal.accent;
          ctx.fillRect(x + 3, sy + 42, spineW - 7, sh - 60);
          x += spineW;
        }
        x += 6;
      } else {
        const mw = 84 + Math.floor(rng() * 24);
        const mh = Math.round(rowH * (0.80 + rng() * 0.08));
        const my = shelfLipY - mh;
        const pal = palettes[Math.floor(rng() * palettes.length)];

        // Slight drop shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(x + 4, my + 4, mw, mh);

        // Magazine cover paper base
        ctx.fillStyle = pal.bg;
        ctx.fillRect(x, my, mw, mh);

        // Photo/illustration central hero block
        const imgGrad = ctx.createLinearGradient(x, my + 24, x + mw, my + mh);
        imgGrad.addColorStop(0, pal.sub);
        imgGrad.addColorStop(0.55, pal.bg);
        imgGrad.addColorStop(1, '#181c24');
        ctx.fillStyle = imgGrad;
        ctx.fillRect(x + 6, my + 28, mw - 12, mh - 42);

        // Stylized silhouette/subject blob inside cover photo
        ctx.beginPath();
        ctx.arc(x + mw * 0.54, my + mh * 0.48, mw * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.85;
        ctx.fill();
        ctx.globalAlpha = 1.0;

        // Bold masthead banner at top
        ctx.fillStyle = pal.head;
        ctx.font = `900 20px ${JP_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(titles[Math.floor(rng() * titles.length)], x + mw * 0.5, my + 5, mw - 10);

        // Bold Japanese sidebar headline blocks
        ctx.fillStyle = pal.head;
        ctx.fillRect(x + 6, my + mh * 0.62, mw * 0.56, 12);
        ctx.fillStyle = pal.accent;
        ctx.fillRect(x + 6, my + mh * 0.74, mw * 0.72, 7);
        ctx.fillRect(x + 6, my + mh * 0.83, mw * 0.45, 6);

        // Vivid starburst / circular price callout
        ctx.beginPath();
        ctx.arc(x + mw - 18, my + mh - 24, 13, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe135';
        ctx.fill();
        ctx.font = `900 9px ${LATIN_FONT}`;
        ctx.fillStyle = '#c8102e';
        ctx.textBaseline = 'middle';
        ctx.fillText('¥490', x + mw - 18, my + mh - 24);

        // Glossy diagonal sheen
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(x + mw * 0.15, my);
        ctx.lineTo(x + mw * 0.42, my);
        ctx.lineTo(x + mw * 0.12, my + mh);
        ctx.lineTo(x, my + mh);
        ctx.closePath();
        ctx.fill();

        x += mw + 7;
      }
    }

    // Clear acrylic retaining rail & metallic shelf lip
    ctx.fillStyle = 'rgba(220, 238, 255, 0.32)';
    ctx.fillRect(0, shelfLipY - 26, W, 16);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.fillRect(0, shelfLipY - 26, W, 2);

    ctx.fillStyle = '#b6bec8';
    ctx.fillRect(0, shelfLipY, W, 14);
    ctx.fillStyle = '#586270';
    ctx.fillRect(0, botY - 3, W, 3);
  }

  return finalizeTexture(canvas, { isColor: true, repeat: true, anisotropy });
}

// ============================================================================
// 10. VENDING MACHINES (512x1024): vendingWhite & vendingRed { map, emissiveMap }
// ============================================================================
function createVendingMachineTextures(variant, anisotropy) {
  const W = 512;
  const H = 1024;
  const isRed = variant === 'red';

  const mapCanvas = makeCanvas(W, H);
  const emCanvas = makeCanvas(W, H);
  const ctx = mapCanvas.getContext('2d');
  const eCtx = emCanvas.getContext('2d');

  const rng = createRng(isRed ? 10501 : 10201);

  // Emissive starts pitch-black (metal cabinet does NOT glow)
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  // Painted metal cabinet body
  const bodyGrad = ctx.createLinearGradient(0, 0, W, 0);
  if (isRed) {
    bodyGrad.addColorStop(0, '#96121b');
    bodyGrad.addColorStop(0.14, '#cc1c28');
    bodyGrad.addColorStop(0.5, '#d92330');
    bodyGrad.addColorStop(0.86, '#c21824');
    bodyGrad.addColorStop(1, '#850e16');
  } else {
    bodyGrad.addColorStop(0, '#cfd5dd');
    bodyGrad.addColorStop(0.14, '#eef1f5');
    bodyGrad.addColorStop(0.5, '#f6f8fa');
    bodyGrad.addColorStop(0.86, '#e3e7ee');
    bodyGrad.addColorStop(1, '#bcc3ce');
  }
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle side door seam & subtle vertical body accent stripe
  ctx.fillStyle = isRed ? '#ffffff' : '#0062c4';
  ctx.fillRect(0, 14, W, 28);
  ctx.font = `900 18px ${LATIN_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isRed ? '#cc1c28' : '#ffffff';
  ctx.fillText(isRed ? 'DRINK & REFRESH' : 'FUJI BEVERAGE', W * 0.5, 28);

  // Upper illuminated product display window (y: 58..564)
  const winX = 24;
  const winY = 58;
  const winW = W - 48; // 464
  const winH = 506;

  // Dark metallic window bezel
  roundRectPath(ctx, winX - 6, winY - 6, winW + 12, winH + 12, 10);
  ctx.fillStyle = '#222832';
  ctx.fill();

  // Bright backlit cool-white interior of display showcase
  const backGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
  backGrad.addColorStop(0, '#edf6ff');
  backGrad.addColorStop(0.5, '#f8fbff');
  backGrad.addColorStop(1, '#dcebf7');
  ctx.fillStyle = backGrad;
  ctx.fillRect(winX, winY, winW, winH);

  eCtx.fillStyle = '#cbe4fa';
  eCtx.fillRect(winX, winY, winW, winH);

  // 3 illuminated rows of miniature drinks + glowing つめた〜い / あたたか〜い bars & push buttons
  const rowCount = 3;
  const rowH = winH / rowCount; // ~168.6px
  const drinksPerRow = 7;
  const slotW = (winW - 16) / drinksPerRow;

  const drinkPalettes = [
    { type: 'pet', body: '#1f7a3e', label: '#e8f5d8', cap: '#1b6e37' }, // green tea
    { type: 'pet', body: '#d8f0ff', label: '#0068c8', cap: '#005bb5' }, // sports drink
    { type: 'pet', body: '#2a0c08', label: '#d61c24', cap: '#d61c24' }, // cola
    { type: 'pet', body: '#ffd22b', label: '#ffbe0b', cap: '#ff9900' }, // citrus
    { type: 'pet', body: '#e8f6ff', label: '#45b2e8', cap: '#ffffff' }, // water
    { type: 'can', body: '#1c1d22', label: '#d4a644', cap: '#d8dce0' }, // black coffee
    { type: 'can', body: '#b88628', label: '#fff1cc', cap: '#d8dce0' }, // cafe au lait
    { type: 'can', body: '#f5d042', label: '#c84b18', cap: '#dce0e6' }, // corn soup
    { type: 'pet', body: '#8a4c1e', label: '#f5e1c0', cap: '#633210' }, // milk tea
  ];

  for (let r = 0; r < rowCount; r++) {
    const ry = winY + Math.round(r * rowH);
    const barY = ry + 114;
    const btnY = ry + 140;

    // Bright LED light strip along ceiling of each display row
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(winX, ry, winW, 6);
    eCtx.fillStyle = '#ffffff';
    eCtx.fillRect(winX, ry, winW, 10);

    // Draw 7 miniature sample drinks in this row
    for (let s = 0; s < drinksPerRow; s++) {
      const sx = winX + 8 + s * slotW;
      const isHot = r === 2 && s >= 3; // Bottom row right half = hot coffee & corn soup!
      const pal = isHot
        ? drinkPalettes[5 + (s % 3)]
        : drinkPalettes[(r * 3 + s + (isRed ? 2 : 0)) % 7];

      const dw = pal.type === 'can' ? 30 : 34;
      const dh = pal.type === 'can' ? 68 : 94;
      const dx = sx + (slotW - dw) * 0.5;
      const dy = barY - dh - 4;

      // Soft cast shadow behind sample bottle
      ctx.fillStyle = 'rgba(0, 20, 48, 0.16)';
      ctx.fillRect(dx + 5, dy + 4, dw, dh);

      for (let pass = 0; pass < 2; pass++) {
        const g = pass === 0 ? ctx : eCtx;
        g.save();
        if (pass === 1) g.globalAlpha = 0.72;

        if (pal.type === 'pet') {
          g.fillStyle = pal.cap;
          g.fillRect(dx + dw * 0.3, dy, dw * 0.4, 9);
          g.beginPath();
          g.moveTo(dx + dw * 0.3, dy + 9);
          g.lineTo(dx + dw * 0.7, dy + 9);
          g.lineTo(dx + dw - 2, dy + 24);
          g.lineTo(dx + 2, dy + 24);
          g.closePath();
          g.fillStyle = pal.body;
          g.fill();
          g.fillRect(dx + 2, dy + 24, dw - 4, dh - 24);
          g.fillStyle = pal.label;
          g.fillRect(dx + 2, dy + 34, dw - 4, dh * 0.44);
        } else {
          g.fillStyle = pal.cap;
          g.fillRect(dx + 3, dy, dw - 6, 5);
          g.fillStyle = pal.body;
          g.fillRect(dx + 1, dy + 5, dw - 2, dh - 5);
          g.fillStyle = pal.label;
          g.fillRect(dx + 1, dy + 16, dw - 2, dh * 0.4);
        }

        // Bottle specular highlight
        g.fillStyle = 'rgba(255,255,255,0.48)';
        g.fillRect(dx + 6, dy + 14, 4, dh - 20);
        g.restore();
      }

      // Cold/Hot glowing status strip under each drink
      const barColor = isHot ? '#e62e1e' : '#007ce6';
      const barEm = isHot ? '#ff3c20' : '#00a6ff';
      ctx.fillStyle = barColor;
      ctx.fillRect(sx + 2, barY, slotW - 4, 21);
      eCtx.fillStyle = barEm;
      eCtx.fillRect(sx + 2, barY, slotW - 4, 21);

      // Tiny crisp price & つめた〜い / あたたか〜い label
      const priceStr = pal.type === 'pet' ? '¥160' : '¥140';
      const tempStr = isHot ? 'あたたか〜い' : 'つめた〜い';
      for (let pass = 0; pass < 2; pass++) {
        const g = pass === 0 ? ctx : eCtx;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#ffffff';
        g.font = `700 8px ${JP_FONT}`;
        g.fillText(tempStr, sx + slotW * 0.5, barY + 6.5, slotW - 6);
        g.font = `900 10px ${LATIN_FONT}`;
        g.fillText(priceStr, sx + slotW * 0.5, barY + 15.5, slotW - 6);
      }

      // Push selection button tray below status strip
      ctx.fillStyle = '#333b46';
      ctx.fillRect(sx + 2, btnY - 2, slotW - 4, 26);
      eCtx.fillStyle = '#080a0e';
      eCtx.fillRect(sx + 2, btnY - 2, slotW - 4, 26);

      // Rounded silver/white push button
      roundRectPath(ctx, sx + 8, btnY + 3, slotW - 16, 15, 4);
      ctx.fillStyle = '#d8dee6';
      ctx.fill();
      ctx.strokeStyle = '#6c7582';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tiny glowing green/amber availability LED on button
      const soldOut = rng() > 0.9;
      ctx.beginPath();
      ctx.arc(sx + slotW * 0.5, btnY + 10.5, 3, 0, Math.PI * 2);
      ctx.fillStyle = soldOut ? '#ff3b30' : '#22e564';
      ctx.fill();

      eCtx.beginPath();
      eCtx.arc(sx + slotW * 0.5, btnY + 10.5, 3.5, 0, Math.PI * 2);
      eCtx.fillStyle = soldOut ? '#ff3b30' : '#28ff72';
      eCtx.fill();
    }
  }

  // Subtle diagonal glass reflection across display window (albedo only)
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(winX + 40, winY);
  ctx.lineTo(winX + 180, winY);
  ctx.lineTo(winX + 20, winY + winH);
  ctx.lineTo(winX, winY + winH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Middle payment & control console (y: 582..736)
  const ctrlY = 582;
  const ctrlH = 148;
  roundRectPath(ctx, 26, ctrlY, W - 52, ctrlH, 8);
  ctx.fillStyle = '#2b313b';
  ctx.fill();
  ctx.strokeStyle = '#5c6675';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left side of console: glowing promotional mini decal / IC card touch pad
  roundRectPath(ctx, 44, ctrlY + 18, 128, 112, 8);
  ctx.fillStyle = '#181e28';
  ctx.fill();
  ctx.strokeStyle = '#00b4d8';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = `800 16px ${JP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#70e0ff';
  ctx.fillText('ICカード', 108, ctrlY + 56);
  ctx.font = `700 12px ${LATIN_FONT}`;
  ctx.fillStyle = '#d8f4ff';
  ctx.fillText('Suica / PASMO', 108, ctrlY + 84);

  // Subtle cyan glow on IC reader ring
  roundRectPath(eCtx, 44, ctrlY + 18, 128, 112, 8);
  eCtx.strokeStyle = '#00c8ff';
  eCtx.lineWidth = 3.5;
  eCtx.stroke();
  eCtx.font = `800 16px ${JP_FONT}`;
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  eCtx.fillStyle = '#20b8e8';
  eCtx.fillText('ICカード', 108, ctrlY + 56);

  // Center of console: 1000-yen bill acceptor
  roundRectPath(ctx, 194, ctrlY + 20, 124, 52, 5);
  ctx.fillStyle = '#181c22';
  ctx.fill();
  ctx.fillStyle = '#0c0e12';
  ctx.fillRect(208, ctrlY + 42, 96, 10);
  ctx.font = `700 11px ${JP_FONT}`;
  ctx.fillStyle = '#8ef5a8';
  ctx.fillText('1000円札', 256, ctrlY + 32);

  // Glowing green bill insertion indicator LEDs
  eCtx.fillStyle = '#28ff6a';
  eCtx.fillRect(212, ctrlY + 56, 88, 3);

  // Glowing red 7-segment digital price/credit display
  roundRectPath(ctx, 194, ctrlY + 86, 124, 42, 5);
  ctx.fillStyle = '#14080a';
  ctx.fill();
  ctx.font = `900 28px monospace`;
  ctx.fillStyle = '#ff2a2a';
  ctx.fillText('140', 256, ctrlY + 108);

  eCtx.font = `900 28px monospace`;
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  eCtx.fillStyle = '#ff2e2e';
  eCtx.fillText('140', 256, ctrlY + 108);

  // Right side of console: coin slot, return lever, coin return pocket
  // Metallic coin bezel
  ctx.beginPath();
  ctx.arc(388, ctrlY + 46, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#8f9aa8';
  ctx.fill();
  ctx.fillStyle = '#12151a';
  ctx.fillRect(385, ctrlY + 34, 6, 24);

  // Coin return lever
  roundRectPath(ctx, 430, ctrlY + 32, 24, 34, 4);
  ctx.fillStyle = '#6c7584';
  ctx.fill();
  ctx.fillStyle = '#363d48';
  ctx.fillRect(434, ctrlY + 46, 16, 12);

  // Recessed coin return cup
  roundRectPath(ctx, 360, ctrlY + 82, 98, 48, 6);
  ctx.fillStyle = '#14171d';
  ctx.fill();
  ctx.strokeStyle = '#5a6370';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Lower dark recessed drink pickup chute (y: 762..938)
  const chuteX = 48;
  const chuteY = 762;
  const chuteW = W - 96;
  const chuteH = 166;

  roundRectPath(ctx, chuteX - 6, chuteY - 6, chuteW + 12, chuteH + 12, 10);
  ctx.fillStyle = '#38404d';
  ctx.fill();

  const chuteGrad = ctx.createLinearGradient(0, chuteY, 0, chuteY + chuteH);
  chuteGrad.addColorStop(0, '#0a0c10');
  chuteGrad.addColorStop(0.55, '#181d24');
  chuteGrad.addColorStop(1, '#262d38');
  roundRectPath(ctx, chuteX, chuteY, chuteW, chuteH, 6);
  ctx.fillStyle = chuteGrad;
  ctx.fill();

  // Smoked acrylic flap specular highlight inside chute
  ctx.fillStyle = 'rgba(200, 220, 245, 0.09)';
  ctx.fillRect(chuteX + 10, chuteY + 14, chuteW - 20, 62);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(chuteX + 10, chuteY + 74, chuteW - 20, 3);

  ctx.font = `700 18px ${JP_FONT}`;
  ctx.fillStyle = 'rgba(210, 220, 232, 0.48)';
  ctx.fillText('取り出し口  PUSH', W * 0.5, chuteY + 44);

  // Bottom kickplate ventilation grill & subtle grime near floor
  ctx.fillStyle = '#20252e';
  ctx.fillRect(0, 956, W, 68);
  ctx.fillStyle = '#0d1015';
  for (let gx = 40; gx < W - 40; gx += 14) {
    ctx.fillRect(gx, 972, 7, 34);
  }

  return {
    map: finalizeTexture(mapCanvas, { isColor: true, repeat: false, anisotropy }),
    emissiveMap: finalizeTexture(emCanvas, { isColor: true, repeat: false, anisotropy }),
  };
}

// ============================================================================
// 11. PROMOTIONAL POSTERS (4 x 256x384): Array<THREE.CanvasTexture>
// ============================================================================
function createPostersTextures(anisotropy) {
  const W = 256;
  const H = 384;

  function makePoster(drawFn) {
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');
    drawFn(ctx, W, H);
    // Subtle crisp paper border & tiny glossy window-poster sheen
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, H - 6);
    const sheen = ctx.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
    return finalizeTexture(canvas, { isColor: true, repeat: false, anisotropy });
  }

  // Poster 1: "挽きたてコーヒー ¥120"
  const p1 = makePoster((ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2a160c');
    bg.addColorStop(0.55, '#4e2a16');
    bg.addColorStop(1, '#1e0e07');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Warm golden radial glow behind coffee cup
    const glow = ctx.createRadialGradient(w * 0.5, 222, 10, w * 0.5, 222, 110);
    glow.addColorStop(0, 'rgba(255, 200, 100, 0.45)');
    glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 100, w, 240);

    // Header badge
    ctx.fillStyle = '#d49a42';
    ctx.fillRect(24, 22, w - 48, 28);
    ctx.font = `800 14px ${LATIN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#241208';
    ctx.fillText('FUJI CAFE  •  HOT / ICE', w * 0.5, 36);

    // Main title
    ctx.font = `900 30px ${JP_FONT}`;
    ctx.fillStyle = '#fff5e0';
    ctx.fillText('挽きたて', w * 0.5, 78);
    ctx.font = `900 34px ${JP_FONT}`;
    ctx.fillStyle = '#ffd166';
    ctx.fillText('コーヒー', w * 0.5, 116);

    // Stylized takeaway coffee cup with lid & rising steam
    ctx.strokeStyle = 'rgba(255, 240, 210, 0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * 18, 178);
      ctx.quadraticCurveTo(w * 0.5 + i * 18 - 8, 162, w * 0.5 + i * 18 + 6, 146);
      ctx.stroke();
    }

    // Cup body
    ctx.beginPath();
    ctx.moveTo(86, 198);
    ctx.lineTo(170, 198);
    ctx.lineTo(156, 304);
    ctx.lineTo(100, 304);
    ctx.closePath();
    ctx.fillStyle = '#f5efe6';
    ctx.fill();

    // Kraft sleeve
    ctx.beginPath();
    ctx.moveTo(91, 228);
    ctx.lineTo(165, 228);
    ctx.lineTo(160, 272);
    ctx.lineTo(96, 272);
    ctx.closePath();
    ctx.fillStyle = '#9c6644';
    ctx.fill();

    // Lid
    roundRectPath(ctx, 80, 184, 96, 16, 4);
    ctx.fillStyle = '#201815';
    ctx.fill();

    // Vivid yellow price burst
    ctx.beginPath();
    ctx.arc(194, 294, 42, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd60a';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = `900 28px ${LATIN_FONT}`;
    ctx.fillStyle = '#b5171e';
    ctx.fillText('¥120', 194, 290);
    ctx.font = `700 11px ${JP_FONT}`;
    ctx.fillStyle = '#241208';
    ctx.fillText('(税込)', 194, 314);

    // Bottom tagline
    ctx.font = `700 15px ${JP_FONT}`;
    ctx.fillStyle = '#f0dec2';
    ctx.fillText('香り豊かな一杯をどうぞ', w * 0.5, 352);
  });

  // Poster 2: "ほかほか 肉まん"
  const p2 = makePoster((ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#b5121b');
    bg.addColorStop(0.6, '#d92626');
    bg.addColorStop(1, '#7a0a10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Warm golden sunburst circle behind nikuman
    ctx.beginPath();
    ctx.arc(w * 0.5, 232, 96, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe599';
    ctx.fill();

    // Steam wisps
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * 24, 186);
      ctx.quadraticCurveTo(w * 0.5 + i * 24 + 10, 166, w * 0.5 + i * 24 - 6, 148);
      ctx.stroke();
    }

    // Fluffy steamed nikuman bun
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 248, 66, 48, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(w * 0.5 + 66, 266);
    ctx.quadraticCurveTo(w * 0.5, 278, w * 0.5 - 66, 266);
    ctx.closePath();
    const bunGrad = ctx.createRadialGradient(w * 0.45, 224, 10, w * 0.5, 244, 72);
    bunGrad.addColorStop(0, '#ffffff');
    bunGrad.addColorStop(0.75, '#f6eee0');
    bunGrad.addColorStop(1, '#dfd0b8');
    ctx.fillStyle = bunGrad;
    ctx.fill();

    // Pleated bun crown creases
    ctx.strokeStyle = '#c8b496';
    ctx.lineWidth = 2.5;
    for (let a = -2; a <= 2; a++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 204);
      ctx.quadraticCurveTo(w * 0.5 + a * 12, 218, w * 0.5 + a * 20, 234);
      ctx.stroke();
    }

    // Bamboo steamer rim below bun
    roundRectPath(ctx, 52, 266, w - 104, 24, 6);
    ctx.fillStyle = '#c9934b';
    ctx.fill();
    ctx.strokeStyle = '#8c5d23';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Bold top Japanese titles
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 28px ${JP_FONT}`;
    ctx.fillStyle = '#ffe14d';
    ctx.fillText('ほかほか', w * 0.5, 52);

    ctx.font = `900 56px ${JP_FONT}`;
    ctx.strokeStyle = '#5c050a';
    ctx.lineWidth = 6;
    ctx.strokeText('肉まん', w * 0.5, 112);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('肉まん', w * 0.5, 112);

    // Bottom price ribbon
    roundRectPath(ctx, 30, 310, w - 60, 48, 24);
    ctx.fillStyle = '#ffd60a';
    ctx.fill();
    ctx.font = `900 26px ${JP_FONT}`;
    ctx.fillStyle = '#a30b14';
    ctx.fillText('ジューシー ¥160', w * 0.5, 335, w - 76);
  });

  // Poster 3: "期間限定 スイーツ"
  const p3 = makePoster((ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fff0f5');
    bg.addColorStop(0.55, '#ffd6e5');
    bg.addColorStop(1, '#f7a8c4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Polka dot soft patisserie pattern
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (let y = 24; y < h; y += 34) {
      for (let x = 20; x < w; x += 34) {
        ctx.beginPath();
        ctx.arc(x + ((y / 34) % 2) * 17, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Top ribbon "期間限定"
    roundRectPath(ctx, 42, 24, w - 84, 38, 19);
    ctx.fillStyle = '#d6336c';
    ctx.fill();
    ctx.font = `900 22px ${JP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('期間限定', w * 0.5, 44);

    // Main title "スイーツ"
    ctx.font = `900 44px ${JP_FONT}`;
    ctx.fillStyle = '#5c1a33';
    ctx.fillText('スイーツ', w * 0.5, 98);

    // Stylized strawberry shortcake slice on white plate
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 276, 86, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Cake sponge & cream layers
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(66, 182, 124, 86);
    ctx.fillStyle = '#f6d186';
    ctx.fillRect(66, 204, 124, 18);
    ctx.fillRect(66, 240, 124, 18);
    ctx.fillStyle = '#e63956';
    ctx.fillRect(66, 222, 124, 14);

    // Fresh strawberry on top
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 166, 20, 24, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e01e37';
    ctx.fill();
    ctx.fillStyle = '#2d9348';
    ctx.fillRect(w * 0.5 - 12, 142, 24, 7);

    // Bottom banner
    roundRectPath(ctx, 24, 314, w - 48, 46, 10);
    ctx.fillStyle = '#5c1a33';
    ctx.fill();
    ctx.font = `800 20px ${JP_FONT}`;
    ctx.fillStyle = '#ffe5ee';
    ctx.fillText('ご褒美ロール ¥298', w * 0.5, 338, w - 64);
  });

  // Poster 4: "新作 おにぎりフェア"
  const p4 = makePoster((ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#004e98');
    bg.addColorStop(0.58, '#006bc2');
    bg.addColorStop(1, '#003566');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Cream circle backdrop
    ctx.beginPath();
    ctx.arc(w * 0.5, 226, 90, 0, Math.PI * 2);
    ctx.fillStyle = '#faf6eb';
    ctx.fill();

    // Red hanko badge "新作"
    ctx.beginPath();
    ctx.arc(54, 52, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#e63946';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = `900 22px ${JP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('新作', 54, 53);

    // Title
    ctx.font = `900 32px ${JP_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('おにぎり', 156, 48, 140);
    ctx.font = `900 36px ${JP_FONT}`;
    ctx.fillStyle = '#ffd60a';
    ctx.fillText('フェア', 156, 92, 140);

    // Crisp triangular Onigiri illustration
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 146);
    ctx.quadraticCurveTo(w * 0.5 + 66, 206, w * 0.5 + 64, 276);
    ctx.quadraticCurveTo(w * 0.5, 290, w * 0.5 - 64, 276);
    ctx.quadraticCurveTo(w * 0.5 - 66, 206, w * 0.5, 146);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#d9d2c5';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Nori seaweed wrap on lower half
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 48, 214);
    ctx.lineTo(w * 0.5 + 48, 214);
    ctx.lineTo(w * 0.5 + 54, 278);
    ctx.quadraticCurveTo(w * 0.5, 288, w * 0.5 - 54, 278);
    ctx.closePath();
    ctx.fillStyle = '#19241c';
    ctx.fill();

    // Salmon filling peek at summit
    ctx.beginPath();
    ctx.ellipse(w * 0.5, 186, 18, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f26a4f';
    ctx.fill();

    // Bottom price bar
    ctx.fillStyle = '#ffd60a';
    ctx.fillRect(20, 322, w - 40, 42);
    ctx.font = `900 22px ${JP_FONT}`;
    ctx.fillStyle = '#003566';
    ctx.fillText('具材たっぷり ¥150〜', w * 0.5, 344, w - 54);
  });

  return [p1, p2, p3, p4];
}

// ============================================================================
// 12. NOBORI FLAGS (3 x 256x768): Array<THREE.CanvasTexture>
// ============================================================================
function createNoboriFlagTextures(anisotropy) {
  const W = 256;
  const H = 768;

  function makeFlag(drawFn) {
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');
    drawFn(ctx, W, H);

    // Subtle woven pongee cloth micro-grain
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let y = 0; y < H; y += 4) {
      ctx.fillRect(0, y, W, 1);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    for (let x = 0; x < W; x += 4) {
      ctx.fillRect(x, 0, 1, H);
    }

    // Pole sleeve stitching & white chichi (fabric tie loop) accents along left edge
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 12);
    ctx.lineTo(14, H - 12);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#f4f6f8';
    for (const ty of [60, 220, 384, 548, 708]) {
      ctx.fillRect(0, ty - 14, 10, 28);
    }

    return finalizeTexture(canvas, { isColor: true, repeat: false, anisotropy });
  }

  // Flag 1: "挽きたて コーヒー"
  const f1 = makeFlag((ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#3a1f10');
    bg.addColorStop(0.5, '#593118');
    bg.addColorStop(1, '#261208');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Warm cream side accent panel
    ctx.fillStyle = '#f5e6cc';
    ctx.fillRect(w - 58, 0, 58, h);
    ctx.fillStyle = '#d49a42';
    ctx.fillRect(w - 64, 0, 6, h);

    // Top badge
    roundRectPath(ctx, 28, 30, 148, 54, 27);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.font = `900 28px ${LATIN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3a1f10';
    ctx.fillText('¥120', 102, 58);

    // Vertical main Japanese typography
    ctx.font = `900 76px ${JP_FONT}`;
    drawVerticalJapanese(ctx, 'コーヒー', 104, 180, 106, '#ffffff', '#1e0d05', 8);

    // Secondary vertical text on cream strip
    ctx.font = `900 40px ${JP_FONT}`;
    drawVerticalJapanese(ctx, '挽きたて', w - 29, 170, 66, '#4a2511');

    // Bottom badge
    ctx.font = `800 24px ${LATIN_FONT}`;
    ctx.fillStyle = '#ffd166';
    ctx.fillText('HOT / ICE', 104, 706);
  });

  // Flag 2: "24時間営業 ATM"
  const f2 = makeFlag((ctx, w, h) => {
    ctx.fillStyle = '#0062cc';
    ctx.fillRect(0, 0, w, h);

    // Diagonal white sash
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 110);
    ctx.lineTo(w, 60);
    ctx.lineTo(w, 550);
    ctx.lineTo(0, 600);
    ctx.closePath();
    ctx.fill();

    // Accent stripes
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, w, 26);
    ctx.fillStyle = '#f06595';
    ctx.fillRect(0, h - 26, w, 26);

    // Top "24H"
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 54px ${LATIN_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('24H', w * 0.52, 62);

    // Vertical "24時間営業" (split: 時間営業 vertically in crisp cobalt)
    ctx.font = `900 78px ${JP_FONT}`;
    drawVerticalJapanese(ctx, '時間営業', w * 0.52, 185, 96, '#004ea2', '#e8f4ff', 4);

    // Bottom vivid red ATM badge
    roundRectPath(ctx, 32, 616, w - 54, 96, 16);
    ctx.fillStyle = '#e02430';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.font = `900 58px ${LATIN_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ATM', w * 0.52, 666);
  });

  // Flag 3: "新発売 肉まん"
  const f3 = makeFlag((ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#d61c24');
    bg.addColorStop(0.5, '#eb3223');
    bg.addColorStop(1, '#a81018');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Golden-yellow top burst header
    ctx.fillStyle = '#ffd60a';
    ctx.fillRect(0, 0, w, 152);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 48px ${JP_FONT}`;
    ctx.fillStyle = '#c41019';
    ctx.fillText('新発売', w * 0.52, 78);

    // Huge bold vertical "肉まん"
    ctx.font = `900 118px ${JP_FONT}`;
    drawVerticalJapanese(ctx, '肉まん', w * 0.52, 260, 146, '#ffffff', '#6b070c', 10);

    // Bottom warm cream pill "ほかほか"
    roundRectPath(ctx, 28, 650, w - 48, 76, 38);
    ctx.fillStyle = '#fff5d6';
    ctx.fill();
    ctx.font = `900 36px ${JP_FONT}`;
    ctx.fillStyle = '#c41019';
    ctx.fillText('ほかほか', w * 0.52, 690);
  });

  return [f1, f2, f3];
}

// ============================================================================
// 13. ROAD SIGN CROSSWALK (256x256): Japanese blue pentagon pedestrian sign
// ============================================================================
function createRoadSignCrosswalkTexture(anisotropy) {
  const W = 256;
  const H = 256;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Clear transparent background outside pentagon
  ctx.clearRect(0, 0, W, H);

  function pentagonPath(inset = 0) {
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 8 + inset * 1.15);
    ctx.lineTo(W - 10 - inset, 88 + inset * 0.45);
    ctx.lineTo(W - 10 - inset, H - 10 - inset);
    ctx.lineTo(10 + inset, H - 10 - inset);
    ctx.lineTo(10 + inset, 88 + inset * 0.45);
    ctx.closePath();
  }

  // Outer white reflective rim
  pentagonPath(0);
  ctx.fillStyle = '#eef2f6';
  ctx.fill();

  // Official Japanese road sign blue (#0055a5)
  pentagonPath(9);
  ctx.fillStyle = '#0055a5';
  ctx.fill();

  // Subtle retro-reflective metallic sheen gradient
  pentagonPath(9);
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = sheen;
  ctx.fill();

  // Crisp white zebra crosswalk bars at bottom
  ctx.fillStyle = '#f6f8fa';
  ctx.beginPath();
  ctx.moveTo(46, 206);
  ctx.lineTo(210, 206);
  ctx.lineTo(222, 224);
  ctx.lineTo(34, 224);
  ctx.closePath();
  ctx.fill();

  // Crosswalk stripes cutouts
  ctx.fillStyle = '#0055a5';
  for (let i = 0; i < 4; i++) {
    const sx = 66 + i * 38;
    ctx.fillRect(sx, 205, 12, 20);
  }

  // Crisp Japanese walking pedestrian icon (white silhouette)
  ctx.fillStyle = '#f6f8fa';
  ctx.strokeStyle = '#f6f8fa';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Head
  ctx.beginPath();
  ctx.arc(124, 72, 14, 0, Math.PI * 2);
  ctx.fill();

  // Torso (slightly forward lean)
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(123, 98);
  ctx.lineTo(128, 144);
  ctx.stroke();

  // Arms swinging
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(124, 106);
  ctx.lineTo(94, 134);
  ctx.moveTo(125, 106);
  ctx.lineTo(156, 126);
  ctx.lineTo(170, 144);
  ctx.stroke();

  // Striding legs
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(126, 144);
  ctx.lineTo(100, 198);
  ctx.moveTo(130, 144);
  ctx.lineTo(154, 174);
  ctx.lineTo(164, 198);
  ctx.stroke();

  return finalizeTexture(canvas, { isColor: true, repeat: false, anisotropy });
}

// ============================================================================
// 14. ROAD SIGN SPEED 40 (256x256): Japanese circular speed limit 40
// ============================================================================
function createRoadSignSpeed40Texture(anisotropy) {
  const W = 256;
  const H = 256;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, W, H);
  const cx = W * 0.5;
  const cy = H * 0.5;

  // Outer white reflective rim
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fillStyle = '#eef2f5';
  ctx.fill();

  // Thick official Japanese crimson-red ring
  ctx.beginPath();
  ctx.arc(cx, cy, 116, 0, Math.PI * 2);
  ctx.fillStyle = '#d41f26';
  ctx.fill();

  // Crisp white inner circle
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.fillStyle = '#f6f8fa';
  ctx.fill();

  // Crisp official Japanese blue "40" numerals
  ctx.font = `900 104px ${LATIN_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#004ea2';
  ctx.fillText('40', cx, cy + 5);

  // Subtle weathered reflective sheeting gloss
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.15)');
  ctx.fillStyle = sheen;
  ctx.fill();

  return finalizeTexture(canvas, { isColor: true, repeat: false, anisotropy });
}

// ============================================================================
// 15. LICENSE PLATES (256x128): licensePlateWhite & licensePlateYellow
// ============================================================================
function createLicensePlateTexture(isYellow, anisotropy) {
  const W = 256;
  const H = 128;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const bg = isYellow ? '#f2ca1e' : '#f2f4ef';
  const fg = isYellow ? '#16181c' : '#0b5c36';

  // Metal plate base
  roundRectPath(ctx, 2, 2, W - 4, H - 4, 8);
  ctx.fillStyle = bg;
  ctx.fill();

  // Subtle vertical metallic stamping gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Embossed perimeter border rim
  roundRectPath(ctx, 6, 6, W - 12, H - 12, 5);
  ctx.strokeStyle = isYellow ? '#b5930e' : '#bcc4be';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Mounting bolts (left has official aluminum seal cap on white standard plates)
  for (const bx of [50, W - 50]) {
    ctx.beginPath();
    ctx.arc(bx, 24, bx === 50 && !isYellow ? 8 : 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#9aa3ad';
    ctx.fill();
    ctx.strokeStyle = '#555d66';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Top line: "富士山 580"
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.font = `800 28px ${JP_FONT}`;
  ctx.fillText('富士山 580', W * 0.5, 30, 146);

  // Bottom left hiragana: "あ" (white) / "さ" (yellow)
  ctx.font = `800 32px ${JP_FONT}`;
  ctx.fillText(isYellow ? 'さ' : 'あ', 36, 86);

  // Bottom main 4-digit number: "37-76" / "24-18"
  ctx.font = `900 58px ${LATIN_FONT}`;
  ctx.fillText(isYellow ? '24-18' : '37-76', 148, 86, 178);

  return finalizeTexture(canvas, { isColor: true, repeat: false, anisotropy });
}

// ============================================================================
// 16. ROOF TILE (512x512, seamless): map, normalMap (Japanese Kawara 瓦)
// ============================================================================
function createRoofTileTextures(anisotropy) {
  const W = 512;
  const H = 512;

  const albedoCanvas = makeCanvas(W, H);
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(W, H);
  const aData = aImg.data;
  const heightField = new Float32Array(W * H);

  // 8 horizontal wavy S-curve tiles x 6 overlapping vertical courses
  const tilesX = 8;
  const coursesY = 6;

  const LOW = 128;
  const weatherLow = new Float32Array(LOW * LOW);
  for (let y = 0; y < LOW; y++) {
    const v = y / LOW;
    const r0 = y * LOW;
    for (let x = 0; x < LOW; x++) {
      weatherLow[r0 + x] = periodicFbm2D(x / LOW, v, 8, 3, 16001, 0.52);
    }
  }

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;

    const cy = v * coursesY;
    const courseIdx = Math.floor(cy);
    const localV = cy - courseIdx; // 0 = upper tucked edge, 1 = bottom overlapping drip edge

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const p4 = idx * 4;

      const cx = u * tilesX;
      const tileIdx = Math.floor(cx);
      const localU = cx - tileIdx;

      // Iconic Japanese S-curved kawara cross-section wave
      // Asymmetric ceramic ridge + broad concave rainwater trough
      const wave = 0.5 + 0.5 * Math.cos((localU - 0.22) * Math.PI * 2);
      const ridge = Math.pow(wave, 1.45);

      // Vertical shingle overlap ramp (bottom lip drops sharply onto course below)
      const overlapLip = smoothstep(0.0, 0.09, localV);
      const courseSlope = localV * 0.28 * overlapLip;

      // Crisp interlocking vertical side seam between adjacent tiles
      const sideSeam = 1 - smoothstep(0.0, 0.055, Math.min(localU, 1 - localU));

      // Subtle ceramic weathering & fine glaze variation
      const weather = sampleGridBilinear(weatherLow, LOW, u, v);
      const grit = hash2i(x, y, 16103);
      const tileVar = (hash2i(tileIdx, courseIdx, 16217) - 0.5) * 14;

      // Heightfield for crisp dusk highlights on wavy ridges
      heightField[idx] =
        ridge * 0.56 +
        courseSlope -
        (1 - overlapLip) * 0.34 -
        sideSeam * 0.14 +
        (weather - 0.5) * 0.05 +
        (grit - 0.5) * 0.02;

      // Dark smoked charcoal-slate ibushi-kawara albedo
      let lum = 44 + tileVar + ridge * 16 + (weather - 0.5) * 14 + (grit - 0.5) * 6;
      // Deep AO shadow immediately beneath overlapping horizontal tile lip
      lum *= lerp(0.36, 1.0, smoothstep(0.0, 0.17, localV));
      // Subtle AO in vertical seam
      lum *= 1 - sideSeam * 0.32;

      let r = lum * 0.92;
      let g = lum * 0.97;
      let b = lum * 1.08; // cool slate ceramic glaze

      // Subtle organic dust/lichen tucked in deep rainwater troughs
      const trough = (1 - ridge) * smoothstep(0.52, 0.78, weather);
      if (trough > 0.05) {
        r = lerp(r, 56, trough * 0.3);
        g = lerp(g, 60, trough * 0.3);
        b = lerp(b, 54, trough * 0.3);
      }

      aData[p4] = clamp(Math.round(r), 0, 255);
      aData[p4 + 1] = clamp(Math.round(g), 0, 255);
      aData[p4 + 2] = clamp(Math.round(b), 0, 255);
      aData[p4 + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  const normalCanvas = heightFieldToNormalCanvas(heightField, W, H, 3.4, true);

  return {
    map: finalizeTexture(albedoCanvas, { isColor: true, repeat: true, anisotropy }),
    normalMap: finalizeTexture(normalCanvas, { isColor: false, repeat: true, anisotropy }),
  };
}

// ============================================================================
// 17. STORE FLOOR (512x512, seamless): map, roughnessMap
// ============================================================================
function createStoreFloorTextures(anisotropy) {
  const W = 512;
  const H = 512;

  const albedoCanvas = makeCanvas(W, H);
  const roughCanvas = makeCanvas(W, H);
  const aCtx = albedoCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  const aImg = aCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const aData = aImg.data;
  const rData = rImg.data;

  const tiles = 4;
  const tileSize = W / tiles; // 128px square linoleum tiles

  const LOW = 128;
  const grainLow = new Float32Array(LOW * LOW);
  const scuffLow = new Float32Array(LOW * LOW);
  for (let y = 0; y < LOW; y++) {
    const v = y / LOW;
    const r0 = y * LOW;
    for (let x = 0; x < LOW; x++) {
      const u = x / LOW;
      grainLow[r0 + x] = periodicFbm2D(u, v, 32, 3, 17107, 0.55);
      scuffLow[r0 + x] = periodicWarpedFbm2D(u, v, 4, 3, 0.08, 17203, 0.5);
    }
  }

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;
    const ty = Math.floor(y / tileSize);
    const ly = y - ty * tileSize;
    const dy = Math.min(ly, tileSize - ly);

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const p4 = idx * 4;
      const tx = Math.floor(x / tileSize);
      const lx = x - tx * tileSize;
      const dx = Math.min(lx, tileSize - lx);

      const seam = 1 - smoothstep(0.8, 2.3, Math.min(dx, dy));
      const tileTint = (hash2i(tx, ty, 17011) - 0.5) * 7;

      // Subtle vinyl terrazzo flecks & light foot-traffic scuff streaks
      const grain = sampleGridBilinear(grainLow, LOW, u, v);
      const scuff = sampleGridBilinear(scuffLow, LOW, u, v);
      const scuffMask = smoothstep(0.64, 0.84, scuff);
      const fleck = hash2i(x, y, 17317);

      // Clean warm-ivory / light warm-grey convenience store linoleum
      let lum = 214 + tileTint + (grain - 0.5) * 10 - scuffMask * 10;
      if (fleck > 0.955) lum += 14;
      else if (fleck < 0.05) lum -= 16;

      let r = lum * 1.015;
      let g = lum * 1.0;
      let b = lum * 0.97;

      // Subtle grey grout seam
      if (seam > 0.01) {
        r = lerp(r, 152, seam * 0.78);
        g = lerp(g, 150, seam * 0.78);
        b = lerp(b, 146, seam * 0.78);
      }

      aData[p4] = clamp(Math.round(r), 0, 255);
      aData[p4 + 1] = clamp(Math.round(g), 0, 255);
      aData[p4 + 2] = clamp(Math.round(b), 0, 255);
      aData[p4 + 3] = 255;

      // Semi-glossy waxed linoleum (~0.20-0.28), scuffed zones (~0.42), matte seams (~0.72)
      let rough = 0.22 + (grain - 0.5) * 0.06 + scuffMask * 0.18;
      rough = lerp(rough, 0.72, seam);
      const rb = clamp(Math.round(clamp(rough, 0.14, 0.85) * 255), 0, 255);
      rData[p4] = rb;
      rData[p4 + 1] = rb;
      rData[p4 + 2] = rb;
      rData[p4 + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeTexture(albedoCanvas, { isColor: true, repeat: true, anisotropy }),
    roughnessMap: finalizeTexture(roughCanvas, { isColor: false, repeat: true, anisotropy }),
  };
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Generates and returns the complete procedural PBR texture & Japanese signage library
 * for the Mount Fuji convenience store dusk-after-rain scene.
 *
 * @param {THREE.WebGLRenderer} [renderer]
 */
export function createTextureLibrary(renderer) {
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  const anisotropy = Math.min(8, maxAniso);

  return {
    asphalt: createAsphaltTextures(anisotropy),
    concrete: createConcreteTextures(anisotropy),
    wallPanel: createWallPanelTextures(anisotropy),
    fasciaSign: createFasciaSignTextures(anisotropy),
    poleSignTop: createPoleSignTopTextures(anisotropy),
    poleSignSub: createPoleSignSubTextures(anisotropy),
    shelfGoods: createShelfGoodsTexture(anisotropy),
    drinkCooler: createDrinkCoolerTextures(anisotropy),
    magazines: createMagazinesTexture(anisotropy),
    vendingWhite: createVendingMachineTextures('white', anisotropy),
    vendingRed: createVendingMachineTextures('red', anisotropy),
    posters: createPostersTextures(anisotropy),
    noboriFlags: createNoboriFlagTextures(anisotropy),
    roadSignCrosswalk: createRoadSignCrosswalkTexture(anisotropy),
    roadSignSpeed40: createRoadSignSpeed40Texture(anisotropy),
    licensePlateWhite: createLicensePlateTexture(false, anisotropy),
    licensePlateYellow: createLicensePlateTexture(true, anisotropy),
    roofTile: createRoofTileTextures(anisotropy),
    storeFloor: createStoreFloorTextures(anisotropy),
  };
}
