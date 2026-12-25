/**
 * Fast deterministic PRNG, strictly seamless periodic 2D noise,
 * periodic Voronoi crack networks, and Sobel normal-map utilities
 * for procedural PBR texture generation.
 */

export function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Mulberry32 deterministic PRNG returning values in [0, 1).
 */
export function createRng(seed = 1337) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fast integer 2D hash returning float in [0, 1).
 */
export function hash2i(ix, iy, seed = 0) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Strictly periodic 2D value noise on [0, 1) x [0, 1) with integer periods (px, py).
 * Uses quintic Hermite smoothing for C2 continuity (no grid artifacts in normals).
 */
export function periodicValue2D(u, v, px, py, seed = 0) {
  const x = u * px;
  const y = v * py;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;

  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const ix0 = (px & (px - 1)) === 0 ? x0 & (px - 1) : ((x0 % px) + px) % px;
  const iy0 = (py & (py - 1)) === 0 ? y0 & (py - 1) : ((y0 % py) + py) % py;
  const ix1 = ix0 + 1 >= px ? 0 : ix0 + 1;
  const iy1 = iy0 + 1 >= py ? 0 : iy0 + 1;

  const n00 = hash2i(ix0, iy0, seed);
  const n10 = hash2i(ix1, iy0, seed);
  const n01 = hash2i(ix0, iy1, seed);
  const n11 = hash2i(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Seamless multi-octave periodic FBM noise in [0, 1].
 */
export function periodicFbm2D(u, v, basePeriod = 8, octaves = 4, seed = 0, persistence = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicValue2D(u, v, period, period, seed + i * 97);
    norm += amp;
    amp *= persistence;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Seamless anisotropic periodic FBM (different X and Y base periods).
 */
export function periodicFbmAniso2D(u, v, px, py, octaves = 4, seed = 0, persistence = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let curX = px;
  let curY = py;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicValue2D(u, v, curX, curY, seed + i * 131);
    norm += amp;
    amp *= persistence;
    curX *= 2;
    curY *= 2;
  }
  return sum / norm;
}

/**
 * Seamless domain-warped FBM for organic puddles, moisture halos, and stains.
 */
export function periodicWarpedFbm2D(
  u,
  v,
  basePeriod = 4,
  octaves = 4,
  warpAmp = 0.08,
  seed = 0,
  persistence = 0.52
) {
  const wx = periodicFbm2D(u, v, basePeriod, 2, seed + 503, 0.5) - 0.5;
  const wy = periodicFbm2D(u, v, basePeriod, 2, seed + 887, 0.5) - 0.5;
  const wu = (((u + wx * warpAmp) % 1) + 1) % 1;
  const wv = (((v + wy * warpAmp) % 1) + 1) % 1;
  return periodicFbm2D(wu, wv, basePeriod, octaves, seed, persistence);
}

/**
 * Seamless periodic Voronoi cellular distance (returns edge distance f2 - f1 for cracks).
 * Precomputes cell feature points so evaluating 1M pixels is very fast.
 */
export function createPeriodicVoronoi(cellsX, cellsY, seed = 42, jitter = 0.88) {
  const count = cellsX * cellsY;
  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const rng = createRng(seed);
  const margin = (1 - jitter) * 0.5;
  for (let j = 0; j < cellsY; j++) {
    for (let i = 0; i < cellsX; i++) {
      const idx = j * cellsX + i;
      px[idx] = margin + rng() * jitter;
      py[idx] = margin + rng() * jitter;
    }
  }

  return function sampleEdge(u, v) {
    const gx = u * cellsX;
    const gy = v * cellsY;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;

    let d1 = 1e9;
    let d2 = 1e9;

    for (let oy = -1; oy <= 1; oy++) {
      let ny = iy + oy;
      if (ny < 0) ny += cellsY;
      else if (ny >= cellsY) ny -= cellsY;
      const rowOff = ny * cellsX;

      for (let ox = -1; ox <= 1; ox++) {
        let nx = ix + ox;
        if (nx < 0) nx += cellsX;
        else if (nx >= cellsX) nx -= cellsX;

        const idx = rowOff + nx;
        const dx = ox + px[idx] - fx;
        const dy = oy + py[idx] - fy;
        const distSq = dx * dx + dy * dy;

        if (distSq < d1) {
          d2 = d1;
          d1 = distSq;
        } else if (distSq < d2) {
          d2 = distSq;
        }
      }
    }

    return Math.sqrt(d2) - Math.sqrt(d1);
  };
}

/**
 * Converts a Float32Array heightfield [0..1] into an OpenGL tangent-space
 * normal map canvas (Three.js flipY=true compatible) using a 3x3 Sobel filter.
 * Optionally accepts a puddleMask Float32Array to smoothly flatten normals over standing water.
 */
export function heightFieldToNormalCanvas(
  heightData,
  width,
  height,
  strength = 3.0,
  wrap = true,
  flattenMask = null,
  flattenAmount = 0.96
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const out = img.data;

  for (let y = 0; y < height; y++) {
    const ym1 = y === 0 ? (wrap ? height - 1 : 0) : y - 1;
    const yp1 = y === height - 1 ? (wrap ? 0 : height - 1) : y + 1;
    const rowM = ym1 * width;
    const rowC = y * width;
    const rowP = yp1 * width;

    for (let x = 0; x < width; x++) {
      const xm1 = x === 0 ? (wrap ? width - 1 : 0) : x - 1;
      const xp1 = x === width - 1 ? (wrap ? 0 : width - 1) : x + 1;

      const tl = heightData[rowM + xm1];
      const tc = heightData[rowM + x];
      const tr = heightData[rowM + xp1];
      const ml = heightData[rowC + xm1];
      const mr = heightData[rowC + xp1];
      const bl = heightData[rowP + xm1];
      const bc = heightData[rowP + x];
      const br = heightData[rowP + xp1];

      // Sobel gradients
      // In canvas coords (+x right = +u, +y down = -v):
      // dh/du ~ (tr + 2*mr + br) - (tl + 2*ml + bl)
      // dh/dv ~ (tl + 2*tc + tr) - (bl + 2*bc + br)
      // Normal = normalize(-dh/du, -dh/dv, 1)
      const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let localStrength = strength;
      if (flattenMask) {
        const flat = flattenMask[rowC + x];
        localStrength *= 1 - flat * flattenAmount;
      }

      let nx = -dX * localStrength;
      let ny = dY * localStrength;
      let nz = 1.0;

      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = (rowC + x) * 4;
      out[p] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      out[p + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      out[p + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      out[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
