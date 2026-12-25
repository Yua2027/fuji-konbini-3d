import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

/**
 * Helper to resolve a texture whether passed directly as a THREE.Texture or inside { map }.
 */
function resolveMap(texEntry) {
  if (!texEntry) return null;
  if (texEntry.isTexture) return texEntry;
  if (texEntry.map && texEntry.map.isTexture) return texEntry.map;
  return null;
}

/**
 * Builds an extruded side-profile mesh centered on X = 0.
 * Shape coordinates: (u = localZ, v = localY), where -Z is front and +Z is rear.
 */
function createProfileMesh(shape, totalWidth, bevelSize, material) {
  const depth = Math.max(0.02, totalWidth - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 4,
    curveSegments: 20,
  });
  // Center extruded thickness along Z, then rotate -90 deg around Y so:
  // shape X (localZ) -> +Z, shape Y -> +Y, extrude Z -> -X (symmetric around X = 0)
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates a detailed automotive wheel & tire with center at (0, 0, 0).
 * Mount at Y = radius so tire bottom touches Y = 0.0 precisely.
 */
function createWheel(radius, width, spokeCount, isLeft, mats) {
  const wheel = new THREE.Group();

  // Main rubber tread barrel
  const treadGeo = new THREE.CylinderGeometry(radius, radius, width * 0.78, 28);
  treadGeo.rotateZ(Math.PI / 2);
  const tread = new THREE.Mesh(treadGeo, mats.tireRubber);
  tread.castShadow = true;
  tread.receiveShadow = true;
  wheel.add(tread);

  // Rounded tire shoulders (outer & inner sidewalls)
  const shoulderTube = Math.min(0.044, width * 0.24);
  const shoulderR = radius - shoulderTube;
  const sidewallGeo = new THREE.TorusGeometry(shoulderR, shoulderTube, 10, 28);
  sidewallGeo.rotateY(Math.PI / 2);

  const outerSidewall = new THREE.Mesh(sidewallGeo, mats.tireRubber);
  outerSidewall.position.x = width * 0.5 - shoulderTube;
  wheel.add(outerSidewall);

  const innerSidewall = new THREE.Mesh(sidewallGeo, mats.tireRubber);
  innerSidewall.position.x = -(width * 0.5 - shoulderTube);
  wheel.add(innerSidewall);

  // Dark inner tire carcass / brake rotor housing
  const rimR = radius * 0.62;
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 0.66, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, mats.darkMetal);
  wheel.add(barrel);

  // Brake rotor disc visible behind spokes
  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.82, rimR * 0.82, 0.022, 20);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, mats.brakeDisc);
  rotor.position.x = width * 0.14;
  wheel.add(rotor);

  // Outer alloy rim lip
  const rimLipGeo = new THREE.TorusGeometry(rimR, 0.016, 8, 24);
  rimLipGeo.rotateY(Math.PI / 2);
  const rimLip = new THREE.Mesh(rimLipGeo, mats.alloyRim);
  rimLip.position.x = width * 0.41;
  wheel.add(rimLip);

  // Center hub cap
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.26, rimR * 0.29, 0.045, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, mats.alloyRim);
  hub.position.x = width * 0.38;
  wheel.add(hub);

  const capGeo = new THREE.CylinderGeometry(rimR * 0.13, rimR * 0.13, 0.052, 12);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, mats.darkTrim);
  cap.position.x = width * 0.385;
  wheel.add(cap);

  // Multi-spoke alloy blades
  const spokeLen = rimR * 0.82;
  const spokeGeo = new THREE.BoxGeometry(0.024, spokeLen, 0.026);
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, mats.alloyRim);
    const midR = rimR * 0.54;
    spoke.position.set(width * 0.37, Math.cos(angle) * midR, Math.sin(angle) * midR);
    spoke.rotation.x = -angle;
    wheel.add(spoke);
  }

  // Flip left wheels 180 deg around Y so alloy face always points outward
  if (isLeft) {
    wheel.rotation.y = Math.PI;
  }

  return wheel;
}

/**
 * Adds a thin box pillar/strut connecting two 3D points.
 */
function createPillar(pA, pB, thicknessX, thicknessZ, material) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  const geo = new THREE.BoxGeometry(thicknessX, len, thicknessZ);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.addVectors(pA, pB).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates a framed Japanese license plate (330mm x 165mm).
 */
function createLicensePlate(texMap, fallbackColor) {
  const plateGroup = new THREE.Group();
  const frameGeo = new THREE.BoxGeometry(0.35, 0.185, 0.016);
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.65,
    metalness: 0.3,
  });
  const frame = new THREE.Mesh(frameGeo, frameMat);
  plateGroup.add(frame);

  const faceGeo = new THREE.PlaneGeometry(0.33, 0.165);
  const faceMat = new THREE.MeshStandardMaterial({
    color: texMap ? 0xffffff : fallbackColor,
    map: texMap || null,
    roughness: 0.36,
    metalness: 0.1,
  });
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.position.z = 0.009;
  plateGroup.add(face);

  return plateGroup;
}

/**
 * Builds Vehicle 1: White Japanese Kei Box Car (Honda N-BOX / Daihatsu Tanto silhouette)
 * Dimensions: L = 3.39m, W = 1.48m, H = 1.78m.
 * Local -Z = Front, Local +Z = Rear. Tires strictly touch Y = 0.0.
 */
function buildKeiBoxCar(spec, textures, sharedMats) {
  const car = new THREE.Group();
  car.name = spec.id || 'kei_box';

  const W = 1.48;
  const wheelR = 0.27;
  const wheelW = 0.155;
  const frontAxleZ = -1.08;
  const rearAxleZ = 1.14;
  const trackX = W * 0.5 - 0.088; // 0.652 -> outer tire flush inside body

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.color ?? 0xeaecef,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    roughness: 0.25,
    metalness: 0.12,
  });

  // 1. Sculpted Lower Body Profile with genuine wheel-arch cutouts
  // Local Z spans -1.695 (front) to +1.695 (rear), beltline around Y = 0.98
  const archR = wheelR + 0.052;
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-1.62, 0.21);
  // Front lower chin -> front wheel arch
  lowerShape.lineTo(frontAxleZ - archR, 0.21);
  lowerShape.absarc(frontAxleZ, wheelR, archR, Math.PI + 0.18, -0.18, true);
  // Side sill -> rear wheel arch
  lowerShape.lineTo(rearAxleZ - archR, 0.21);
  lowerShape.absarc(rearAxleZ, wheelR, archR, Math.PI + 0.18, -0.18, true);
  // Rear bumper lower edge -> vertical rear tailgate up to beltline
  lowerShape.lineTo(1.64, 0.23);
  lowerShape.quadraticCurveTo(1.695, 0.26, 1.695, 0.42);
  lowerShape.lineTo(1.685, 0.99);
  // Crisp kei beltline forward to windshield cowl
  lowerShape.lineTo(-0.96, 0.97);
  // Short stubby sloped kei hood
  lowerShape.quadraticCurveTo(-1.38, 0.93, -1.64, 0.79);
  lowerShape.quadraticCurveTo(-1.695, 0.72, -1.695, 0.45);
  lowerShape.quadraticCurveTo(-1.695, 0.23, -1.62, 0.21);

  const lowerBody = createProfileMesh(lowerShape, W, 0.045, paintMat);
  car.add(lowerBody);

  // Dark inner chassis & recessed wheel-well core so arches have solid dark backing
  const chassisCore = new THREE.Mesh(
    new THREE.BoxGeometry(W - 0.46, 0.66, 3.16),
    sharedMats.darkChassis
  );
  chassisCore.position.set(0, 0.56, 0.02);
  car.add(chassisCore);

  // Subtle black wheel-arch inner liners (upper half-cylinder arch along +Y)
  for (const az of [frontAxleZ, rearAxleZ]) {
    const wellGeo = new THREE.CylinderGeometry(archR - 0.008, archR - 0.008, W - 0.10, 20, 1, true, 0, Math.PI);
    wellGeo.rotateZ(Math.PI / 2);
    const well = new THREE.Mesh(wellGeo, sharedMats.darkWheelWell);
    well.position.set(0, wheelR, az);
    car.add(well);
  }

  // 2. Sculpted Roof Panel (tall boxy N-BOX crown, height = 1.78m, subtle tumblehome)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.62, 1.67);
  roofShape.quadraticCurveTo(0.45, 1.78, 1.50, 1.74);
  roofShape.quadraticCurveTo(1.61, 1.72, 1.63, 1.65);
  roofShape.lineTo(1.56, 1.62);
  roofShape.lineTo(-0.64, 1.62);
  roofShape.closePath();
  const roofMesh = createProfileMesh(roofShape, W - 0.16, 0.04, paintMat);
  car.add(roofMesh);

  // Subtle roof drip rails & shark-fin antenna
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 1.98), sharedMats.darkTrim);
    rail.position.set(sx * 0.54, 1.745, 0.45);
    car.add(rail);
  }
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.08, 0);
  finShape.lineTo(0.08, 0);
  finShape.lineTo(0.06, 0.065);
  finShape.quadraticCurveTo(-0.01, 0.055, -0.08, 0);
  const fin = createProfileMesh(finShape, 0.035, 0.004, paintMat);
  fin.position.set(0, 1.73, 1.18);
  car.add(fin);

  // 3. Cabin Pillars (A, B, C, D) with slight inward taper (tumblehome)
  for (const sx of [-1, 1]) {
    // A-pillar (steep raked kei windshield)
    car.add(createPillar(
      new THREE.Vector3(sx * 0.67, 0.96, -0.96),
      new THREE.Vector3(sx * 0.61, 1.66, -0.60),
      0.065, 0.08, paintMat
    ));
    // Front mini-quarter sub-pillar
    car.add(createPillar(
      new THREE.Vector3(sx * 0.68, 0.96, -0.76),
      new THREE.Vector3(sx * 0.63, 1.56, -0.58),
      0.032, 0.036, sharedMats.glossBlack
    ));
    // B-pillar (blacked-out between front & sliding doors)
    car.add(createPillar(
      new THREE.Vector3(sx * 0.685, 0.96, 0.06),
      new THREE.Vector3(sx * 0.625, 1.68, 0.06),
      0.045, 0.095, sharedMats.glossBlack
    ));
    // C-pillar (sliding door rear edge)
    car.add(createPillar(
      new THREE.Vector3(sx * 0.685, 0.96, 1.02),
      new THREE.Vector3(sx * 0.625, 1.68, 1.02),
      0.045, 0.085, sharedMats.glossBlack
    ));
    // D-pillar (painted wide rear corner pillar)
    car.add(createPillar(
      new THREE.Vector3(sx * 0.675, 0.96, 1.58),
      new THREE.Vector3(sx * 0.61, 1.67, 1.54),
      0.075, 0.14, paintMat
    ));
  }

  // 4. Visible Dark Interior Silhouette (RHD Japanese kei cabin)
  const interiorGroup = new THREE.Group();
  // Cabin floor & inner lower lining
  const cabinTub = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.42, 2.38), sharedMats.interiorDark);
  cabinTub.position.set(0, 0.80, 0.25);
  interiorGroup.add(cabinTub);

  // Dashboard
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 0.42), sharedMats.interiorDark);
  dash.position.set(0, 1.04, -0.66);
  interiorGroup.add(dash);

  // Faint instrument gauge backlight glow
  const gaugeGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.07),
    new THREE.MeshBasicMaterial({ color: 0x89c4f4 })
  );
  gaugeGlow.position.set(0.32, 1.13, -0.44);
  interiorGroup.add(gaugeGlow);

  // Steering wheel on RIGHT side (RHD Japan: +X when facing -Z)
  const steeringWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.145, 0.018, 8, 18),
    sharedMats.interiorDark
  );
  steeringWheel.position.set(0.32, 1.15, -0.44);
  steeringWheel.rotation.x = 0.42;
  interiorGroup.add(steeringWheel);

  // Interior rearview mirror
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.055, 0.03), sharedMats.darkTrim);
  rvMirror.position.set(0, 1.52, -0.52);
  interiorGroup.add(rvMirror);

  // 2 front seats + headrests
  for (const sx of [-0.31, 0.31]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.14), sharedMats.interiorSeat);
    seatBack.position.set(sx, 1.14, -0.02);
    seatBack.rotation.x = -0.14;
    interiorGroup.add(seatBack);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.19, 0.11), sharedMats.interiorSeat);
    headrest.position.set(sx, 1.47, 0.03);
    interiorGroup.add(headrest);
  }
  // Rear bench seat & headrests
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.48, 0.16), sharedMats.interiorSeat);
  rearBench.position.set(0, 1.14, 0.96);
  rearBench.rotation.x = -0.12;
  interiorGroup.add(rearBench);
  for (const sx of [-0.34, 0.34]) {
    const rHead = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.16, 0.10), sharedMats.interiorSeat);
    rHead.position.set(sx, 1.44, 1.00);
    interiorGroup.add(rHead);
  }
  car.add(interiorGroup);

  // 5. Tinted Glossy Windows (Windshield, Side Windows, Rear Hatch Glass)
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.78), sharedMats.tintedGlass);
  windshield.position.set(0, 1.31, -0.785);
  windshield.rotation.x = -0.46; // raked smoothly along A-pillars
  windshield.rotation.y = Math.PI; // normal facing -Z (outward front)
  car.add(windshield);

  // Side windows (tilted slightly inward matching tumblehome)
  for (const sx of [-1, 1]) {
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.67), sharedMats.tintedGlass);
    sideGlass.position.set(sx * 0.648, 1.32, 0.38);
    sideGlass.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    sideGlass.rotation.order = 'YXZ';
    sideGlass.rotation.x = -0.095;
    car.add(sideGlass);
  }

  // Rear vertical hatch glass
  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.62), sharedMats.tintedGlass);
  rearGlass.position.set(0, 1.33, 1.62);
  rearGlass.rotation.x = -0.07;
  car.add(rearGlass);

  // 6. Front & Rear Bumpers, Grille, Mirrors, Wipers, Handles, Sliding Track
  // Front gloss-black grille & chrome slats
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.05), sharedMats.glossBlack);
  grilleRecess.position.set(0, 0.72, -1.685);
  car.add(grilleRecess);

  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.022, 0.065), sharedMats.chrome);
    slat.position.set(0, 0.64 + i * 0.075, -1.69);
    car.add(slat);
  }
  const frontEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.03), sharedMats.chrome);
  frontEmblem.position.set(0, 0.72, -1.708);
  car.add(frontEmblem);

  // Lower front air intake mesh
  const lowerAirDam = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.05), sharedMats.darkTrim);
  lowerAirDam.position.set(0, 0.33, -1.685);
  car.add(lowerAirDam);

  // Front & rear bumper rub strips / accents
  const rearLowerTrim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.11, 0.05), sharedMats.darkTrim);
  rearLowerTrim.position.set(0, 0.26, 1.685);
  car.add(rearLowerTrim);

  // Rear chrome tailgate garnish strip
  const rearGarnish = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.055, 0.035), sharedMats.chrome);
  rearGarnish.position.set(0, 0.94, 1.692);
  car.add(rearGarnish);

  // Side wing mirrors
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.05), sharedMats.darkTrim);
    stalk.position.set(sx * 0.74, 1.01, -0.74);
    car.add(stalk);

    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.115, 0.095), paintMat);
    mirrorHousing.position.set(sx * 0.805, 1.045, -0.74);
    mirrorHousing.castShadow = true;
    car.add(mirrorHousing);

    // Side sliding door rail groove (iconic kei van detail)
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.022, 0.56), sharedMats.darkTrim);
    track.position.set(sx * 0.742, 0.92, 1.28);
    car.add(track);

    // Front & rear sliding door handles (grouped near B-pillar)
    for (const hz of [-0.08, 0.24]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.034, 0.145), sharedMats.chrome);
      handle.position.set(sx * 0.745, 0.86, hz);
      car.add(handle);
    }
  }

  // Windshield wipers (2 front + 1 rear)
  for (const wx of [-0.26, 0.22]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.016, 0.018), sharedMats.darkTrim);
    wiper.position.set(wx, 0.99, -0.95);
    wiper.rotation.z = 0.12;
    car.add(wiper);
  }
  const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.016, 0.02), sharedMats.darkTrim);
  rearWiper.position.set(0.06, 1.05, 1.665);
  rearWiper.rotation.z = 0.06;
  car.add(rearWiper);

  // 7. Yellow Japanese Kei License Plates + Rear Plate Lamp
  const yellowTex = resolveMap(textures?.licensePlateYellow);
  const frontPlate = createLicensePlate(yellowTex, 0xf2c922);
  frontPlate.position.set(0, 0.36, -1.706);
  frontPlate.rotation.y = Math.PI;
  car.add(frontPlate);

  const rearPlate = createLicensePlate(yellowTex, 0xf2c922);
  rearPlate.position.set(0, 0.58, 1.702);
  car.add(rearPlate);

  // Warm-white rear license plate lamp glow bar right above rear plate
  const plateLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.016, 0.024),
    new THREE.MeshStandardMaterial({
      color: 0xfff8e8,
      emissive: 0xffeacc,
      emissiveIntensity: 3.0,
      roughness: 0.2,
    })
  );
  plateLamp.position.set(0, 0.695, 1.70);
  car.add(plateLamp);

  // 8. 4 Detailed Wheels strictly touching Y = 0.0 (center at Y = wheelR)
  const wheelCoords = [
    [-trackX, wheelR, frontAxleZ, true],
    [trackX, wheelR, frontAxleZ, false],
    [-trackX, wheelR, rearAxleZ, true],
    [trackX, wheelR, rearAxleZ, false],
  ];
  for (const [wx, wy, wz, isLeft] of wheelCoords) {
    const wMesh = createWheel(wheelR, wheelW, 6, isLeft, sharedMats);
    wMesh.position.set(wx, wy, wz);
    car.add(wMesh);
  }

  // 9. Active HDR Lights
  const carLights = [];
  const headOn = spec.headlightsOn !== false;
  const tailOn = spec.taillightsOn !== false;

  const headLensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff4dd,
    emissiveIntensity: headOn ? 3.0 : 0.0,
    roughness: 0.1,
    metalness: 0.1,
    toneMapped: false,
  });
  const amberMarkerMat = new THREE.MeshStandardMaterial({
    color: 0xffaa33,
    emissive: 0xff8811,
    emissiveIntensity: headOn ? 2.0 : 0.0,
    roughness: 0.2,
    toneMapped: false,
  });
  const tailBarMat = new THREE.MeshStandardMaterial({
    color: 0xff3020,
    emissive: 0xff1810,
    emissiveIntensity: tailOn ? 3.2 : 0.0,
    roughness: 0.12,
    metalness: 0.1,
    toneMapped: false,
  });

  // Front headlights (tall boxy N-BOX headlamp clusters)
  for (const sx of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), sharedMats.glossBlack);
    housing.position.set(sx * 0.54, 0.73, -1.665);
    car.add(housing);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.03), headLensMat);
    lens.position.set(sx * 0.53, 0.73, -1.698);
    car.add(lens);

    const cornerAmber = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.08), amberMarkerMat);
    cornerAmber.position.set(sx * 0.675, 0.73, -1.64);
    car.add(cornerAmber);
  }

  // Forward SpotLight illuminating concrete walkway/curb ahead
  if (headOn) {
    const headSpot = new THREE.SpotLight(0xfff1d6, 2.4, 10.0, 0.68, 0.76, 2.0);
    headSpot.position.set(0, 0.70, -1.78);
    headSpot.castShadow = false;
    const headTarget = new THREE.Object3D();
    headTarget.position.set(0, 0.0, -5.6);
    car.add(headTarget);
    headSpot.target = headTarget;
    car.add(headSpot);
    carLights.push({ light: headSpot, baseIntensity: 2.4, type: 'headlight' });
  }

  // Rear tall vertical LED taillight bars + amber turn corners + high-mount 3rd brake light
  for (const sx of [-1, 1]) {
    const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.06), sharedMats.glossBlack);
    tailHousing.position.set(sx * 0.65, 1.24, 1.665);
    car.add(tailHousing);

    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.44, 0.035), tailBarMat);
    tailBar.position.set(sx * 0.655, 1.29, 1.692);
    car.add(tailBar);

    const turnCorner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.035), amberMarkerMat);
    turnCorner.position.set(sx * 0.655, 1.01, 1.692);
    car.add(turnCorner);

    // Lower bumper red reflector strip
    const reflector = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.03, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xaa1111,
        emissive: 0x440404,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      })
    );
    reflector.position.set(sx * 0.52, 0.34, 1.698);
    car.add(reflector);
  }

  // 3rd high-mount brake light strip
  const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.025), tailBarMat);
  thirdBrake.position.set(0, 1.61, 1.645);
  car.add(thirdBrake);

  // Downward-aimed rear red SpotLight positioned behind bumper so ZERO red light bleeds
  // onto the white tailgate while the wet parking asphalt behind the car glows rich crimson
  if (tailOn) {
    const tailSpot = new THREE.SpotLight(0xff1c14, 1.6, 4.5, 0.85, 0.85, 2.0);
    tailSpot.position.set(0, 0.48, 1.85);
    tailSpot.castShadow = false;
    const tailTarget = new THREE.Object3D();
    tailTarget.position.set(0, 0.0, 3.2);
    car.add(tailTarget);
    tailSpot.target = tailTarget;
    car.add(tailSpot);
    carLights.push({ light: tailSpot, baseIntensity: 1.6, type: 'taillight' });
  }

  car.position.set(spec.x, LAYOUT.groundY, spec.z);
  car.rotation.y = spec.rotY;

  return { car, carLights };
}

/**
 * Builds Vehicle 2: Dark Metallic Compact Hatchback (Toyota Yaris / Honda Fit silhouette)
 * Dimensions: L = 3.95m, W = 1.69m, H = 1.49m.
 * Local -Z = Front, Local +Z = Rear. Tires strictly touch Y = 0.0.
 */
function buildCompactHatchback(spec, textures, sharedMats) {
  const car = new THREE.Group();
  car.name = spec.id || 'compact_hatch';

  const W = 1.69;
  const wheelR = 0.305;
  const wheelW = 0.195;
  const frontAxleZ = -1.24;
  const rearAxleZ = 1.30;
  const trackX = W * 0.5 - 0.105; // 0.74 -> outer tire flush inside body

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c2330,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    roughness: 0.22,
    metalness: 0.65,
  });

  // 1. Sleek Aerodynamic Lower Body Profile with wheel-arch cutouts & smoothly rounded nose
  // Note: bevelSize expands profile by +0.06 in YZ, so core contour sits slightly inset
  const archR = wheelR + 0.055;
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-1.79, 0.21);
  lowerShape.lineTo(frontAxleZ - archR, 0.21);
  lowerShape.absarc(frontAxleZ, wheelR, archR, Math.PI + 0.22, -0.22, true);
  lowerShape.lineTo(rearAxleZ - archR, 0.21);
  lowerShape.absarc(rearAxleZ, wheelR, archR, Math.PI + 0.22, -0.22, true);
  lowerShape.lineTo(1.83, 0.26);
  lowerShape.quadraticCurveTo(1.92, 0.31, 1.92, 0.52);
  lowerShape.quadraticCurveTo(1.91, 0.78, 1.83, 0.96);
  // Subtle rising athletic shoulder beltline from hood cowl to rear quarter
  lowerShape.lineTo(-0.95, 0.86);
  // Smoothly tapered, rounded Yaris/Fit aerodynamic hood & nose bumper transition
  lowerShape.bezierCurveTo(-1.38, 0.82, -1.70, 0.72, -1.86, 0.58);
  lowerShape.quadraticCurveTo(-1.92, 0.50, -1.91, 0.36);
  lowerShape.quadraticCurveTo(-1.90, 0.23, -1.79, 0.21);

  const lowerBody = createProfileMesh(lowerShape, W, 0.06, paintMat);
  car.add(lowerBody);

  // Dark inner chassis & recessed wheel-well backing
  const chassisCore = new THREE.Mesh(
    new THREE.BoxGeometry(W - 0.52, 0.58, 3.58),
    sharedMats.darkChassis
  );
  chassisCore.position.set(0, 0.52, 0.02);
  car.add(chassisCore);

  for (const az of [frontAxleZ, rearAxleZ]) {
    const wellGeo = new THREE.CylinderGeometry(archR - 0.008, archR - 0.008, W - 0.12, 20, 1, true, 0, Math.PI);
    wellGeo.rotateZ(Math.PI / 2);
    const well = new THREE.Mesh(wellGeo, sharedMats.darkWheelWell);
    well.position.set(0, wheelR, az);
    car.add(well);
  }

  // 2. Curved Aerodynamic Hatchback Roofline + Sporty Rear Roof Spoiler Lip (H = 1.49m)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.34, 1.40);
  roofShape.quadraticCurveTo(0.32, 1.50, 1.24, 1.43);
  roofShape.lineTo(1.56, 1.38);
  roofShape.lineTo(1.48, 1.33);
  roofShape.lineTo(-0.38, 1.34);
  roofShape.closePath();
  const roofMesh = createProfileMesh(roofShape, W - 0.34, 0.045, paintMat);
  car.add(roofMesh);

  // Rear spoiler lip
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.048, 0.24), paintMat);
  spoiler.position.set(0, 1.39, 1.54);
  spoiler.rotation.x = 0.14;
  spoiler.castShadow = true;
  car.add(spoiler);

  // Shark-fin antenna
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.08, 0);
  finShape.lineTo(0.08, 0);
  finShape.lineTo(0.06, 0.062);
  finShape.quadraticCurveTo(-0.01, 0.052, -0.08, 0);
  const fin = createProfileMesh(finShape, 0.036, 0.004, paintMat);
  fin.position.set(0, 1.45, 1.12);
  car.add(fin);

  // 3. Swept Greenhouse Pillars (sharply raked A-pillar, sleek B-pillar, sculpted C-pillar)
  for (const sx of [-1, 1]) {
    // Raked A-pillar
    car.add(createPillar(
      new THREE.Vector3(sx * 0.74, 0.89, -0.96),
      new THREE.Vector3(sx * 0.62, 1.39, -0.32),
      0.065, 0.085, paintMat
    ));
    // Blacked-out B-pillar
    car.add(createPillar(
      new THREE.Vector3(sx * 0.75, 0.92, 0.22),
      new THREE.Vector3(sx * 0.64, 1.44, 0.26),
      0.045, 0.095, sharedMats.glossBlack
    ));
    // Thick aerodynamic C-pillar sloping smoothly to hatch
    car.add(createPillar(
      new THREE.Vector3(sx * 0.75, 0.96, 1.42),
      new THREE.Vector3(sx * 0.62, 1.38, 1.26),
      0.085, 0.28, paintMat
    ));
    // Rear hatch outer side pillar framing
    car.add(createPillar(
      new THREE.Vector3(sx * 0.72, 0.98, 1.82),
      new THREE.Vector3(sx * 0.60, 1.37, 1.50),
      0.06, 0.09, sharedMats.glossBlack
    ));
  }

  // 4. Visible Dark Interior (RHD Japanese compact hatchback, cleanly recessed inside cabin)
  const interiorGroup = new THREE.Group();
  const cabinTub = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.34, 2.25), sharedMats.interiorDark);
  cabinTub.position.set(0, 0.74, 0.30);
  interiorGroup.add(cabinTub);

  // Dashboard recessed well behind windshield base so nothing protrudes above hood/cowl
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.16, 0.34), sharedMats.interiorDark);
  dash.position.set(0, 0.89, -0.44);
  interiorGroup.add(dash);

  // Subtle dashboard & center infotainment glow
  const infoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.095),
    new THREE.MeshBasicMaterial({ color: 0x6ea8e5 })
  );
  infoScreen.position.set(0, 1.00, -0.27);
  interiorGroup.add(infoScreen);

  // RHD Steering wheel (+X when facing -Z)
  const steeringWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.135, 0.016, 8, 18),
    sharedMats.interiorDark
  );
  steeringWheel.position.set(0.35, 1.01, -0.26);
  steeringWheel.rotation.x = 0.45;
  interiorGroup.add(steeringWheel);

  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.028), sharedMats.darkTrim);
  rvMirror.position.set(0, 1.29, -0.32);
  interiorGroup.add(rvMirror);

  for (const sx of [-0.34, 0.34]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.14), sharedMats.interiorSeat);
    seatBack.position.set(sx, 1.04, 0.06);
    seatBack.rotation.x = -0.22;
    interiorGroup.add(seatBack);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.16, 0.10), sharedMats.interiorSeat);
    headrest.position.set(sx, 1.31, 0.14);
    interiorGroup.add(headrest);
  }
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.40, 0.15), sharedMats.interiorSeat);
  rearBench.position.set(0, 1.04, 0.98);
  rearBench.rotation.x = -0.18;
  interiorGroup.add(rearBench);
  car.add(interiorGroup);

  // 5. Tinted Glossy Windows (Sharply Raked Windshield, Side Glass, Hatch Glass)
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.30, 0.84), sharedMats.tintedGlass);
  windshield.position.set(0, 1.15, -0.64);
  windshield.rotation.x = -0.92; // sleek raked hatchback windshield
  windshield.rotation.y = Math.PI;
  car.add(windshield);

  for (const sx of [-1, 1]) {
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.48), sharedMats.tintedGlass);
    sideGlass.position.set(sx * 0.695, 1.16, 0.36);
    sideGlass.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    sideGlass.rotation.order = 'YXZ';
    sideGlass.rotation.x = -0.22;
    car.add(sideGlass);
  }

  // Raked hatchback rear window
  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.56), sharedMats.tintedGlass);
  rearGlass.position.set(0, 1.18, 1.66);
  rearGlass.rotation.x = -0.68;
  car.add(rearGlass);

  // 6. Sculpted Front Fascia, Chrome Grille Accent, Mirrors, Handles, Diffuser
  // Sleek trapezoidal lower front intake grille seated flush on rounded nose
  const mainGrille = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.21, 0.045), sharedMats.glossBlack);
  mainGrille.position.set(0, 0.37, -1.96);
  car.add(mainGrille);

  // Slim upper grille slot + cohesive chrome wing accent bar & emblem
  const upperGrille = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.072, 0.045), sharedMats.glossBlack);
  upperGrille.position.set(0, 0.57, -1.935);
  upperGrille.rotation.x = 0.28;
  car.add(upperGrille);

  const chromeAccent = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.022, 0.042), sharedMats.chrome);
  chromeAccent.position.set(0, 0.60, -1.935);
  chromeAccent.rotation.x = 0.28;
  car.add(chromeAccent);

  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.02, 16), sharedMats.chrome);
  emblem.rotation.x = Math.PI / 2 + 0.22;
  emblem.position.set(0, 0.585, -1.958);
  car.add(emblem);

  // Front fog-lamp intake pockets
  for (const sx of [-1, 1]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.14, 0.045), sharedMats.darkTrim);
    pocket.position.set(sx * 0.65, 0.36, -1.93);
    pocket.rotation.y = sx * -0.24;
    car.add(pocket);
  }

  // Rear diffuser valance & chrome exhaust tip
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 0.07), sharedMats.darkTrim);
  diffuser.position.set(0, 0.28, 1.945);
  car.add(diffuser);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.14, 14), sharedMats.chrome);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0.46, 0.24, 1.95);
  car.add(exhaust);

  // Side aerodynamic mirrors, lower rocker skirts, and 4 body-colored handles
  for (const sx of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 1.82), sharedMats.darkTrim);
    skirt.position.set(sx * 0.84, 0.22, 0.03);
    car.add(skirt);

    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.036, 0.05), sharedMats.darkTrim);
    stalk.position.set(sx * 0.82, 0.93, -0.60);
    car.add(stalk);

    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.095, 0.105), paintMat);
    mirrorCap.position.set(sx * 0.89, 0.96, -0.60);
    mirrorCap.castShadow = true;
    car.add(mirrorCap);

    for (const hz of [-0.02, 0.86]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14), paintMat);
      handle.position.set(sx * 0.845, 0.85, hz);
      car.add(handle);
    }
  }

  // Recessed low-profile windshield wipers resting flush along the windshield base cowl
  for (const wx of [-0.26, 0.22]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.010, 0.012), sharedMats.darkTrim);
    wiper.position.set(wx, 0.935, -0.92);
    wiper.rotation.z = 0.06;
    car.add(wiper);
  }

  // 7. White Japanese License Plates + Rear Plate Lamp
  const whiteTex = resolveMap(textures?.licensePlateWhite);
  const frontPlate = createLicensePlate(whiteTex, 0xf2f4f6);
  frontPlate.position.set(0, 0.34, -1.985);
  frontPlate.rotation.y = Math.PI;
  car.add(frontPlate);

  const rearPlate = createLicensePlate(whiteTex, 0xf2f4f6);
  rearPlate.position.set(0, 0.56, 1.98);
  car.add(rearPlate);

  const plateLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.015, 0.024),
    new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: 0xddeeff,
      emissiveIntensity: 2.8,
      roughness: 0.2,
    })
  );
  plateLamp.position.set(0, 0.675, 1.976);
  car.add(plateLamp);

  // 8. 4 Sporty Multi-Spoke Wheels strictly touching Y = 0.0 (center at Y = wheelR)
  const wheelCoords = [
    [-trackX, wheelR, frontAxleZ, true],
    [trackX, wheelR, frontAxleZ, false],
    [-trackX, wheelR, rearAxleZ, true],
    [trackX, wheelR, rearAxleZ, false],
  ];
  for (const [wx, wy, wz, isLeft] of wheelCoords) {
    const wMesh = createWheel(wheelR, wheelW, 7, isLeft, sharedMats);
    wMesh.position.set(wx, wy, wz);
    car.add(wMesh);
  }

  // 9. Active HDR Lights (Backed-in, facing +Z toward wet lot & road!)
  const carLights = [];
  const headOn = spec.headlightsOn !== false;
  const tailOn = spec.taillightsOn !== false;

  const ledHeadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeaf4ff,
    emissiveIntensity: headOn ? 3.6 : 0.0,
    roughness: 0.08,
    metalness: 0.1,
    toneMapped: false,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf2f8ff,
    emissive: 0xdceeff,
    emissiveIntensity: headOn ? 2.6 : 0.0,
    roughness: 0.1,
    toneMapped: false,
  });
  const amberSideMat = new THREE.MeshStandardMaterial({
    color: 0xffa020,
    emissive: 0xff8008,
    emissiveIntensity: headOn ? 2.0 : 0.0,
    roughness: 0.2,
    toneMapped: false,
  });
  const rearTailMat = new THREE.MeshStandardMaterial({
    color: 0xff2818,
    emissive: 0xff1510,
    emissiveIntensity: tailOn ? 3.0 : 0.0,
    roughness: 0.12,
    toneMapped: false,
  });

  // Sleek swept-back LED projector headlamps + DRL eyebrow blades flush with rounded nose
  for (const sx of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.125, 0.10), sharedMats.glossBlack);
    housing.position.set(sx * 0.60, 0.605, -1.86);
    housing.rotation.y = sx * -0.24;
    housing.rotation.x = 0.16;
    car.add(housing);

    // Bright LED projector lens
    const projector = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.03, 16), ledHeadMat);
    projector.rotation.x = Math.PI / 2 + 0.14;
    projector.position.set(sx * 0.57, 0.60, -1.915);
    car.add(projector);

    // Sleek LED DRL accent blade wrapping upper edge of headlamp
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.024, 0.028), drlMat);
    drl.position.set(sx * 0.61, 0.65, -1.895);
    drl.rotation.y = sx * -0.24;
    drl.rotation.x = 0.16;
    car.add(drl);

    // Subtle amber side marker light tucked cleanly along outer fender wrap
    const sideMarker = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.065, 0.085), amberSideMat);
    sideMarker.position.set(sx * 0.79, 0.61, -1.76);
    car.add(sideMarker);

    // Balanced dual SpotLight beams sweeping downward across dark wet parking tarmac
    if (headOn) {
      const spot = new THREE.SpotLight(0xeaf4ff, 3.2, 13.0, 0.52, 0.78, 2.0);
      spot.position.set(sx * 0.58, 0.60, -2.02);
      spot.castShadow = false;
      const target = new THREE.Object3D();
      target.position.set(sx * 0.85, 0.0, -9.2);
      car.add(target);
      spot.target = target;
      car.add(spot);
      carLights.push({ light: spot, baseIntensity: 3.2, type: 'headlight' });
    }
  }

  // Rear wrap-around crimson LED taillights + spoiler 3rd brake strip
  for (const sx of [-1, 1]) {
    const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.10), sharedMats.glossBlack);
    tailHousing.position.set(sx * 0.62, 0.91, 1.91);
    tailHousing.rotation.y = sx * 0.16;
    car.add(tailHousing);

    const tailLed = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.095, 0.035), rearTailMat);
    tailLed.position.set(sx * 0.62, 0.92, 1.955);
    tailLed.rotation.y = sx * 0.16;
    car.add(tailLed);

    const rearAmber = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.035), amberSideMat);
    rearAmber.position.set(sx * 0.72, 0.86, 1.94);
    rearAmber.rotation.y = sx * 0.16;
    car.add(rearAmber);
  }

  const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.025, 0.025), rearTailMat);
  thirdBrake.position.set(0, 1.38, 1.66);
  car.add(thirdBrake);

  if (tailOn) {
    const tailPoint = new THREE.PointLight(0xff1510, 0.7, 3.8, 2.0);
    tailPoint.position.set(0, 0.45, 2.28);
    tailPoint.castShadow = false;
    car.add(tailPoint);
    carLights.push({ light: tailPoint, baseIntensity: 0.7, type: 'taillight' });
  }

  car.position.set(spec.x, LAYOUT.groundY, spec.z);
  car.rotation.y = spec.rotY;

  return { car, carLights };
}

/**
 * Creates all parked Japanese vehicles defined in LAYOUT.vehicles.
 * @param {object} textures - Procedural texture bundle
 * @returns {{ group: THREE.Group, lights: THREE.Light[], update: (time: number) => void }}
 */
export function createVehicles(textures = {}) {
  const group = new THREE.Group();
  group.name = 'VehiclesGroup';

  const sharedMats = {
    tireRubber: new THREE.MeshStandardMaterial({
      color: 0x16171a,
      roughness: 0.78,
      metalness: 0.04,
    }),
    alloyRim: new THREE.MeshStandardMaterial({
      color: 0xcbd1da,
      roughness: 0.24,
      metalness: 0.86,
    }),
    brakeDisc: new THREE.MeshStandardMaterial({
      color: 0x5d6169,
      roughness: 0.45,
      metalness: 0.75,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x1e2126,
      roughness: 0.55,
      metalness: 0.5,
    }),
    darkChassis: new THREE.MeshStandardMaterial({
      color: 0x0e1014,
      roughness: 0.85,
      metalness: 0.15,
    }),
    darkWheelWell: new THREE.MeshStandardMaterial({
      color: 0x0c0e12,
      roughness: 0.9,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
    darkTrim: new THREE.MeshStandardMaterial({
      color: 0x181a1f,
      roughness: 0.62,
      metalness: 0.18,
    }),
    glossBlack: new THREE.MeshStandardMaterial({
      color: 0x0d0f13,
      roughness: 0.14,
      metalness: 0.35,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xe4e8ee,
      roughness: 0.12,
      metalness: 0.94,
    }),
    tintedGlass: new THREE.MeshPhysicalMaterial({
      color: 0x0a111a,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.84,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      side: THREE.DoubleSide,
    }),
    interiorDark: new THREE.MeshStandardMaterial({
      color: 0x15171c,
      roughness: 0.9,
      metalness: 0.05,
    }),
    interiorSeat: new THREE.MeshStandardMaterial({
      color: 0x22252c,
      roughness: 0.92,
      metalness: 0.02,
    }),
  };

  const trackedLights = [];
  const lights = [];

  for (const spec of LAYOUT.vehicles) {
    let built;
    if (spec.id === 'kei_box') {
      built = buildKeiBoxCar(spec, textures, sharedMats);
    } else if (spec.id === 'compact_hatch') {
      built = buildCompactHatchback(spec, textures, sharedMats);
    } else {
      built = buildCompactHatchback(spec, textures, sharedMats);
    }

    group.add(built.car);
    for (const item of built.carLights) {
      trackedLights.push(item);
      lights.push(item.light);
    }
  }

  function update(time) {
    // Subtle realistic idle alternator micro-variation (~1.2%) on active vehicle lights
    for (let i = 0; i < trackedLights.length; i++) {
      const item = trackedLights[i];
      const ripple = 1.0 + Math.sin(time * 9.5 + i * 2.1) * 0.008 + Math.sin(time * 2.3 + i) * 0.006;
      item.light.intensity = item.baseIntensity * ripple;
    }
  }

  return { group, lights, update };
}
