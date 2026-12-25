import * as THREE from 'three';

/**
 * Shared spatial layout and visual constants (1 unit = 1 meter, Y-up).
 * All world modules MUST import positions/bounds from here to prevent clipping or floating.
 */
export const LAYOUT = {
  groundY: 0.0,

  // Sun / Magic-hour dusk vector (low in the west-southwest, -X / -Z)
  sunDirection: new THREE.Vector3(-0.74, 0.095, -0.66).normalize(),

  // Convenience Store (Konbini)
  konbini: {
    centerX: 2.2,
    frontZ: -11.2,
    backZ: -20.2,
    width: 18.0, // X from -6.8 to +11.2
    depth: 9.0,
    minX: -6.8,
    maxX: 11.2,
    floorY: 0.14,
    ceilingY: 3.35,
    fasciaBottomY: 3.22,
    fasciaTopY: 4.14,
    parapetTopY: 4.58,
    canopyFrontZ: -9.85,
    canopyOverhangSide: 0.35,
    walkwayY: 0.12,
    walkwayFrontZ: -9.15,
    walkwayMinX: -8.6,
    walkwayMaxX: 12.6,
    doorCenterX: -0.6,
    doorWidth: 2.5,
    doorHeight: 2.35,
  },

  // Parking lot
  parking: {
    minX: -16.0,
    maxX: 16.5,
    minZ: -9.15,
    maxZ: 2.6,
    stallCount: 8,
    stallWidth: 2.55,
    stallStartX: -10.8,
    stallBackZ: -8.95,
    stallFrontZ: -4.05,
    wheelStopZ: -8.1,
  },

  // Parked Vehicles (wheels sit strictly at Y = 0.0)
  vehicles: [
    {
      id: 'kei_box',
      label: 'White Kei Box Car',
      x: -6.97,
      z: -6.35,
      rotY: 0.035, // Nose-in facing store (-Z): red taillights face camera, headlights light walkway
      color: 0xe6e8ec,
      headlightsOn: true,
      taillightsOn: true,
    },
    {
      id: 'compact_hatch',
      label: 'Dark Compact Hatchback',
      x: -4.42,
      z: -6.12,
      rotY: Math.PI - 0.08, // Backed-in facing road (+Z): warm LED headlights shine across wet lot
      color: 0x1e2430,
      headlightsOn: true,
      taillightsOn: true,
    },
  ],

  // Rural 2-lane arterial road
  road: {
    minZ: 2.8,
    maxZ: 10.2,
    centerZ: 6.5,
    length: 220.0,
    edgeNorthZ: 9.85,
    edgeSouthZ: 3.15,
    crosswalkMinX: 0.6,
    crosswalkMaxX: 5.4,
    nearSidewalkMinZ: 10.2,
    nearSidewalkMaxZ: 16.5,
    nearSidewalkY: 0.16,
  },

  // Standalone Pole Sign
  poleSign: {
    x: 12.9,
    z: 0.55,
    height: 8.3,
  },

  // Utility poles (X, Z)
  utilityPoles: [
    { x: -11.4, z: 11.15, side: 'near', hasLight: true, hasTransformer: true },
    { x: 14.8, z: 11.15, side: 'near', hasLight: true, hasTransformer: false },
    { x: -38.0, z: 11.15, side: 'near', hasLight: true, hasTransformer: false },
    { x: 41.0, z: 11.15, side: 'near', hasLight: true, hasTransformer: false },
    { x: -66.0, z: 11.15, side: 'near', hasLight: true, hasTransformer: false },
    { x: 68.0, z: 11.15, side: 'near', hasLight: true, hasTransformer: false },
    { x: -18.8, z: 2.35, side: 'far', hasLight: false, hasTransformer: true },
    { x: 18.6, z: 2.35, side: 'far', hasLight: false, hasTransformer: false },
    { x: -46.0, z: 2.35, side: 'far', hasLight: false, hasTransformer: false },
    { x: 46.0, z: 2.35, side: 'far', hasLight: false, hasTransformer: false },
  ],

  // Hero Background: Mount Fuji
  fuji: {
    centerX: 1.5,
    centerZ: -1650.0,
    baseY: -32.0,
    peakHeight: 545.0, // Peak reaches ~Y=513 -> ~17.3 deg elevation above horizon
    baseRadius: 1280.0,
  },

  // Walkable collision bounds (first-person player)
  walkBounds: {
    minX: -28.0,
    maxX: 28.0,
    minZ: -9.0,
    maxZ: 15.2,
    obstacles: [
      // Konbini building footprint
      { minX: -7.5, maxX: 11.8, minZ: -21.0, maxZ: -10.8 },
      // Parked cars
      { minX: -8.0, maxX: -5.9, minZ: -8.3, maxZ: -4.4 },
      { minX: -5.5, maxX: -3.3, minZ: -8.3, maxZ: -4.0 },
      // Vending machines
      { minX: 6.7, maxX: 10.6, minZ: -11.3, maxZ: -9.8 },
      // Pole sign base
      { minX: 12.2, maxX: 13.6, minZ: -0.1, maxZ: 1.2 },
    ],
  },

  // Curated Bodycam Presets (eye height ~1.62m)
  cameraPresets: [
    {
      name: '道路対岸 (富士山全景)',
      pos: [-7.2, 1.76, 13.85],
      lookAt: [2.1, 3.65, -11.2],
    },
    {
      name: '横断歩道',
      pos: [3.2, 1.62, 9.2],
      lookAt: [1.2, 3.3, -11.5],
    },
    {
      name: '駐車場・水たまり',
      pos: [-0.8, 1.48, 0.2],
      lookAt: [-2.8, 1.9, -11.2],
    },
    {
      name: '店頭ガラス・店内',
      pos: [0.4, 1.62, -6.2],
      lookAt: [1.6, 1.78, -14.8],
    },
    {
      name: '自販機・ポールサイン',
      pos: [12.8, 1.62, 6.0],
      lookAt: [4.2, 3.1, -11.2],
    },
  ],
};
