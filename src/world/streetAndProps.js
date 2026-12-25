import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

/**
 * Safely resolves a THREE.Texture from a texture entry (direct texture or { map }).
 */
function resolveTex(entry) {
  if (!entry) return null;
  if (entry.isTexture) return entry;
  if (entry.map && entry.map.isTexture) return entry.map;
  return null;
}

/**
 * Clones a texture wrapper (sharing underlying image data) with tiling repeat configured.
 */
function tiledTexture(tex, repeatX, repeatY) {
  if (!tex || !tex.isTexture) return null;
  const cloned = tex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(repeatX, repeatY);
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Procedural weathered paint alpha/roughness texture for scuffed Japanese road markings.
 */
function createRoadPaintWearTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tire scuff streaks & tarmac pebble pores
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.6 + rand() * 2.4;
    const v = Math.floor(140 + rand() * 90);
    ctx.fillStyle = `rgba(${v},${v},${v},${0.16 + rand() * 0.32})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 36; i++) {
    const y = rand() * 256;
    ctx.fillStyle = `rgba(120,120,120,${0.08 + rand() * 0.14})`;
    ctx.fillRect(0, y, 256, 2 + rand() * 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Procedural Japanese utility pole black-and-yellow diagonal hazard band texture.
 */
function createHazardBandTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d9b51c';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#181818';
  const stripeW = 32;
  for (let x = -256; x < 512; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW + 256, 256);
    ctx.lineTo(x + 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  // Subtle grime darkening
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(20,18,14,0.22)');
  grad.addColorStop(0.5, 'rgba(20,18,14,0.06)');
  grad.addColorStop(1, 'rgba(20,18,14,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural white steel wire-mesh fence alpha texture.
 */
function createMeshFenceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = '#dde2e6';
  ctx.lineWidth = 4;
  // Vertical wires (tight Japanese welded mesh)
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  // Horizontal wires
  ctx.lineWidth = 3.5;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  // Top & bottom heavier wire borders
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(256, 4);
  ctx.moveTo(0, 252);
  ctx.lineTo(256, 252);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural weathered blue-and-white Japanese accessible / priority parking icon decal.
 */
function createWheelchairDecalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Weathered blue square background
  ctx.fillStyle = 'rgba(32, 92, 162, 0.80)';
  ctx.fillRect(14, 14, 228, 228);

  // White inner border
  ctx.strokeStyle = 'rgba(232, 236, 240, 0.84)';
  ctx.lineWidth = 10;
  ctx.strokeRect(26, 26, 204, 204);

  // International wheelchair pictogram
  ctx.strokeStyle = 'rgba(235, 238, 242, 0.86)';
  ctx.fillStyle = 'rgba(235, 238, 242, 0.86)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Head
  ctx.beginPath();
  ctx.arc(118, 68, 15, 0, Math.PI * 2);
  ctx.fill();

  // Back + seat + leg
  ctx.beginPath();
  ctx.moveTo(116, 90);
  ctx.lineTo(118, 142);
  ctx.lineTo(164, 142);
  ctx.lineTo(178, 188);
  ctx.lineTo(194, 184);
  ctx.stroke();

  // Arm
  ctx.beginPath();
  ctx.moveTo(118, 114);
  ctx.lineTo(154, 114);
  ctx.stroke();

  // Wheel arc
  ctx.beginPath();
  ctx.arc(112, 162, 38, 0.35, Math.PI * 1.48);
  ctx.stroke();

  // Subtle asphalt wear speckles
  let s = 42;
  const r = () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.25})`;
    ctx.fillRect(r() * 256, r() * 256, 2 + r() * 4, 2 + r() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural yellow Japanese tactile paving (点字ブロック) texture.
 */
function createTactilePavingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c8a92a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#9a801e';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 124, 124);

  // Tactile warning dots (5x5 grid)
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = 16 + col * 24;
      const cy = 16 + row * 24;
      ctx.fillStyle = '#e0c240';
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b7219';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Adds a catenary overhead wire mesh between two 3D points.
 */
function createCatenaryWire(pStart, pEnd, sag, radius, material) {
  const pts = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = new THREE.Vector3().lerpVectors(pStart, pEnd, t);
    p.y -= 4.0 * sag * t * (1.0 - t);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 16, radius, 5, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  return mesh;
}

/**
 * Builds a single Japanese steel W-beam guardrail run along X at fixed Z.
 */
function createGuardrailSpan(xStart, xEnd, z, baseY, facingSign, mats) {
  const spanGroup = new THREE.Group();
  const len = Math.abs(xEnd - xStart);
  const cx = (xStart + xEnd) * 0.5;
  const beamCenterY = baseY + 0.56;

  // Corrugated W-beam cross-section extruded along X
  const wShape = new THREE.Shape();
  wShape.moveTo(0.0, -0.15);
  wShape.lineTo(0.045, -0.10);
  wShape.lineTo(0.045, -0.045);
  wShape.lineTo(0.008, 0.0);
  wShape.lineTo(0.045, 0.045);
  wShape.lineTo(0.045, 0.10);
  wShape.lineTo(0.0, 0.15);
  wShape.lineTo(-0.015, 0.15);
  wShape.lineTo(0.028, 0.095);
  wShape.lineTo(0.028, 0.045);
  wShape.lineTo(-0.008, 0.0);
  wShape.lineTo(0.028, -0.045);
  wShape.lineTo(0.028, -0.095);
  wShape.lineTo(-0.015, -0.15);
  wShape.closePath();

  const beamGeo = new THREE.ExtrudeGeometry(wShape, {
    depth: len,
    bevelEnabled: false,
    steps: 1,
  });
  beamGeo.translate(0, 0, -len * 0.5);
  beamGeo.rotateY(facingSign > 0 ? -Math.PI / 2 : Math.PI / 2);
  beamGeo.computeVertexNormals();

  const beam = new THREE.Mesh(beamGeo, mats.guardrailWhite);
  beam.position.set(cx, beamCenterY, z + facingSign * 0.04);
  beam.castShadow = true;
  beam.receiveShadow = true;
  spanGroup.add(beam);

  // Curved Japanese sleeve end-caps (袖ビーム) at both ends
  const endCapGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.29, 12, 1, false, 0, Math.PI);
  for (const ex of [xStart, xEnd]) {
    const cap = new THREE.Mesh(endCapGeo, mats.guardrailWhite);
    cap.position.set(ex, beamCenterY, z - facingSign * 0.04);
    cap.rotation.y = ex === xStart ? Math.PI : 0;
    cap.scale.set(0.75, 1.0, 0.55);
    spanGroup.add(cap);
  }

  // Vertical cylindrical steel posts grounded firmly down to Y = 0.0
  const postHeight = baseY + 0.72;
  const postGeo = new THREE.CylinderGeometry(0.048, 0.048, postHeight, 10);
  const capGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.025, 10);
  const bracketGeo = new THREE.BoxGeometry(0.06, 0.14, 0.09);

  const spacing = 2.0;
  const count = Math.max(2, Math.floor(len / spacing) + 1);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const px = xStart + t * (xEnd - xStart);
    const post = new THREE.Mesh(postGeo, mats.guardrailWhite);
    post.position.set(px, postHeight * 0.5, z);
    post.castShadow = true;
    spanGroup.add(post);

    const pCap = new THREE.Mesh(capGeo, mats.guardrailRustTrim);
    pCap.position.set(px, postHeight + 0.01, z);
    spanGroup.add(pCap);

    const brk = new THREE.Mesh(bracketGeo, mats.guardrailRustTrim);
    brk.position.set(px, beamCenterY, z + facingSign * 0.02);
    spanGroup.add(brk);

    // Subtle red/white delineator reflectors near openings (first/last 2 posts)
    if (i === 0 || i === count - 1) {
      const reflStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), mats.galvanized);
      reflStem.position.set(px, postHeight + 0.07, z);
      spanGroup.add(reflStem);

      const reflDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.018, 12),
        mats.redReflector
      );
      reflDisc.rotation.x = Math.PI / 2;
      reflDisc.position.set(px, postHeight + 0.14, z);
      spanGroup.add(reflDisc);
    }
  }

  return spanGroup;
}

/**
 * Builds an authentic 1- or 2-story Japanese residential house with pitched tiled roof,
 * overhanging eaves, fascia trim, recessed windows (select warm glowing curtains),
 * 2nd-floor balcony, AC outdoor unit, and low concrete block perimeter wall.
 */
function createJapaneseHouse(spec, mats) {
  const house = new THREE.Group();
  const {
    w,
    d,
    wallH,
    roofH,
    stories = 2,
    wallMat,
    roofType = 'gable', // 'gable' or 'hip'
    litSeed = 0,
    hasWall = true,
  } = spec;

  const foundH = 0.42;

  // 1. Concrete foundation plinth grounded below Y = 0 (-0.08..0.34)
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.12, foundH, d + 0.12),
    mats.concreteFoundation
  );
  foundation.position.y = foundH * 0.5 - 0.08;
  foundation.receiveShadow = true;
  house.add(foundation);

  const wallBaseY = foundH - 0.08;

  // 2. Main exterior siding walls
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
  body.position.y = wallBaseY + wallH * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  // Subtle horizontal siding trim band between floors on 2-story houses
  if (stories >= 2) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.09, d + 0.06), mats.houseTrimDark);
    band.position.y = wallBaseY + wallH * 0.52;
    house.add(band);
  }

  // 3. Pitched dark tiled roof with genuine overhanging eaves + fascia + ridge beam
  const eave = 0.46;
  const roofBaseY = wallBaseY + wallH;

  if (roofType === 'hip') {
    // Authentic Japanese hipped roof (寄棟造): 4-sided pyramid stretched cleanly over rectangular footprint
    const hipGeo = new THREE.ConeGeometry(1.0, roofH, 4, 1);
    hipGeo.rotateY(Math.PI / 4);
    const hipRoof = new THREE.Mesh(hipGeo, mats.roofTile);
    hipRoof.scale.set((w + eave * 2) / Math.SQRT2, 1.0, (d + eave * 2) / Math.SQRT2);
    hipRoof.position.y = roofBaseY + roofH * 0.5;
    hipRoof.castShadow = true;
    hipRoof.receiveShadow = true;
    house.add(hipRoof);
  } else {
    // Authentic Japanese gable roof (切妻造) with gable triangle walls & wide overhanging eaves
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-d * 0.5, 0);
    gableShape.lineTo(d * 0.5, 0);
    gableShape.lineTo(0, roofH);
    gableShape.closePath();

    const gableWallGeo = new THREE.ExtrudeGeometry(gableShape, { depth: w, bevelEnabled: false });
    gableWallGeo.translate(0, 0, -w * 0.5);
    gableWallGeo.rotateY(-Math.PI / 2);
    const gableWall = new THREE.Mesh(gableWallGeo, wallMat);
    gableWall.position.y = roofBaseY;
    gableWall.castShadow = true;
    house.add(gableWall);

    // Two pitched roof planes overhanging eaves on all 4 sides
    const halfSpan = d * 0.5 + eave;
    const slopeLen = Math.hypot(halfSpan, roofH + eave * (roofH / (d * 0.5)));
    const slopeAngle = Math.atan2(roofH, d * 0.5);
    const roofThick = 0.14;
    const roofPlaneGeo = new THREE.BoxGeometry(w + eave * 2, roofThick, slopeLen);

    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(roofPlaneGeo, mats.roofTile);
      slope.position.set(
        0,
        roofBaseY + roofH * 0.5 - Math.sin(slopeAngle) * (eave * 0.42),
        side * (d * 0.25 + eave * 0.35)
      );
      slope.rotation.x = side * slopeAngle;
      slope.castShadow = true;
      slope.receiveShadow = true;
      house.add(slope);
    }

    // Dark ceramic ridge tile beam (棟瓦)
    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(w + eave * 2 + 0.08, 0.16, 0.22),
      mats.houseTrimDark
    );
    ridge.position.set(0, roofBaseY + roofH + 0.05, 0);
    house.add(ridge);
  }

  // Under-eave soffit box (轩天)
  const soffit = new THREE.Mesh(
    new THREE.BoxGeometry(w + eave * 1.85, 0.08, d + eave * 1.85),
    mats.houseTrimDark
  );
  soffit.position.y = roofBaseY - 0.02;
  house.add(soffit);

  // 4. Recessed Windows (with select warm glowing dusk interior curtains)
  const windowRows = stories >= 2 ? [wallBaseY + 1.45, wallBaseY + wallH - 1.15] : [wallBaseY + 1.45];
  const cols = Math.max(2, Math.min(3, Math.floor(w / 2.6)));
  let wIdx = 0;

  for (const rowY of windowRows) {
    for (let c = 0; c < cols; c++) {
      const wx = ((c + 0.5) / cols - 0.5) * (w - 1.3);
      wIdx++;
      const isLit = ((wIdx + litSeed) % 3 === 0);
      const paneW = 1.15;
      const paneH = 1.05;

      // Front (+Z) windows
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(paneW + 0.12, paneH + 0.12, 0.09),
        mats.houseTrimDark
      );
      frame.position.set(wx, rowY, d * 0.5 + 0.01);
      house.add(frame);

      const pane = new THREE.Mesh(
        new THREE.PlaneGeometry(paneW, paneH),
        isLit ? mats.warmWindowGlow : mats.darkWindowGlass
      );
      pane.position.set(wx, rowY, d * 0.5 + 0.058);
      house.add(pane);

      // Center vertical sash bar
      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, paneH, 0.03),
        mats.houseTrimDark
      );
      mullion.position.set(wx, rowY, d * 0.5 + 0.064);
      house.add(mullion);
    }
  }

  // Side windows on +X and -X walls
  for (const sx of [-1, 1]) {
    const isSideLit = ((litSeed + (sx > 0 ? 1 : 2)) % 4 === 0);
    const sFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.0, 1.15), mats.houseTrimDark);
    sFrame.position.set(sx * (w * 0.5 + 0.01), wallBaseY + 1.45, 0);
    house.add(sFrame);

    const sPane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.92),
      isSideLit ? mats.warmWindowGlow : mats.darkWindowGlass
    );
    sPane.position.set(sx * (w * 0.5 + 0.058), wallBaseY + 1.45, 0);
    sPane.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    house.add(sPane);
  }

  // 5. 2nd-floor Japanese veranda / balcony railing on 2-story homes
  if (stories >= 2) {
    const balW = w * 0.48;
    const balD = 0.92;
    const balY = wallBaseY + wallH * 0.52;
    const balX = (litSeed % 2 === 0 ? 1 : -1) * (w * 0.22);

    const slab = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.14, balD), mats.concreteFoundation);
    slab.position.set(balX, balY, d * 0.5 + balD * 0.5);
    house.add(slab);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.88, 0.08), wallMat);
    parapet.position.set(balX, balY + 0.50, d * 0.5 + balD - 0.04);
    house.add(parapet);

    const handrail = new THREE.Mesh(new THREE.BoxGeometry(balW + 0.04, 0.05, 0.10), mats.houseTrimDark);
    handrail.position.set(balX, balY + 0.96, d * 0.5 + balD - 0.04);
    house.add(handrail);
  }

  // 6. Small entry porch canopy + outdoor AC unit (室外機)
  const porchAwning = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.72), mats.houseTrimDark);
  porchAwning.position.set(-w * 0.26, wallBaseY + 2.25, d * 0.5 + 0.36);
  porchAwning.rotation.x = 0.12;
  house.add(porchAwning);

  const acUnit = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.30), mats.acUnitMat);
  acUnit.position.set(w * 0.34, 0.30, d * 0.5 + 0.22);
  house.add(acUnit);

  // 7. Low Japanese concrete block perimeter wall (ブロック塀) along street-facing side
  if (hasWall) {
    const blockWall = new THREE.Mesh(
      new THREE.BoxGeometry(w + 1.2, 1.15, 0.18),
      mats.concreteBlockWall
    );
    blockWall.position.set(0, 0.55, d * 0.5 + 1.45);
    blockWall.receiveShadow = true;
    house.add(blockWall);
  }

  return house;
}

/**
 * Builds the complete Japanese roadside environment:
 * Wet asphalt road & parking lot, road markings, crosswalk, wheel stops, sidewalks, drainage ditch,
 * guardrails, tall pole sign, concrete utility poles + streetlights + overhead power lines,
 * traffic mirror, road signs, fluttering nobori flags, mesh fences, neighborhood houses, & treeline.
 *
 * @param {object} textures
 * @param {object} wetReflectionSystem
 * @returns {{ group: THREE.Group, update: (time: number) => void }}
 */
export function createStreetAndProps(textures = {}, wetReflectionSystem = null) {
  const group = new THREE.Group();
  group.name = 'StreetAndPropsGroup';

  // ============================================================================
  // 1. WET ASPHALT PARKING LOT & TWO-LANE RURAL ROAD (Y = 0.0)
  // ============================================================================
  const asphaltW = 230; // X = -115..+115
  const asphaltD = 42;  // Z = -24..+18 (centered at Z = -3.0)
  const asphaltGeo = new THREE.PlaneGeometry(asphaltW, asphaltD, 96, 24);
  asphaltGeo.rotateX(-Math.PI / 2);

  const tileMeters = 5.5;
  const repX = asphaltW / tileMeters;
  const repY = asphaltD / tileMeters;

  const asphaltMap = tiledTexture(textures?.asphalt?.map || resolveTex(textures?.asphalt), repX, repY);
  const asphaltNormal = tiledTexture(textures?.asphalt?.normalMap, repX, repY);
  const asphaltRough = tiledTexture(textures?.asphalt?.roughnessMap, repX, repY);

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    map: asphaltMap,
    normalMap: asphaltNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: asphaltRough,
    roughness: 0.90,
    metalness: 0.06,
    envMapIntensity: 0.25,
  });

  if (wetReflectionSystem && typeof wetReflectionSystem.applyToWetMaterial === 'function') {
    wetReflectionSystem.applyToWetMaterial(
      asphaltMat,
      textures?.asphalt?.puddleMap || null,
      {
        puddleScale: 0.058,
        reflectIntensity: 0.85,
        wetness: 0.72,
        darkeningStrength: 0.65,
      }
    );
  }

  const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphaltMesh.position.set(0, LAYOUT.groundY, -3.0);
  asphaltMesh.receiveShadow = true;
  asphaltMesh.userData.isReflectiveGround = true;
  asphaltMesh.name = 'WetAsphaltGround';
  group.add(asphaltMesh);

  // Outer dark rural ground apron (slightly below Y = 0.0 so zero Z-fighting)
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 460),
    new THREE.MeshStandardMaterial({
      color: 0x161b18,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(0, -0.05, -140);
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // ============================================================================
  // 2. WEATHERED ROAD MARKINGS, CROSSWALK & PARKING BAY DETAILS
  // ============================================================================
  const markingsGroup = new THREE.Group();
  markingsGroup.name = 'RoadMarkings';
  const markY = 0.008;
  const wearTex = createRoadPaintWearTexture();

  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0xd9dce0,
    alphaMap: wearTex,
    transparent: true,
    opacity: 0.86,
    roughness: 0.42,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const yellowPaintMat = new THREE.MeshStandardMaterial({
    color: 0xd98a22,
    alphaMap: wearTex,
    transparent: true,
    opacity: 0.88,
    roughness: 0.42,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  function addStrip(x, z, w, d, mat, rotY = 0) {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, markY, z);
    if (rotY !== 0) mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    markingsGroup.add(mesh);
  }

  // Orange-yellow Japanese center line along Z = 6.5 (solid with dashed break at crosswalk/turn zone)
  const centerZ = LAYOUT.road.centerZ;
  addStrip(-55.6, centerZ, 108.8, 0.15, yellowPaintMat); // X = -110..-1.2
  addStrip(58.4, centerZ, 103.2, 0.15, yellowPaintMat);  // X = +6.8..+110
  // Subtle short dashes framing crosswalk turn-in
  addStrip(-0.4, centerZ, 0.75, 0.15, yellowPaintMat);
  addStrip(6.1, centerZ, 0.75, 0.15, yellowPaintMat);

  // White road edge lines (Z = 9.85 near side, Z = 3.15 far side)
  addStrip(0, LAYOUT.road.edgeNorthZ, 220, 0.15, whitePaintMat);
  // Far edge line broken into dashed driveway entry across X = -13.0..+12.2
  addStrip(-61.5, LAYOUT.road.edgeSouthZ, 97.0, 0.15, whitePaintMat); // -110..-13.0
  addStrip(61.1, LAYOUT.road.edgeSouthZ, 97.8, 0.15, whitePaintMat);  // +12.2..+110
  for (let dx = -12.0; dx <= 11.2; dx += 2.2) {
    addStrip(dx, LAYOUT.road.edgeSouthZ, 1.05, 0.14, whitePaintMat);
  }

  // Faded Zebra Crosswalk (X = 0.6..5.4, Z = 3.45..9.55, 8 white bars)
  const cwMinX = LAYOUT.road.crosswalkMinX;
  const cwMaxX = LAYOUT.road.crosswalkMaxX;
  const cwCenterX = (cwMinX + cwMaxX) * 0.5;
  const cwLenX = cwMaxX - cwMinX;
  const cwBars = 8;
  const cwStartZ = 3.68;
  const cwEndZ = 9.32;
  for (let i = 0; i < cwBars; i++) {
    const bz = cwStartZ + (i / (cwBars - 1)) * (cwEndZ - cwStartZ);
    addStrip(cwCenterX, bz, cwLenX, 0.44, whitePaintMat);
  }

  // Stop lines (Japanese Left-Hand Traffic: eastbound far lane X = -0.3, westbound near lane X = 6.3)
  addStrip(-0.3, 4.82, 0.36, 3.05, whitePaintMat); // Eastbound stop line (Z = 3.3..6.35)
  addStrip(6.3, 8.18, 0.36, 3.05, whitePaintMat);  // Westbound stop line (Z = 6.65..9.7)

  // Iconic Japanese diamond crosswalk-ahead markings (◇) on approaching lanes
  function addDiamondMark(cx, cz) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.65);
    shape.lineTo(0.58, 0);
    shape.lineTo(0, -1.65);
    shape.lineTo(-0.58, 0);
    shape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(0, 1.08);
    hole.lineTo(-0.34, 0);
    hole.lineTo(0, -1.08);
    hole.lineTo(0.34, 0);
    hole.closePath();
    shape.holes.push(hole);

    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI / 2); // Elongated along X road axis
    const m = new THREE.Mesh(geo, whitePaintMat);
    m.position.set(cx, markY, cz);
    markingsGroup.add(m);
  }
  addDiamondMark(-13.5, 4.82);
  addDiamondMark(-26.0, 4.82);
  addDiamondMark(19.5, 8.18);
  addDiamondMark(32.0, 8.18);

  // 8 White Parking Stall Lines (LAYOUT.parking)
  const pk = LAYOUT.parking;
  const stallDepth = pk.stallFrontZ - pk.stallBackZ;
  const stallMidZ = (pk.stallBackZ + pk.stallFrontZ) * 0.5;
  for (let i = 0; i <= pk.stallCount; i++) {
    const sx = pk.stallStartX + i * pk.stallWidth;
    addStrip(sx, stallMidZ, 0.11, stallDepth, whitePaintMat);
    // Short front T-cap tick
    addStrip(sx, pk.stallFrontZ, 0.34, 0.10, whitePaintMat);
  }
  // Rear parking stall border line
  const totalStallW = pk.stallCount * pk.stallWidth;
  addStrip(pk.stallStartX + totalStallW * 0.5, pk.stallBackZ, totalStallW + 0.11, 0.11, whitePaintMat);

  // Wheelchair / priority icon decal in Stall 4 (right beside konbini entrance door)
  const wcTex = createWheelchairDecalTexture();
  const wcMat = new THREE.MeshStandardMaterial({
    map: wcTex,
    transparent: true,
    opacity: 0.88,
    roughness: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const wcGeo = new THREE.PlaneGeometry(1.45, 1.45);
  wcGeo.rotateX(-Math.PI / 2);
  const wcStallX = pk.stallStartX + 4.5 * pk.stallWidth; // X = 0.675
  const wcDecal = new THREE.Mesh(wcGeo, wcMat);
  wcDecal.position.set(wcStallX, markY + 0.001, -6.25);
  markingsGroup.add(wcDecal);

  group.add(markingsGroup);

  // 8 Pairs of Concrete Wheel Stops (車止め / パーキングブロック) at Z = -8.1, Y = 0.0
  const concreteTex = resolveTex(textures?.concrete);
  const concreteNormal = textures?.concrete?.normalMap || null;
  const concreteRough = textures?.concrete?.roughnessMap || null;

  const wheelStopMat = new THREE.MeshStandardMaterial({
    color: 0xa4a7aa,
    map: tiledTexture(concreteTex, 1, 1),
    roughness: 0.88,
    metalness: 0.02,
  });
  const reflectorYellowMat = new THREE.MeshStandardMaterial({
    color: 0xf2d024,
    emissive: 0x4a3b04,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Trapezoidal wheel stop geometry (0.62m wide, 0.12m tall, base 0.17m -> top 0.10m)
  const wsShape = new THREE.Shape();
  wsShape.moveTo(-0.085, 0.0);
  wsShape.lineTo(0.085, 0.0);
  wsShape.lineTo(0.05, 0.12);
  wsShape.lineTo(-0.05, 0.12);
  wsShape.closePath();
  const wsGeo = new THREE.ExtrudeGeometry(wsShape, { depth: 0.62, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  wsGeo.translate(0, 0, -0.31);
  wsGeo.rotateY(Math.PI / 2);

  const reflStripGeo = new THREE.BoxGeometry(0.11, 0.032, 0.012);

  for (let i = 0; i < pk.stallCount; i++) {
    const cx = pk.stallStartX + (i + 0.5) * pk.stallWidth;
    for (const dx of [-0.52, 0.52]) {
      const stop = new THREE.Mesh(wsGeo, wheelStopMat);
      stop.position.set(cx + dx, LAYOUT.groundY, pk.wheelStopZ);
      stop.castShadow = true;
      stop.receiveShadow = true;
      group.add(stop);

      // Two yellow reflective safety strips facing +Z (toward approaching cars)
      for (const rx of [-0.16, 0.16]) {
        const strip = new THREE.Mesh(reflStripGeo, reflectorYellowMat);
        strip.position.set(cx + dx + rx, 0.072, pk.wheelStopZ + 0.070);
        strip.rotation.x = -0.28;
        group.add(strip);
      }
    }
  }

  // ============================================================================
  // 3. NEAR SIDEWALK, CONCRETE DRAINAGE DITCH (側溝), CURBS & GUARDRAILS
  // ============================================================================
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: concreteTex ? 0xd2d4d6 : 0x9b9e9f,
    map: tiledTexture(concreteTex, 55, 3),
    normalMap: tiledTexture(concreteNormal, 55, 3),
    roughnessMap: tiledTexture(concreteRough, 55, 3),
    roughness: 0.85,
    metalness: 0.02,
  });
  const curbConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x8d9093,
    map: tiledTexture(concreteTex, 40, 1),
    roughness: 0.88,
    metalness: 0.02,
  });
  const gutterConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x6b6e72,
    roughness: 0.82,
    metalness: 0.04,
  });
  const drainGrateMat = new THREE.MeshStandardMaterial({
    color: 0x2a2e33,
    roughness: 0.52,
    metalness: 0.72,
  });

  // Raised concrete near sidewalk (Z = 10.6..16.5, X = -110..+110, top strictly Y = 0.16)
  const swY = LAYOUT.road.nearSidewalkY;
  const nearSidewalk = new THREE.Mesh(new THREE.BoxGeometry(220, swY + 0.04, 5.9), sidewalkMat);
  nearSidewalk.position.set(0, swY - (swY + 0.04) * 0.5, 13.55);
  nearSidewalk.receiveShadow = true;
  group.add(nearSidewalk);

  // Yellow Japanese tactile paving (点字ブロック) at the crosswalk ramp
  const tactileTex = createTactilePavingTexture();
  tactileTex.repeat.set(16, 1);
  const tactileMesh = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.012, 0.32),
    new THREE.MeshStandardMaterial({ map: tactileTex, roughness: 0.78 })
  );
  tactileMesh.position.set(cwCenterX, swY + 0.005, 10.88);
  tactileMesh.receiveShadow = true;
  group.add(tactileMesh);

  // Recessed concrete drainage gutter (側溝) along Z = 10.15..10.65
  // Outer road-side lip & inner curb-side lip forming a recessed channel
  const gutterBase = new THREE.Mesh(new THREE.BoxGeometry(220, 0.022, 0.46), gutterConcreteMat);
  gutterBase.position.set(0, 0.004, 10.38);
  gutterBase.receiveShadow = true;
  group.add(gutterBase);

  const gutterSlot = new THREE.Mesh(
    new THREE.BoxGeometry(220, 0.012, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9 })
  );
  gutterSlot.position.set(0, 0.012, 10.34);
  group.add(gutterSlot);

  // Subtle sandy/weathered curb dust debris strip along gutter lip (Z = 10.12)
  const dustStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0x4e4a42,
      roughness: 0.95,
      transparent: true,
      opacity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  dustStrip.rotation.x = -Math.PI / 2;
  dustStrip.position.set(0, 0.006, 10.10);
  group.add(dustStrip);

  // Dark galvanized steel storm drain grates inset every 6m along Z = 10.34
  const grateFrameGeo = new THREE.BoxGeometry(0.96, 0.026, 0.34);
  const grateBarGeo = new THREE.BoxGeometry(0.92, 0.030, 0.016);
  for (let gx = -90; gx <= 90; gx += 6.0) {
    const grate = new THREE.Group();
    const frame = new THREE.Mesh(grateFrameGeo, drainGrateMat);
    grate.add(frame);
    for (let b = -3; b <= 3; b++) {
      const bar = new THREE.Mesh(grateBarGeo, drainGrateMat);
      bar.position.z = b * 0.044;
      grate.add(bar);
    }
    grate.position.set(gx, 0.010, 10.34);
    group.add(grate);
  }

  // Near-side curb blocks along Z = 10.52..10.68 (dropped cleanly at crosswalk X = 0.4..5.6)
  function addCurbRun(x1, x2, z, topY, depth) {
    const w = Math.abs(x2 - x1);
    const h = topY + 0.04;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), curbConcreteMat);
    mesh.position.set((x1 + x2) * 0.5, topY - h * 0.5, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  addCurbRun(-110, 0.4, 10.58, swY + 0.01, 0.18);
  addCurbRun(5.6, 110, 10.58, swY + 0.01, 0.18);
  // Dropped crosswalk curb
  addCurbRun(0.4, 5.6, 10.58, 0.04, 0.18);

  // Far-side road curb along Z = 2.6..2.85 (outside parking entrance gap X = -13.0..+12.2)
  addCurbRun(-110, -13.0, 2.72, 0.15, 0.25);
  addCurbRun(12.2, 110, 2.72, 0.15, 0.25);

  // Sloped concrete curb-cut ramps (切り下げブロック) at both parking entrance edges
  function addCurbRamp(xStart, xEnd, z, hLeft, hRight) {
    const w = xEnd - xStart;
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.02);
    shape.lineTo(w, -0.02);
    shape.lineTo(w, hRight);
    shape.lineTo(0, hLeft);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
    geo.translate(xStart, 0, z - 0.125);
    const ramp = new THREE.Mesh(geo, curbConcreteMat);
    ramp.receiveShadow = true;
    group.add(ramp);
  }
  addCurbRamp(-13.0, -12.2, 2.72, 0.15, 0.01);
  addCurbRamp(11.4, 12.2, 2.72, 0.01, 0.15);

  // Concrete verge behind far curb outside parking lot so far poles & signs sit solidly
  const farVergeMat = new THREE.MeshStandardMaterial({
    color: 0x84878a,
    map: tiledTexture(concreteTex, 24, 1),
    roughness: 0.88,
  });
  const leftVerge = new THREE.Mesh(new THREE.BoxGeometry(94, 0.18, 1.9), farVergeMat);
  leftVerge.position.set(-63.0, 0.05, 1.72);
  leftVerge.receiveShadow = true;
  group.add(leftVerge);

  const rightVerge = new THREE.Mesh(new THREE.BoxGeometry(94, 0.18, 1.9), farVergeMat);
  rightVerge.position.set(63.2, 0.05, 1.72);
  rightVerge.receiveShadow = true;
  group.add(rightVerge);

  // Japanese White Steel Beam Guardrails
  const guardrailMats = {
    guardrailWhite: new THREE.MeshStandardMaterial({
      color: 0xd9dde2,
      roughness: 0.42,
      metalness: 0.28,
    }),
    guardrailRustTrim: new THREE.MeshStandardMaterial({
      color: 0x8e867d,
      roughness: 0.68,
      metalness: 0.45,
    }),
    galvanized: new THREE.MeshStandardMaterial({
      color: 0x9aa1a9,
      roughness: 0.46,
      metalness: 0.68,
    }),
    redReflector: new THREE.MeshStandardMaterial({
      color: 0xe62018,
      emissive: 0x660a06,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  };

  // Near sidewalk guardrails at Z = 10.45 (leaving crosswalk opening X = 0.3..5.7)
  group.add(createGuardrailSpan(-75.0, -0.1, 10.45, swY, -1, guardrailMats));
  group.add(createGuardrailSpan(6.1, 75.0, 10.45, swY, -1, guardrailMats));

  // Far roadside guardrails at Z = 2.65 (outside parking entrance X = -13.2..+12.5)
  group.add(createGuardrailSpan(-75.0, -13.4, 2.65, 0.14, 1, guardrailMats));
  group.add(createGuardrailSpan(12.7, 75.0, 2.65, 0.14, 1, guardrailMats));

  // ============================================================================
  // 4. STANDALONE TALL POLE SIGN (ポールサイン) at LAYOUT.poleSign (12.9, 0.55)
  // ============================================================================
  const ps = LAYOUT.poleSign;
  const poleSignGroup = new THREE.Group();
  poleSignGroup.name = 'KonbiniPoleSign';
  poleSignGroup.position.set(ps.x, LAYOUT.groundY, ps.z);

  const poleSteelMat = new THREE.MeshStandardMaterial({
    color: 0x5c626a,
    roughness: 0.44,
    metalness: 0.56,
  });
  const signFrameMat = new THREE.MeshStandardMaterial({
    color: 0x2e333a,
    roughness: 0.38,
    metalness: 0.62,
  });

  // Concrete square foundation plinth (Y = 0..0.45)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.45, 0.88), curbConcreteMat);
  plinth.position.y = 0.225;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  poleSignGroup.add(plinth);

  const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.05, 0.94), sidewalkMat);
  plinthCap.position.y = 0.45;
  poleSignGroup.add(plinthCap);

  // Steel base flange collar
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.30, 0.08, 16), poleSteelMat);
  flange.position.y = 0.51;
  poleSignGroup.add(flange);

  // Tall brushed-grey steel column (Y = 0.45..8.25)
  const columnH = ps.height - 0.50;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.185, columnH, 16), poleSteelMat);
  column.position.y = 0.45 + columnH * 0.5;
  column.castShadow = true;
  poleSignGroup.add(column);

  // Helper for double-sided illuminated acrylic lightbox on pole sign
  function addSignBox(yMin, yMax, width, depth, texEntry, emissiveIntensity) {
    const h = yMax - yMin;
    const cy = (yMin + yMax) * 0.5;

    // Outer metallic bezel frame
    const housing = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, h + 0.08, depth), signFrameMat);
    housing.position.y = cy;
    housing.castShadow = true;
    poleSignGroup.add(housing);

    // Steel collar brackets clamping lightbox to column
    for (const by of [yMin + 0.15, yMax - 0.15]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.10, 12), poleSteelMat);
      collar.position.y = by;
      poleSignGroup.add(collar);
    }

    const faceMap = resolveTex(texEntry);
    const faceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: faceMap,
      emissive: 0xffffff,
      emissiveMap: faceMap,
      emissiveIntensity,
      roughness: 0.22,
      metalness: 0.05,
      toneMapped: false,
    });
    const faceGeo = new THREE.PlaneGeometry(width, h);

    // Front (+Z) & Back (-Z) luminous sign faces
    const frontFace = new THREE.Mesh(faceGeo, faceMat);
    frontFace.position.set(0, cy, depth * 0.5 + 0.006);
    poleSignGroup.add(frontFace);

    const backFace = new THREE.Mesh(faceGeo, faceMat);
    backFace.position.set(0, cy, -(depth * 0.5 + 0.006));
    backFace.rotation.y = Math.PI;
    poleSignGroup.add(backFace);
  }

  // Top primary konbini logo lightbox (Y = 6.3..8.2, w = 1.65, d = 0.38)
  addSignBox(6.3, 8.2, 1.65, 0.38, textures?.poleSignTop, 1.25);
  // Secondary lower illuminated panel (Y = 4.6..5.7, w = 1.50, d = 0.30)
  addSignBox(4.6, 5.7, 1.50, 0.30, textures?.poleSignSub, 1.10);

  group.add(poleSignGroup);

  // ============================================================================
  // 5. CONCRETE UTILITY POLES (電柱), STREETLIGHTS & SAGGING POWER LINES (電線)
  // ============================================================================
  const polesGroup = new THREE.Group();
  polesGroup.name = 'UtilityPolesAndWires';

  const poleH = 11.4;
  const poleConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x7e8286,
    map: tiledTexture(concreteTex, 1, 5),
    roughness: 0.90,
    metalness: 0.02,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: createHazardBandTexture(),
    roughness: 0.55,
    metalness: 0.05,
  });
  const ceramicWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe8ecef,
    roughness: 0.22,
    metalness: 0.08,
  });
  const transformerMat = new THREE.MeshStandardMaterial({
    color: 0x626a73,
    roughness: 0.55,
    metalness: 0.42,
  });
  const streetLampHousingMat = new THREE.MeshStandardMaterial({
    color: 0x8e959e,
    roughness: 0.38,
    metalness: 0.65,
  });
  const streetLampLensMat = new THREE.MeshStandardMaterial({
    color: 0xfff4df,
    emissive: 0xffe2b0,
    emissiveIntensity: 4.5,
    roughness: 0.12,
    toneMapped: false,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    roughness: 0.72,
    metalness: 0.25,
  });

  const poleGeo = new THREE.CylinderGeometry(0.10, 0.18, poleH, 12);
  const hazardGeo = new THREE.CylinderGeometry(0.168, 0.175, 1.0, 12, 1, true);
  const stepPegGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6);
  stepPegGeo.rotateZ(Math.PI / 2);
  const insulatorGeo = new THREE.CylinderGeometry(0.032, 0.044, 0.11, 8);
  const transDrumGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.78, 14);
  const addressPlateGeo = new THREE.BoxGeometry(0.08, 0.48, 0.015);
  const addressPlateMat = new THREE.MeshStandardMaterial({ color: 0xdce0e5, roughness: 0.5 });

  for (const pSpec of LAYOUT.utilityPoles) {
    const pole = new THREE.Group();
    pole.position.set(pSpec.x, LAYOUT.groundY, pSpec.z);

    // Tapered spun-concrete pole strictly grounded at Y = 0.0
    const shaft = new THREE.Mesh(poleGeo, poleConcreteMat);
    shaft.position.y = poleH * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pole.add(shaft);

    // Black-and-yellow diagonal hazard wrap band (Y = 1.2..2.2)
    const hazard = new THREE.Mesh(hazardGeo, hazardMat);
    hazard.position.y = 1.7;
    pole.add(hazard);

    // Street address tag plate
    const tag = new THREE.Mesh(addressPlateGeo, addressPlateMat);
    tag.position.set(0, 2.75, pSpec.side === 'near' ? -0.165 : 0.165);
    pole.add(tag);

    // Alternating metal climbing step pegs
    for (let y = 2.6; y <= 9.6; y += 0.55) {
      const side = Math.round(y * 2) % 2 === 0 ? 1 : -1;
      const peg = new THREE.Mesh(stepPegGeo, guardrailMats.galvanized);
      peg.position.set(side * 0.17, y, 0);
      pole.add(peg);
    }

    // 2 Galvanized steel upper cross-arms (aligned perpendicular to road -> along Z)
    const armConfigs = [
      { y: 10.6, len: 1.65, insulators: [-0.66, 0.0, 0.66] },
      { y: 9.7, len: 1.45, insulators: [-0.56, 0.56] },
    ];
    for (const ac of armConfigs) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.075, ac.len), guardrailMats.galvanized);
      arm.position.set(0, ac.y, 0);
      arm.castShadow = true;
      pole.add(arm);

      // Angled steel diagonal support braces under cross-arm
      for (const sz of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.58, 0.025), guardrailMats.galvanized);
        brace.position.set(0, ac.y - 0.22, sz * 0.28);
        brace.rotation.x = sz * 0.82;
        pole.add(brace);
      }

      // White ceramic pin insulators
      for (const iz of ac.insulators) {
        const ins = new THREE.Mesh(insulatorGeo, ceramicWhiteMat);
        ins.position.set(0, ac.y + 0.09, iz);
        pole.add(ins);
      }
    }

    // Lower telecom messenger bracket + black splice cylinder (Y = 6.95)
    const teleBrk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.36), guardrailMats.galvanized);
    teleBrk.position.set(0, 6.95, 0);
    pole.add(teleBrk);

    // Pole-mounted cylindrical grey transformer drums on hasTransformer poles
    if (pSpec.hasTransformer) {
      for (const tx of [-0.36, 0.36]) {
        const drum = new THREE.Mesh(transDrumGeo, transformerMat);
        drum.position.set(tx, 8.35, 0);
        drum.castShadow = true;
        pole.add(drum);

        // Porcelain HV bushings on top of transformer
        for (const bz of [-0.08, 0.08]) {
          const bushing = new THREE.Mesh(
            new THREE.CylinderGeometry(0.022, 0.032, 0.18, 8),
            ceramicWhiteMat
          );
          bushing.position.set(tx, 8.82, bz);
          pole.add(bushing);
        }
      }
      // Steel mounting strap around pole
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.22), guardrailMats.galvanized);
      strap.position.set(0, 8.48, 0);
      pole.add(strap);
    }

    // Cobra-head LED streetlight on hasLight poles (reaching over the road at Y = 7.8)
    if (pSpec.hasLight) {
      const roadDirZ = pSpec.side === 'near' ? -1 : 1;

      // Curved galvanized steel outreach arm
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 7.35, 0),
        new THREE.Vector3(0, 7.68, roadDirZ * 0.55),
        new THREE.Vector3(0, 7.86, roadDirZ * 1.45),
        new THREE.Vector3(0, 7.84, roadDirZ * 1.78),
      ]);
      const armMesh = new THREE.Mesh(
        new THREE.TubeGeometry(armCurve, 10, 0.032, 7, false),
        guardrailMats.galvanized
      );
      pole.add(armMesh);

      // Cobra-head LED luminaire body
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.56), streetLampHousingMat);
      head.position.set(0, 7.84, roadDirZ * 1.88);
      pole.add(head);

      // Bright HDR warm-white LED diffuser lens underneath
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.44), streetLampLensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 7.792, roadDirZ * 1.88);
      pole.add(lens);

      // Real PointLight only on the 2 closest foreground streetlights (-11.4, +14.8)
      // to keep fragment shader light loops fast while distant HDR lenses create natural bloom bokeh
      const isForegroundStreetlight =
        Math.abs(pSpec.x - (-11.4)) < 0.5 || Math.abs(pSpec.x - 14.8) < 0.5;
      if (isForegroundStreetlight) {
        const lampLight = new THREE.PointLight(0xffdfa8, 6.5, 18.0, 2.0);
        lampLight.position.set(0, 7.55, roadDirZ * 1.88);
        lampLight.castShadow = false;
        pole.add(lampLight);
      }
    }

    polesGroup.add(pole);
  }

  // Overhead Power Lines (電線) with realistic catenary sag
  const nearPoles = LAYOUT.utilityPoles.filter((p) => p.side === 'near').sort((a, b) => a.x - b.x);
  const farPoles = LAYOUT.utilityPoles.filter((p) => p.side === 'far').sort((a, b) => a.x - b.x);

  function connectPoleRow(poles) {
    for (let i = 0; i < poles.length - 1; i++) {
      const a = poles[i];
      const b = poles[i + 1];
      const span = Math.hypot(b.x - a.x, b.z - a.z);
      const hvSag = Math.min(0.92, span * 0.022);
      const teleSag = Math.min(0.76, span * 0.018);

      // 3 upper high-voltage lines (Y = 10.72)
      for (const dz of [-0.66, 0.0, 0.66]) {
        polesGroup.add(createCatenaryWire(
          new THREE.Vector3(a.x, 10.72, a.z + dz),
          new THREE.Vector3(b.x, 10.72, b.z + dz),
          hvSag,
          0.016,
          wireMat
        ));
      }
      // 2 secondary distribution lines (Y = 9.82)
      for (const dz of [-0.56, 0.56]) {
        polesGroup.add(createCatenaryWire(
          new THREE.Vector3(a.x, 9.82, a.z + dz),
          new THREE.Vector3(b.x, 9.82, b.z + dz),
          hvSag * 1.08,
          0.017,
          wireMat
        ));
      }
      // Lower thick bundled telecom cable + messenger wire (Y = 6.95)
      polesGroup.add(createCatenaryWire(
        new THREE.Vector3(a.x, 6.95, a.z),
        new THREE.Vector3(b.x, 6.95, b.z),
        teleSag,
        0.022,
        wireMat
      ));
      polesGroup.add(createCatenaryWire(
        new THREE.Vector3(a.x, 7.10, a.z),
        new THREE.Vector3(b.x, 7.10, b.z),
        teleSag * 0.85,
        0.012,
        wireMat
      ));
    }
  }
  connectPoleRow(nearPoles);
  connectPoleRow(farPoles);

  // Diagonal cross-road drop wires spanning between near and far poles
  const crossLinks = [
    [new THREE.Vector3(-11.4, 9.78, 11.15), new THREE.Vector3(-18.8, 9.78, 2.35), 0.34, 0.016],
    [new THREE.Vector3(-11.4, 6.98, 11.15), new THREE.Vector3(-18.8, 6.98, 2.35), 0.30, 0.018],
    [new THREE.Vector3(14.8, 9.78, 11.15), new THREE.Vector3(18.6, 9.78, 2.35), 0.28, 0.016],
    [new THREE.Vector3(14.8, 6.98, 11.15), new THREE.Vector3(18.6, 6.98, 2.35), 0.26, 0.018],
  ];
  for (const [p1, p2, sag, rad] of crossLinks) {
    polesGroup.add(createCatenaryWire(p1, p2, sag, rad, wireMat));
  }

  // Service drop wire from far pole (18.6, 2.35) into konbini roof weatherhead
  const weatherheadPos = new THREE.Vector3(LAYOUT.konbini.maxX - 0.25, LAYOUT.konbini.parapetTopY + 0.42, LAYOUT.konbini.frontZ - 0.65);
  const whMast = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.55, 8), guardrailMats.galvanized);
  whMast.position.set(weatherheadPos.x, LAYOUT.konbini.parapetTopY + 0.20, weatherheadPos.z);
  polesGroup.add(whMast);

  polesGroup.add(createCatenaryWire(
    new THREE.Vector3(18.6, 7.65, 2.35),
    weatherheadPos,
    0.58,
    0.018,
    wireMat
  ));

  group.add(polesGroup);

  // ============================================================================
  // 6. ROADSIDE EVERYDAY JAPANESE PROPS
  // ============================================================================
  const propsGroup = new THREE.Group();
  propsGroup.name = 'RoadsideProps';

  // 6a. Convex Orange Traffic Mirror (カーブミラー) at X = -11.0, Z = 10.42 (framing far-left edge clear of Mt. Fuji)
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(-11.0, LAYOUT.groundY, 10.42);

  const mirrorOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xe66510,
    roughness: 0.36,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const mirrorChromeMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    metalness: 1.0,
    roughness: 0.04,
  });

  // Tall curved orange steel pole (height = 3.1m) bending smoothly into mirror rear housing
  const mirrorPostCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0, 2.75, 0),
    new THREE.Vector3(0.06, 3.04, 0.02),
    new THREE.Vector3(0.14, 3.07, 0.05),
  ]);
  const mirrorPost = new THREE.Mesh(
    new THREE.TubeGeometry(mirrorPostCurve, 14, 0.042, 10, false),
    mirrorOrangeMat
  );
  mirrorPost.castShadow = true;
  mirrorGroup.add(mirrorPost);

  // Orange-and-white warning plaque mounted below mirror
  const warnPlaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.42, 0.018),
    hazardMat
  );
  warnPlaque.position.set(0.045, 1.85, 0.02);
  warnPlaque.rotation.y = 1.15;
  mirrorGroup.add(warnPlaque);

  // Mirror head assembly angled inward (+X / +Z) so orange rain hood & glossy convex mirror read clearly from hero view
  const mirrorHead = new THREE.Group();
  mirrorHead.position.set(0.18, 3.06, 0.07);
  mirrorHead.rotation.y = -1.95;
  mirrorHead.rotation.x = -0.10;

  // Back housing & orange plastic rain hood visor covering upper arc
  const mirrorBack = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.39, 0.08, 24), mirrorOrangeMat);
  mirrorBack.rotation.x = Math.PI / 2;
  mirrorHead.add(mirrorBack);

  const rainHood = new THREE.Mesh(
    new THREE.CylinderGeometry(0.425, 0.425, 0.22, 24, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
    mirrorOrangeMat
  );
  rainHood.rotation.x = -Math.PI / 2;
  rainHood.position.z = -0.11;
  mirrorHead.add(rainHood);

  // Convex spherical chrome reflector cap
  const convexGeo = new THREE.SphereGeometry(0.58, 24, 16, 0, Math.PI * 2, 0, 0.72);
  convexGeo.rotateX(-Math.PI / 2);
  const convexMirror = new THREE.Mesh(convexGeo, mirrorChromeMat);
  convexMirror.position.z = 0.42;
  mirrorHead.add(convexMirror);

  mirrorGroup.add(mirrorHead);
  propsGroup.add(mirrorGroup);

  // 6b. Road Signs: Blue Pentagon Crosswalk Sign (6.1, 10.55) & Red "40" Speed Sign (-15.5, 2.55)
  const signPoleMat = guardrailMats.galvanized;
  const signBackMat = new THREE.MeshStandardMaterial({ color: 0xb0b5bc, roughness: 0.45, metalness: 0.55 });

  // Crosswalk pentagon sign at X = 6.1, Z = 10.55
  const cwSignGroup = new THREE.Group();
  cwSignGroup.position.set(6.1, LAYOUT.groundY, 10.55);

  const cwPole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 3.1, 10), signPoleMat);
  cwPole.position.y = 1.55;
  cwPole.castShadow = true;
  cwSignGroup.add(cwPole);

  const cwSignTex = resolveTex(textures?.roadSignCrosswalk);
  const cwFaceMat = new THREE.MeshStandardMaterial({
    color: cwSignTex ? 0xffffff : 0x1655a6,
    map: cwSignTex,
    transparent: true,
    alphaTest: 0.05,
    roughness: 0.32,
    metalness: 0.15,
  });
  // Authentic Japanese pentagon crosswalk sign silhouette
  const pentShape = new THREE.Shape();
  pentShape.moveTo(-0.30, -0.32);
  pentShape.lineTo(0.30, -0.32);
  pentShape.lineTo(0.30, 0.14);
  pentShape.lineTo(0.0, 0.34);
  pentShape.lineTo(-0.30, 0.14);
  pentShape.closePath();

  const cwHead = new THREE.Group();
  cwHead.position.set(0, 2.68, 0);
  cwHead.rotation.y = -0.35;

  const pentPlate = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pentShape, { depth: 0.018, bevelEnabled: false }),
    signBackMat
  );
  pentPlate.position.z = -0.009;
  cwHead.add(pentPlate);

  // Front & back sign face planes (Japanese crosswalk signs are double-sided)
  const cwFaceGeo = new THREE.PlaneGeometry(0.58, 0.64);
  const cwFront = new THREE.Mesh(cwFaceGeo, cwFaceMat);
  cwFront.position.z = 0.012;
  cwHead.add(cwFront);

  const cwBack = new THREE.Mesh(cwFaceGeo, cwFaceMat);
  cwBack.position.z = -0.012;
  cwBack.rotation.y = Math.PI;
  cwHead.add(cwBack);

  cwSignGroup.add(cwHead);
  propsGroup.add(cwSignGroup);

  // Red-bordered "40" speed limit sign at X = -15.5, Z = 2.55
  const speedSignGroup = new THREE.Group();
  speedSignGroup.position.set(-15.5, LAYOUT.groundY, 2.55);

  const spPole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 3.0, 10), signPoleMat);
  spPole.position.y = 1.50;
  spPole.castShadow = true;
  speedSignGroup.add(spPole);

  const speedTex = resolveTex(textures?.roadSignSpeed40);
  const speedFaceMat = new THREE.MeshStandardMaterial({
    color: speedTex ? 0xffffff : 0xf4f6f8,
    map: speedTex,
    roughness: 0.32,
    metalness: 0.15,
  });

  const spHead = new THREE.Group();
  spHead.position.set(0, 2.58, 0);
  spHead.rotation.y = 0.22;

  const spDiscBack = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.018, 24), signBackMat);
  spDiscBack.rotation.x = Math.PI / 2;
  spHead.add(spDiscBack);

  const spFace = new THREE.Mesh(new THREE.CircleGeometry(0.30, 24), speedFaceMat);
  spFace.position.z = 0.011;
  spHead.add(spFace);

  speedSignGroup.add(spHead);
  propsGroup.add(speedSignGroup);

  // 6c. 4 Fluttering Nobori Flags (のぼり旗)
  const noboriPositions = [
    { x: -12.2, z: 1.9, y: LAYOUT.groundY, rotY: 0.35, phase: 0.0 },
    { x: -8.0, z: -9.25, y: LAYOUT.konbini.walkwayY, rotY: 0.18, phase: 1.4 },
    { x: 11.8, z: 1.9, y: LAYOUT.groundY, rotY: -0.45, phase: 2.7 },
    { x: 11.7, z: -9.25, y: LAYOUT.konbini.walkwayY, rotY: -0.22, phase: 4.1 },
  ];

  // Normalize textures.noboriFlags whether array or single texture
  const rawNobori = textures?.noboriFlags;
  const noboriTexList = Array.isArray(rawNobori)
    ? rawNobori.map(resolveTex)
    : [resolveTex(rawNobori)];

  const noboriBaseMat = new THREE.MeshStandardMaterial({
    color: 0xdce0e5,
    roughness: 0.42,
    metalness: 0.04,
  });
  const noboriPoleMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaee,
    roughness: 0.35,
    metalness: 0.12,
  });

  const animatedFlags = [];

  for (let i = 0; i < noboriPositions.length; i++) {
    const np = noboriPositions[i];
    const flagGroup = new THREE.Group();
    flagGroup.position.set(np.x, np.y, np.z);
    flagGroup.rotation.y = np.rotY;

    // White water-filled plastic weighted base (注水台) strictly grounded at local Y = 0
    const baseFrustum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.21, 0.28, 4),
      noboriBaseMat
    );
    baseFrustum.rotation.y = Math.PI / 4;
    baseFrustum.position.y = 0.14;
    baseFrustum.castShadow = true;
    baseFrustum.receiveShadow = true;
    flagGroup.add(baseFrustum);

    const baseSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.10, 10), noboriBaseMat);
    baseSocket.position.y = 0.31;
    flagGroup.add(baseSocket);

    // L-shaped white fiberglass pole (height = 2.35m)
    const vPole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 2.35, 8), noboriPoleMat);
    vPole.position.y = 0.20 + 2.35 * 0.5;
    vPole.castShadow = true;
    flagGroup.add(vPole);

    const hArm = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.011, 0.64, 8), noboriPoleMat);
    hArm.rotation.z = Math.PI / 2;
    hArm.position.set(0.32, 2.53, 0);
    flagGroup.add(hArm);

    // Subdivided cloth banner mesh (8 x 16 segments) pinned along top (v=1) & pole side (u=0)
    const clothW = 0.60;
    const clothH = 1.75;
    const clothGeo = new THREE.PlaneGeometry(clothW, clothH, 8, 16);
    // Shift geometry so left edge (u=0) sits at x = 0.025 (pole side) and top edge (v=1) at y = 2.51
    clothGeo.translate(clothW * 0.5 + 0.022, 2.51 - clothH * 0.5, 0);

    const basePosAttr = clothGeo.attributes.position.array.slice();
    const flagTex = noboriTexList[i % noboriTexList.length] || null;
    const fallbackColors = [0xc92626, 0x1e6ab8, 0x268c48, 0xd46a18];
    const clothMat = new THREE.MeshStandardMaterial({
      color: flagTex ? 0xffffff : fallbackColors[i % fallbackColors.length],
      map: flagTex,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const clothMesh = new THREE.Mesh(clothGeo, clothMat);
    clothMesh.castShadow = true;
    flagGroup.add(clothMesh);

    animatedFlags.push({
      geo: clothGeo,
      basePos: basePosAttr,
      phase: np.phase,
      clothW,
      clothH,
    });

    propsGroup.add(flagGroup);
  }

  // 6d. White Mesh Parking Perimeter Fences (Left X = -15.8, Right X = +16.2, Z = -18..+1.8)
  const fenceMeshTex = createMeshFenceTexture();
  fenceMeshTex.repeat.set(32, 2);
  const fencePanelMat = new THREE.MeshStandardMaterial({
    color: 0xdce1e6,
    map: fenceMeshTex,
    alphaTest: 0.35,
    roughness: 0.48,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const fenceFrameMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde3,
    roughness: 0.44,
    metalness: 0.38,
  });

  function createPerimeterFence(xPos, zStart, zEnd) {
    const fGroup = new THREE.Group();
    const len = Math.abs(zEnd - zStart);
    const cz = (zStart + zEnd) * 0.5;

    // Low concrete block curb grounded at Y = 0.0
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, len), curbConcreteMat);
    curb.position.set(xPos, 0.11, cz);
    curb.castShadow = true;
    curb.receiveShadow = true;
    fGroup.add(curb);

    // Steel mesh panel (Y = 0.24..1.28)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.04), fencePanelMat);
    panel.rotation.y = Math.PI / 2;
    panel.position.set(xPos, 0.76, cz);
    fGroup.add(panel);

    // Top & bottom crisp white tubular rails
    for (const ry of [0.26, 1.28]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, len), fenceFrameMat);
      rail.position.set(xPos, ry, cz);
      fGroup.add(rail);
    }

    // Vertical square posts every 2.0m
    const postGeo = new THREE.BoxGeometry(0.044, 1.08, 0.044);
    const steps = Math.max(2, Math.round(len / 2.0));
    for (let i = 0; i <= steps; i++) {
      const pz = zStart + (i / steps) * (zEnd - zStart);
      const post = new THREE.Mesh(postGeo, fenceFrameMat);
      post.position.set(xPos, 0.76, pz);
      post.castShadow = true;
      fGroup.add(post);
    }

    return fGroup;
  }

  propsGroup.add(createPerimeterFence(-15.8, -18.0, 1.8));
  propsGroup.add(createPerimeterFence(16.2, -18.0, 1.8));

  group.add(propsGroup);

  // ============================================================================
  // 7. MIDGROUND JAPANESE NEIGHBORHOOD HOUSES, FOLIAGE & DISTANT TREELINE
  // ============================================================================
  const neighborhoodGroup = new THREE.Group();
  neighborhoodGroup.name = 'NeighborhoodAndTreeline';

  const roofTex = resolveTex(textures?.roofTile);
  const roofNormal = textures?.roofTile?.normalMap || null;

  const houseMats = {
    roofTile: new THREE.MeshStandardMaterial({
      color: roofTex ? 0x626872 : 0x242830,
      map: tiledTexture(roofTex, 4, 3),
      normalMap: tiledTexture(roofNormal, 4, 3),
      roughness: 0.72,
      metalness: 0.14,
    }),
    concreteFoundation: new THREE.MeshStandardMaterial({
      color: 0x6c7075,
      roughness: 0.92,
    }),
    concreteBlockWall: new THREE.MeshStandardMaterial({
      color: 0x797d82,
      map: tiledTexture(concreteTex, 4, 1),
      roughness: 0.90,
    }),
    houseTrimDark: new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.68,
      metalness: 0.22,
    }),
    acUnitMat: new THREE.MeshStandardMaterial({
      color: 0xc2c6c9,
      roughness: 0.65,
      metalness: 0.15,
    }),
    darkWindowGlass: new THREE.MeshStandardMaterial({
      color: 0x162233,
      roughness: 0.14,
      metalness: 0.45,
    }),
    warmWindowGlow: new THREE.MeshStandardMaterial({
      color: 0xffe0b2,
      emissive: 0xffc67a,
      emissiveIntensity: 1.25,
      roughness: 0.35,
    }),
  };

  // Deepened dusk-shadowed Japanese residential siding wall palettes
  const sidingPalette = [
    new THREE.MeshStandardMaterial({ color: 0x545963, roughness: 0.90, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x4d4843, roughness: 0.90, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x5b5751, roughness: 0.90, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x464b54, roughness: 0.90, metalness: 0.02 }),
  ];

  // Left neighborhood cluster (X = -22..-46, Z = -14..-38)
  const leftHouses = [
    { x: -24.5, z: -13.8, rotY: 0.02, w: 7.4, d: 6.4, wallH: 5.4, roofH: 2.0, stories: 2, roofType: 'gable' },
    { x: -34.2, z: -15.5, rotY: 0.06, w: 8.2, d: 6.8, wallH: 5.2, roofH: 2.1, stories: 2, roofType: 'hip' },
    { x: -45.0, z: -16.2, rotY: -0.04, w: 7.8, d: 6.6, wallH: 4.8, roofH: 1.9, stories: 2, roofType: 'gable' },
    { x: -25.8, z: -26.5, rotY: 0.08, w: 8.0, d: 6.5, wallH: 3.3, roofH: 1.8, stories: 1, roofType: 'gable' },
    { x: -36.5, z: -28.0, rotY: -0.03, w: 8.4, d: 7.0, wallH: 5.2, roofH: 2.0, stories: 2, roofType: 'hip' },
    { x: -46.0, z: -34.0, rotY: 0.05, w: 7.6, d: 6.4, wallH: 4.8, roofH: 1.9, stories: 2, roofType: 'gable' },
    { x: -29.0, z: -37.2, rotY: -0.02, w: 8.6, d: 6.8, wallH: 3.6, roofH: 1.9, stories: 1, roofType: 'hip' },
  ];

  // Right neighborhood cluster (X = +20..+46, Z = -14..-38)
  const rightHouses = [
    { x: 24.0, z: -13.6, rotY: -0.04, w: 7.6, d: 6.4, wallH: 5.3, roofH: 2.0, stories: 2, roofType: 'hip' },
    { x: 34.0, z: -15.2, rotY: 0.03, w: 8.2, d: 6.8, wallH: 5.0, roofH: 2.1, stories: 2, roofType: 'gable' },
    { x: 44.8, z: -16.8, rotY: -0.06, w: 7.8, d: 6.5, wallH: 4.9, roofH: 1.9, stories: 2, roofType: 'hip' },
    { x: 25.4, z: -26.2, rotY: -0.05, w: 8.2, d: 6.6, wallH: 3.5, roofH: 1.9, stories: 1, roofType: 'gable' },
    { x: 36.2, z: -27.8, rotY: 0.04, w: 8.4, d: 6.8, wallH: 5.1, roofH: 2.0, stories: 2, roofType: 'gable' },
    { x: 45.8, z: -34.5, rotY: -0.02, w: 7.6, d: 6.4, wallH: 4.8, roofH: 1.9, stories: 2, roofType: 'hip' },
    { x: 28.5, z: -37.0, rotY: 0.03, w: 8.4, d: 6.8, wallH: 3.6, roofH: 1.9, stories: 1, roofType: 'gable' },
  ];

  // Low roofs/houses tucked directly behind the konbini (Z = -34..-65, X = -48..+52)
  // Roof ridges strictly kept between Y = 4.5 and Y = 7.6 so Mount Fuji's slopes stay unobstructed!
  const behindKonbiniHouses = [
    { x: -42.0, z: -46.0, rotY: 0.04, w: 9.2, d: 7.0, wallH: 4.5, roofH: 2.0, stories: 2, roofType: 'gable', hasWall: false },
    { x: -28.0, z: -48.5, rotY: -0.03, w: 8.8, d: 6.8, wallH: 3.8, roofH: 1.9, stories: 1, roofType: 'hip', hasWall: false },
    { x: -14.5, z: -38.0, rotY: 0.02, w: 8.4, d: 6.6, wallH: 3.6, roofH: 1.8, stories: 1, roofType: 'gable', hasWall: false },
    { x: -2.0, z: -39.5, rotY: -0.04, w: 9.0, d: 6.8, wallH: 3.4, roofH: 1.8, stories: 1, roofType: 'hip', hasWall: false },
    { x: 11.5, z: -38.5, rotY: 0.05, w: 8.6, d: 6.6, wallH: 3.7, roofH: 1.9, stories: 1, roofType: 'gable', hasWall: false },
    { x: 24.0, z: -48.0, rotY: -0.02, w: 9.0, d: 7.0, wallH: 4.2, roofH: 2.0, stories: 2, roofType: 'hip', hasWall: false },
    { x: 38.5, z: -46.5, rotY: 0.04, w: 8.8, d: 6.8, wallH: 4.4, roofH: 2.0, stories: 2, roofType: 'gable', hasWall: false },
    { x: 50.0, z: -49.0, rotY: -0.05, w: 8.6, d: 6.6, wallH: 4.6, roofH: 2.1, stories: 2, roofType: 'hip', hasWall: false },
    { x: -46.0, z: -61.0, rotY: 0.02, w: 9.6, d: 7.2, wallH: 4.8, roofH: 2.1, stories: 2, roofType: 'hip', hasWall: false },
    { x: -20.5, z: -58.5, rotY: -0.03, w: 9.2, d: 7.0, wallH: 4.2, roofH: 1.9, stories: 1, roofType: 'gable', hasWall: false },
    { x: -5.0, z: -60.5, rotY: 0.03, w: 9.4, d: 7.0, wallH: 4.0, roofH: 1.9, stories: 1, roofType: 'hip', hasWall: false },
    { x: 9.5, z: -59.5, rotY: -0.02, w: 9.0, d: 6.8, wallH: 4.3, roofH: 2.0, stories: 2, roofType: 'gable', hasWall: false },
    { x: 31.0, z: -61.5, rotY: 0.04, w: 9.4, d: 7.2, wallH: 4.6, roofH: 2.0, stories: 2, roofType: 'hip', hasWall: false },
    { x: 47.0, z: -63.0, rotY: -0.04, w: 9.2, d: 7.0, wallH: 4.8, roofH: 2.1, stories: 2, roofType: 'gable', hasWall: false },
  ];

  const allHouses = [...leftHouses, ...rightHouses, ...behindKonbiniHouses];
  allHouses.forEach((hSpec, idx) => {
    const hMesh = createJapaneseHouse(
      {
        ...hSpec,
        wallMat: sidingPalette[idx % sidingPalette.length],
        litSeed: idx * 7 + 1,
      },
      houseMats
    );
    hMesh.position.set(hSpec.x, LAYOUT.groundY, hSpec.z);
    hMesh.rotation.y = hSpec.rotY;
    neighborhoodGroup.add(hMesh);
  });

  // Organic Naturalistic Dusk Japanese Trees & Shrubs (multi-branched trunks + smooth irregular foliage puffs)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x221b16, roughness: 0.96, metalness: 0.0 });
  const foliageMats = [
    new THREE.MeshStandardMaterial({ color: 0x16221b, roughness: 0.95, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x1b2920, roughness: 0.95, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x121d17, roughness: 0.95, metalness: 0.0 }),
  ];

  /**
   * Builds a smooth, organically perturbed leafy foliage puff geometry (soft dusk silhouettes without angular facets).
   */
  function createOrganicFoliageGeo(seedShift, detail = 3) {
    const geo = new THREE.IcosahedronGeometry(0.95, detail);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n1 = Math.sin(v.x * 2.2 + seedShift) * Math.cos(v.y * 2.0 - seedShift * 0.6);
      const n2 = Math.sin(v.z * 3.1 + v.x * 1.7 + seedShift * 1.4) * 0.5;
      const n3 = Math.cos(v.y * 3.8 - v.z * 2.5 + seedShift * 2.1) * 0.25;
      const disp = 1.0 + (n1 * 0.12 + n2 * 0.08 + n3 * 0.04);
      // Soft organic flattening on underside for layered Japanese tree canopy silhouettes
      const yBias = v.y < 0 ? 0.82 : 1.03;
      pos.setXYZ(i, v.x * disp * 1.10, v.y * disp * yBias, v.z * disp * 1.05);
    }
    geo.computeVertexNormals();
    return geo;
  }

  const organicPuffGeos = [
    createOrganicFoliageGeo(0.7, 3),
    createOrganicFoliageGeo(2.9, 3),
    createOrganicFoliageGeo(5.3, 3),
  ];
  const trunkLowerGeo = new THREE.CylinderGeometry(0.11, 0.20, 1.9, 7);
  const branchGeo = new THREE.CylinderGeometry(0.045, 0.095, 1.6, 6);

  function addJapaneseTree(x, z, scale, variant, seedIdx) {
    const tree = new THREE.Group();
    tree.position.set(x, LAYOUT.groundY, z);

    let s = (seedIdx + 1) * 7919 + variant * 104729;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    const isTallCedarStyle = variant % 2 === 0;

    // 1. Multi-branched organic dark bark trunk
    const mainTrunkH = (isTallCedarStyle ? 2.4 : 1.85) * scale;
    const mainTrunk = new THREE.Mesh(trunkLowerGeo, trunkMat);
    mainTrunk.scale.set(scale * 0.9, mainTrunkH / 1.9, scale * 0.9);
    mainTrunk.position.y = mainTrunkH * 0.48;
    mainTrunk.rotation.z = (rand() - 0.5) * 0.09;
    mainTrunk.rotation.x = (rand() - 0.5) * 0.08;
    tree.add(mainTrunk);

    // 3-4 spreading secondary limbs reaching into the crown
    const branchCount = isTallCedarStyle ? 4 : 3;
    for (let b = 0; b < branchCount; b++) {
      const ang = (b / branchCount) * Math.PI * 2 + rand() * 0.8;
      const tilt = (isTallCedarStyle ? 0.42 : 0.62) + rand() * 0.24;
      const bLen = (1.15 + rand() * 0.65) * scale;
      const limb = new THREE.Mesh(branchGeo, trunkMat);
      limb.scale.set(scale * 0.85, bLen / 1.6, scale * 0.85);
      const startY = mainTrunkH * (0.62 + b * 0.10);
      limb.position.set(
        Math.cos(ang) * Math.sin(tilt) * bLen * 0.42,
        startY + Math.cos(tilt) * bLen * 0.36,
        Math.sin(ang) * Math.sin(tilt) * bLen * 0.42
      );
      limb.rotation.y = -ang;
      limb.rotation.z = -tilt;
      tree.add(limb);
    }

    // 2. 12-16 irregular overlapping foliage puffs creating an organic silhouette
    const puffCount = isTallCedarStyle ? 15 : 13;
    for (let p = 0; p < puffCount; p++) {
      const t = p / (puffCount - 1);
      const puffGeo = organicPuffGeos[(p + seedIdx) % organicPuffGeos.length];
      const puffMat = foliageMats[(p + variant) % foliageMats.length];
      const puff = new THREE.Mesh(puffGeo, puffMat);

      const az = p * 2.39996 + rand() * 0.7; // golden-angle distribution for natural clumping
      let py;
      let radial;
      let sx;
      let sy;
      let sz;

      if (isTallCedarStyle) {
        // Tall asymmetrical Japanese cedar / pine silhouette (layered organic boughs, NOT a cone!)
        py = (1.75 + t * 3.65 + (rand() - 0.5) * 0.45) * scale;
        const envelope = Math.sin(Math.pow(1.0 - t * 0.82, 0.75) * Math.PI * 0.65);
        radial = (0.25 + envelope * 1.15) * (0.65 + rand() * 0.55) * scale;
        const baseS = (0.58 + envelope * 0.62) * (0.8 + rand() * 0.38) * scale;
        sx = baseS * (1.05 + rand() * 0.35);
        sy = baseS * (0.52 + rand() * 0.28);
        sz = baseS * (0.95 + rand() * 0.35);
      } else {
        // Spreading Japanese broadleaf / garden zelkova & pine silhouette
        py = (1.85 + Math.sin(t * Math.PI) * 1.95 + (rand() - 0.5) * 0.55) * scale;
        radial = (0.3 + Math.sin(t * Math.PI * 0.92) * 1.35) * (0.6 + rand() * 0.55) * scale;
        const baseS = (0.62 + (1.0 - Math.abs(t - 0.45)) * 0.52) * (0.8 + rand() * 0.38) * scale;
        sx = baseS * (1.0 + rand() * 0.42);
        sy = baseS * (0.64 + rand() * 0.30);
        sz = baseS * (0.92 + rand() * 0.38);
      }

      puff.position.set(Math.cos(az) * radial, py, Math.sin(az) * radial);
      puff.scale.set(sx, sy, sz);
      puff.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      tree.add(puff);
    }

    neighborhoodGroup.add(tree);
  }

  // Midground trees flanking parking lot borders & neighborhood yards
  const treeCoords = [
    [-17.8, -5.5, 0.95, 1], [-18.5, -15.0, 1.25, 0], [-20.0, -22.5, 1.1, 1],
    [-29.5, -18.5, 1.35, 0], [-39.5, -21.0, 1.4, 2], [-50.0, -24.0, 1.5, 0],
    [-19.2, -32.0, 1.3, 2], [-34.0, -40.5, 1.45, 0], [-52.0, -42.0, 1.6, 1],
    [18.0, -6.2, 0.92, 1], [18.8, -16.5, 1.28, 0], [19.8, -23.0, 1.15, 2],
    [29.5, -18.0, 1.38, 0], [40.0, -21.5, 1.45, 1], [51.0, -24.5, 1.55, 0],
    [20.2, -33.0, 1.25, 1], [34.5, -40.0, 1.42, 0], [52.5, -41.5, 1.55, 2],
    [-10.0, -28.0, 1.15, 1], [14.5, -28.5, 1.2, 0], [-22.0, -44.0, 1.35, 2],
    [20.0, -44.5, 1.35, 1], [-36.0, -54.0, 1.5, 0], [39.0, -55.0, 1.5, 0],
  ];
  treeCoords.forEach(([tx, tz, ts, tv], idx) => {
    addJapaneseTree(tx, tz, ts, tv, idx);
  });

  // Low organic evergreen shrub clusters along parking fence perimeter corners (no plain spheres!)
  const shrubPositions = [
    [-16.4, -1.5], [-16.5, -3.5], [-16.5, -10.5], [-16.6, -16.5],
    [16.8, -1.8], [16.9, -4.2], [16.9, -11.0], [17.0, -16.8],
  ];
  shrubPositions.forEach(([sx, sz], i) => {
    const shrubCluster = new THREE.Group();
    shrubCluster.position.set(sx, LAYOUT.groundY, sz);
    let ss = (i + 3) * 4391;
    const sRand = () => {
      ss = (ss * 16807) % 2147483647;
      return (ss - 1) / 2147483646;
    };
    const subCount = 6;
    for (let k = 0; k < subCount; k++) {
      const puff = new THREE.Mesh(
        organicPuffGeos[(i + k) % organicPuffGeos.length],
        foliageMats[(i + k) % foliageMats.length]
      );
      const ox = (sRand() - 0.5) * 0.95;
      const oz = (sRand() - 0.5) * 1.55;
      const rad = 0.34 + sRand() * 0.28;
      puff.scale.set(rad * 1.25, rad * (0.68 + sRand() * 0.35), rad * 1.35);
      puff.position.set(ox, rad * 0.45, oz);
      puff.rotation.set((sRand() - 0.5) * 0.4, sRand() * Math.PI * 2, (sRand() - 0.5) * 0.4);
      shrubCluster.add(puff);
    }
    neighborhoodGroup.add(shrubCluster);
  });

  // Distant Low Dark Treeline Foothill Silhouette (Z = -140..-260, X = -320..+320)
  // Eliminates any bare horizon gap while staying low in the center so Mount Fuji dominates!
  const treelineMatNear = new THREE.MeshStandardMaterial({
    color: 0x0e1813,
    roughness: 0.96,
    metalness: 0.0,
  });
  const treelineMatFar = new THREE.MeshStandardMaterial({
    color: 0x0f171e,
    roughness: 0.96,
    metalness: 0.0,
  });

  function createFoothillRidge(zPos, minH, maxH, flankBoost, seedOffset, mat) {
    const segs = 128;
    const width = 660; // X = -330..+330
    const shape = new THREE.Shape();
    shape.moveTo(-width * 0.5, -4.0);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * width;
      const distNorm = Math.min(1.0, Math.abs(x) / 240.0);
      const ridgeWave =
        Math.sin(x * 0.032 + seedOffset) * 0.35 +
        Math.sin(x * 0.095 + seedOffset * 2.1) * 0.25 +
        Math.cos(x * 0.24 + seedOffset * 0.7) * 0.18 +
        Math.sin(x * 0.58 + seedOffset * 3.3) * 0.12;
      const h = minH + (maxH - minH) * (0.5 + ridgeWave * 0.5) + distNorm * distNorm * flankBoost;
      shape.lineTo(x, h);
    }
    shape.lineTo(width * 0.5, -4.0);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0, zPos);
    return mesh;
  }

  // Two overlapping forested horizon silhouettes for atmospheric depth
  neighborhoodGroup.add(createFoothillRidge(-155, 6.5, 11.5, 12.0, 1.2, treelineMatNear));
  neighborhoodGroup.add(createFoothillRidge(-245, 9.0, 15.5, 22.0, 4.7, treelineMatFar));

  // Instanced distant organic forest canopy crowns along Z = -125..-185 (no geometric cones!)
  const canopyCount = 175;
  const canopyInstGeo = createOrganicFoliageGeo(9.1, 2);
  canopyInstGeo.translate(0, 0.55, 0);
  const canopyInst = new THREE.InstancedMesh(canopyInstGeo, treelineMatNear, canopyCount);
  const dummy = new THREE.Object3D();
  let pSeed = 9001;
  const pRand = () => {
    pSeed = (pSeed * 16807) % 2147483647;
    return (pSeed - 1) / 2147483646;
  };
  for (let i = 0; i < canopyCount; i++) {
    const px = -310 + (i / (canopyCount - 1)) * 620 + (pRand() - 0.5) * 6;
    const pz = -132 - pRand() * 58;
    const s = 2.8 + pRand() * 3.4;
    dummy.position.set(px, -0.4, pz);
    dummy.scale.set(s * (0.9 + pRand() * 0.5), s * (1.2 + pRand() * 0.8), s * (0.85 + pRand() * 0.4));
    dummy.rotation.y = pRand() * Math.PI * 2;
    dummy.updateMatrix();
    canopyInst.setMatrixAt(i, dummy.matrix);
  }
  canopyInst.instanceMatrix.needsUpdate = true;
  neighborhoodGroup.add(canopyInst);

  group.add(neighborhoodGroup);

  // ============================================================================
  // ANIMATION UPDATE (Gentle wind flutter on nobori flags)
  // ============================================================================
  function update(time) {
    for (let f = 0; f < animatedFlags.length; f++) {
      const flag = animatedFlags[f];
      const posAttr = flag.geo.attributes.position;
      const arr = posAttr.array;
      const base = flag.basePos;
      const phase = flag.phase;

      for (let i = 0; i < posAttr.count; i++) {
        const ix = i * 3;
        const bx = base[ix];
        const by = base[ix + 1];

        // Pin factors: uFactor = 0 along pole side (bx ≈ 0.022), vFactor = 0 along top arm (by ≈ 2.51)
        const uFactor = Math.max(0, Math.min(1, (bx - 0.022) / flag.clothW));
        const vFactor = Math.max(0, Math.min(1, (2.51 - by) / flag.clothH));
        const mobility = uFactor * (0.28 + 0.72 * vFactor);

        // Multi-harmonic Japanese twilight breeze wave
        const wave1 = Math.sin(time * 3.1 - uFactor * 3.4 - vFactor * 2.2 + phase);
        const wave2 = Math.sin(time * 5.4 - uFactor * 5.2 + vFactor * 1.8 + phase * 1.7) * 0.35;
        const gust = 0.75 + 0.25 * Math.sin(time * 0.85 + phase);

        arr[ix] = bx + (wave1 * 0.012) * mobility * gust;
        arr[ix + 2] = (wave1 * 0.085 + wave2 * 0.04) * mobility * gust;
      }

      posAttr.needsUpdate = true;
      flag.geo.computeVertexNormals();
    }
  }

  return { group, update };
}
