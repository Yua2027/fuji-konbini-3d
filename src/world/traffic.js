import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

const ROAD_MIN_X = -96.0;
const ROAD_MAX_X = 96.0;
const ROAD_SPAN = ROAD_MAX_X - ROAD_MIN_X;

const NEAR_LANE_Z = 8.35; // Left-hand traffic: travels -X (rotY = +PI/2)
const FAR_LANE_Z = 4.65;  // Left-hand traffic: travels +X (rotY = -PI/2)

// Open konbini parking stalls strictly avoiding the 2 static vehicles at X = -6.97 and X = -4.42
const STALL_XS = [-1.87, 0.68, 3.23, 5.78];
const STALL_PARK_Z = -6.35;

// Authentic Japanese evening car paint palette
const PAINT_PALETTE = [
  0xe2e5ea, // Pearl white
  0x9ea5b0, // Silver metallic
  0x262c36, // Charcoal metallic
  0x1b273b, // Dark navy
  0xb5aa98, // Champagne beige
  0x6b1d24, // Deep crimson
  0x223029, // Dark olive
];

// 4 Lightweight Japanese vehicle archetypes (local -Z = front, +Z = rear, Y = 0 = ground)
const ARCHETYPES = {
  kei_wagon: {
    label: 'Kei Tall Wagon',
    length: 3.38,
    width: 1.48,
    height: 1.74,
    wheelRadius: 0.265,
    wheelWidth: 0.155,
    frontAxleZ: -1.10,
    rearAxleZ: 1.12,
    plateType: 'yellow',
    hornPitch: 1.16,
    beltY: 0.90,
    roofY: 1.74,
    hoodZ: -1.02,
    windshieldTopZ: -0.74,
    roofRearZ: 1.44,
    rearGlassZ: 1.62,
    bumperMatType: 'body',
  },
  compact: {
    label: 'Compact Hatchback',
    length: 3.95,
    width: 1.68,
    height: 1.48,
    wheelRadius: 0.295,
    wheelWidth: 0.185,
    frontAxleZ: -1.26,
    rearAxleZ: 1.24,
    plateType: 'white',
    hornPitch: 1.04,
    beltY: 0.84,
    roofY: 1.48,
    hoodZ: -1.00,
    windshieldTopZ: -0.32,
    roofRearZ: 1.06,
    rearGlassZ: 1.72,
    bumperMatType: 'body',
  },
  sedan: {
    label: 'Japanese Sedan',
    length: 4.55,
    width: 1.76,
    height: 1.44,
    wheelRadius: 0.305,
    wheelWidth: 0.20,
    frontAxleZ: -1.42,
    rearAxleZ: 1.38,
    plateType: 'white',
    hornPitch: 0.94,
    beltY: 0.82,
    roofY: 1.44,
    hoodZ: -1.04,
    windshieldTopZ: -0.26,
    roofRearZ: 0.86,
    rearGlassZ: 1.56,
    bumperMatType: 'body',
  },
  kei_van: {
    label: 'Commercial Kei Van',
    length: 3.39,
    width: 1.48,
    height: 1.84,
    wheelRadius: 0.26,
    wheelWidth: 0.15,
    frontAxleZ: -1.16,
    rearAxleZ: 1.10,
    plateType: 'yellow',
    hornPitch: 1.12,
    beltY: 0.94,
    roofY: 1.84,
    hoodZ: -1.46,
    windshieldTopZ: -1.16,
    roofRearZ: 1.54,
    rearGlassZ: 1.66,
    bumperMatType: 'dark',
  },
};

function resolveMap(texEntry) {
  if (!texEntry) return null;
  if (texEntry.isTexture) return texEntry;
  if (texEntry.map && texEntry.map.isTexture) return texEntry.map;
  return null;
}

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(current, target, t) {
  const diff = wrapAngle(target - current);
  return current + diff * t;
}

/**
 * Heading rotation around +Y when car local forward is (0, 0, -1).
 * Ry(a) * (0, 0, -1) = (-sin(a), 0, -cos(a)) => a = atan2(-dx, -dz).
 */
function headingFromDir(dx, dz) {
  return Math.atan2(-dx, -dz);
}

/**
 * Procedural soft contact shadow decal texture (128x128).
 */
function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  // Soft elliptical dark core under vehicle chassis
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 58);
  grad.addColorStop(0.0, 'rgba(4, 6, 10, 0.82)');
  grad.addColorStop(0.55, 'rgba(4, 6, 10, 0.58)');
  grad.addColorStop(0.82, 'rgba(4, 6, 10, 0.20)');
  grad.addColorStop(1.0, 'rgba(4, 6, 10, 0.0)');

  ctx.save();
  ctx.translate(64, 64);
  ctx.scale(0.86, 1.0);
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural additive twin-beam headlight ground projection decal texture.
 * Bottom of canvas (y = H -> local +Z) sits near front bumper; top (y = 0 -> local -Z) projects forward.
 */
function createHeadlightBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);

  function drawBeam(cx) {
    const grad = ctx.createRadialGradient(cx, 240, 4, cx, 130, 135);
    grad.addColorStop(0.0, 'rgba(255, 244, 218, 0.92)');
    grad.addColorStop(0.22, 'rgba(255, 236, 200, 0.52)');
    grad.addColorStop(0.55, 'rgba(255, 224, 178, 0.18)');
    grad.addColorStop(1.0, 'rgba(255, 214, 160, 0.0)');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 10, 248);
    ctx.lineTo(cx - 46, 8);
    ctx.lineTo(cx + 46, 8);
    ctx.lineTo(cx + 10, 248);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'lighter';
  drawBeam(42);
  drawBeam(86);

  // Soft wide low-beam fill
  const fillGrad = ctx.createRadialGradient(64, 210, 10, 64, 155, 110);
  fillGrad.addColorStop(0.0, 'rgba(255, 240, 210, 0.30)');
  fillGrad.addColorStop(0.6, 'rgba(255, 226, 185, 0.10)');
  fillGrad.addColorStop(1.0, 'rgba(255, 215, 170, 0.0)');
  ctx.fillStyle = fillGrad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural additive crimson taillight ground glow decal texture.
 * Top of canvas (y = 0 -> local -Z) sits near rear bumper; bottom (y = H -> local +Z) fades rearward.
 */
function createTaillightGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  ctx.globalCompositeOperation = 'lighter';
  [36, 92].forEach((cx) => {
    const grad = ctx.createRadialGradient(cx, 18, 4, cx, 46, 56);
    grad.addColorStop(0.0, 'rgba(255, 48, 38, 0.90)');
    grad.addColorStop(0.35, 'rgba(255, 28, 24, 0.42)');
    grad.addColorStop(0.75, 'rgba(220, 16, 18, 0.10)');
    grad.addColorStop(1.0, 'rgba(180, 10, 12, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to extrude a lightweight side-profile shape centered on X = 0.
 * Shape coords: (u = localZ, v = localY), where -Z is front and +Z is rear.
 */
function createExtrudedProfileGeo(shape, totalWidth, bevelSize) {
  const depth = Math.max(0.04, totalWidth - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds shared geometries once for each vehicle archetype (massive GPU/memory savings on iPad).
 */
function createArchetypeGeometries(spec) {
  const hl = spec.length * 0.5;
  const hw = spec.width * 0.5;
  const clearY = 0.20;

  // 1. Lower body profile (up to beltline)
  const lowerShape = new THREE.Shape();
  if (spec.label === 'Japanese Sedan') {
    lowerShape.moveTo(-hl + 0.08, clearY);
    lowerShape.lineTo(hl - 0.10, clearY);
    lowerShape.lineTo(hl, clearY + 0.14);
    lowerShape.lineTo(hl - 0.04, spec.beltY + 0.08);
    lowerShape.lineTo(spec.rearGlassZ - 0.04, spec.beltY + 0.10);
    lowerShape.lineTo(spec.hoodZ, spec.beltY);
    lowerShape.lineTo(-hl + 0.12, spec.beltY - 0.14);
    lowerShape.lineTo(-hl, clearY + 0.24);
    lowerShape.closePath();
  } else if (spec.label === 'Commercial Kei Van') {
    lowerShape.moveTo(-hl + 0.04, clearY);
    lowerShape.lineTo(hl - 0.04, clearY);
    lowerShape.lineTo(hl, clearY + 0.10);
    lowerShape.lineTo(hl, spec.beltY);
    lowerShape.lineTo(spec.hoodZ, spec.beltY);
    lowerShape.lineTo(-hl + 0.05, spec.beltY - 0.10);
    lowerShape.lineTo(-hl, clearY + 0.18);
    lowerShape.closePath();
  } else {
    // Kei wagon / Compact hatchback
    lowerShape.moveTo(-hl + 0.06, clearY);
    lowerShape.lineTo(hl - 0.06, clearY);
    lowerShape.lineTo(hl, clearY + 0.12);
    lowerShape.lineTo(hl - 0.04, spec.beltY + 0.04);
    lowerShape.lineTo(spec.hoodZ, spec.beltY);
    lowerShape.lineTo(-hl + 0.10, spec.beltY - 0.13);
    lowerShape.lineTo(-hl, clearY + 0.20);
    lowerShape.closePath();
  }
  const lowerBodyGeo = createExtrudedProfileGeo(lowerShape, spec.width, 0.05);

  // 2. Greenhouse glass cabin (slightly narrower than lower body for realistic tumblehome)
  const cabinShape = new THREE.Shape();
  const cabinBottomY = spec.beltY - 0.04;
  const cabinTopY = spec.roofY - 0.055;
  cabinShape.moveTo(spec.hoodZ + 0.04, cabinBottomY);
  cabinShape.lineTo(spec.rearGlassZ, cabinBottomY);
  cabinShape.lineTo(spec.roofRearZ, cabinTopY);
  cabinShape.lineTo(spec.windshieldTopZ, cabinTopY);
  cabinShape.closePath();
  const cabinGlassGeo = createExtrudedProfileGeo(cabinShape, spec.width - 0.13, 0.035);

  // 3. Painted roof cap sitting cleanly over the greenhouse
  const roofShape = new THREE.Shape();
  roofShape.moveTo(spec.windshieldTopZ - 0.02, cabinTopY - 0.01);
  roofShape.lineTo(spec.roofRearZ + 0.02, cabinTopY - 0.01);
  roofShape.lineTo(spec.roofRearZ - 0.05, spec.roofY);
  roofShape.lineTo(spec.windshieldTopZ + 0.06, spec.roofY);
  roofShape.closePath();
  const roofCapGeo = createExtrudedProfileGeo(roofShape, spec.width - 0.15, 0.035);

  // 4. Painted B & C pillar side frames so windows look segmented rather than one glass block
  const pillarW = spec.width - 0.095;
  const pillarH = cabinTopY - cabinBottomY + 0.02;
  const bPillarGeo = new THREE.BoxGeometry(pillarW, pillarH, 0.11);
  const cPillarGeo = new THREE.BoxGeometry(pillarW, pillarH * 0.94, 0.18);

  // 5. Front & rear bumpers + front grille
  const frontBumperGeo = new THREE.BoxGeometry(spec.width - 0.04, 0.24, 0.14);
  const rearBumperGeo = new THREE.BoxGeometry(spec.width - 0.04, 0.24, 0.14);
  const grilleGeo = new THREE.BoxGeometry(spec.width * 0.54, 0.18, 0.06);
  const chromeBarGeo = new THREE.BoxGeometry(spec.width * 0.56, 0.032, 0.072);

  // 6. Side mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.14, 0.10, 0.12);

  // 7. Wheel & rim (low-poly crisp cylinder + alloy disc)
  const tireGeo = new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, spec.wheelWidth, 16);
  tireGeo.rotateZ(Math.PI / 2);

  const rimR = spec.wheelRadius * 0.62;
  const rimGeo = new THREE.CylinderGeometry(rimR, rimR, spec.wheelWidth + 0.012, 12);
  rimGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(spec.wheelWidth + 0.02, rimR * 1.65, 0.032);

  // 8. Lamps (headlights, taillights, turn signals, reverse lamps, high-mount brake)
  const headlightGeo = new THREE.BoxGeometry(0.24, 0.13, 0.06);
  const taillightGeo = new THREE.BoxGeometry(0.24, 0.15, 0.06);
  const signalGeo = new THREE.BoxGeometry(0.085, 0.095, 0.075);
  const reverseGeo = new THREE.BoxGeometry(0.13, 0.08, 0.064);
  const highBrakeGeo = new THREE.BoxGeometry(0.32, 0.035, 0.04);

  return {
    lowerBodyGeo,
    cabinGlassGeo,
    roofCapGeo,
    bPillarGeo,
    cPillarGeo,
    frontBumperGeo,
    rearBumperGeo,
    grilleGeo,
    chromeBarGeo,
    mirrorGeo,
    tireGeo,
    rimGeo,
    spokeGeo,
    headlightGeo,
    taillightGeo,
    signalGeo,
    reverseGeo,
    highBrakeGeo,
    hl,
    hw,
    cabinBottomY,
    cabinTopY,
  };
}

/**
 * Builds the Konbini entry CatmullRomCurve3 from Far Lane (+X) into a parking stall facing -Z.
 */
function buildEntryCurve(stallX) {
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(stallX - 10.2, 0, FAR_LANE_Z),
      new THREE.Vector3(stallX - 6.6, 0, 4.35),
      new THREE.Vector3(stallX - 3.4, 0, 2.35),
      new THREE.Vector3(stallX - 1.15, 0, -0.55),
      new THREE.Vector3(stallX - 0.15, 0, -3.45),
      new THREE.Vector3(stallX, 0, STALL_PARK_Z),
    ],
    false,
    'centripetal',
    0.5
  );
}

/**
 * Builds the reverse arc from parked stall (stallX, -6.35) back into the parking aisle,
 * swinging the rear toward -X so the nose points toward +X for exit.
 */
function buildReverseCurve(stallX) {
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(stallX, 0, STALL_PARK_Z),
      new THREE.Vector3(stallX - 0.12, 0, -4.15),
      new THREE.Vector3(stallX - 0.95, 0, -2.05),
      new THREE.Vector3(stallX - 2.25, 0, -1.15),
    ],
    false,
    'centripetal',
    0.5
  );
}

/**
 * Builds the forward curve from end of reverse arc up to the driveway apron before merging.
 */
function buildExitApronCurve(stallX) {
  const apronX = Math.min(8.6, stallX + 3.2);
  return {
    apronX,
    curve: new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(stallX - 2.25, 0, -1.15),
        new THREE.Vector3(stallX - 0.2, 0, -0.75),
        new THREE.Vector3(stallX + 1.85, 0, 0.85),
        new THREE.Vector3(apronX, 0, 2.35),
      ],
      false,
      'centripetal',
      0.5
    ),
  };
}

/**
 * Builds the merge curve from the driveway apron cleanly onto Far Lane (Z = +4.65, +X).
 */
function buildExitMergeCurve(apronX) {
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(apronX, 0, 2.35),
      new THREE.Vector3(apronX + 2.4, 0, 3.85),
      new THREE.Vector3(apronX + 5.8, 0, 4.58),
      new THREE.Vector3(apronX + 9.2, 0, FAR_LANE_Z),
    ],
    false,
    'centripetal',
    0.5
  );
}

/**
 * Creates the live Japanese traffic, konbini parking entry/exit AI, and collision system.
 *
 * @param {object} textures - Procedural texture library from createTextureLibrary()
 * @param {object} [soundFx] - Procedural Web Audio soundFx from createSoundFx()
 */
export function createTrafficSystem(textures, soundFx) {
  const group = new THREE.Group();
  group.name = 'LiveJapaneseTraffic';

  // -------------------------------------------------------------------------
  // Shared Textures, Geometries & Static Materials (ZERO extra dynamic lights!)
  // -------------------------------------------------------------------------
  const contactShadowTex = createContactShadowTexture();
  const headlightBeamTex = createHeadlightBeamTexture();
  const taillightGlowTex = createTaillightGlowTexture();

  const yellowPlateTex = resolveMap(textures?.licensePlateYellow);
  const whitePlateTex = resolveMap(textures?.licensePlateWhite);

  const sharedMats = {
    tire: new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.86,
      metalness: 0.04,
    }),
    rim: new THREE.MeshStandardMaterial({
      color: 0xbac2cc,
      roughness: 0.30,
      metalness: 0.78,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x0b111b,
      roughness: 0.08,
      metalness: 0.35,
    }),
    darkTrim: new THREE.MeshStandardMaterial({
      color: 0x191d23,
      roughness: 0.68,
      metalness: 0.14,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xd9e0e8,
      roughness: 0.18,
      metalness: 0.88,
    }),
    plateFrame: new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.65,
      metalness: 0.25,
    }),
    plateWhite: new THREE.MeshStandardMaterial({
      color: whitePlateTex ? 0xffffff : 0xedf0f2,
      map: whitePlateTex || null,
      roughness: 0.38,
      metalness: 0.08,
    }),
    plateYellow: new THREE.MeshStandardMaterial({
      color: yellowPlateTex ? 0xffffff : 0xf2c929,
      map: yellowPlateTex || null,
      roughness: 0.38,
      metalness: 0.08,
    }),
    contactShadow: new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  };

  const paintMatCache = new Map();
  function getPaintMaterial(hexColor) {
    if (!paintMatCache.has(hexColor)) {
      paintMatCache.set(
        hexColor,
        new THREE.MeshStandardMaterial({
          color: hexColor,
          roughness: 0.24,
          metalness: 0.38,
        })
      );
    }
    return paintMatCache.get(hexColor);
  }

  const plateFrameGeo = new THREE.BoxGeometry(0.35, 0.185, 0.016);
  const plateFaceGeo = new THREE.PlaneGeometry(0.33, 0.165);
  const unitDecalGeo = new THREE.PlaneGeometry(1, 1);
  unitDecalGeo.rotateX(-Math.PI / 2);

  const archetypeGeoCache = {};
  Object.keys(ARCHETYPES).forEach((key) => {
    archetypeGeoCache[key] = createArchetypeGeometries(ARCHETYPES[key]);
  });

  // -------------------------------------------------------------------------
  // Vehicle Mesh Factory
  // -------------------------------------------------------------------------
  function buildVehicleVisual(archetypeKey, paintHex) {
    const spec = ARCHETYPES[archetypeKey];
    const geo = archetypeGeoCache[archetypeKey];
    const paintMat = getPaintMaterial(paintHex);
    const bumperMat = spec.bumperMatType === 'dark' ? sharedMats.darkTrim : paintMat;
    const plateMat = spec.plateType === 'yellow' ? sharedMats.plateYellow : sharedMats.plateWhite;

    const root = new THREE.Group();

    // Per-vehicle dynamic HDR emissive lamp materials (lightweight, zero dynamic WebGL lights)
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8eb,
      emissive: 0xfff0d2,
      emissiveIntensity: 3.8,
      roughness: 0.15,
      metalness: 0.1,
    });
    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0x52080c,
      emissive: 0xff1822,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.05,
    });
    const leftSignalMat = new THREE.MeshStandardMaterial({
      color: 0x452605,
      emissive: 0xff9a12,
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.05,
    });
    const rightSignalMat = new THREE.MeshStandardMaterial({
      color: 0x452605,
      emissive: 0xff9a12,
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.05,
    });
    const reverseMat = new THREE.MeshStandardMaterial({
      color: 0x353b44,
      emissive: 0xeef7ff,
      emissiveIntensity: 0.0,
      roughness: 0.2,
      metalness: 0.05,
    });

    // Ground Contact Shadow at Y = 0.012 (zero shadow-map pass cost!)
    const shadowPlane = new THREE.Mesh(unitDecalGeo, sharedMats.contactShadow);
    shadowPlane.scale.set(spec.width * 1.24, 1, spec.length * 1.14);
    shadowPlane.position.set(0, 0.012, 0);
    shadowPlane.userData.skipReflection = true;
    root.add(shadowPlane);

    // Additive warm-white Headlight Ground Projection Decal at Y = 0.016
    const headlightDecalMat = new THREE.MeshBasicMaterial({
      map: headlightBeamTex,
      color: 0xfff1d6,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const headlightDecal = new THREE.Mesh(unitDecalGeo, headlightDecalMat);
    const beamLen = 7.4;
    const beamWidth = spec.width * 2.15;
    headlightDecal.scale.set(beamWidth, 1, beamLen);
    headlightDecal.position.set(0, 0.016, -(geo.hl + beamLen * 0.46));
    headlightDecal.userData.skipReflection = true;
    root.add(headlightDecal);

    // Additive crimson Taillight Rear Ground Glow Decal at Y = 0.015
    const taillightDecalMat = new THREE.MeshBasicMaterial({
      map: taillightGlowTex,
      color: 0xff2b2b,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const taillightDecal = new THREE.Mesh(unitDecalGeo, taillightDecalMat);
    const tailGlowLen = 2.6;
    const tailGlowWidth = spec.width * 1.65;
    taillightDecal.scale.set(tailGlowWidth, 1, tailGlowLen);
    taillightDecal.position.set(0, 0.015, geo.hl + tailGlowLen * 0.40);
    taillightDecal.userData.skipReflection = true;
    root.add(taillightDecal);

    // 4 Wheels touching Y = 0.0 precisely (mounted at Y = wheelRadius)
    const wheelPivots = [];
    const wheelTrackX = geo.hw - spec.wheelWidth * 0.42;
    const wheelPositions = [
      { x: -wheelTrackX, z: spec.frontAxleZ, isLeft: true },
      { x: wheelTrackX, z: spec.frontAxleZ, isLeft: false },
      { x: -wheelTrackX, z: spec.rearAxleZ, isLeft: true },
      { x: wheelTrackX, z: spec.rearAxleZ, isLeft: false },
    ];

    wheelPositions.forEach((wp) => {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, spec.wheelRadius, wp.z);

      const tire = new THREE.Mesh(geo.tireGeo, sharedMats.tire);
      tire.castShadow = false;
      tire.receiveShadow = true;
      pivot.add(tire);

      const rim = new THREE.Mesh(geo.rimGeo, sharedMats.rim);
      rim.castShadow = false;
      rim.receiveShadow = true;
      pivot.add(rim);

      const spokeA = new THREE.Mesh(geo.spokeGeo, sharedMats.rim);
      const spokeB = new THREE.Mesh(geo.spokeGeo, sharedMats.rim);
      spokeB.rotation.x = Math.PI / 3;
      const spokeC = new THREE.Mesh(geo.spokeGeo, sharedMats.rim);
      spokeC.rotation.x = (2 * Math.PI) / 3;
      pivot.add(spokeA, spokeB, spokeC);

      root.add(pivot);
      wheelPivots.push(pivot);
    });

    // Chassis suspension group (pivots around wheel height so braking nose-dive keeps wheels planted on Y = 0)
    const chassisPivotY = spec.wheelRadius;
    const chassis = new THREE.Group();
    chassis.position.y = chassisPivotY;
    root.add(chassis);

    const bodyOffset = new THREE.Group();
    bodyOffset.position.y = -chassisPivotY;
    chassis.add(bodyOffset);

    function addBodyMesh(meshGeo, mat, x = 0, y = 0, z = 0, receiveShadow = true) {
      const m = new THREE.Mesh(meshGeo, mat);
      m.position.set(x, y, z);
      m.castShadow = false;
      m.receiveShadow = receiveShadow;
      bodyOffset.add(m);
      return m;
    }

    // Core lower body, glass greenhouse, roof cap
    addBodyMesh(geo.lowerBodyGeo, paintMat);
    addBodyMesh(geo.cabinGlassGeo, sharedMats.glass);
    addBodyMesh(geo.roofCapGeo, paintMat);

    // Side pillars (B & C pillars)
    const pillarCenterY = (geo.cabinBottomY + geo.cabinTopY) * 0.5;
    addBodyMesh(geo.bPillarGeo, sharedMats.darkTrim, 0, pillarCenterY, (spec.windshieldTopZ + spec.roofRearZ) * 0.36);
    addBodyMesh(geo.cPillarGeo, paintMat, 0, pillarCenterY, spec.roofRearZ - 0.04);

    // Front & rear bumpers, front grille, chrome trim
    addBodyMesh(geo.frontBumperGeo, bumperMat, 0, 0.34, -(geo.hl - 0.03));
    addBodyMesh(geo.rearBumperGeo, bumperMat, 0, 0.35, geo.hl - 0.03);
    addBodyMesh(geo.grilleGeo, sharedMats.darkTrim, 0, 0.56, -(geo.hl - 0.01));
    addBodyMesh(geo.chromeBarGeo, sharedMats.chrome, 0, 0.62, -(geo.hl - 0.005));

    // Side wing mirrors
    const mirrorZ = spec.hoodZ + 0.18;
    const mirrorY = spec.beltY + 0.05;
    addBodyMesh(geo.mirrorGeo, paintMat, -(geo.hw + 0.055), mirrorY, mirrorZ);
    addBodyMesh(geo.mirrorGeo, paintMat, geo.hw + 0.055, mirrorY, mirrorZ);

    // Front & Rear Japanese License Plates
    function addPlate(zPos, faceDir) {
      const pGroup = new THREE.Group();
      const frame = new THREE.Mesh(plateFrameGeo, sharedMats.plateFrame);
      frame.castShadow = false;
      frame.receiveShadow = true;
      pGroup.add(frame);

      const face = new THREE.Mesh(plateFaceGeo, plateMat);
      face.position.z = 0.009;
      face.castShadow = false;
      face.receiveShadow = true;
      pGroup.add(face);

      pGroup.position.set(0, 0.38, zPos);
      if (faceDir < 0) {
        pGroup.rotation.y = Math.PI;
      }
      bodyOffset.add(pGroup);
    }
    addPlate(-(geo.hl + 0.035), -1);
    addPlate(geo.hl + 0.035, 1);

    // Headlights (local -Z front corners)
    const lampX = geo.hw - 0.24;
    const frontLampY = spec.beltY - 0.22;
    addBodyMesh(geo.headlightGeo, headlightMat, -lampX, frontLampY, -(geo.hl - 0.02), false);
    addBodyMesh(geo.headlightGeo, headlightMat, lampX, frontLampY, -(geo.hl - 0.02), false);

    // Front Amber Turn Signals (outer front corners: -X = left, +X = right)
    const sigX = geo.hw - 0.075;
    addBodyMesh(geo.signalGeo, leftSignalMat, -sigX, frontLampY - 0.02, -(geo.hl - 0.035), false);
    addBodyMesh(geo.signalGeo, rightSignalMat, sigX, frontLampY - 0.02, -(geo.hl - 0.035), false);

    // Rear Taillights & High-Mount Brake Light (local +Z rear)
    const rearLampY = spec.beltY - 0.14;
    addBodyMesh(geo.taillightGeo, taillightMat, -lampX, rearLampY, geo.hl - 0.02, false);
    addBodyMesh(geo.taillightGeo, taillightMat, lampX, rearLampY, geo.hl - 0.02, false);
    addBodyMesh(geo.highBrakeGeo, taillightMat, 0, spec.roofY - 0.09, spec.roofRearZ + 0.08, false);

    // Rear Amber Turn Signals (outer rear corners: -X = left, +X = right)
    addBodyMesh(geo.signalGeo, leftSignalMat, -sigX, rearLampY - 0.02, geo.hl - 0.035, false);
    addBodyMesh(geo.signalGeo, rightSignalMat, sigX, rearLampY - 0.02, geo.hl - 0.035, false);

    // White Reverse Lamps (inner rear lenses beside license plate)
    const revX = geo.hw - 0.36;
    addBodyMesh(geo.reverseGeo, reverseMat, -revX, rearLampY - 0.11, geo.hl - 0.015, false);
    addBodyMesh(geo.reverseGeo, reverseMat, revX, rearLampY - 0.11, geo.hl - 0.015, false);

    return {
      root,
      chassis,
      wheelPivots,
      mats: {
        headlight: headlightMat,
        taillight: taillightMat,
        leftSignal: leftSignalMat,
        rightSignal: rightSignalMat,
        reverse: reverseMat,
        headlightDecal: headlightDecalMat,
        taillightDecal: taillightDecalMat,
      },
    };
  }

  // -------------------------------------------------------------------------
  // Spawn 9 Active Vehicles (4 Near Lane, 3 Far Lane, 2 Live Konbini Shoppers)
  // -------------------------------------------------------------------------
  const stallOccupied = [null, null, null, null];
  let entryCooldown = 2.0;

  const initialConfigs = [
    // 4 Near-Lane cruisers (Z = +8.35, traveling -X, rotY = +PI/2)
    {
      id: 'near_1',
      archetype: 'sedan',
      color: PAINT_PALETTE[0], // Pearl white
      lane: 'near',
      state: 'cruising',
      x: 56.0,
      z: NEAR_LANE_Z,
      rotY: Math.PI / 2,
      cruiseSpeed: 13.8,
      speed: 13.8,
    },
    {
      id: 'near_2',
      archetype: 'kei_wagon',
      color: PAINT_PALETTE[1], // Silver
      lane: 'near',
      state: 'cruising',
      x: 12.0,
      z: NEAR_LANE_Z,
      rotY: Math.PI / 2,
      cruiseSpeed: 11.4,
      speed: 11.4,
    },
    {
      id: 'near_3',
      archetype: 'compact',
      color: PAINT_PALETTE[3], // Dark navy
      lane: 'near',
      state: 'cruising',
      x: -36.0,
      z: NEAR_LANE_Z,
      rotY: Math.PI / 2,
      cruiseSpeed: 14.6,
      speed: 14.6,
    },
    {
      id: 'near_4',
      archetype: 'kei_van',
      color: PAINT_PALETTE[4], // Champagne
      lane: 'near',
      state: 'cruising',
      x: -80.0,
      z: NEAR_LANE_Z,
      rotY: Math.PI / 2,
      cruiseSpeed: 10.9,
      speed: 10.9,
    },

    // 3 Far-Lane cruisers (Z = +4.65, traveling +X, rotY = -PI/2)
    {
      id: 'far_1',
      archetype: 'compact',
      color: PAINT_PALETTE[5], // Deep crimson
      lane: 'far',
      state: 'cruising',
      x: 24.0,
      z: FAR_LANE_Z,
      rotY: -Math.PI / 2,
      cruiseSpeed: 12.8,
      speed: 12.8,
    },
    {
      id: 'far_2',
      archetype: 'sedan',
      color: PAINT_PALETTE[2], // Charcoal
      lane: 'far',
      state: 'cruising',
      x: 74.0,
      z: FAR_LANE_Z,
      rotY: -Math.PI / 2,
      cruiseSpeed: 14.1,
      speed: 14.1,
    },
    {
      id: 'far_3',
      archetype: 'kei_wagon',
      color: PAINT_PALETTE[6], // Dark olive
      lane: 'far',
      state: 'cruising',
      x: -70.0,
      z: FAR_LANE_Z,
      rotY: -Math.PI / 2,
      cruiseSpeed: 11.6,
      speed: 11.6,
    },

    // Shopper 1: starts parked in Stall C (index 2, X = +3.23, Z = -6.35, facing -Z)
    // Begins backing out & exiting onto road after just 4.5s!
    {
      id: 'shopper_1',
      archetype: 'kei_van',
      color: PAINT_PALETTE[0], // Commercial white
      lane: 'far',
      state: 'parked',
      stallIndex: 2,
      x: STALL_XS[2],
      z: STALL_PARK_Z,
      rotY: 0.0,
      cruiseSpeed: 11.8,
      speed: 0.0,
      parkTimer: 4.5,
    },

    // Shopper 2: starts approaching on Far Lane around X = -26, Z = +4.65,
    // already signaling left to pull smoothly into Stall B (index 1, X = +0.68) within first ~4s!
    {
      id: 'shopper_2',
      archetype: 'compact',
      color: PAINT_PALETTE[1], // Silver metallic
      lane: 'far',
      state: 'approaching_entry',
      stallIndex: 1,
      x: -26.0,
      z: FAR_LANE_Z,
      rotY: -Math.PI / 2,
      cruiseSpeed: 12.4,
      speed: 8.6,
    },
  ];

  const vehicles = initialConfigs.map((cfg) => {
    const spec = ARCHETYPES[cfg.archetype];
    const visual = buildVehicleVisual(cfg.archetype, cfg.color);
    visual.root.position.set(cfg.x, LAYOUT.groundY, cfg.z);
    visual.root.rotation.y = cfg.rotY;
    group.add(visual.root);

    const car = {
      id: cfg.id,
      archetype: cfg.archetype,
      label: spec.label,
      width: spec.width,
      length: spec.length,
      height: spec.height,
      wheelRadius: spec.wheelRadius,
      hornPitch: spec.hornPitch * (0.96 + Math.random() * 0.08),

      lane: cfg.lane,
      state: cfg.state,
      stallIndex: cfg.stallIndex ?? -1,

      x: cfg.x,
      z: cfg.z,
      rotY: cfg.rotY,
      speed: cfg.speed,
      prevSpeed: cfg.speed,
      cruiseSpeed: cfg.cruiseSpeed,
      wheelAngle: 0,

      // Suspension pitch spring state (negative pitchX = braking nose-dive)
      pitch: 0,
      pitchVel: 0,

      // Lighting state
      headlightsLevel: cfg.state === 'parked' ? 0.6 : 3.8,
      brakeLight: 0.0,
      turnSignal: cfg.state === 'approaching_entry' ? 'left' : 'none',
      hazardOn: false,
      reverseLight: false,

      // Curve / state timers
      curve: null,
      curveLength: 0,
      curveDist: 0,
      apronX: 0,
      parkTimer: cfg.parkTimer ?? 0,
      shiftTimer: 0,
      mergeWaitTimer: 0,
      emergencyStopTimer: 0,
      politeHornCooldown: 0,
      justExitedTimer: 0,

      visual,
    };

    if (car.stallIndex >= 0) {
      stallOccupied[car.stallIndex] = car.id;
    }
    return car;
  });

  // Reusable scratch vectors (zero per-frame allocations)
  const _pt = new THREE.Vector3();
  const _tan = new THREE.Vector3();

  // Global player collision / near-miss cooldowns
  let impactCooldown = 0;
  let nearMissCooldown = 0;

  // -------------------------------------------------------------------------
  // Helper Queries
  // -------------------------------------------------------------------------
  function countActiveShoppers() {
    let count = 0;
    for (let i = 0; i < vehicles.length; i++) {
      if (vehicles[i].state !== 'cruising') count++;
    }
    return count;
  }

  function findFreeStallIndex() {
    // Prefer varied open stalls
    const open = [];
    for (let i = 0; i < STALL_XS.length; i++) {
      if (stallOccupied[i] === null) open.push(i);
    }
    if (open.length === 0) return -1;
    return open[Math.floor(Math.random() * open.length)];
  }

  /**
   * Computes bumper-to-bumper safe speed limit for a road car following traffic ahead.
   */
  function computeRoadFollowLimit(car) {
    const dir = car.lane === 'far' ? 1 : -1;
    let minGap = Infinity;

    for (let i = 0; i < vehicles.length; i++) {
      const other = vehicles[i];
      if (other === car) continue;

      let relevant = false;
      if (
        (other.state === 'cruising' || other.state === 'approaching_entry') &&
        other.lane === car.lane
      ) {
        relevant = true;
      } else if (
        car.lane === 'far' &&
        (other.state === 'entering' || other.state === 'exiting_merge') &&
        other.z > 2.2 &&
        other.z < 6.4
      ) {
        // Yield to cars crossing or merging onto the far lane
        relevant = true;
      }

      if (!relevant) continue;

      let dx = (other.x - car.x) * dir;
      // Handle road wraparound seamlessly for cruising cars
      if (dx < -ROAD_SPAN * 0.5) dx += ROAD_SPAN;
      if (dx > ROAD_SPAN * 0.5) dx -= ROAD_SPAN;

      if (dx > 0.2 && dx < 32.0) {
        const gap = dx - (car.length * 0.5 + other.length * 0.5);
        if (gap < minGap) {
          minGap = gap;
        }
      }
    }

    if (minGap === Infinity) return car.cruiseSpeed;

    const hardStopGap = 3.2;
    const safeGap = 6.5 + Math.abs(car.speed) * 0.65;
    if (minGap <= hardStopGap) return 0;
    if (minGap >= safeGap) return car.cruiseSpeed;

    const ratio = (minGap - hardStopGap) / Math.max(0.1, safeGap - hardStopGap);
    return car.cruiseSpeed * ratio;
  }

  /**
   * Checks whether another parking-lot car is immediately in front along current movement corridor.
   * Uses oriented forward + lateral bounds with strict priority (reversing/exiting > entering) to avoid deadlocks.
   */
  function isBlockedInParkingLot(car, moveDirX, moveDirZ) {
    const dirLen = Math.hypot(moveDirX, moveDirZ) || 1;
    const ux = moveDirX / dirLen;
    const uz = moveDirZ / dirLen;
    const perpX = -uz;
    const perpZ = ux;

    const carIsExiting =
      car.state === 'reversing' ||
      car.state === 'exiting_apron' ||
      car.state === 'exiting_merge';

    for (let i = 0; i < vehicles.length; i++) {
      const other = vehicles[i];
      if (other === car) continue;
      if (other.state === 'parked') continue; // Distinct stalls never overlap; never yield to an adjacent parked car
      if (other.z > 5.8) continue; // Ignore near lane

      const dx = other.x - car.x;
      const dz = other.z - car.z;
      const aheadDist = dx * ux + dz * uz;
      if (aheadDist <= 0.3) continue;

      const lateralDist = Math.abs(dx * perpX + dz * perpZ);
      const combinedHalfLen = (car.length + other.length) * 0.5;
      const combinedHalfWid = (car.width + other.width) * 0.5;

      // Exiting/reversing cars have priority over entering cars unless genuinely close in corridor
      if (carIsExiting && other.state === 'entering') {
        if (aheadDist < combinedHalfLen + 0.45 && lateralDist < combinedHalfWid + 0.25) {
          // If the entering car has already stopped to yield, only stop if almost touching
          if (Math.abs(other.speed) < 0.2 && aheadDist > combinedHalfLen - 0.1) continue;
          return true;
        }
        continue;
      }

      // Entering cars wait cleanly at the driveway entrance if another car is reversing/exiting in the aisle
      const otherIsExiting =
        other.state === 'reversing' ||
        other.state === 'shift_pause' ||
        other.state === 'exiting_apron';

      if (car.state === 'entering' && otherIsExiting) {
        if (car.z > 0.6 && other.z < 2.2) {
          return true;
        }
        if (aheadDist < combinedHalfLen + 2.2 && lateralDist < combinedHalfWid + 0.9) {
          return true;
        }
        continue;
      }

      // General same-priority corridor clearance
      if (aheadDist < combinedHalfLen + 1.35 && lateralDist < combinedHalfWid + 0.45) {
        return true;
      }
    }
    return false;
  }

  /**
   * Checks if oncoming Far-Lane traffic makes merging unsafe right now.
   */
  function isFarLaneBusyForMerge(car, apronX) {
    for (let i = 0; i < vehicles.length; i++) {
      const other = vehicles[i];
      if (other === car) continue;
      if (other.lane !== 'far') continue;
      if (other.state === 'parked' || other.state === 'reversing') continue;
      if (other.z < 2.6 || other.z > 6.5) continue;

      if (other.x >= apronX - 18.0 && other.x <= apronX + 4.0) {
        return true;
      }
    }
    return false;
  }

  /**
   * Checks if any vehicle is currently crossing right behind a parked stall or entering the aisle.
   */
  function isRearClearToReverse(car, stallX) {
    for (let i = 0; i < vehicles.length; i++) {
      const other = vehicles[i];
      if (other === car) continue;
      if (other.state === 'parked') continue;
      // Wait briefly if another shopper is actively pulling through the parking aisle
      if (other.state === 'entering' && other.z < 3.6 && other.z > -4.6) {
        return false;
      }
      if (other.z > -4.8 && other.z < 1.8 && Math.abs(other.x - stallX) < 5.5) {
        return false;
      }
    }
    return true;
  }

  /**
   * Checks whether the player is standing directly in the forward path of a slow parking-lot car.
   */
  function isPlayerDirectlyAhead(car, playerPos, maxAheadDist) {
    if (!playerPos) return false;
    const fwdX = -Math.sin(car.rotY);
    const fwdZ = -Math.cos(car.rotY);
    const rightX = Math.cos(car.rotY);
    const rightZ = -Math.sin(car.rotY);

    const rx = playerPos.x - car.x;
    const rz = playerPos.z - car.z;
    const localFwd = rx * fwdX + rz * fwdZ;
    const localRight = rx * rightX + rz * rightZ;

    return (
      localFwd > car.length * 0.45 &&
      localFwd < car.length * 0.5 + maxAheadDist &&
      Math.abs(localRight) < car.width * 0.5 + 0.65
    );
  }

  // -------------------------------------------------------------------------
  // Vehicle State Machine Update
  // -------------------------------------------------------------------------
  function updateVehicleAI(car, dt, playerPos) {
    car.prevSpeed = car.speed;
    if (car.politeHornCooldown > 0) car.politeHornCooldown -= dt;
    if (car.justExitedTimer > 0) car.justExitedTimer -= dt;

    // Emergency brake hold after player impact
    if (car.emergencyStopTimer > 0) {
      car.emergencyStopTimer -= dt;
      car.hazardOn = true;
      car.brakeLight = 1.0;
      car.reverseLight = false;
      // Slam brakes smoothly to zero
      if (car.speed > 0) {
        car.speed = Math.max(0, car.speed - 19.0 * dt);
      } else if (car.speed < 0) {
        car.speed = Math.min(0, car.speed + 19.0 * dt);
      }

      // Advance slightly while skidding to a halt (staying seamlessly on curve if on one)
      if (Math.abs(car.speed) > 0.01) {
        if (
          car.curve &&
          (car.state === 'entering' ||
            car.state === 'reversing' ||
            car.state === 'exiting_apron' ||
            car.state === 'exiting_merge')
        ) {
          car.curveDist = Math.min(car.curveLength, car.curveDist + Math.abs(car.speed) * dt);
          const u = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
          car.curve.getPointAt(u, _pt);
          car.x = _pt.x;
          car.z = _pt.z;
        } else {
          const fwdX = -Math.sin(car.rotY);
          const fwdZ = -Math.cos(car.rotY);
          car.x += fwdX * car.speed * dt;
          car.z += fwdZ * car.speed * dt;
        }
      }

      // If player is still directly in front when timer finishes, hold a moment longer
      if (car.emergencyStopTimer <= 0) {
        if (isPlayerDirectlyAhead(car, playerPos, 2.2)) {
          car.emergencyStopTimer = 0.35;
        } else {
          car.hazardOn = false;
        }
      }
      return;
    }

    car.hazardOn = false;
    car.reverseLight = false;

    // 1. CRUISING ON ROAD (Near lane -X, Far lane +X)
    if (car.state === 'cruising') {
      car.turnSignal = 'none';
      car.headlightsLevel = 3.8;

      const dir = car.lane === 'far' ? 1 : -1;
      const laneZ = car.lane === 'far' ? FAR_LANE_Z : NEAR_LANE_Z;
      const targetRotY = car.lane === 'far' ? -Math.PI / 2 : Math.PI / 2;

      const targetSpeed = computeRoadFollowLimit(car);
      const accelRate = targetSpeed > car.speed ? 4.8 : 9.5;
      if (car.speed < targetSpeed) {
        car.speed = Math.min(targetSpeed, car.speed + accelRate * dt);
      } else {
        car.speed = Math.max(targetSpeed, car.speed - accelRate * dt);
      }

      const decel = (car.speed - car.prevSpeed) / Math.max(0.001, dt);
      car.brakeLight = decel < -1.4 || targetSpeed < 0.8 ? 1.0 : 0.0;

      car.x += dir * car.speed * dt;
      car.z = THREE.MathUtils.lerp(car.z, laneZ, Math.min(1, dt * 6.0));
      car.rotY = lerpAngle(car.rotY, targetRotY, Math.min(1, dt * 8.0));

      // Periodically choose to turn into an open konbini parking stall from Far Lane
      if (
        car.lane === 'far' &&
        car.justExitedTimer <= 0 &&
        car.x >= -22.0 &&
        car.x <= -14.0 &&
        entryCooldown <= 0 &&
        countActiveShoppers() < 2
      ) {
        const freeStall = findFreeStallIndex();
        if (freeStall >= 0) {
          stallOccupied[freeStall] = car.id;
          car.stallIndex = freeStall;
          car.state = 'approaching_entry';
          car.turnSignal = 'left';
          entryCooldown = 6.2;
          return;
        }
      }

      // Wrap smoothly around road ends with anti-overlap check
      if (dir > 0 && car.x > ROAD_MAX_X) {
        let spawnX = ROAD_MIN_X;
        for (let i = 0; i < vehicles.length; i++) {
          const o = vehicles[i];
          if (o !== car && o.lane === 'far' && Math.abs(o.x - spawnX) < 14.0) {
            spawnX = Math.min(spawnX, o.x - 16.0);
          }
        }
        car.x = spawnX;
      } else if (dir < 0 && car.x < ROAD_MIN_X) {
        let spawnX = ROAD_MAX_X;
        for (let i = 0; i < vehicles.length; i++) {
          const o = vehicles[i];
          if (o !== car && o.lane === 'near' && Math.abs(o.x - spawnX) < 14.0) {
            spawnX = Math.max(spawnX, o.x + 16.0);
          }
        }
        car.x = spawnX;
      }
      return;
    }

    // 2. APPROACHING KONBINI ENTRY (Far Lane -> decelerate with left turn signal)
    if (car.state === 'approaching_entry') {
      const stallX = STALL_XS[car.stallIndex];
      const entryStartX = stallX - 10.2;
      car.turnSignal = 'left';
      car.headlightsLevel = 3.8;

      const followLimit = computeRoadFollowLimit(car);
      const distToTurn = entryStartX - car.x;
      const desiredApproachSpeed = THREE.MathUtils.clamp(4.8 + Math.max(0, distToTurn) * 0.28, 4.6, 9.2);
      const targetSpeed = Math.min(followLimit, desiredApproachSpeed);

      if (car.speed < targetSpeed) {
        car.speed = Math.min(targetSpeed, car.speed + 4.0 * dt);
      } else {
        car.speed = Math.max(targetSpeed, car.speed - 6.8 * dt);
      }

      const decel = (car.speed - car.prevSpeed) / Math.max(0.001, dt);
      car.brakeLight = decel < -1.0 || targetSpeed < 0.8 ? 1.0 : 0.0;

      car.x += car.speed * dt;
      car.z = THREE.MathUtils.lerp(car.z, FAR_LANE_Z, Math.min(1, dt * 6.0));
      car.rotY = lerpAngle(car.rotY, -Math.PI / 2, Math.min(1, dt * 8.0));

      if (car.x >= entryStartX) {
        car.curve = buildEntryCurve(stallX);
        car.curveLength = car.curve.getLength();
        car.curveDist = Math.min(car.curveLength * 0.05, Math.max(0, car.x - entryStartX));
        car.state = 'entering';
      }
      return;
    }

    // 3. ENTERING KONBINI PARKING STALL (smooth CatmullRomCurve3)
    if (car.state === 'entering') {
      const u = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getTangentAt(u, _tan);
      const blocked =
        isBlockedInParkingLot(car, _tan.x, _tan.z) ||
        isPlayerDirectlyAhead(car, playerPos, 2.8);

      const remaining = Math.max(0, car.curveLength - car.curveDist);
      let targetSpeed = THREE.MathUtils.clamp(2.2 + (remaining / car.curveLength) * 2.6, 1.4, 4.8);
      if (remaining < 2.2) {
        targetSpeed = THREE.MathUtils.clamp(remaining * 1.15, 0.45, 2.4);
      }
      if (blocked) targetSpeed = 0;

      if (car.speed < targetSpeed) {
        car.speed = Math.min(targetSpeed, car.speed + 3.8 * dt);
      } else {
        car.speed = Math.max(targetSpeed, car.speed - 7.5 * dt);
      }

      car.brakeLight = blocked || remaining < 2.4 || car.speed < car.prevSpeed - 0.02 ? 1.0 : 0.0;
      car.turnSignal = u < 0.78 ? 'left' : 'none';
      car.headlightsLevel = 3.8;

      car.curveDist += car.speed * dt;
      const nextU = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getPointAt(nextU, _pt);
      car.curve.getTangentAt(nextU, _tan);

      car.x = _pt.x;
      car.z = _pt.z;
      const targetHeading = headingFromDir(_tan.x, _tan.z);
      car.rotY = lerpAngle(car.rotY, targetHeading, Math.min(1, dt * 8.5));

      if (car.curveDist >= car.curveLength - 0.03) {
        const stallX = STALL_XS[car.stallIndex];
        car.x = stallX;
        car.z = STALL_PARK_Z;
        car.rotY = 0.0; // Facing store (-Z)
        car.speed = 0;
        car.brakeLight = 0.0;
        car.turnSignal = 'none';
        car.headlightsLevel = 0.6;
        car.parkTimer = 7.0 + Math.random() * 5.0;
        car.state = 'parked';
      }
      return;
    }

    // 4. PARKED IN KONBINI STALL (7-12s, dimmed headlights)
    if (car.state === 'parked') {
      car.speed = 0;
      car.brakeLight = 0.0;
      car.turnSignal = 'none';
      car.headlightsLevel = 0.6;
      car.parkTimer -= dt;

      if (car.parkTimer <= 0) {
        const stallX = STALL_XS[car.stallIndex];
        if (isRearClearToReverse(car, stallX)) {
          car.curve = buildReverseCurve(stallX);
          car.curveLength = car.curve.getLength();
          car.curveDist = 0;
          car.headlightsLevel = 3.8;
          car.reverseLight = true;
          car.state = 'reversing';
        } else {
          car.parkTimer = 0.6;
        }
      }
      return;
    }

    // 5. REVERSING OUT OF STALL (white reverse lamps ON!)
    if (car.state === 'reversing') {
      car.headlightsLevel = 3.8;
      car.reverseLight = true;
      car.turnSignal = 'none';

      const u = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getTangentAt(u, _tan);
      const blocked = isBlockedInParkingLot(car, _tan.x, _tan.z);

      const remaining = Math.max(0, car.curveLength - car.curveDist);
      let targetMag = remaining < 1.6 ? THREE.MathUtils.clamp(remaining * 1.15, 0.5, 2.0) : 2.15;
      if (blocked) targetMag = 0;

      const targetSpeed = -targetMag;
      if (car.speed > targetSpeed) {
        car.speed = Math.max(targetSpeed, car.speed - 3.6 * dt);
      } else {
        car.speed = Math.min(targetSpeed, car.speed + 6.5 * dt);
      }

      car.brakeLight = blocked || remaining < 1.1 ? 1.0 : 0.0;
      car.curveDist += Math.abs(car.speed) * dt;

      const nextU = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getPointAt(nextU, _pt);
      car.curve.getTangentAt(nextU, _tan);

      car.x = _pt.x;
      car.z = _pt.z;
      // Car moves backward along _tan, so nose faces OPPOSITE (-_tan)
      const noseHeading = headingFromDir(-_tan.x, -_tan.z);
      car.rotY = lerpAngle(car.rotY, noseHeading, Math.min(1, dt * 7.0));

      if (car.curveDist >= car.curveLength - 0.03) {
        car.speed = 0;
        car.reverseLight = false;
        car.brakeLight = 1.0;
        car.turnSignal = 'left';
        car.shiftTimer = 0.38; // Realistic brief R -> D pause
        if (car.stallIndex >= 0 && stallOccupied[car.stallIndex] === car.id) {
          stallOccupied[car.stallIndex] = null;
        }
        car.state = 'shift_pause';
      }
      return;
    }

    // 6. BRIEF R -> D SHIFT PAUSE
    if (car.state === 'shift_pause') {
      car.speed = 0;
      car.headlightsLevel = 3.8;
      car.reverseLight = false;
      car.brakeLight = 1.0;
      car.turnSignal = 'left';
      car.shiftTimer -= dt;

      if (car.shiftTimer <= 0) {
        const stallX = STALL_XS[Math.max(0, car.stallIndex)];
        const { apronX, curve } = buildExitApronCurve(stallX);
        car.apronX = apronX;
        car.curve = curve;
        car.curveLength = curve.getLength();
        car.curveDist = 0;
        car.stallIndex = -1;
        car.state = 'exiting_apron';
      }
      return;
    }

    // 7. PULLING FORWARD TO DRIVEWAY APRON (Z = +2.35)
    if (car.state === 'exiting_apron') {
      car.headlightsLevel = 3.8;
      car.turnSignal = 'left';

      const u = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getTangentAt(u, _tan);
      const blocked =
        isBlockedInParkingLot(car, _tan.x, _tan.z) ||
        isPlayerDirectlyAhead(car, playerPos, 2.8);

      const remaining = Math.max(0, car.curveLength - car.curveDist);
      let targetSpeed = remaining < 2.0 ? THREE.MathUtils.clamp(remaining * 1.4, 0.7, 3.3) : 3.4;
      if (blocked) targetSpeed = 0;

      if (car.speed < targetSpeed) {
        car.speed = Math.min(targetSpeed, car.speed + 4.2 * dt);
      } else {
        car.speed = Math.max(targetSpeed, car.speed - 7.5 * dt);
      }

      car.brakeLight = blocked || remaining < 1.5 ? 1.0 : 0.0;
      car.curveDist += car.speed * dt;

      const nextU = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getPointAt(nextU, _pt);
      car.curve.getTangentAt(nextU, _tan);

      car.x = _pt.x;
      car.z = _pt.z;
      const targetHeading = headingFromDir(_tan.x, _tan.z);
      car.rotY = lerpAngle(car.rotY, targetHeading, Math.min(1, dt * 7.5));

      if (car.curveDist >= car.curveLength - 0.03) {
        car.mergeWaitTimer = 0;
        car.state = 'merge_wait';
      }
      return;
    }

    // 8. MERGE WAIT AT DRIVEWAY APRON (yields to oncoming Far-Lane cars, max wait 2.5s)
    if (car.state === 'merge_wait') {
      car.headlightsLevel = 3.8;
      car.turnSignal = 'left';
      car.mergeWaitTimer += dt;

      const busy =
        isFarLaneBusyForMerge(car, car.apronX) ||
        isPlayerDirectlyAhead(car, playerPos, 3.0);

      if (busy && car.mergeWaitTimer < 2.5) {
        car.speed = Math.max(0, car.speed - 8.5 * dt);
        car.brakeLight = 1.0;
        return;
      }

      car.curve = buildExitMergeCurve(car.apronX);
      car.curveLength = car.curve.getLength();
      car.curveDist = 0;
      car.state = 'exiting_merge';
      return;
    }

    // 9. MERGING SMOOTHLY ONTO FAR LANE (Z = +4.65, +X)
    if (car.state === 'exiting_merge') {
      car.headlightsLevel = 3.8;
      const u = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.turnSignal = u < 0.82 ? 'left' : 'none';

      const followLimit = computeRoadFollowLimit(car);
      const mergeAccelTarget = THREE.MathUtils.lerp(4.6, car.cruiseSpeed * 0.85, u);
      const targetSpeed = Math.min(followLimit, mergeAccelTarget);

      if (car.speed < targetSpeed) {
        car.speed = Math.min(targetSpeed, car.speed + 5.2 * dt);
      } else {
        car.speed = Math.max(targetSpeed, car.speed - 8.0 * dt);
      }

      car.brakeLight = targetSpeed < car.speed - 0.8 || targetSpeed < 0.8 ? 1.0 : 0.0;
      car.curveDist += car.speed * dt;

      const nextU = THREE.MathUtils.clamp(car.curveDist / Math.max(0.001, car.curveLength), 0, 1);
      car.curve.getPointAt(nextU, _pt);
      car.curve.getTangentAt(nextU, _tan);

      car.x = _pt.x;
      car.z = _pt.z;
      const targetHeading = headingFromDir(_tan.x, _tan.z);
      car.rotY = lerpAngle(car.rotY, targetHeading, Math.min(1, dt * 8.5));

      if (car.curveDist >= car.curveLength - 0.03) {
        car.z = FAR_LANE_Z;
        car.rotY = -Math.PI / 2;
        car.lane = 'far';
        car.turnSignal = 'none';
        car.justExitedTimer = 8.0;
        car.state = 'cruising';
      }
    }
  }

  // -------------------------------------------------------------------------
  // Visual Transforms, Wheel Spin, Suspension Pitch & Emissive Lighting Update
  // -------------------------------------------------------------------------
  function updateVehicleVisual(car, dt, elapsed) {
    const { root, chassis, wheelPivots, mats } = car.visual;

    root.position.set(car.x, LAYOUT.groundY, car.z);
    root.rotation.y = car.rotY;

    // Proportional wheel spin (local -Z forward => negative rotation.x)
    const signedDist = car.speed * dt;
    car.wheelAngle -= signedDist / car.wheelRadius;
    for (let i = 0; i < wheelPivots.length; i++) {
      wheelPivots[i].rotation.x = car.wheelAngle;
    }

    // Subtle suspension pitch spring: nose dips forward (-X rotation) when hard-braking
    const accel = (car.speed - car.prevSpeed) / Math.max(0.001, dt);
    const targetPitch = THREE.MathUtils.clamp(accel * 0.0042, -0.055, 0.018);
    const springK = 52.0;
    const damping = 9.2;
    const pitchForce = (targetPitch - car.pitch) * springK - car.pitchVel * damping;
    car.pitchVel += pitchForce * dt;
    car.pitch = THREE.MathUtils.clamp(car.pitch + car.pitchVel * dt, -0.078, 0.028);
    chassis.rotation.x = car.pitch;

    // HDR Emissive Headlights & Additive Ground Beam Decal
    mats.headlight.emissiveIntensity = THREE.MathUtils.lerp(
      mats.headlight.emissiveIntensity,
      car.headlightsLevel,
      Math.min(1, dt * 10.0)
    );
    const targetBeamOpacity = car.headlightsLevel > 1.5 ? 0.40 : 0.08;
    mats.headlightDecal.opacity = THREE.MathUtils.lerp(
      mats.headlightDecal.opacity,
      targetBeamOpacity,
      Math.min(1, dt * 10.0)
    );

    // HDR Crimson Taillights (2.2 normal -> surges to 6.2 when braking!) + Rear Ground Glow
    const targetTailEmissive = car.state === 'parked' ? 0.85 : car.brakeLight > 0.5 ? 6.2 : 2.2;
    mats.taillight.emissiveIntensity = THREE.MathUtils.lerp(
      mats.taillight.emissiveIntensity,
      targetTailEmissive,
      Math.min(1, dt * 16.0)
    );
    const targetTailGlowOpacity = car.state === 'parked' ? 0.10 : car.brakeLight > 0.5 ? 0.56 : 0.22;
    mats.taillightDecal.opacity = THREE.MathUtils.lerp(
      mats.taillightDecal.opacity,
      targetTailGlowOpacity,
      Math.min(1, dt * 14.0)
    );

    // Crisp ~2Hz Amber Turn Signals & Hazard Lights
    const blinkOn = Math.floor(elapsed * 4.0) % 2 === 0;
    const leftOn = blinkOn && (car.hazardOn || car.turnSignal === 'left');
    const rightOn = blinkOn && (car.hazardOn || car.turnSignal === 'right');
    mats.leftSignal.emissiveIntensity = leftOn ? 4.6 : 0.0;
    mats.rightSignal.emissiveIntensity = rightOn ? 4.6 : 0.0;

    // White Reverse Lamps
    mats.reverse.emissiveIntensity = car.reverseLight ? 4.4 : 0.0;
  }

  // -------------------------------------------------------------------------
  // Player-Vehicle Collision, Solid Push & Near-Miss Reactions
  // -------------------------------------------------------------------------
  function handlePlayerInteractions(dt, playerPos, callbacks) {
    if (!playerPos) return;
    const cb = callbacks || {};

    if (impactCooldown > 0) impactCooldown -= dt;
    if (nearMissCooldown > 0) nearMissCooldown -= dt;

    const px = playerPos.x;
    const pz = playerPos.z;

    for (let i = 0; i < vehicles.length; i++) {
      const car = vehicles[i];

      // World basis for this vehicle (local -Z is fwd, local +X is right)
      const fwdX = -Math.sin(car.rotY);
      const fwdZ = -Math.cos(car.rotY);
      const rightX = Math.cos(car.rotY);
      const rightZ = -Math.sin(car.rotY);

      const rx = px - car.x;
      const rz = pz - car.z;
      const localRight = rx * rightX + rz * rightZ;
      const localFwd = rx * fwdX + rz * fwdZ;

      const halfW = car.width * 0.5 + 0.42;
      const halfL = car.length * 0.5 + 0.42;
      const absSpeed = Math.abs(car.speed);

      const overlapping = Math.abs(localRight) < halfW && Math.abs(localFwd) < halfL;

      if (overlapping) {
        if (absSpeed > 1.8 && impactCooldown <= 0) {
          // Moving car impact: slam emergency brakes + dramatic nose-dive + SFX + knockback!
          car.emergencyStopTimer = 2.6;
          car.brakeLight = 1.0;
          car.hazardOn = true;
          car.pitchVel -= 0.92;

          const severity = THREE.MathUtils.clamp((absSpeed - 1.4) / 10.5, 0.35, 1.35);

          soundFx?.playImpactThud?.(severity);
          soundFx?.playTireScreech?.(0.65);
          soundFx?.playHorn?.(0.45, car.hornPitch);

          // Knockback vector: blend car velocity + outward side normal so player is pushed cleanly out
          const travelSign = car.speed >= 0 ? 1 : -1;
          const velDirX = fwdX * travelSign;
          const velDirZ = fwdZ * travelSign;
          const sideSign = localRight >= 0 ? 1 : -1;

          let dirX = velDirX * 0.55 + rightX * sideSign * 0.85;
          let dirZ = velDirZ * 0.55 + rightZ * sideSign * 0.85;
          const dirLen = Math.hypot(dirX, dirZ) || 1;
          dirX /= dirLen;
          dirZ /= dirLen;

          const knockMag = 4.4 + absSpeed * 0.52;
          const impulseX = dirX * knockMag;
          const impulseZ = dirZ * knockMag;

          impactCooldown = 1.6;
          cb.onImpact?.({
            impulseX,
            impulseZ,
            speed: absSpeed,
            severity,
            carLabel: car.label,
          });
        }

        // Always apply clean solid MTV push-out for stopped/parked/slow cars (and post-impact frames)
        const penX = halfW - Math.abs(localRight);
        const penZ = halfL - Math.abs(localFwd);
        let pushDx = 0;
        let pushDz = 0;
        if (penX < penZ) {
          const sign = localRight >= 0 ? 1 : -1;
          pushDx = rightX * sign * (penX + 0.02);
          pushDz = rightZ * sign * (penX + 0.02);
        } else {
          const sign = localFwd >= 0 ? 1 : -1;
          pushDx = fwdX * sign * (penZ + 0.02);
          pushDz = fwdZ * sign * (penZ + 0.02);
        }
        cb.onPush?.(pushDx, pushDz);
        continue;
      }

      // Occasional polite short horn beep if player blocks a slow/yielding car ahead
      if (
        car.state !== 'parked' &&
        car.state !== 'reversing' &&
        absSpeed < 3.5 &&
        car.politeHornCooldown <= 0 &&
        localFwd > car.length * 0.5 &&
        localFwd < car.length * 0.5 + 4.4 &&
        Math.abs(localRight) < car.width * 0.5 + 0.72
      ) {
        soundFx?.playHorn?.(0.18, car.hornPitch);
        car.politeHornCooldown = 3.5;
      }

      // Fast car near-miss reaction (< 1.45m from car body surface at speed > 7.5 m/s)
      if (absSpeed > 7.5 && nearMissCooldown <= 0) {
        const clampedRight = THREE.MathUtils.clamp(localRight, -car.width * 0.5, car.width * 0.5);
        const clampedFwd = THREE.MathUtils.clamp(localFwd, -car.length * 0.5, car.length * 0.5);
        const distToCar = Math.hypot(localRight - clampedRight, localFwd - clampedFwd);

        if (distToCar < 1.45 && Math.abs(localFwd) < car.length * 0.5 + 1.2) {
          soundFx?.playHorn?.(0.22, car.hornPitch);
          const side = localRight >= 0 ? 'right' : 'left';
          nearMissCooldown = 1.8;
          cb.onNearMiss?.({
            speed: absSpeed,
            side,
            carLabel: car.label,
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------
  function update(dt, elapsed, playerPos, callbacks) {
    const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.1);
    if (entryCooldown > 0) entryCooldown -= safeDt;

    for (let i = 0; i < vehicles.length; i++) {
      updateVehicleAI(vehicles[i], safeDt, playerPos);
    }

    for (let i = 0; i < vehicles.length; i++) {
      updateVehicleVisual(vehicles[i], safeDt, elapsed);
    }

    handlePlayerInteractions(safeDt, playerPos, callbacks);
  }

  function getVehiclesDebug() {
    return vehicles.map((v) => ({
      id: v.id,
      archetype: v.archetype,
      label: v.label,
      state: v.state,
      lane: v.lane,
      x: Number(v.x.toFixed(2)),
      z: Number(v.z.toFixed(2)),
      rotY: Number(v.rotY.toFixed(3)),
      speed: Number(v.speed.toFixed(2)),
      stallIndex: v.stallIndex,
      turnSignal: v.turnSignal,
      brakeLight: v.brakeLight,
      hazardOn: v.hazardOn,
      reverseLight: v.reverseLight,
    }));
  }

  return {
    group,
    update,
    getVehiclesDebug,
  };
}
