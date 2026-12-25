import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

/**
 * Safely unpack a texture entry from the shared texture library.
 * Supports either a raw THREE.Texture or a PBR bundle { map, bumpMap, roughnessMap, emissiveMap, normalMap }.
 */
function unpackTex(entry) {
  if (!entry) {
    return { map: null, bumpMap: null, roughnessMap: null, emissiveMap: null, normalMap: null };
  }
  if (entry.isTexture) {
    return { map: entry, bumpMap: null, roughnessMap: null, emissiveMap: null, normalMap: null };
  }
  return {
    map: entry.map || null,
    bumpMap: entry.bumpMap || null,
    roughnessMap: entry.roughnessMap || null,
    emissiveMap: entry.emissiveMap || null,
    normalMap: entry.normalMap || null,
  };
}

/**
 * Clone a texture with custom UV repeat & offset without mutating the shared source texture.
 */
function tileTex(tex, rx = 1, ry = 1, ox = 0, oy = 0) {
  if (!tex) return null;
  const cloned = tex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(rx, ry);
  cloned.offset.set(ox, oy);
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Build a crisp procedural CanvasTexture for Japanese signage, UI screens, and micro-details.
 */
function makeCanvasTexture(width, height, drawFn, { srgb = true, anisotropy = 4 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to create a positioned mesh with clean shadow flags.
 */
function addMesh(parent, geo, mat, x, y, z, { cast = false, receive = false, rotX = 0, rotY = 0, rotZ = 0 } = {}) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rotX) mesh.rotation.x = rotX;
  if (rotY) mesh.rotation.y = rotY;
  if (rotZ) mesh.rotation.z = rotZ;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/**
 * Build a 3D tube/rod between two 3D points (useful for bicycle frames, pipes, handrails).
 */
function addRod(parent, p1, p2, radius, mat, { cast = false, receive = false, radialSegments = 8 } = {}) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 1e-4) return null;
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegments);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/**
 * Create the complete photorealistic Japanese convenience store (Konbini).
 * Adheres strictly to LAYOUT.konbini coordinates so it sits flush at Y = 0.0 and meets the parking lot at Z = -9.15.
 */
export function createKonbini(textures = {}) {
  const K = LAYOUT.konbini;
  const group = new THREE.Group();
  group.name = 'KonbiniStore';

  const acFans = [];
  const animatedLeds = [];

  // Unpack texture bundles
  const wallSet = unpackTex(textures.wallPanel);
  const concreteSet = unpackTex(textures.concrete);
  const fasciaSet = unpackTex(textures.fasciaSign);
  const shelfSet = unpackTex(textures.shelfGoods);
  const coolerSet = unpackTex(textures.drinkCooler);
  const magSet = unpackTex(textures.magazines);
  const vendWhiteSet = unpackTex(textures.vendingWhite);
  const vendRedSet = unpackTex(textures.vendingRed);
  const floorSet = unpackTex(textures.storeFloor);

  // =========================================================================
  // Shared Architectural Materials
  // =========================================================================
  const matDarkAlum = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    metalness: 0.72,
    roughness: 0.34,
  });

  const matSilverAlum = new THREE.MeshStandardMaterial({
    color: 0xc9d0d6,
    metalness: 0.82,
    roughness: 0.26,
  });

  const matStainless = new THREE.MeshStandardMaterial({
    color: 0xd8dde2,
    metalness: 0.88,
    roughness: 0.22,
  });

  const matWhiteSteel = new THREE.MeshStandardMaterial({
    color: 0xf0f1ef,
    metalness: 0.18,
    roughness: 0.38,
  });

  const matInteriorWall = new THREE.MeshStandardMaterial({
    color: 0xefeee9,
    roughness: 0.84,
    metalness: 0.02,
    emissive: new THREE.Color(0x202226),
    emissiveIntensity: 0.35,
  });

  const matPlinth = new THREE.MeshStandardMaterial({
    color: 0x7b7f82,
    map: tileTex(concreteSet.map, 6, 0.6),
    normalMap: tileTex(concreteSet.normalMap, 6, 0.6),
    normalScale: new THREE.Vector2(0.7, 0.7),
    bumpMap: tileTex(concreteSet.bumpMap, 6, 0.6),
    bumpScale: 0.015,
    roughness: 0.86,
    metalness: 0.03,
  });

  const matRoofDeck = new THREE.MeshStandardMaterial({
    color: 0x52565b,
    map: tileTex(concreteSet.map, 5, 3),
    roughness: 0.92,
    metalness: 0.04,
  });

  const matRubber = new THREE.MeshStandardMaterial({
    color: 0x1b1d20,
    roughness: 0.88,
    metalness: 0.04,
  });

  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdcf0fa,
    transparent: true,
    opacity: 0.18,
    roughness: 0.06,
    metalness: 0.12,
    reflectivity: 0.85,
    envMapIntensity: 1.8,
    depthWrite: false,
  });

  // =========================================================================
  // 1. CONCRETE FOUNDATION, STOREFRONT WALKWAY & WHEEL-GUARD BOLLARDS
  // =========================================================================
  const foundationGroup = new THREE.Group();
  foundationGroup.name = 'FoundationAndWalkway';
  group.add(foundationGroup);

  const walkwayW = K.walkwayMaxX - K.walkwayMinX; // 21.2m (-8.6 .. 12.6)
  const walkwayCenterX = (K.walkwayMinX + K.walkwayMaxX) * 0.5; // 2.0
  const walkwayDepth = K.walkwayFrontZ - K.frontZ; // 2.05m (-11.2 .. -9.15)
  const bevelDepth = 0.09;
  const flatWalkwayDepth = walkwayDepth - bevelDepth; // 1.96m

  const matWalkwayConcrete = new THREE.MeshStandardMaterial({
    color: 0xa4a6aa,
    map: tileTex(concreteSet.map, 9, 1.2),
    normalMap: tileTex(concreteSet.normalMap, 9, 1.2),
    normalScale: new THREE.Vector2(0.75, 0.75),
    bumpMap: tileTex(concreteSet.bumpMap, 9, 1.2),
    bumpScale: 0.012,
    roughnessMap: tileTex(concreteSet.roughnessMap, 9, 1.2),
    roughness: 0.86,
    metalness: 0.02,
  });

  // Main flat walkway slab (Y = 0.0 to 0.12, Z = -11.2 to -9.24)
  addMesh(
    foundationGroup,
    new THREE.BoxGeometry(walkwayW, K.walkwayY, flatWalkwayDepth),
    matWalkwayConcrete,
    walkwayCenterX,
    K.walkwayY * 0.5,
    K.frontZ + flatWalkwayDepth * 0.5,
    { receive: true }
  );

  // Beveled front curb along Z = -9.24 to -9.15 (flush on Y = 0.0, sloping up to 0.12)
  const curbShape = new THREE.Shape();
  curbShape.moveTo(0, 0);
  curbShape.lineTo(bevelDepth, 0);
  curbShape.lineTo(bevelDepth, 0.035);
  curbShape.lineTo(0.02, K.walkwayY);
  curbShape.lineTo(0, K.walkwayY);
  curbShape.closePath();

  const curbGeo = new THREE.ExtrudeGeometry(curbShape, {
    depth: walkwayW,
    bevelEnabled: false,
  });
  // Extrude is along +Z in local space; rotate so extrusion runs along +X and profile runs along +Z
  curbGeo.rotateY(Math.PI / 2);
  addMesh(
    foundationGroup,
    curbGeo,
    matWalkwayConcrete,
    K.walkwayMinX,
    0.0,
    K.walkwayFrontZ - bevelDepth,
    { receive: true }
  );

  // Concrete expansion joint seams across the walkway (every ~2.35m)
  const matJoint = new THREE.MeshStandardMaterial({ color: 0x454648, roughness: 0.9 });
  const jointGeo = new THREE.BoxGeometry(0.014, 0.004, flatWalkwayDepth - 0.04);
  for (let jx = K.walkwayMinX + 2.2; jx < K.walkwayMaxX - 1.2; jx += 2.35) {
    addMesh(foundationGroup, jointGeo, matJoint, jx, K.walkwayY + 0.001, K.frontZ + flatWalkwayDepth * 0.5, {
      receive: true,
    });
  }

  // Subtle dark damp base strip where walkway curb meets parking asphalt (Y = 0.0..0.04)
  const matDampBase = new THREE.MeshStandardMaterial({
    color: 0x2a2c30,
    roughness: 0.28,
    metalness: 0.06,
  });
  addMesh(
    foundationGroup,
    new THREE.BoxGeometry(walkwayW + 0.02, 0.038, 0.03),
    matDampBase,
    walkwayCenterX,
    0.019,
    K.walkwayFrontZ + 0.006,
    { receive: true }
  );
  // Damp base strip along left & right edges of walkway
  addMesh(
    foundationGroup,
    new THREE.BoxGeometry(0.028, 0.038, walkwayDepth + 0.02),
    matDampBase,
    K.walkwayMinX - 0.008,
    0.019,
    K.frontZ + walkwayDepth * 0.5,
    { receive: true }
  );
  addMesh(
    foundationGroup,
    new THREE.BoxGeometry(0.028, 0.038, walkwayDepth + 0.02),
    matDampBase,
    K.walkwayMaxX + 0.008,
    0.019,
    K.frontZ + walkwayDepth * 0.5,
    { receive: true }
  );

  // Solid building foundation slab strictly under building footprint (Y = 0.0..0.14)
  addMesh(
    foundationGroup,
    new THREE.BoxGeometry(K.width, K.floorY, K.depth),
    matPlinth,
    K.centerX,
    K.floorY * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { receive: true }
  );

  // Brushed aluminum threshold ramp bridging walkway (0.12) to store floor (0.14) at entrance
  addMesh(
    foundationGroup,
    new THREE.BoxGeometry(K.doorWidth + 0.14, 0.022, 0.22),
    matSilverAlum,
    K.doorCenterX,
    K.walkwayY + 0.011,
    K.frontZ + 0.06,
    { receive: true }
  );

  // Stainless-steel wheel-guard rails & bollards along Z = -9.35 (leaving doorway X = -2.3..+1.0 clear)
  const matReflectBand = new THREE.MeshStandardMaterial({
    color: 0xf4c41c,
    roughness: 0.25,
    metalness: 0.1,
    emissive: new THREE.Color(0x3a2a00),
    emissiveIntensity: 0.3,
  });

  function buildGuardRail(xStart, xEnd, zPos, height = 0.56) {
    const r = 0.028;
    const len = xEnd - xStart;
    const midX = (xStart + xEnd) * 0.5;
    const baseY = K.walkwayY;

    // Two vertical legs + base flanges
    for (const lx of [xStart, xEnd]) {
      addMesh(
        foundationGroup,
        new THREE.CylinderGeometry(r, r, height - r, 12),
        matStainless,
        lx,
        baseY + (height - r) * 0.5,
        zPos,
        { cast: true, receive: true }
      );
      addMesh(
        foundationGroup,
        new THREE.CylinderGeometry(0.068, 0.072, 0.016, 14),
        matStainless,
        lx,
        baseY + 0.008,
        zPos,
        { receive: true }
      );
      // Reflective safety collar band
      addMesh(
        foundationGroup,
        new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.055, 12),
        matReflectBand,
        lx,
        baseY + height * 0.65,
        zPos
      );
    }

    // Center support post if rail is wide
    if (len > 2.4) {
      addMesh(
        foundationGroup,
        new THREE.CylinderGeometry(r * 0.9, r * 0.9, height - r, 12),
        matStainless,
        midX,
        baseY + (height - r) * 0.5,
        zPos,
        { cast: true, receive: true }
      );
      addMesh(
        foundationGroup,
        new THREE.CylinderGeometry(0.062, 0.066, 0.016, 12),
        matStainless,
        midX,
        baseY + 0.008,
        zPos,
        { receive: true }
      );
    }

    // Top horizontal bar + corner elbows
    addMesh(
      foundationGroup,
      new THREE.CylinderGeometry(r, r, len, 12),
      matStainless,
      midX,
      baseY + height - r,
      zPos,
      { cast: true, receive: true, rotZ: Math.PI / 2 }
    );
    // Mid horizontal tie rail
    addMesh(
      foundationGroup,
      new THREE.CylinderGeometry(r * 0.72, r * 0.72, len, 10),
      matStainless,
      midX,
      baseY + height * 0.48,
      zPos,
      { cast: true, receive: true, rotZ: Math.PI / 2 }
    );
    for (const lx of [xStart, xEnd]) {
      addMesh(
        foundationGroup,
        new THREE.SphereGeometry(r, 10, 8),
        matStainless,
        lx,
        baseY + height - r,
        zPos
      );
    }
  }

  function buildBollard(bx, bz, height = 0.72) {
    const r = 0.042;
    const baseY = K.walkwayY;
    addMesh(
      foundationGroup,
      new THREE.CylinderGeometry(r, r, height - r, 14),
      matStainless,
      bx,
      baseY + (height - r) * 0.5,
      bz,
      { cast: true, receive: true }
    );
    addMesh(
      foundationGroup,
      new THREE.SphereGeometry(r, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      matStainless,
      bx,
      baseY + height - r,
      bz,
      { cast: true }
    );
    addMesh(
      foundationGroup,
      new THREE.CylinderGeometry(0.075, 0.08, 0.018, 14),
      matStainless,
      bx,
      baseY + 0.009,
      bz,
      { receive: true }
    );
    // Double reflective tape rings
    addMesh(
      foundationGroup,
      new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.045, 14),
      matReflectBand,
      bx,
      baseY + height - 0.14,
      bz
    );
    addMesh(
      foundationGroup,
      new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.025, 14),
      matReflectBand,
      bx,
      baseY + height - 0.21,
      bz
    );
  }

  // Left glass-bay wheel-guard rail
  buildGuardRail(-6.45, -2.45, -9.35, 0.56);
  // Right magazine-bay wheel-guard rail
  buildGuardRail(1.05, 4.95, -9.35, 0.56);
  // Standalone stainless bollards flanking trash/vending corner & bike edge
  buildBollard(5.45, -9.35, 0.72);
  buildBollard(10.55, -9.35, 0.72);
  buildBollard(-6.85, -9.35, 0.68);

  // =========================================================================
  // 2. EXTERIOR SHELL, ROOF, PARAPET, CANOPY & GLOWING FASCIA SIGN
  // =========================================================================
  const shellGroup = new THREE.Group();
  shellGroup.name = 'BuildingShellAndCanopy';
  group.add(shellGroup);

  const wallT = 0.24;
  const roofY = 4.25;
  const parapetH = K.parapetTopY - roofY; // 0.33m

  function makeWallPanelMat(rx, ry) {
    return new THREE.MeshStandardMaterial({
      color: 0xc8c6c0,
      map: tileTex(wallSet.map, rx, ry),
      normalMap: tileTex(wallSet.normalMap, rx, ry),
      normalScale: new THREE.Vector2(0.8, 0.8),
      bumpMap: tileTex(wallSet.bumpMap, rx, ry),
      bumpScale: 0.018,
      roughnessMap: tileTex(wallSet.roughnessMap, rx, ry),
      roughness: 0.72,
      metalness: 0.06,
    });
  }

  const matSideWall = makeWallPanelMat(3.0, 1.45);
  const matBackWall = makeWallPanelMat(6.0, 1.45);
  const matPierWall = makeWallPanelMat(0.22, 1.45);
  const matSpandrelWall = makeWallPanelMat(6.0, 0.52);

  // Left side exterior wall (X = -6.8 .. -6.56, Z = -20.2 .. -11.2, Y = 0.0 .. 4.58)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(wallT, K.parapetTopY - 0.48, K.depth),
    matSideWall,
    K.minX + wallT * 0.5,
    0.48 + (K.parapetTopY - 0.48) * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true, receive: true }
  );
  // Left plinth kickplate (Y = 0.0..0.48)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(wallT + 0.03, 0.48, K.depth + 0.02),
    matPlinth,
    K.minX + wallT * 0.5 - 0.008,
    0.24,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true, receive: true }
  );
  // Left interior gypsum lining
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(0.03, K.ceilingY - K.floorY, K.depth - 0.36),
    matInteriorWall,
    K.minX + wallT + 0.015,
    (K.floorY + K.ceilingY) * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { receive: true }
  );

  // Right side exterior wall (X = 10.96 .. 11.2, Z = -20.2 .. -11.2, Y = 0.0 .. 4.58)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(wallT, K.parapetTopY - 0.48, K.depth),
    matSideWall,
    K.maxX - wallT * 0.5,
    0.48 + (K.parapetTopY - 0.48) * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true, receive: true }
  );
  // Right plinth kickplate (Y = 0.0..0.48)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(wallT + 0.03, 0.48, K.depth + 0.02),
    matPlinth,
    K.maxX - wallT * 0.5 + 0.008,
    0.24,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true, receive: true }
  );
  // Right interior lining
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(0.03, K.ceilingY - K.floorY, K.depth - 0.36),
    matInteriorWall,
    K.maxX - wallT - 0.015,
    (K.floorY + K.ceilingY) * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { receive: true }
  );

  // Back wall (Z = -20.2 .. -19.96, X = -6.8 .. 11.2)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width, K.parapetTopY - 0.48, wallT),
    matBackWall,
    K.centerX,
    0.48 + (K.parapetTopY - 0.48) * 0.5,
    K.backZ + wallT * 0.5,
    { cast: true, receive: true }
  );
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width + 0.04, 0.48, wallT + 0.03),
    matPlinth,
    K.centerX,
    0.24,
    K.backZ + wallT * 0.5 - 0.008,
    { cast: true, receive: true }
  );
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width - 0.52, K.ceilingY - K.floorY, 0.03),
    matInteriorWall,
    K.centerX,
    (K.floorY + K.ceilingY) * 0.5,
    K.backZ + wallT + 0.015,
    { receive: true }
  );

  // Front Left & Right Solid Corner Piers (X: -6.8..-6.4 and 10.8..11.2 at Z = -11.2)
  const pierW = 0.40;
  for (const px of [K.minX + pierW * 0.5, K.maxX - pierW * 0.5]) {
    addMesh(
      shellGroup,
      new THREE.BoxGeometry(pierW, K.parapetTopY - 0.48, wallT),
      matPierWall,
      px,
      0.48 + (K.parapetTopY - 0.48) * 0.5,
      K.frontZ - wallT * 0.5,
      { cast: true, receive: true }
    );
    // Front pier concrete plinth kickplate (Y = 0.12..0.48)
    addMesh(
      shellGroup,
      new THREE.BoxGeometry(pierW + 0.02, 0.36, wallT + 0.025),
      matPlinth,
      px,
      0.30,
      K.frontZ - wallT * 0.5 + 0.005,
      { cast: true, receive: true }
    );
  }

  // Front Upper Spandrel Wall above glass facade (Y = 3.08..4.58)
  const spandrelH = K.parapetTopY - 3.08;
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width - pierW * 2, spandrelH, wallT),
    matSpandrelWall,
    K.centerX,
    3.08 + spandrelH * 0.5,
    K.frontZ - wallT * 0.5,
    { cast: true, receive: true }
  );

  // Dark aluminum vertical corner flashings on all 4 building corners
  const cornerFlashingGeo = new THREE.BoxGeometry(0.055, K.parapetTopY - 0.12, 0.055);
  const cornerCoords = [
    [K.minX - 0.005, K.frontZ + 0.005],
    [K.maxX + 0.005, K.frontZ + 0.005],
    [K.minX - 0.005, K.backZ - 0.005],
    [K.maxX + 0.005, K.backZ - 0.005],
  ];
  for (const [cx, cz] of cornerCoords) {
    addMesh(shellGroup, cornerFlashingGeo, matDarkAlum, cx, 0.12 + (K.parapetTopY - 0.12) * 0.5, cz, {
      cast: true,
    });
  }

  // Staff Service Door on left side wall (back-of-house detail)
  addMesh(shellGroup, new THREE.BoxGeometry(0.05, 2.08, 0.96), matDarkAlum, K.minX - 0.015, 1.06, -18.4, {
    receive: true,
  });
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(0.04, 1.98, 0.86),
    new THREE.MeshStandardMaterial({ color: 0x5c6168, roughness: 0.5, metalness: 0.35 }),
    K.minX - 0.028,
    1.03,
    -18.4,
    { receive: true }
  );
  // Exterior bulkhead lamp over staff door
  addMesh(shellGroup, new THREE.BoxGeometry(0.10, 0.12, 0.24), matDarkAlum, K.minX - 0.05, 2.26, -18.4);
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(0.06, 0.08, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0xfff7e6,
      emissive: 0xffe4b5,
      emissiveIntensity: 1.6,
    }),
    K.minX - 0.08,
    2.25,
    -18.4
  );

  // Right exterior wall electrical meter box & exhaust louver vent
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(0.16, 0.58, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xc2c4be, roughness: 0.55, metalness: 0.2 }),
    K.maxX + 0.08,
    1.62,
    -12.75,
    { cast: true, receive: true }
  );
  // Conduit pipe going up from meter box
  addMesh(shellGroup, new THREE.CylinderGeometry(0.018, 0.018, 1.7, 8), matSilverAlum, K.maxX + 0.03, 2.7, -12.75);
  // Louvered exhaust hood on right wall
  addMesh(shellGroup, new THREE.BoxGeometry(0.18, 0.36, 0.40), matSilverAlum, K.maxX + 0.09, 2.75, -15.4, {
    cast: true,
  });

  // Flat Roof Slab (Y = 4.25)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width - 0.28, 0.18, K.depth - 0.28),
    matRoofDeck,
    K.centerX,
    roofY - 0.09,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true, receive: true }
  );

  // Metallic Parapet Coping Cap running cleanly along all 4 parapet edges (Y = 4.58..4.64)
  const copingH = 0.065;
  const copingW = wallT + 0.07;
  // Front & back coping
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width + 0.08, copingH, copingW),
    matDarkAlum,
    K.centerX,
    K.parapetTopY + copingH * 0.5,
    K.frontZ - wallT * 0.5,
    { cast: true }
  );
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(K.width + 0.08, copingH, copingW),
    matDarkAlum,
    K.centerX,
    K.parapetTopY + copingH * 0.5,
    K.backZ + wallT * 0.5,
    { cast: true }
  );
  // Left & right coping
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(copingW, copingH, K.depth + 0.08),
    matDarkAlum,
    K.minX + wallT * 0.5,
    K.parapetTopY + copingH * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true }
  );
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(copingW, copingH, K.depth + 0.08),
    matDarkAlum,
    K.maxX - wallT * 0.5,
    K.parapetTopY + copingH * 0.5,
    (K.frontZ + K.backZ) * 0.5,
    { cast: true }
  );

  // Rooftop Mechanical Equipment (HVAC chillers, vents, ducts, conduit)
  const matHvac = new THREE.MeshStandardMaterial({ color: 0xb8b8b2, roughness: 0.62, metalness: 0.28 });
  const matDarkGrille = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.75, metalness: 0.45 });

  function buildRooftopHvac(hx, hz, w, h, d) {
    // Steel support rails on roof slab
    addMesh(shellGroup, new THREE.BoxGeometry(w + 0.14, 0.10, 0.10), matDarkAlum, hx, roofY + 0.05, hz - d * 0.34, {
      cast: true,
    });
    addMesh(shellGroup, new THREE.BoxGeometry(w + 0.14, 0.10, 0.10), matDarkAlum, hx, roofY + 0.05, hz + d * 0.34, {
      cast: true,
    });
    // Main chiller body
    addMesh(shellGroup, new THREE.BoxGeometry(w, h, d), matHvac, hx, roofY + 0.10 + h * 0.5, hz, {
      cast: true,
      receive: true,
    });
    // Louver grille on front (+Z) and back (-Z)
    addMesh(
      shellGroup,
      new THREE.BoxGeometry(w * 0.78, h * 0.62, 0.03),
      matDarkGrille,
      hx,
      roofY + 0.10 + h * 0.52,
      hz + d * 0.5 + 0.008
    );
    // Top circular fan cowls (2 side-by-side)
    for (const fx of [hx - w * 0.24, hx + w * 0.24]) {
      addMesh(
        shellGroup,
        new THREE.CylinderGeometry(0.32, 0.35, 0.14, 16),
        matDarkAlum,
        fx,
        roofY + 0.10 + h + 0.07,
        hz,
        { cast: true }
      );
      addMesh(
        shellGroup,
        new THREE.CylinderGeometry(0.28, 0.28, 0.02, 16),
        matDarkGrille,
        fx,
        roofY + 0.10 + h + 0.135,
        hz
      );
    }
  }

  buildRooftopHvac(-3.4, -16.8, 2.05, 0.88, 1.12);
  buildRooftopHvac(4.8, -17.2, 2.25, 0.92, 1.18);

  // Rooftop exhaust vents & galvanized ductwork
  for (const [vx, vz] of [
    [-0.4, -15.4],
    [1.4, -17.8],
    [8.2, -16.2],
  ]) {
    addMesh(shellGroup, new THREE.CylinderGeometry(0.18, 0.20, 0.42, 14), matSilverAlum, vx, roofY + 0.21, vz, {
      cast: true,
    });
    addMesh(shellGroup, new THREE.CylinderGeometry(0.28, 0.34, 0.14, 14), matSilverAlum, vx, roofY + 0.46, vz, {
      cast: true,
    });
  }
  // Duct run & conduit pipes across roof
  addMesh(shellGroup, new THREE.BoxGeometry(5.6, 0.24, 0.32), matSilverAlum, 1.0, roofY + 0.22, -17.0, {
    cast: true,
  });
  addMesh(shellGroup, new THREE.CylinderGeometry(0.032, 0.032, 10.5, 8), matSilverAlum, 1.6, roofY + 0.08, -15.8, {
    rotZ: Math.PI / 2,
  });
  addMesh(shellGroup, new THREE.CylinderGeometry(0.026, 0.026, 7.2, 8), matDarkAlum, 4.0, roofY + 0.07, -14.8, {
    rotZ: Math.PI / 2,
  });

  // Corner Rainwater Downspouts running cleanly down to Y = 0.0
  const matDownspout = new THREE.MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.45, metalness: 0.42 });
  const downspoutPositions = [
    { x: K.minX - 0.06, z: K.frontZ - 0.16, dirX: -1 },
    { x: K.maxX + 0.06, z: K.frontZ - 0.16, dirX: 1 },
    { x: K.minX - 0.06, z: K.backZ + 0.18, dirX: -1 },
    { x: K.maxX + 0.06, z: K.backZ + 0.18, dirX: 1 },
  ];
  for (const ds of downspoutPositions) {
    const topY = K.parapetTopY - 0.22;
    const pipeH = topY - 0.12;
    // Rainwater collector hopper box
    addMesh(shellGroup, new THREE.BoxGeometry(0.16, 0.20, 0.18), matDownspout, ds.x, topY, ds.z, { cast: true });
    // Main vertical pipe down to near Y = 0.0
    addMesh(
      shellGroup,
      new THREE.CylinderGeometry(0.038, 0.038, pipeH, 10),
      matDownspout,
      ds.x,
      0.12 + pipeH * 0.5,
      ds.z,
      { cast: true }
    );
    // Curved discharge shoe elbow at bottom (Y = 0.0..0.14)
    addMesh(
      shellGroup,
      new THREE.CylinderGeometry(0.038, 0.042, 0.18, 10),
      matDownspout,
      ds.x + ds.dirX * 0.04,
      0.08,
      ds.z,
      { rotZ: -ds.dirX * 0.55 }
    );
    // Concrete ground splash pad sitting strictly on Y = 0.0
    addMesh(shellGroup, new THREE.BoxGeometry(0.28, 0.04, 0.24), matPlinth, ds.x + ds.dirX * 0.08, 0.02, ds.z, {
      receive: true,
    });
    // Wall clamp brackets every ~1.05m
    for (let by = 0.65; by < topY - 0.3; by += 1.05) {
      addMesh(shellGroup, new THREE.BoxGeometry(0.11, 0.03, 0.09), matDarkAlum, ds.x - ds.dirX * 0.02, by, ds.z);
    }
  }

  // -------------------------------------------------------------------------
  // Front Overhanging Canopy & Glowing Horizontal Fascia Band Sign
  // -------------------------------------------------------------------------
  const canopyMinX = K.minX - K.canopyOverhangSide; // -7.15
  const canopyMaxX = K.maxX + K.canopyOverhangSide; // +11.55
  const canopyW = canopyMaxX - canopyMinX; // 18.70m
  const canopyCenterX = (canopyMinX + canopyMaxX) * 0.5; // 2.20
  const canopyDepth = K.canopyFrontZ - K.frontZ; // 1.35m (-11.2 .. -9.85)
  const canopyCenterZ = (K.frontZ + K.canopyFrontZ) * 0.5; // -10.525
  const fasciaH = K.fasciaTopY - K.fasciaBottomY; // 0.92m (3.22 .. 4.14)
  const fasciaCenterY = (K.fasciaBottomY + K.fasciaTopY) * 0.5; // 3.68

  // Canopy structural core box (recessed 1.5cm inside the fascia sign faces)
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(canopyW - 0.03, fasciaH - 0.02, canopyDepth - 0.02),
    matDarkAlum,
    canopyCenterX,
    fasciaCenterY,
    canopyCenterZ,
    { cast: true, receive: true }
  );

  // Canopy top weather flashing deck
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(canopyW + 0.04, 0.055, canopyDepth + 0.04),
    matDarkAlum,
    canopyCenterX,
    K.fasciaTopY + 0.028,
    canopyCenterZ,
    { cast: true, receive: true }
  );

  // Glowing Front Fascia Sign Panel (X = -7.15..11.55, Z = -9.85, Y = 3.22..4.14)
  const matFasciaFront = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fasciaSet.map,
    emissive: new THREE.Color(0xcce4ff),
    emissiveMap: fasciaSet.emissiveMap || fasciaSet.map,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.04,
  });

  addMesh(
    shellGroup,
    new THREE.PlaneGeometry(canopyW, fasciaH),
    matFasciaFront,
    canopyCenterX,
    fasciaCenterY,
    K.canopyFrontZ + 0.002
  );

  // Glowing Left & Right Canopy Return Signs (mapped to clean horizontal stripe slice so text never squashes!)
  const matFasciaSide = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tileTex(fasciaSet.map, 0.075, 1.0, 0.01, 0.0),
    emissive: new THREE.Color(0xcce4ff),
    emissiveMap: tileTex(fasciaSet.emissiveMap || fasciaSet.map, 0.075, 1.0, 0.01, 0.0),
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.04,
  });

  addMesh(
    shellGroup,
    new THREE.PlaneGeometry(canopyDepth, fasciaH),
    matFasciaSide,
    canopyMinX - 0.002,
    fasciaCenterY,
    canopyCenterZ,
    { rotY: -Math.PI / 2 }
  );
  addMesh(
    shellGroup,
    new THREE.PlaneGeometry(canopyDepth, fasciaH),
    matFasciaSide,
    canopyMaxX + 0.002,
    fasciaCenterY,
    canopyCenterZ,
    { rotY: Math.PI / 2 }
  );

  // Brushed silver upper & lower aluminum trim channels wrapping front + sides
  for (const ty of [K.fasciaTopY + 0.018, K.fasciaBottomY - 0.018]) {
    // Front channel
    addMesh(
      shellGroup,
      new THREE.BoxGeometry(canopyW + 0.05, 0.042, 0.045),
      matSilverAlum,
      canopyCenterX,
      ty,
      K.canopyFrontZ + 0.012,
      { cast: true }
    );
    // Left side channel
    addMesh(
      shellGroup,
      new THREE.BoxGeometry(0.045, 0.042, canopyDepth + 0.04),
      matSilverAlum,
      canopyMinX - 0.012,
      ty,
      canopyCenterZ
    );
    // Right side channel
    addMesh(
      shellGroup,
      new THREE.BoxGeometry(0.045, 0.042, canopyDepth + 0.04),
      matSilverAlum,
      canopyMaxX + 0.012,
      ty,
      canopyCenterZ
    );
  }

  // Front corner aluminum angle trims & subtle vertical acrylic panel dividers
  for (const cx of [canopyMinX - 0.008, canopyMaxX + 0.008]) {
    addMesh(shellGroup, new THREE.BoxGeometry(0.036, fasciaH + 0.06, 0.036), matSilverAlum, cx, fasciaCenterY, K.canopyFrontZ + 0.008);
  }
  const dividerGeo = new THREE.BoxGeometry(0.012, fasciaH - 0.02, 0.016);
  for (let i = 1; i <= 7; i++) {
    const dx = canopyMinX + (canopyW * i) / 8;
    addMesh(shellGroup, dividerGeo, matSilverAlum, dx, fasciaCenterY, K.canopyFrontZ + 0.006);
  }

  // Under-Canopy White-Grey Metal Soffit (Y = 3.22, Z = -11.2..-9.85)
  const matSoffit = new THREE.MeshStandardMaterial({
    color: 0xe3e6ea,
    roughness: 0.42,
    metalness: 0.22,
  });
  addMesh(
    shellGroup,
    new THREE.BoxGeometry(canopyW - 0.02, 0.03, canopyDepth - 0.02),
    matSoffit,
    canopyCenterX,
    K.fasciaBottomY + 0.005,
    canopyCenterZ,
    { receive: true }
  );

  // Subtle soffit panel seam ribs
  const soffitSeamGeo = new THREE.BoxGeometry(0.012, 0.008, canopyDepth - 0.08);
  for (let sx = canopyMinX + 1.8; sx < canopyMaxX - 1.0; sx += 2.0) {
    addMesh(shellGroup, soffitSeamGeo, matSilverAlum, sx, K.fasciaBottomY - 0.008, canopyCenterZ);
  }

  // 9 Recessed Circular LED Downlight Fixtures along canopy soffit
  const matDownlightLens = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfffaf0),
    emissiveIntensity: 1.85,
    roughness: 0.12,
  });
  const bezelGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.014, 18);
  const baffleGeo = new THREE.CylinderGeometry(0.074, 0.074, 0.016, 16);
  const lensGeo = new THREE.CylinderGeometry(0.066, 0.066, 0.008, 16);

  for (let i = 0; i < 9; i++) {
    const lx = -5.8 + i * 2.0; // -5.8, -3.8, -1.8, 0.2, 2.2, 4.2, 6.2, 8.2, 10.2
    const lz = canopyCenterZ;
    addMesh(shellGroup, bezelGeo, matSilverAlum, lx, K.fasciaBottomY - 0.012, lz);
    addMesh(shellGroup, baffleGeo, matDarkAlum, lx, K.fasciaBottomY - 0.013, lz);
    addMesh(shellGroup, lensGeo, matDownlightLens, lx, K.fasciaBottomY - 0.019, lz);
  }

  // =========================================================================
  // 3. FULL FLOOR-TO-CEILING GLASS FACADE, AUTOMATIC DOORS & POSTERS
  // =========================================================================
  const facadeGroup = new THREE.Group();
  facadeGroup.name = 'GlassFacadeAndDoors';
  group.add(facadeGroup);

  const glassMinX = -6.4;
  const glassMaxX = 10.8;
  const glassW = glassMaxX - glassMinX; // 17.2m
  const glassCenterX = (glassMinX + glassMaxX) * 0.5; // 2.2
  const glassBottomY = K.floorY; // 0.14
  const glassTopY = 3.08;
  const transomY = 2.38;
  const doorLeftX = K.doorCenterX - K.doorWidth * 0.5; // -1.85
  const doorRightX = K.doorCenterX + K.doorWidth * 0.5; // +0.65

  // Top header & bottom sill curtain-wall beams
  addMesh(facadeGroup, new THREE.BoxGeometry(glassW, 0.08, 0.11), matDarkAlum, glassCenterX, glassTopY + 0.01, K.frontZ, {
    cast: true,
  });
  // Bottom sill left & right of doorway (doorway sill stays flush!)
  const leftSillW = doorLeftX - glassMinX;
  addMesh(
    facadeGroup,
    new THREE.BoxGeometry(leftSillW, 0.075, 0.11),
    matDarkAlum,
    glassMinX + leftSillW * 0.5,
    glassBottomY + 0.025,
    K.frontZ
  );
  const rightSillW = glassMaxX - doorRightX;
  addMesh(
    facadeGroup,
    new THREE.BoxGeometry(rightSillW, 0.075, 0.11),
    matDarkAlum,
    doorRightX + rightSillW * 0.5,
    glassBottomY + 0.025,
    K.frontZ
  );

  // Horizontal transom bar at Y = 2.38 across full glass facade
  addMesh(facadeGroup, new THREE.BoxGeometry(glassW, 0.065, 0.10), matDarkAlum, glassCenterX, transomY, K.frontZ, {
    cast: true,
  });

  // Vertical mullions (width 0.06m, depth 0.10m) dividing facade into crisp architectural bays
  const mullionXs = [
    -6.4, -4.88, -3.36, -1.85, // Left bays + left door jamb
    0.65, 2.34, 4.03, 5.72, 7.41, 9.10, 10.8, // Right door jamb + right bays
  ];
  const mullionGeo = new THREE.BoxGeometry(0.06, glassTopY - glassBottomY, 0.10);
  for (const mx of mullionXs) {
    addMesh(facadeGroup, mullionGeo, matDarkAlum, mx, (glassBottomY + glassTopY) * 0.5, K.frontZ, { cast: true });
  }

  // Architectural glass panes in every fixed bay (lower + upper transom)
  const upperGlassH = glassTopY - (transomY + 0.032);
  const lowerGlassH = transomY - 0.032 - (glassBottomY + 0.06);
  for (let i = 0; i < mullionXs.length - 1; i++) {
    const x0 = mullionXs[i] + 0.03;
    const x1 = mullionXs[i + 1] - 0.03;
    const bw = x1 - x0;
    const cx = (x0 + x1) * 0.5;

    // Upper transom glass pane (all bays including over doorway)
    addMesh(
      facadeGroup,
      new THREE.PlaneGeometry(bw, upperGlassH),
      matGlass,
      cx,
      transomY + 0.032 + upperGlassH * 0.5,
      K.frontZ
    );

    // Skip lower fixed glass for the automatic doorway opening (-1.85 .. +0.65)
    if (Math.abs(cx - K.doorCenterX) < 0.2) continue;

    addMesh(
      facadeGroup,
      new THREE.PlaneGeometry(bw, lowerGlassH),
      matGlass,
      cx,
      glassBottomY + 0.06 + lowerGlassH * 0.5,
      K.frontZ
    );
  }

  // -------------------------------------------------------------------------
  // Double Automatic Sliding Glass Doors (centered at X = -0.6, width = 2.5m, height = 2.35m)
  // -------------------------------------------------------------------------
  const doorGroup = new THREE.Group();
  doorGroup.name = 'AutomaticSlidingDoors';
  facadeGroup.add(doorGroup);

  const doorZ = K.frontZ - 0.045;
  const leafW = K.doorWidth * 0.5 - 0.025; // ~1.225m each
  const leafH = K.doorHeight - 0.12; // sits cleanly from 0.14 to 2.37 under operator housing

  // Overhead automatic door track header box (Y = 2.38..2.50, spanning doorway + slide pockets)
  addMesh(
    doorGroup,
    new THREE.BoxGeometry(K.doorWidth * 1.95, 0.12, 0.13),
    matDarkAlum,
    K.doorCenterX,
    transomY + 0.06,
    K.frontZ - 0.03,
    { cast: true }
  );

  // Overhead black infrared motion sensor box on front of header
  addMesh(
    doorGroup,
    new THREE.BoxGeometry(0.32, 0.062, 0.085),
    new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.25, metalness: 0.4 }),
    K.doorCenterX,
    transomY + 0.055,
    K.frontZ + 0.07
  );
  // Subtle green status LED on infrared sensor
  const sensorLedMat = new THREE.MeshStandardMaterial({
    color: 0x44ff88,
    emissive: new THREE.Color(0x22ee66),
    emissiveIntensity: 2.2,
  });
  addMesh(doorGroup, new THREE.BoxGeometry(0.022, 0.010, 0.01), sensorLedMat, K.doorCenterX + 0.08, transomY + 0.045, K.frontZ + 0.114);
  animatedLeds.push({ mat: sensorLedMat, base: 1.8, amp: 0.4, freq: 1.6 });

  // Horizontal white/blue safety stripe decal texture ("自動ドア AUTOMATIC")
  const doorDecalTex = makeCanvasTexture(512, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(0, 12, w, 16);
    ctx.fillStyle = 'rgba(18, 132, 224, 0.92)';
    ctx.fillRect(0, 32, w, 12);
    ctx.fillStyle = '#0d4e8c';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('自動ドア  AUTOMATIC', w * 0.5, 25);
  });
  const matDoorDecal = new THREE.MeshStandardMaterial({
    map: doorDecalTex,
    transparent: true,
    roughness: 0.2,
    depthWrite: false,
  });

  // Two sliding door leaves
  for (const side of [-1, 1]) {
    const lx = K.doorCenterX + side * (leafW * 0.5 + 0.01);
    const frameT = 0.046;
    const kickH = 0.15;

    // Left & right vertical aluminum stiles
    addMesh(doorGroup, new THREE.BoxGeometry(frameT, leafH, 0.048), matDarkAlum, lx - leafW * 0.5 + frameT * 0.5, K.floorY + leafH * 0.5, doorZ);
    addMesh(doorGroup, new THREE.BoxGeometry(frameT, leafH, 0.048), matDarkAlum, lx + leafW * 0.5 - frameT * 0.5, K.floorY + leafH * 0.5, doorZ);
    // Top rail & sturdy bottom kick rail
    addMesh(doorGroup, new THREE.BoxGeometry(leafW, 0.06, 0.048), matDarkAlum, lx, K.floorY + leafH - 0.03, doorZ);
    addMesh(doorGroup, new THREE.BoxGeometry(leafW, kickH, 0.052), matDarkAlum, lx, K.floorY + kickH * 0.5, doorZ);
    // Stainless steel center meeting edge guard
    addMesh(
      doorGroup,
      new THREE.BoxGeometry(0.016, 0.72, 0.06),
      matStainless,
      K.doorCenterX + side * 0.052,
      K.floorY + 1.08,
      doorZ
    );
    // Door glass pane
    addMesh(
      doorGroup,
      new THREE.PlaneGeometry(leafW - frameT * 2, leafH - kickH - 0.06),
      matGlass,
      lx,
      K.floorY + kickH + (leafH - kickH - 0.06) * 0.5,
      doorZ
    );
    // Horizontal safety stripe decal across glass at eye/chest height (Y = 1.24)
    addMesh(
      doorGroup,
      new THREE.PlaneGeometry(leafW - frameT * 2 - 0.02, 0.14),
      matDoorDecal,
      lx,
      1.24,
      doorZ + 0.008
    );
  }

  // Dark ribbed rubber doormats (outside at Z = -10.85, Y = 0.125; inside at Z = -11.68, Y = 0.145)
  const matDoormatTex = makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1b1d20';
    ctx.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 6; y += 8) {
      ctx.fillStyle = '#292c30';
      ctx.fillRect(8, y, w - 16, 4);
      ctx.fillStyle = '#111315';
      ctx.fillRect(8, y + 4, w - 16, 3);
    }
    ctx.strokeStyle = '#141517';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
  const matDoormat = new THREE.MeshStandardMaterial({
    map: matDoormatTex,
    roughness: 0.9,
    metalness: 0.04,
  });
  addMesh(doorGroup, new THREE.BoxGeometry(2.34, 0.012, 0.78), matDoormat, K.doorCenterX, K.walkwayY + 0.006, -10.76, {
    receive: true,
  });
  addMesh(doorGroup, new THREE.BoxGeometry(2.34, 0.012, 0.86), matDoormat, K.doorCenterX, K.floorY + 0.006, -11.68, {
    receive: true,
  });

  // -------------------------------------------------------------------------
  // 4 Campaign Posters Mounted Inside Front Glass (Z = -11.28, facing +Z)
  // -------------------------------------------------------------------------
  function getPosterTexture(index) {
    const raw = textures.posters;
    if (Array.isArray(raw) && raw.length > 0) {
      return unpackTex(raw[index % raw.length]);
    }
    const single = unpackTex(raw);
    if (single.map && single.map.image) {
      const aspect = single.map.image.width / Math.max(1, single.map.image.height);
      if (aspect > 2.2) {
        // Horizontal 4-panel strip atlas
        return {
          map: tileTex(single.map, 0.25, 1.0, (index % 4) * 0.25, 0),
          emissiveMap: tileTex(single.emissiveMap || single.map, 0.25, 1.0, (index % 4) * 0.25, 0),
        };
      }
      if (aspect > 1.35) {
        // 2x1 horizontal atlas
        return {
          map: tileTex(single.map, 0.5, 1.0, (index % 2) * 0.5, 0),
          emissiveMap: tileTex(single.emissiveMap || single.map, 0.5, 1.0, (index % 2) * 0.5, 0),
        };
      }
    }
    return single;
  }

  const posterSpecs = [
    { x: -4.12, y: 1.72, w: 0.76, h: 1.08 },
    { x: -2.60, y: 1.72, w: 0.76, h: 1.08 },
    { x: 1.50, y: 1.84, w: 0.72, h: 0.96 },
    { x: 4.88, y: 1.84, w: 0.72, h: 0.96 },
  ];

  const matPosterBack = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.75 });
  const posterZ = K.frontZ - 0.085; // -11.285

  posterSpecs.forEach((p, idx) => {
    const pTex = getPosterTexture(idx);
    const matPoster = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pTex.map,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: pTex.emissiveMap || pTex.map,
      emissiveIntensity: 0.55,
      roughness: 0.32,
    });
    // Opaque white poster backing board
    addMesh(facadeGroup, new THREE.BoxGeometry(p.w, p.h, 0.008), matPosterBack, p.x, p.y, posterZ - 0.006);
    // Outward-facing campaign artwork
    addMesh(facadeGroup, new THREE.PlaneGeometry(p.w, p.h), matPoster, p.x, p.y, posterZ);
    // Top & bottom snap-bars + thin hanging wires up to transom
    addMesh(facadeGroup, new THREE.BoxGeometry(p.w + 0.02, 0.022, 0.018), matWhiteSteel, p.x, p.y + p.h * 0.5, posterZ);
    addMesh(facadeGroup, new THREE.BoxGeometry(p.w + 0.02, 0.022, 0.018), matWhiteSteel, p.x, p.y - p.h * 0.5, posterZ);
    const wireLen = Math.max(0.05, transomY - (p.y + p.h * 0.5));
    for (const wx of [p.x - p.w * 0.36, p.x + p.w * 0.36]) {
      addMesh(
        facadeGroup,
        new THREE.CylinderGeometry(0.003, 0.003, wireLen, 6),
        matSilverAlum,
        wx,
        p.y + p.h * 0.5 + wireLen * 0.5,
        posterZ
      );
    }
  });

  // =========================================================================
  // 4. ULTRA-DETAILED INTERIOR VISIBLE THROUGH GLASS
  // =========================================================================
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'StoreInterior';
  group.add(interiorGroup);

  // -------------------------------------------------------------------------
  // Store Tiled Floor (Y = 0.14) & Acoustic Gridded Ceiling (Y = 3.35)
  // -------------------------------------------------------------------------
  const matStoreFloor = new THREE.MeshStandardMaterial({
    color: 0xe6e4df,
    map: tileTex(floorSet.map, 9, 4.5),
    bumpMap: tileTex(floorSet.bumpMap, 9, 4.5),
    bumpScale: 0.005,
    roughnessMap: tileTex(floorSet.roughnessMap, 9, 4.5),
    roughness: 0.32,
    metalness: 0.05,
    emissive: new THREE.Color(0x28292b),
    emissiveIntensity: 0.25,
  });

  addMesh(
    interiorGroup,
    new THREE.PlaneGeometry(K.width - 0.36, K.depth - 0.18),
    matStoreFloor,
    K.centerX,
    K.floorY + 0.002,
    (K.frontZ + K.backZ) * 0.5,
    { rotX: -Math.PI / 2, receive: true }
  );

  // Acoustic gridded ceiling texture
  const ceilingTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2f3f0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d3d5d1';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, w, h);
    ctx.strokeRect(0, 0, w * 0.5, h);
    ctx.strokeRect(0, 0, w, h * 0.5);
  });
  const matCeiling = new THREE.MeshStandardMaterial({
    map: tileTex(ceilingTex, 9, 5),
    roughness: 0.85,
    emissive: new THREE.Color(0x3a3d42),
    emissiveIntensity: 0.45,
  });
  addMesh(
    interiorGroup,
    new THREE.PlaneGeometry(K.width - 0.36, K.depth - 0.18),
    matCeiling,
    K.centerX,
    K.ceilingY,
    (K.frontZ + K.backZ) * 0.5,
    { rotX: Math.PI / 2, receive: true }
  );

  // 4 rows × 5 columns = 20 Long Recessed LED Troffer Light Fixtures on Ceiling
  const matTroffer = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff8ee),
    emissiveIntensity: 1.55,
    roughness: 0.15,
  });
  const trofferBezelGeo = new THREE.BoxGeometry(1.76, 0.018, 0.40);
  const trofferLensGeo = new THREE.PlaneGeometry(1.68, 0.33);

  const trofferRowZs = [-12.45, -14.65, -16.85, -18.95];
  const trofferColXs = [-4.6, -1.2, 2.2, 5.6, 9.0];

  for (const tz of trofferRowZs) {
    for (const tx of trofferColXs) {
      addMesh(interiorGroup, trofferBezelGeo, matWhiteSteel, tx, K.ceilingY - 0.008, tz);
      addMesh(interiorGroup, trofferLensGeo, matTroffer, tx, K.ceilingY - 0.019, tz, { rotX: Math.PI / 2 });
    }
  }

  // Ceiling 4-way commercial AC cassette units
  for (const [ax, az] of [
    [0.5, -15.75],
    [7.3, -15.75],
  ]) {
    addMesh(interiorGroup, new THREE.BoxGeometry(0.92, 0.05, 0.92), matWhiteSteel, ax, K.ceilingY - 0.025, az);
    addMesh(interiorGroup, new THREE.BoxGeometry(0.56, 0.055, 0.56), matSilverAlum, ax, K.ceilingY - 0.028, az);
  }

  // -------------------------------------------------------------------------
  // Magazine Rack Corner (X = +1.2 to +6.8, Z = -11.65, height = 1.18m)
  // -------------------------------------------------------------------------
  const magGroup = new THREE.Group();
  magGroup.name = 'MagazineRack';
  interiorGroup.add(magGroup);

  const magMinX = 1.2;
  const magMaxX = 6.8;
  const magW = magMaxX - magMinX; // 5.6m
  const magCenterX = (magMinX + magMaxX) * 0.5; // 4.0
  const magZ = -11.65;
  const magH = 1.18;
  const magBaseY = K.floorY;

  const matMagFace = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tileTex(magSet.map, 4.0, 1.0),
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tileTex(magSet.map, 4.0, 1.0),
    emissiveIntensity: 0.22,
    roughness: 0.35,
  });

  // Steel base plinth & rear backing panel facing front glass (+Z)
  addMesh(magGroup, new THREE.BoxGeometry(magW, 0.14, 0.44), matDarkAlum, magCenterX, magBaseY + 0.07, magZ, {
    receive: true,
  });
  addMesh(magGroup, new THREE.BoxGeometry(magW, magH - 0.14, 0.035), matWhiteSteel, magCenterX, magBaseY + 0.14 + (magH - 0.14) * 0.5, magZ + 0.19, {
    receive: true,
  });
  // Top trim rail & end cheeks
  addMesh(magGroup, new THREE.BoxGeometry(magW + 0.04, 0.04, 0.12), matSilverAlum, magCenterX, magBaseY + magH, magZ + 0.16);
  for (const ex of [magMinX, magMaxX]) {
    addMesh(magGroup, new THREE.BoxGeometry(0.035, magH, 0.48), matWhiteSteel, ex, magBaseY + magH * 0.5, magZ);
  }

  // 3 Angled Tiered Magazine Shelves facing into store (-Z) + upward tilt visible over top from outside!
  const magTiers = [
    { y: magBaseY + 0.36, z: magZ - 0.09, tilt: -0.34, h: 0.28 },
    { y: magBaseY + 0.68, z: magZ - 0.01, tilt: -0.32, h: 0.28 },
    { y: magBaseY + 0.99, z: magZ + 0.07, tilt: -0.28, h: 0.29 },
  ];
  for (const t of magTiers) {
    // Steel shelf lip
    addMesh(magGroup, new THREE.BoxGeometry(magW - 0.06, 0.025, 0.20), matWhiteSteel, magCenterX, t.y - 0.12, t.z - 0.03, {
      rotX: t.tilt,
    });
    // Row of magazines leaning back cleanly on the tier (visible from inside & peeking above top from outside!)
    addMesh(magGroup, new THREE.BoxGeometry(magW - 0.10, t.h, 0.045), matMagFace, magCenterX, t.y + 0.02, t.z + 0.01, {
      rotX: t.tilt,
    });
    // Thin clear acrylic front retainer bar
    addMesh(magGroup, new THREE.BoxGeometry(magW - 0.08, 0.035, 0.008), matSilverAlum, magCenterX, t.y - 0.08, t.z - 0.09, {
      rotX: t.tilt,
    });
  }

  // Outward-facing top featured magazine pocket strip so passersby immediately recognize colorful magazines
  addMesh(
    magGroup,
    new THREE.BoxGeometry(magW - 0.16, 0.22, 0.025),
    matMagFace,
    magCenterX,
    magBaseY + magH - 0.12,
    magZ + 0.22,
    { rotX: 0.18 }
  );

  // -------------------------------------------------------------------------
  // 4 Double-Sided Gondola Product Shelves (Z = -13.4 .. -17.6, height = 1.42m)
  // -------------------------------------------------------------------------
  const gondolaGroup = new THREE.Group();
  gondolaGroup.name = 'GondolaShelves';
  interiorGroup.add(gondolaGroup);

  const gondolaXs = [0.45, 3.10, 5.75, 8.40];
  const gStartZ = -13.4;
  const gEndZ = -17.6;
  const gLen = gStartZ - gEndZ; // 4.2m
  const gCenterZ = (gStartZ + gEndZ) * 0.5; // -15.5
  const gWidth = 0.86;
  const gHeight = 1.42;

  const matShelfGoods = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tileTex(shelfSet.map, 2.5, 1.0),
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tileTex(shelfSet.map, 2.5, 1.0),
    emissiveIntensity: 0.20,
    roughness: 0.44,
  });

  // Promo POP price topper signs for endcaps
  const popColors = [
    { bg: '#ffd400', fg: '#cc1100', line1: 'おすすめ!', line2: '新発売 ¥158' },
    { bg: '#ff3322', fg: '#ffffff', line1: '期間限定', line2: 'お買い得!' },
    { bg: '#ffd400', fg: '#113388', line1: '人気No.1', line2: '¥138(税込)' },
    { bg: '#ffea22', fg: '#b80000', line1: 'フェア開催中', line2: '2個でお得' },
  ];

  // Shared colorful 3D product materials for endcap parallax depth
  const productColors = [0xe83b2c, 0x2088d8, 0xf4c424, 0x34a853, 0xf28b20, 0xfaf7ef, 0x7b42bc, 0xd84478];
  const productMats = productColors.map(
    (c) =>
      new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.36,
        emissive: new THREE.Color(c),
        emissiveIntensity: 0.14,
      })
  );

  const spineGeo = new THREE.BoxGeometry(0.045, gHeight - 0.10, gLen - 0.08);
  const kickGeo = new THREE.BoxGeometry(gWidth, 0.12, gLen);
  const deckGeo = new THREE.BoxGeometry(gWidth, 0.028, gLen);
  const sideGoodsGeo = new THREE.BoxGeometry(0.32, 0.21, gLen - 0.18);
  const endDeckGeo = new THREE.BoxGeometry(gWidth, 0.025, 0.34);

  gondolaXs.forEach((gx, gIdx) => {
    const unit = new THREE.Group();
    unit.position.set(gx, K.floorY, gCenterZ);
    gondolaGroup.add(unit);

    // Base kickplate & central spine wall
    addMesh(unit, kickGeo, matDarkAlum, 0, 0.06, 0, { receive: true });
    addMesh(unit, spineGeo, matWhiteSteel, 0, 0.12 + (gHeight - 0.12) * 0.5, 0);
    // Top cap rail
    addMesh(unit, new THREE.BoxGeometry(0.14, 0.035, gLen), matWhiteSteel, 0, gHeight, 0);

    // 5 Shelf Tiers with price-tag rails & stocked product blocks on both sides (-X & +X)
    const tierYs = [0.14, 0.40, 0.66, 0.92, 1.18];
    tierYs.forEach((ty) => {
      addMesh(unit, deckGeo, matWhiteSteel, 0, ty, 0, { receive: true });
      // Price-tag rail lips on both sides
      addMesh(unit, new THREE.BoxGeometry(0.012, 0.034, gLen), matSilverAlum, -gWidth * 0.5, ty, 0);
      addMesh(unit, new THREE.BoxGeometry(0.012, 0.034, gLen), matSilverAlum, gWidth * 0.5, ty, 0);

      // Left & right dense stocked shelf product strips
      addMesh(unit, sideGoodsGeo, matShelfGoods, -0.22, ty + 0.12, 0);
      addMesh(unit, sideGoodsGeo, matShelfGoods, 0.22, ty + 0.12, 0);
    });

    // Front-facing Endcap Display (+Z side, directly facing the glass facade for crisp 3D parallax!)
    const endZ = gLen * 0.5 + 0.17;
    addMesh(unit, new THREE.BoxGeometry(gWidth, gHeight, 0.04), matWhiteSteel, 0, gHeight * 0.5, gLen * 0.5 + 0.01);
    addMesh(unit, new THREE.BoxGeometry(gWidth, 0.12, 0.34), matDarkAlum, 0, 0.06, endZ);

    const endTierYs = [0.14, 0.44, 0.74, 1.04];
    endTierYs.forEach((ey, tIdx) => {
      addMesh(unit, endDeckGeo, matWhiteSteel, 0, ey, endZ);
      // Yellow promotional price strip along front lip
      addMesh(
        unit,
        new THREE.BoxGeometry(gWidth, 0.032, 0.012),
        matReflectBand,
        0,
        ey,
        endZ + 0.17
      );

      // 3D Endcap product stacks (boxes & beverage cylinders)
      const cols = 5;
      for (let c = 0; c < cols; c++) {
        const px = -gWidth * 0.38 + (c / (cols - 1)) * (gWidth * 0.76);
        const pMat = productMats[(gIdx * 3 + tIdx * 2 + c) % productMats.length];
        if ((tIdx + gIdx) % 2 === 0) {
          // Boxed snacks / cup noodles
          addMesh(unit, new THREE.BoxGeometry(0.12, 0.19, 0.16), pMat, px, ey + 0.11, endZ + 0.02);
        } else {
          // Bottled / canned packs
          addMesh(unit, new THREE.CylinderGeometry(0.045, 0.048, 0.20, 10), pMat, px, ey + 0.115, endZ + 0.03);
        }
      }
    });

    // Bright Yellow/Red Promotional POP Price Topper Sign on top of each endcap
    const pop = popColors[gIdx % popColors.length];
    const popTex = makeCanvasTexture(256, 96, (ctx, w, h) => {
      ctx.fillStyle = pop.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = pop.fg;
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pop.line1, w * 0.5, 42);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(pop.line2, w * 0.5, 78);
    });
    const matPop = new THREE.MeshStandardMaterial({
      map: popTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: popTex,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    addMesh(unit, new THREE.BoxGeometry(gWidth * 0.88, 0.24, 0.025), matPop, 0, gHeight + 0.14, gLen * 0.5 + 0.04);
  });

  // -------------------------------------------------------------------------
  // Illuminated Back-Wall Refrigerated Beverage & Bento Cases
  // (Z = -19.65, X = -1.8 to +10.6, Y = 0.14 to 2.35)
  // -------------------------------------------------------------------------
  const coolerGroup = new THREE.Group();
  coolerGroup.name = 'BackWallDrinkCoolers';
  interiorGroup.add(coolerGroup);

  const coolerMinX = -1.8;
  const coolerMaxX = 10.6;
  const coolerW = coolerMaxX - coolerMinX; // 12.4m
  const coolerCenterX = (coolerMinX + coolerMaxX) * 0.5; // 4.4
  const coolerH = 2.35 - K.floorY; // 2.21m
  const coolerDepth = 0.82;
  const coolerBackZ = -19.86;
  const coolerFrontZ = coolerBackZ + coolerDepth; // -19.04

  // Main insulated body shell & lower stainless condenser grille
  addMesh(
    coolerGroup,
    new THREE.BoxGeometry(coolerW, 0.34, coolerDepth),
    matSilverAlum,
    coolerCenterX,
    K.floorY + 0.17,
    coolerBackZ + coolerDepth * 0.5,
    { receive: true }
  );
  addMesh(
    coolerGroup,
    new THREE.BoxGeometry(coolerW - 0.16, 0.22, 0.02),
    matDarkGrille,
    coolerCenterX,
    K.floorY + 0.16,
    coolerFrontZ + 0.005
  );
  // Top canopy housing & back wall
  addMesh(
    coolerGroup,
    new THREE.BoxGeometry(coolerW, 0.30, coolerDepth),
    matWhiteSteel,
    coolerCenterX,
    2.35 - 0.15,
    coolerBackZ + coolerDepth * 0.5
  );
  addMesh(
    coolerGroup,
    new THREE.BoxGeometry(coolerW, coolerH, 0.08),
    matWhiteSteel,
    coolerCenterX,
    K.floorY + coolerH * 0.5,
    coolerBackZ + 0.04
  );

  // Bright Glowing Interior Beverage & Bento Display Backing (Z = -19.65)
  const matCoolerGlow = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tileTex(coolerSet.map, 4.0, 1.0),
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tileTex(coolerSet.emissiveMap || coolerSet.map, 4.0, 1.0),
    emissiveIntensity: 1.05,
    roughness: 0.25,
  });
  addMesh(
    coolerGroup,
    new THREE.PlaneGeometry(coolerW - 0.20, 1.58),
    matCoolerGlow,
    coolerCenterX,
    K.floorY + 0.34 + 0.79,
    -19.65
  );

  // 5 Horizontal 3D Refrigerated Shelf Ledges + Crisp Cool-White Under-Shelf LED Strips
  const matShelfLed = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xeef8ff),
    emissiveIntensity: 2.1,
  });
  const coolerShelfYs = [0.50, 0.81, 1.12, 1.43, 1.74];
  for (const sy of coolerShelfYs) {
    addMesh(
      coolerGroup,
      new THREE.BoxGeometry(coolerW - 0.18, 0.026, 0.54),
      matWhiteSteel,
      coolerCenterX,
      sy,
      -19.38
    );
    // Front clear/silver lip rail
    addMesh(
      coolerGroup,
      new THREE.BoxGeometry(coolerW - 0.18, 0.035, 0.015),
      matSilverAlum,
      coolerCenterX,
      sy + 0.018,
      -19.11
    );
    // Glowing LED strip tucked under each shelf front lip
    addMesh(
      coolerGroup,
      new THREE.BoxGeometry(coolerW - 0.26, 0.012, 0.014),
      matShelfLed,
      coolerCenterX,
      sy - 0.016,
      -19.14
    );
  }

  // Vertical insulated section dividers (4 bays) + reach-in cooler glass door frames on right section
  for (let i = 0; i <= 4; i++) {
    const dx = coolerMinX + (coolerW * i) / 4;
    addMesh(
      coolerGroup,
      new THREE.BoxGeometry(0.08, coolerH, coolerDepth + 0.02),
      matSilverAlum,
      dx,
      K.floorY + coolerH * 0.5,
      coolerBackZ + coolerDepth * 0.5
    );
  }
  // Vertical chrome reach-in handles on the rightmost cold-drink doors (X = 7.5..10.6)
  for (let d = 0; d < 4; d++) {
    const doorX = 7.5 + d * 0.775;
    addMesh(coolerGroup, new THREE.BoxGeometry(0.032, 1.58, 0.03), matDarkAlum, doorX, 1.28, coolerFrontZ + 0.01);
    addMesh(coolerGroup, new THREE.CylinderGeometry(0.012, 0.012, 0.52, 8), matStainless, doorX + 0.12, 1.28, coolerFrontZ + 0.05);
  }

  // Top Header Signage ("お弁当・おにぎり / ドリンク / お酒")
  const coolerHeaderTex = makeCanvasTexture(1024, 96, (ctx, w, h) => {
    ctx.fillStyle = '#153a66';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#00a878';
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels = ['お弁当・おにぎり', 'スイーツ・サンド', 'ドリンク・お茶', 'お酒・ビール'];
    labels.forEach((lbl, i) => {
      ctx.fillText(lbl, ((i + 0.5) * w) / 4, h * 0.48);
    });
  });
  const matCoolerHeader = new THREE.MeshStandardMaterial({
    map: coolerHeaderTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: coolerHeaderTex,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  addMesh(coolerGroup, new THREE.PlaneGeometry(coolerW - 0.08, 0.26), matCoolerHeader, coolerCenterX, 2.21, coolerFrontZ + 0.01);

  // -------------------------------------------------------------------------
  // Checkout Counter & Register Area (Left Interior: X = -6.3..-2.4, Z = -14.2..-18.8)
  // -------------------------------------------------------------------------
  const counterGroup = new THREE.Group();
  counterGroup.name = 'CheckoutCounterArea';
  interiorGroup.add(counterGroup);

  const counterH = 0.92;
  const counterTopY = K.floorY + counterH; // 1.06

  const matCounterTop = new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.34, metalness: 0.04 });
  const matCounterBody = new THREE.MeshStandardMaterial({ color: 0xdedbd4, roughness: 0.58 });
  const matWoodAccent = new THREE.MeshStandardMaterial({ color: 0x9b724c, roughness: 0.52 });

  // Main L-counter north-south run (X = -2.75, Z = -14.2 .. -18.8)
  addMesh(counterGroup, new THREE.BoxGeometry(0.68, counterH - 0.05, 4.56), matCounterBody, -2.75, K.floorY + (counterH - 0.05) * 0.5, -16.5, {
    receive: true,
  });
  addMesh(counterGroup, new THREE.BoxGeometry(0.74, 0.05, 4.62), matCounterTop, -2.75, counterTopY - 0.025, -16.5, {
    receive: true,
  });
  // Customer bag ledge along +X side of counter
  addMesh(counterGroup, new THREE.BoxGeometry(0.18, 0.03, 4.46), matWoodAccent, -2.32, K.floorY + 0.72, -16.5);
  // Dark toe-kick
  addMesh(counterGroup, new THREE.BoxGeometry(0.66, 0.10, 4.54), matDarkAlum, -2.75, K.floorY + 0.05, -16.5);

  // Front L-return run (X = -6.1 .. -2.75, Z = -14.48, facing front window +Z!)
  addMesh(counterGroup, new THREE.BoxGeometry(3.40, counterH - 0.05, 0.66), matCounterBody, -4.45, K.floorY + (counterH - 0.05) * 0.5, -14.52, {
    receive: true,
  });
  addMesh(counterGroup, new THREE.BoxGeometry(3.48, 0.05, 0.72), matCounterTop, -4.45, counterTopY - 0.025, -14.52, {
    receive: true,
  });
  // Wood slat front trim facing the entrance
  addMesh(counterGroup, new THREE.BoxGeometry(3.38, 0.14, 0.03), matWoodAccent, -4.45, counterTopY - 0.12, -14.18);

  // 2 POS Cash Register Stations (at Z = -15.65 and Z = -17.45)
  const posScreenTex = makeCanvasTexture(256, 192, (ctx, w, h) => {
    ctx.fillStyle = '#082438';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18b8e8';
    ctx.fillRect(10, 10, w - 20, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('レジ POS  ¥648', 20, 30);
    // Product buttons grid
    const cols = ['#28c8a0', '#38a8e8', '#f0a830', '#40d0f0'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = cols[(r + c) % cols.length];
        ctx.fillRect(12 + c * 58, 48 + r * 42, 50, 34);
      }
    }
  });
  const matPosScreen = new THREE.MeshStandardMaterial({
    map: posScreenTex,
    emissive: new THREE.Color(0x38d9ff),
    emissiveMap: posScreenTex,
    emissiveIntensity: 1.7,
    roughness: 0.15,
  });
  const matPosBody = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.42, metalness: 0.25 });

  for (const rz of [-15.65, -17.45]) {
    // Cash drawer base
    addMesh(counterGroup, new THREE.BoxGeometry(0.42, 0.10, 0.44), matPosBody, -2.82, counterTopY + 0.05, rz);
    // Monitor stand + dual-sided POS display
    addMesh(counterGroup, new THREE.BoxGeometry(0.08, 0.24, 0.08), matPosBody, -2.82, counterTopY + 0.20, rz);
    addMesh(counterGroup, new THREE.BoxGeometry(0.05, 0.28, 0.36), matPosBody, -2.82, counterTopY + 0.36, rz);
    // Customer-facing glowing cyan screen (+X)
    addMesh(counterGroup, new THREE.PlaneGeometry(0.32, 0.24), matPosScreen, -2.79, counterTopY + 0.36, rz, {
      rotY: Math.PI / 2,
    });
    // Clerk-facing glowing cyan screen (-X)
    addMesh(counterGroup, new THREE.PlaneGeometry(0.32, 0.24), matPosScreen, -2.85, counterTopY + 0.36, rz, {
      rotY: -Math.PI / 2,
    });
    // Barcode scanner stand & handle
    addMesh(counterGroup, new THREE.CylinderGeometry(0.035, 0.045, 0.18, 8), matPosBody, -2.62, counterTopY + 0.09, rz + 0.32);
    addMesh(counterGroup, new THREE.BoxGeometry(0.11, 0.05, 0.06), matPosBody, -2.62, counterTopY + 0.18, rz + 0.32, {
      rotZ: -0.35,
    });
    // Contactless IC/Suica reader pad
    addMesh(counterGroup, new THREE.BoxGeometry(0.11, 0.025, 0.14), matWhiteSteel, -2.52, counterTopY + 0.015, rz - 0.30);
    addMesh(
      counterGroup,
      new THREE.PlaneGeometry(0.08, 0.10),
      new THREE.MeshStandardMaterial({ color: 0x00cc88, emissive: 0x00dd88, emissiveIntensity: 0.9 }),
      -2.52,
      counterTopY + 0.029,
      rz - 0.30,
      { rotX: -Math.PI / 2 }
    );
    // Clear acrylic register divider panel
    addMesh(counterGroup, new THREE.PlaneGeometry(0.72, 0.56), matGlass, -2.44, counterTopY + 0.34, rz + 0.06, {
      rotY: Math.PI / 2,
    });
    addMesh(counterGroup, new THREE.CylinderGeometry(0.008, 0.008, 0.62, 8), matStainless, -2.44, counterTopY + 0.31, rz - 0.28);
    addMesh(counterGroup, new THREE.CylinderGeometry(0.008, 0.008, 0.62, 8), matStainless, -2.44, counterTopY + 0.31, rz + 0.40);
  }

  // Warm Glowing Hot-Snack Showcase (からあげ / コロッケ warmer — amber-orange HDR glow!)
  const warmerX = -3.28;
  const warmerZ = -14.48;
  const matWarmerGlow = new THREE.MeshStandardMaterial({
    color: 0xffd088,
    emissive: new THREE.Color(0xffaa33),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  // Stainless frame base & top canopy
  addMesh(counterGroup, new THREE.BoxGeometry(0.68, 0.09, 0.46), matStainless, warmerX, counterTopY + 0.045, warmerZ);
  addMesh(counterGroup, new THREE.BoxGeometry(0.68, 0.10, 0.46), matStainless, warmerX, counterTopY + 0.52, warmerZ);
  // Corner posts
  for (const sx of [-0.32, 0.32]) {
    for (const sz of [-0.21, 0.21]) {
      addMesh(counterGroup, new THREE.BoxGeometry(0.028, 0.42, 0.028), matStainless, warmerX + sx, counterTopY + 0.28, warmerZ + sz);
    }
  }
  // Glowing amber HDR light bar inside top of showcase
  addMesh(counterGroup, new THREE.BoxGeometry(0.58, 0.032, 0.34), matWarmerGlow, warmerX, counterTopY + 0.46, warmerZ);
  // Two heated trays with golden-brown karaage / fried snacks
  const matSnack = new THREE.MeshStandardMaterial({
    color: 0xd4822a,
    emissive: new THREE.Color(0x9a4808),
    emissiveIntensity: 0.65,
    roughness: 0.65,
  });
  for (const ty of [counterTopY + 0.14, counterTopY + 0.30]) {
    addMesh(counterGroup, new THREE.BoxGeometry(0.58, 0.015, 0.36), matStainless, warmerX, ty, warmerZ);
    for (let sx = -0.20; sx <= 0.21; sx += 0.13) {
      addMesh(counterGroup, new THREE.BoxGeometry(0.10, 0.055, 0.24), matSnack, warmerX + sx, ty + 0.035, warmerZ);
    }
  }
  // Warm glass enclosure front
  addMesh(counterGroup, new THREE.PlaneGeometry(0.62, 0.38), matGlass, warmerX, counterTopY + 0.28, warmerZ + 0.22);
  // Warm amber local point light so hot-snack glow washes the front counter
  const warmerLight = new THREE.PointLight(0xffa438, 1.4, 4.0, 2.0);
  warmerLight.position.set(warmerX, counterTopY + 0.32, warmerZ + 0.12);
  warmerLight.castShadow = false;
  counterGroup.add(warmerLight);

  // Classic Steaming Nikuman (中華まん) Warmer Box beside the karaage showcase
  const nikuX = -4.08;
  addMesh(counterGroup, new THREE.BoxGeometry(0.42, 0.12, 0.42), matWhiteSteel, nikuX, counterTopY + 0.06, warmerZ);
  addMesh(counterGroup, new THREE.BoxGeometry(0.42, 0.07, 0.42), new THREE.MeshStandardMaterial({ color: 0xd86622, roughness: 0.4 }), nikuX, counterTopY + 0.56, warmerZ);
  addMesh(counterGroup, new THREE.BoxGeometry(0.34, 0.03, 0.34), matWarmerGlow, nikuX, counterTopY + 0.51, warmerZ);
  const matBun = new THREE.MeshStandardMaterial({ color: 0xfff5e4, emissive: 0x442a10, emissiveIntensity: 0.4, roughness: 0.7 });
  for (const by of [counterTopY + 0.19, counterTopY + 0.34]) {
    addMesh(counterGroup, new THREE.BoxGeometry(0.36, 0.014, 0.36), matStainless, nikuX, by - 0.03, warmerZ);
    for (const bx of [-0.09, 0.09]) {
      for (const bz of [-0.08, 0.08]) {
        addMesh(counterGroup, new THREE.SphereGeometry(0.055, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), matBun, nikuX + bx, by - 0.02, warmerZ + bz);
      }
    }
  }
  addMesh(counterGroup, new THREE.PlaneGeometry(0.38, 0.40), matGlass, nikuX, counterTopY + 0.32, warmerZ + 0.21);

  // Self-Serve Konbini Coffee Brewer Machine (X = -5.15, Z = -14.48)
  const coffeeX = -5.12;
  const matCoffeeBody = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.35, metalness: 0.35 });
  addMesh(counterGroup, new THREE.BoxGeometry(0.42, 0.62, 0.46), matCoffeeBody, coffeeX, counterTopY + 0.31, warmerZ);
  addMesh(counterGroup, new THREE.BoxGeometry(0.38, 0.14, 0.18), matStainless, coffeeX, counterTopY + 0.14, warmerZ + 0.16);
  // Dual clear coffee bean hoppers on top
  for (const hx of [-0.10, 0.10]) {
    addMesh(counterGroup, new THREE.CylinderGeometry(0.075, 0.055, 0.18, 12), new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.4 }), coffeeX + hx, counterTopY + 0.70, warmerZ - 0.04);
  }
  // Glowing brew selection touch panel
  addMesh(
    counterGroup,
    new THREE.PlaneGeometry(0.24, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xffeacc, emissive: 0xffb866, emissiveIntensity: 1.5 }),
    coffeeX,
    counterTopY + 0.46,
    warmerZ + 0.232
  );
  // Stacked paper cup dispensers beside coffee machine
  for (let c = 0; c < 3; c++) {
    addMesh(counterGroup, new THREE.CylinderGeometry(0.042, 0.036, 0.26, 10), matWhiteSteel, coffeeX - 0.34 - c * 0.11, counterTopY + 0.13, warmerZ + 0.05);
  }

  // Back-Wall Cigarette / Tobacco Display Cabinet behind registers (X = -6.38, Z = -15.0..-18.4)
  const cigTex = makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e8e8e5';
    ctx.fillRect(0, 0, w, h);
    const packColors = ['#d82828', '#2266cc', '#22a060', '#f0c020', '#20242a', '#ffffff', '#c03888', '#3898c8', '#a07840'];
    const rows = 6;
    const cols = 18;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#cfd2d6';
      ctx.fillRect(0, r * rh + rh - 5, w, 5);
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = packColors[(r * 7 + c * 3) % packColors.length];
        ctx.fillRect(c * cw + 3, r * rh + 5, cw - 6, rh - 12);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(c * cw + 5, r * rh + 9, cw - 10, 6);
      }
    }
  });
  const matCigRack = new THREE.MeshStandardMaterial({
    map: cigTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: cigTex,
    emissiveIntensity: 0.65,
    roughness: 0.35,
  });
  // Lower back counter storage cabinets
  addMesh(counterGroup, new THREE.BoxGeometry(0.42, 0.82, 3.6), matWhiteSteel, -6.30, K.floorY + 0.41, -16.7);
  // Illuminated tobacco cabinet
  addMesh(counterGroup, new THREE.BoxGeometry(0.24, 1.48, 3.4), matWhiteSteel, -6.40, K.floorY + 1.56, -16.7);
  addMesh(counterGroup, new THREE.PlaneGeometry(3.26, 1.38), matCigRack, -6.27, K.floorY + 1.56, -16.7, {
    rotY: Math.PI / 2,
  });

  // -------------------------------------------------------------------------
  // ATM & Multi-Copy Machine tucked inside left-front window (X = -5.8..-3.8, Z = -12.2)
  // -------------------------------------------------------------------------
  const kioskGroup = new THREE.Group();
  kioskGroup.name = 'AtmAndMultiCopy';
  interiorGroup.add(kioskGroup);

  // Bank ATM Kiosk (X = -5.48, Z = -12.18, facing -Z / slightly angled toward entrance)
  const atm = new THREE.Group();
  atm.position.set(-5.48, K.floorY, -12.18);
  atm.rotation.y = Math.PI + 0.22;
  kioskGroup.add(atm);

  addMesh(atm, new THREE.BoxGeometry(0.62, 1.48, 0.68), matWhiteSteel, 0, 0.74, 0);
  addMesh(atm, new THREE.BoxGeometry(0.58, 0.56, 0.36), matSilverAlum, 0, 1.12, 0.22);
  // Glowing blue-green ATM LCD Screen
  const atmScreenTex = makeCanvasTexture(256, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#009888');
    grad.addColorStop(1, '#005c78');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ATM いらっしゃいませ', w * 0.5, 48);
    ctx.fillStyle = '#70ffe8';
    ctx.fillRect(26, 74, 92, 44);
    ctx.fillRect(138, 74, 92, 44);
    ctx.fillRect(26, 130, 92, 40);
    ctx.fillRect(138, 130, 92, 40);
  });
  const matAtmScreen = new THREE.MeshStandardMaterial({
    map: atmScreenTex,
    emissive: new THREE.Color(0x28f0d0),
    emissiveMap: atmScreenTex,
    emissiveIntensity: 1.85,
    roughness: 0.12,
  });
  addMesh(atm, new THREE.PlaneGeometry(0.36, 0.26), matAtmScreen, 0, 1.14, 0.405, { rotX: -0.22 });
  // Glowing ATM top header cube (visible clearly through the front glass!)
  const atmHeaderTex = makeCanvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#00a878';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ATM', w * 0.5, h * 0.52);
  });
  const matAtmHeader = new THREE.MeshStandardMaterial({
    map: atmHeaderTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: atmHeaderTex,
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });
  addMesh(atm, new THREE.BoxGeometry(0.54, 0.22, 0.30), matAtmHeader, 0, 1.59, 0.04);

  // Multi-Copy Machine (X = -4.25, Z = -12.22)
  const copier = new THREE.Group();
  copier.position.set(-4.25, K.floorY, -12.22);
  copier.rotation.y = Math.PI;
  kioskGroup.add(copier);

  addMesh(copier, new THREE.BoxGeometry(0.84, 0.96, 0.70), matWhiteSteel, 0, 0.48, 0);
  addMesh(copier, new THREE.BoxGeometry(0.82, 0.14, 0.66), matDarkAlum, 0, 1.03, 0);
  // Scanner document feeder lid
  addMesh(copier, new THREE.BoxGeometry(0.76, 0.09, 0.58), matWhiteSteel, 0, 1.14, -0.02);
  // Side coin/card payment tower
  addMesh(copier, new THREE.BoxGeometry(0.20, 0.88, 0.42), matSilverAlum, 0.52, 0.44, 0.08);
  // Tilted glowing touch screen panel
  const copierScreenMat = new THREE.MeshStandardMaterial({
    color: 0x80e8ff,
    emissive: new THREE.Color(0x30c8ff),
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  addMesh(copier, new THREE.BoxGeometry(0.28, 0.03, 0.18), matDarkAlum, -0.18, 1.12, 0.34, { rotX: 0.48 });
  addMesh(copier, new THREE.PlaneGeometry(0.24, 0.14), copierScreenMat, -0.18, 1.138, 0.348, { rotX: -Math.PI / 2 + 0.48 });

  // -------------------------------------------------------------------------
  // Hanging Aisle Category Signs Suspended from Ceiling (Y = 2.65)
  // -------------------------------------------------------------------------
  const aisleSignDefs = [
    { x: 0.45, z: -13.35, jp: 'お菓子・パン', en: 'SNACKS & BAKERY', accent: '#f08820' },
    { x: 3.10, z: -13.35, jp: 'カップ麺・食品', en: 'NOODLES & FOODS', accent: '#e03828' },
    { x: 5.75, z: -13.35, jp: '日用品・雑貨', en: 'DAILY GOODS', accent: '#1888d8' },
    { x: 8.40, z: -13.35, jp: '飲料・お酒', en: 'DRINKS & LIQUOR', accent: '#00a870' },
  ];

  const signRodH = K.ceilingY - (2.65 + 0.14);
  for (const s of aisleSignDefs) {
    const tex = makeCanvasTexture(384, 112, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = s.accent;
      ctx.fillRect(0, 0, w, 14);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillStyle = '#182433';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.jp, w * 0.5, 56);
      ctx.fillStyle = '#556270';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(s.en, w * 0.5, 86);
    });
    const matSign = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    });
    addMesh(interiorGroup, new THREE.BoxGeometry(1.02, 0.28, 0.022), matSign, s.x, 2.65, s.z);
    // Dual thin suspension rods up to ceiling (Y = 3.35)
    for (const rx of [-0.36, 0.36]) {
      addMesh(interiorGroup, new THREE.CylinderGeometry(0.006, 0.006, signRodH, 6), matSilverAlum, s.x + rx, 2.65 + 0.14 + signRodH * 0.5, s.z);
    }
  }

  // =========================================================================
  // 5. STOREFRONT EXTERIOR FIXTURES & LIFE DETAILS
  // =========================================================================
  const fixturesGroup = new THREE.Group();
  fixturesGroup.name = 'StorefrontFixtures';
  group.add(fixturesGroup);

  // -------------------------------------------------------------------------
  // Two Illuminated Vending Machines (X = 7.55 and X = 8.95, Z = -10.55, Y = 0.12)
  // -------------------------------------------------------------------------
  function buildVendingMachine(vx, vz, texSet, bodyHex) {
    const vm = new THREE.Group();
    vm.position.set(vx, K.walkwayY, vz);
    fixturesGroup.add(vm);

    const vmW = 1.18;
    const vmH = 1.85;
    const vmD = 0.72;
    const footH = 0.05;
    const cabH = vmH - footH; // 1.80m

    const matVmBody = new THREE.MeshStandardMaterial({
      color: bodyHex,
      roughness: 0.34,
      metalness: 0.28,
    });

    // 4 leveling steel feet sitting flush on walkway Y = 0.12
    for (const fx of [-vmW * 0.42, vmW * 0.42]) {
      for (const fz of [-vmD * 0.38, vmD * 0.38]) {
        addMesh(vm, new THREE.CylinderGeometry(0.032, 0.038, footH, 10), matDarkAlum, fx, footH * 0.5, fz);
      }
    }

    // Main metal cabinet chassis
    addMesh(vm, new THREE.BoxGeometry(vmW, cabH, vmD), matVmBody, 0, footH + cabH * 0.5, 0, {
      cast: true,
      receive: true,
    });

    // Side metallic edge trim strips
    for (const sx of [-vmW * 0.5 + 0.012, vmW * 0.5 - 0.012]) {
      addMesh(vm, new THREE.BoxGeometry(0.026, cabH, 0.038), matSilverAlum, sx, footH + cabH * 0.5, vmD * 0.5 + 0.004);
    }

    // Full front face mapped cleanly to vendingWhite / vendingRed (emissiveMap masks lit display & glowing console LEDs!)
    const matVmFront = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texSet.map || null,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: texSet.emissiveMap || null,
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.12,
    });
    addMesh(vm, new THREE.PlaneGeometry(vmW - 0.03, cabH - 0.01), matVmFront, 0, footH + cabH * 0.5, vmD * 0.5 + 0.005);

    // 3D Recessed Glass Window Bezel aligned to texture showcase window (x: 24..488 / 512, y: 58..564 / 1024)
    const winW = (vmW - 0.03) * (464 / 512);
    const winH = (cabH - 0.01) * (506 / 1024);
    const winCenterY = footH + 0.005 + (cabH - 0.01) * (1 - (58 + 506 * 0.5) / 1024);
    const bezelT = 0.028;
    const bezelD = 0.042;

    addMesh(vm, new THREE.BoxGeometry(winW + bezelT * 2, bezelT, bezelD), matDarkAlum, 0, winCenterY + winH * 0.5 + bezelT * 0.5, vmD * 0.5 + 0.014);
    addMesh(vm, new THREE.BoxGeometry(winW + bezelT * 2, bezelT, bezelD), matDarkAlum, 0, winCenterY - winH * 0.5 - bezelT * 0.5, vmD * 0.5 + 0.014);
    addMesh(vm, new THREE.BoxGeometry(bezelT, winH, bezelD), matDarkAlum, -winW * 0.5 - bezelT * 0.5, winCenterY, vmD * 0.5 + 0.014);
    addMesh(vm, new THREE.BoxGeometry(bezelT, winH, bezelD), matDarkAlum, winW * 0.5 + bezelT * 0.5, winCenterY, vmD * 0.5 + 0.014);

    // Subtle reflective glass cover over the recessed drink showcase
    addMesh(vm, new THREE.PlaneGeometry(winW, winH), matGlass, 0, winCenterY, vmD * 0.5 + 0.032);

    // 3D Pickup Chute Perimeter Surround & Glowing Top Lip Light (aligned to texture chute y: 762..928 / 1024)
    const chuteW = (vmW - 0.03) * (416 / 512);
    const chuteH = (cabH - 0.01) * (166 / 1024);
    const chuteY = footH + 0.005 + (cabH - 0.01) * (1 - (762 + 166 * 0.5) / 1024);
    const cRim = 0.024;
    const cDepth = 0.034;

    // 4-sided open surround bezel (leaves "取り出し口 PUSH" texture crisp inside!)
    addMesh(vm, new THREE.BoxGeometry(chuteW + cRim * 2, cRim, cDepth), matDarkAlum, 0, chuteY + chuteH * 0.5 + cRim * 0.5, vmD * 0.5 + 0.012);
    addMesh(vm, new THREE.BoxGeometry(chuteW + cRim * 2, cRim, cDepth), matDarkAlum, 0, chuteY - chuteH * 0.5 - cRim * 0.5, vmD * 0.5 + 0.012);
    addMesh(vm, new THREE.BoxGeometry(cRim, chuteH, cDepth), matDarkAlum, -chuteW * 0.5 - cRim * 0.5, chuteY, vmD * 0.5 + 0.012);
    addMesh(vm, new THREE.BoxGeometry(cRim, chuteH, cDepth), matDarkAlum, chuteW * 0.5 + cRim * 0.5, chuteY, vmD * 0.5 + 0.012);

    // Glowing white LED pickup lip light tucked right under top chute rim
    addMesh(
      vm,
      new THREE.BoxGeometry(chuteW - 0.04, 0.012, 0.018),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff2ff, emissiveIntensity: 2.0 }),
      0,
      chuteY + chuteH * 0.5 - 0.008,
      vmD * 0.5 + 0.024
    );
  }

  buildVendingMachine(7.55, -10.55, vendWhiteSet, 0xeaeef2);
  buildVendingMachine(8.95, -10.55, vendRedSet, 0xc82226);

  // Side Plastic Bottle Recycling Bin next to vending machines (X = 9.90, Z = -10.58, Y = 0.12)
  const petBin = new THREE.Group();
  petBin.position.set(9.90, K.walkwayY, -10.58);
  fixturesGroup.add(petBin);
  const matBinGrey = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.55 });
  addMesh(petBin, new THREE.BoxGeometry(0.42, 0.74, 0.44), matBinGrey, 0, 0.37, 0, { cast: true, receive: true });
  // Slanted hood top with dual dark circular bottle drop holes
  addMesh(petBin, new THREE.BoxGeometry(0.44, 0.18, 0.46), new THREE.MeshStandardMaterial({ color: 0x2b74b8, roughness: 0.45 }), 0, 0.80, 0, {
    cast: true,
  });
  for (const hx of [-0.10, 0.10]) {
    addMesh(petBin, new THREE.CylinderGeometry(0.058, 0.058, 0.04, 14), matRubber, hx, 0.80, 0.22, { rotX: Math.PI / 2 });
  }

  // -------------------------------------------------------------------------
  // Storefront 3-Bay Trash & Recycling Bin Station (X = 5.45..6.75, Z = -10.68, Y = 0.12)
  // -------------------------------------------------------------------------
  const trashGroup = new THREE.Group();
  trashGroup.name = 'TrashBinStation';
  fixturesGroup.add(trashGroup);

  const binDefs = [
    { x: 5.66, color: 0xd43832, label: 'もえるゴミ', roundHole: false },
    { x: 6.10, color: 0x2478cc, label: 'ペットボトル', roundHole: true },
    { x: 6.54, color: 0x2a9a58, label: 'びん・かん', roundHole: true },
  ];
  const matTrashBody = new THREE.MeshStandardMaterial({ color: 0x8c9196, roughness: 0.58, metalness: 0.12 });

  for (const b of binDefs) {
    const bg = new THREE.Group();
    bg.position.set(b.x, K.walkwayY, -10.68);
    trashGroup.add(bg);

    // Lower body box (0.41m × 0.74m × 0.45m)
    addMesh(bg, new THREE.BoxGeometry(0.41, 0.74, 0.45), matTrashBody, 0, 0.37, 0, { cast: true, receive: true });
    // Roofed rain-chute hood
    addMesh(bg, new THREE.BoxGeometry(0.42, 0.24, 0.46), matTrashBody, 0, 0.84, 0, { cast: true });
    // Sloped top rain cap
    addMesh(bg, new THREE.BoxGeometry(0.43, 0.04, 0.50), matDarkAlum, 0, 0.97, 0.01, { rotX: 0.14, cast: true });

    // Color-coded front chute trim plate
    const labelTex = makeCanvasTexture(128, 64, (ctx, w, h) => {
      ctx.fillStyle = '#' + b.color.toString(16).padStart(6, '0');
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, w * 0.5, h * 0.52);
    });
    const matBinLabel = new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.4 });
    addMesh(bg, new THREE.PlaneGeometry(0.36, 0.14), matBinLabel, 0, 0.62, 0.228);

    // Color-coded slot surround + dark drop opening
    const matSlotColor = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.42 });
    addMesh(bg, new THREE.BoxGeometry(0.36, 0.17, 0.03), matSlotColor, 0, 0.82, 0.22);
    if (b.roundHole) {
      addMesh(bg, new THREE.CylinderGeometry(0.056, 0.056, 0.036, 14), matRubber, 0, 0.82, 0.225, { rotX: Math.PI / 2 });
    } else {
      addMesh(bg, new THREE.BoxGeometry(0.26, 0.095, 0.036), matRubber, 0, 0.82, 0.225);
    }
  }

  // -------------------------------------------------------------------------
  // Outdoor AC Condenser Units (室外機) along Right Side Wall
  // (X = 11.55, Z = -14.5, -16.0, -17.5, Y = 0.0)
  // -------------------------------------------------------------------------
  const acGroup = new THREE.Group();
  acGroup.name = 'OutdoorACUnits';
  fixturesGroup.add(acGroup);

  const matAcBeige = new THREE.MeshStandardMaterial({ color: 0xd0cec4, roughness: 0.56, metalness: 0.22 });
  const matInsulPipe = new THREE.MeshStandardMaterial({ color: 0xe6e5df, roughness: 0.72 });

  const acZs = [-14.5, -16.0, -17.5];
  acZs.forEach((az, idx) => {
    const unit = new THREE.Group();
    unit.position.set(11.55, 0.0, az);
    acGroup.add(unit);

    // Paired concrete mounting blocks sitting strictly on ground Y = 0.0..0.12
    for (const bz of [-0.30, 0.30]) {
      addMesh(unit, new THREE.BoxGeometry(0.42, 0.12, 0.14), matPlinth, 0, 0.06, bz, { cast: true, receive: true });
    }

    // Main boxy metal condenser chassis (Y = 0.12..0.90, width 0.86m along Z, depth 0.36m along X)
    const acH = 0.78;
    const acW = 0.86;
    const acD = 0.36;
    addMesh(unit, new THREE.BoxGeometry(acD, acH, acW), matAcBeige, 0, 0.12 + acH * 0.5, 0, {
      cast: true,
      receive: true,
    });
    // Top overhanging lid plate
    addMesh(unit, new THREE.BoxGeometry(acD + 0.03, 0.03, acW + 0.03), matAcBeige, 0, 0.12 + acH + 0.015, 0, {
      cast: true,
    });

    // Recessed circular fan cavity on +X face
    const fanY = 0.12 + acH * 0.52;
    const fanZ = -0.10;
    addMesh(unit, new THREE.CylinderGeometry(0.27, 0.27, 0.03, 20), matDarkGrille, acD * 0.5 - 0.005, fanY, fanZ, {
      rotZ: Math.PI / 2,
    });

    // Spinning 3-blade fan rotor (spins around local X axis in update(time)!)
    const rotor = new THREE.Group();
    rotor.position.set(acD * 0.5 + 0.012, fanY, fanZ);
    unit.add(rotor);

    addMesh(rotor, new THREE.CylinderGeometry(0.055, 0.055, 0.025, 12), matDarkAlum, 0, 0, 0, { rotZ: Math.PI / 2 });
    const bladeGeo = new THREE.BoxGeometry(0.012, 0.22, 0.085);
    for (let b = 0; b < 3; b++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.x = (b * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(bladeGeo, matRubber);
      blade.position.set(0, 0.12, 0);
      blade.rotation.y = 0.35; // realistic aerodynamic pitch
      bladePivot.add(blade);
      rotor.add(bladePivot);
    }
    acFans.push({ rotor, speed: 4.6 + idx * 0.65, phase: idx * 1.9 });

    // Protective concentric wire grille in front of fan
    for (const r of [0.09, 0.17, 0.255]) {
      addMesh(unit, new THREE.TorusGeometry(r, 0.006, 6, 20), matDarkAlum, acD * 0.5 + 0.026, fanY, fanZ, {
        rotY: Math.PI / 2,
      });
    }
    for (let g = 0; g < 4; g++) {
      const ang = (g * Math.PI) / 4;
      addMesh(unit, new THREE.CylinderGeometry(0.005, 0.005, 0.53, 6), matDarkAlum, acD * 0.5 + 0.026, fanY, fanZ, {
        rotX: ang,
      });
    }

    // Side service valve cover box & insulated white refrigerant pipes running into right wall (X = 11.2)
    addMesh(unit, new THREE.BoxGeometry(0.14, 0.22, 0.09), matDarkAlum, -0.04, 0.34, acW * 0.5 + 0.03);
    // Horizontal pipe section back to wall (local X = -0.35 hits X = 11.20)
    addRod(unit, new THREE.Vector3(-0.04, 0.34, acW * 0.5 + 0.05), new THREE.Vector3(-0.32, 0.42, acW * 0.5 + 0.05), 0.026, matInsulPipe);
    // Vertical slim pipe duct climbing up the wall into weatherproof entry hood
    addMesh(unit, new THREE.BoxGeometry(0.06, 1.48, 0.08), matInsulPipe, -0.32, 1.16, acW * 0.5 + 0.05);
    addMesh(unit, new THREE.BoxGeometry(0.11, 0.14, 0.12), matAcBeige, -0.31, 1.92, acW * 0.5 + 0.05);
  });

  // -------------------------------------------------------------------------
  // Bicycle Parking Space (駐輪スペース: X = -8.2..-7.0, Z = -10.6..-9.6, Y = 0.12)
  // Steel wheel rack + 2 Detailed Japanese Mamachari Bicycles
  // -------------------------------------------------------------------------
  const bikeArea = new THREE.Group();
  bikeArea.name = 'BicycleParking';
  fixturesGroup.add(bikeArea);

  // Subtle white painted parking stall markings on walkway (Y = 0.123)
  const matPaintWhite = new THREE.MeshStandardMaterial({ color: 0xe6e6e2, roughness: 0.78 });
  addMesh(bikeArea, new THREE.BoxGeometry(1.36, 0.005, 0.045), matPaintWhite, -7.60, K.walkwayY + 0.003, -9.58);
  addMesh(bikeArea, new THREE.BoxGeometry(0.045, 0.005, 1.12), matPaintWhite, -8.26, K.walkwayY + 0.003, -10.14);
  addMesh(bikeArea, new THREE.BoxGeometry(0.045, 0.005, 1.12), matPaintWhite, -6.94, K.walkwayY + 0.003, -10.14);

  // Galvanized steel wheel rack bolted to walkway at Z = -10.58
  addMesh(bikeArea, new THREE.BoxGeometry(1.22, 0.025, 0.08), matSilverAlum, -7.60, K.walkwayY + 0.013, -10.62);
  for (const rx of [-7.92, -7.28]) {
    // Paired wheel-slot steel hoops
    for (const dx of [-0.045, 0.045]) {
      addRod(
        bikeArea,
        new THREE.Vector3(rx + dx, K.walkwayY + 0.02, -10.62),
        new THREE.Vector3(rx + dx, K.walkwayY + 0.30, -10.42),
        0.011,
        matSilverAlum
      );
      addRod(
        bikeArea,
        new THREE.Vector3(rx + dx, K.walkwayY + 0.30, -10.42),
        new THREE.Vector3(rx + dx, K.walkwayY + 0.02, -10.30),
        0.011,
        matSilverAlum
      );
    }
  }

  /**
   * Build a detailed Japanese Mamachari bicycle resting strictly at local Y = 0.0.
   * Front wheel points toward -Z (into the rack), rear wheel toward +Z.
   */
  function buildMamachari(bx, bz, rotY, frameColorHex, basketColorHex = 0x2c3035) {
    const bike = new THREE.Group();
    bike.position.set(bx, K.walkwayY, bz);
    bike.rotation.y = rotY;
    bikeArea.add(bike);

    const matFrame = new THREE.MeshStandardMaterial({ color: frameColorHex, roughness: 0.28, metalness: 0.45 });
    const matBasket = new THREE.MeshStandardMaterial({ color: basketColorHex, roughness: 0.55, metalness: 0.45 });
    const matSaddle = new THREE.MeshStandardMaterial({ color: 0x3b2820, roughness: 0.65 });
    const matReflector = new THREE.MeshStandardMaterial({
      color: 0xcc1111,
      emissive: new THREE.Color(0x990000),
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });

    const wheelR = 0.31; // outer radius including tire ~0.335m
    const tireTube = 0.025;
    const axleY = wheelR + tireTube; // 0.335m -> tire bottom touches Y = 0.0 exactly!
    const frontZ = -0.52;
    const rearZ = 0.52;
    const bbPos = new THREE.Vector3(0, 0.31, 0.10); // bottom bracket
    const headTop = new THREE.Vector3(0, 0.80, -0.34);
    const headBot = new THREE.Vector3(0, 0.64, -0.38);
    const seatTop = new THREE.Vector3(0, 0.76, 0.22);
    const rearAxle = new THREE.Vector3(0, axleY, rearZ);
    const frontAxle = new THREE.Vector3(0, axleY, frontZ);

    // Wheels (front & rear): rubber tire + silver rim + hub + spokes + curved fender
    for (const wz of [frontZ, rearZ]) {
      // Rubber tire
      addMesh(bike, new THREE.TorusGeometry(wheelR, tireTube, 8, 22), matRubber, 0, axleY, wz, {
        rotY: Math.PI / 2,
        cast: true,
      });
      // Alloy rim
      addMesh(bike, new THREE.TorusGeometry(wheelR - 0.022, 0.011, 6, 22), matStainless, 0, axleY, wz, {
        rotY: Math.PI / 2,
      });
      // Hub
      addMesh(bike, new THREE.CylinderGeometry(0.022, 0.022, 0.085, 10), matStainless, 0, axleY, wz, {
        rotZ: Math.PI / 2,
      });
      // Radial spokes (8 clean criss-cross spokes)
      for (let s = 0; s < 8; s++) {
        const ang = (s * Math.PI) / 8;
        addMesh(bike, new THREE.CylinderGeometry(0.003, 0.003, (wheelR - 0.02) * 2, 4), matSilverAlum, 0, axleY, wz, {
          rotX: ang,
        });
      }
      // Curved painted mudguard / fender over upper arc of wheel
      const fenderArc = new THREE.TorusGeometry(wheelR + 0.042, 0.018, 6, 14, Math.PI * 0.92);
      const fender = new THREE.Mesh(fenderArc, matFrame);
      fender.position.set(0, axleY, wz);
      fender.rotation.y = Math.PI / 2;
      fender.rotation.z = wz < 0 ? 0.12 : 0.22;
      bike.add(fender);
    }

    // Iconic Curved Step-Through Mamachari U-Frame
    const midStepLow = new THREE.Vector3(0, 0.36, -0.14);
    const midStepHigh = new THREE.Vector3(0, 0.44, -0.18);
    // Head tube
    addRod(bike, headBot, headTop, 0.018, matFrame, { cast: true });
    // Dual curved step-through downtubes
    addRod(bike, headBot, midStepLow, 0.016, matFrame, { cast: true });
    addRod(bike, midStepLow, bbPos, 0.016, matFrame, { cast: true });
    addRod(bike, headTop.clone().lerp(headBot, 0.3), midStepHigh, 0.012, matFrame);
    addRod(bike, midStepHigh, new THREE.Vector3(0, 0.44, 0.14), 0.012, matFrame);
    // Seat tube
    addRod(bike, bbPos, seatTop, 0.016, matFrame, { cast: true });
    // Rear stays (chainstays & seatstays)
    for (const side of [-0.045, 0.045]) {
      const rAx = new THREE.Vector3(side, axleY, rearZ);
      addRod(bike, new THREE.Vector3(side * 0.5, bbPos.y, bbPos.z), rAx, 0.010, matFrame);
      addRod(bike, new THREE.Vector3(side * 0.4, seatTop.y - 0.06, seatTop.z), rAx, 0.010, matFrame);
      // Front fork legs
      addRod(bike, new THREE.Vector3(side * 0.65, headBot.y, headBot.z), new THREE.Vector3(side, axleY, frontZ), 0.011, matFrame);
    }

    // Chain guard cover & pedals
    addMesh(bike, new THREE.BoxGeometry(0.032, 0.14, 0.44), matSilverAlum, 0.048, 0.32, 0.30);
    addMesh(bike, new THREE.BoxGeometry(0.18, 0.025, 0.07), matRubber, 0, 0.24, 0.10);

    // Chrome Seatpost & Wide Cushioned Mamachari Saddle
    const saddlePos = new THREE.Vector3(0, 0.87, 0.25);
    addRod(bike, seatTop, saddlePos, 0.012, matStainless);
    addMesh(bike, new THREE.BoxGeometry(0.19, 0.06, 0.24), matSaddle, 0, 0.89, 0.26, { cast: true });

    // Stem & Swept-Back Mamachari Handlebars + Rubber Grips
    const stemTop = new THREE.Vector3(0, 0.96, -0.32);
    addRod(bike, headTop, stemTop, 0.012, matStainless);
    for (const side of [-1, 1]) {
      const barMid = new THREE.Vector3(side * 0.21, 0.98, -0.30);
      const gripEnd = new THREE.Vector3(side * 0.26, 0.97, -0.17);
      addRod(bike, stemTop, barMid, 0.011, matStainless);
      addRod(bike, barMid, gripEnd, 0.014, matRubber);
    }

    // Front Wire Mesh Basket mounted over front wheel!
    const bkY = 0.78;
    const bkZ = -0.50;
    const bkW = 0.32;
    const bkH = 0.22;
    const bkD = 0.24;
    // Bottom tray + rim hoops + vertical wire bars
    addMesh(bike, new THREE.BoxGeometry(bkW, 0.014, bkD), matBasket, 0, bkY - bkH * 0.5, bkZ);
    for (const ry of [bkY - bkH * 0.5, bkY, bkY + bkH * 0.5]) {
      addMesh(bike, new THREE.BoxGeometry(bkW, 0.010, 0.010), matBasket, 0, ry, bkZ - bkD * 0.5);
      addMesh(bike, new THREE.BoxGeometry(bkW, 0.010, 0.010), matBasket, 0, ry, bkZ + bkD * 0.5);
      addMesh(bike, new THREE.BoxGeometry(0.010, 0.010, bkD), matBasket, -bkW * 0.5, ry, bkZ);
      addMesh(bike, new THREE.BoxGeometry(0.010, 0.010, bkD), matBasket, bkW * 0.5, ry, bkZ);
    }
    for (let i = -2; i <= 2; i++) {
      const wx = i * 0.075;
      addMesh(bike, new THREE.BoxGeometry(0.008, bkH, 0.008), matBasket, wx, bkY, bkZ - bkD * 0.5);
      addMesh(bike, new THREE.BoxGeometry(0.008, bkH, 0.008), matBasket, wx, bkY, bkZ + bkD * 0.5);
    }
    // Basket support struts down to front axle
    for (const side of [-0.08, 0.08]) {
      addRod(bike, new THREE.Vector3(side, bkY - bkH * 0.5, bkZ), new THREE.Vector3(side * 0.6, axleY, frontZ), 0.007, matSilverAlum);
    }
    // Front dynamo headlight
    addMesh(bike, new THREE.CylinderGeometry(0.028, 0.022, 0.06, 10), matStainless, 0.05, 0.61, -0.45, { rotX: Math.PI / 2 });

    // Chrome Rear Luggage Rack (荷台)
    const rackY = 0.72;
    addMesh(bike, new THREE.BoxGeometry(0.18, 0.016, 0.42), matStainless, 0, rackY, 0.52);
    for (const side of [-0.08, 0.08]) {
      addRod(bike, new THREE.Vector3(side, rackY, 0.68), new THREE.Vector3(side * 0.6, axleY, rearZ), 0.008, matStainless);
      addRod(bike, new THREE.Vector3(side, rackY, 0.34), new THREE.Vector3(side * 0.5, seatTop.y - 0.05, seatTop.z), 0.008, matStainless);
    }

    // Dual-Leg Rear Kickstand (両立スタンド) resting flush on Y = 0.0
    for (const side of [-0.11, 0.11]) {
      addRod(bike, new THREE.Vector3(side * 0.45, axleY, rearZ), new THREE.Vector3(side, 0.01, rearZ + 0.14), 0.009, matSilverAlum);
    }
    addRod(bike, new THREE.Vector3(-0.11, 0.01, rearZ + 0.14), new THREE.Vector3(0.11, 0.01, rearZ + 0.14), 0.009, matSilverAlum);

    // Ruby-Red Rear Reflector on rear fender/rack
    addMesh(bike, new THREE.CylinderGeometry(0.024, 0.024, 0.016, 12), matReflector, 0, 0.56, rearZ + 0.35, {
      rotX: Math.PI / 2,
    });
  }

  // Park 2 Mamachari bicycles cleanly in the rack (wheels inside slots at Z ≈ -10.50)
  buildMamachari(-7.91, -10.02, 0.05, 0xc8d8de, 0x2a2e33);
  buildMamachari(-7.29, -9.98, -0.07, 0x26483e, 0x3b3530);

  // =========================================================================
  // Update Loop (Spinning AC Condenser Fans + Subtle Living Micro-Details)
  // =========================================================================
  function update(time) {
    for (const fan of acFans) {
      fan.rotor.rotation.x = time * fan.speed + fan.phase;
    }
    for (const led of animatedLeds) {
      led.mat.emissiveIntensity = led.base + Math.sin(time * led.freq) * led.amp;
    }
  }

  return { group, update };
}
