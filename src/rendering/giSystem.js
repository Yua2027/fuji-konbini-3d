import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { LAYOUT } from '../config/layout.js';

/**
 * Sets up physically-based HDR Global Illumination:
 *  - Procedural HDR twilight + glowing konbini PMREM environment cube map (`scene.environment`)
 *  - RectAreaLightUniformsLib initialization
 *  - Twilight HemisphereLight + low dusk sunset DirectionalLight with 2048x2048 PCFSoft shadows
 *  - Konbini interior-to-exterior white & cobalt-blue fascia RectAreaLight GI spill
 *  - Interior fluorescent ceiling fill + warm checkout warmer bounce PointLights
 *  - Indirect wet-ground bounce GI, vending machine colored bounce, and pole-sign glow spill
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {{ isMobile?: boolean }} [perf={}]
 * @returns {{
 *   envMap: THREE.Texture,
 *   lights: object,
 *   update: (time: number) => void,
 *   dispose: () => void,
 * }}
 */
export function createGISystem(renderer, scene, perf = {}) {
  const isMobile = Boolean(perf && perf.isMobile);

  // Enable soft shadows on renderer (static shadow baking: buildings/sun/poles/parked cars don't move)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  // Initialize RectAreaLight LTC lookup tables
  RectAreaLightUniformsLib.init();

  // ---------------------------------------------------------------------------
  // 1. Procedural HDR Environment Scene -> PMREM Cube Map (IBL)
  // ---------------------------------------------------------------------------
  const envRT = buildTwilightHDREnvironment(renderer);
  const envMap = envRT.texture;
  scene.environment = envMap;
  scene.environmentIntensity = 0.42;

  // Schedule one-shot static shadow map render after PMREM generation so PMREM doesn't consume it
  renderer.shadowMap.needsUpdate = true;

  const giGroup = new THREE.Group();
  giGroup.name = 'HDR_GlobalIllumination_Rig';
  scene.add(giGroup);

  // ---------------------------------------------------------------------------
  // 2. Twilight Sky Ambient & Low Dusk Sunset Key Light
  // ---------------------------------------------------------------------------
  const hemiLight = new THREE.HemisphereLight(0x5572ba, 0x0f131b, 0.40);
  hemiLight.name = 'TwilightHemisphereLight';
  giGroup.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffa878, 0.72);
  sunLight.name = 'DuskSunsetDirectionalLight';
  sunLight.position.copy(LAYOUT.sunDirection).multiplyScalar(55).add(new THREE.Vector3(0, 0, -4));
  sunLight.target.position.set(1.5, 0.0, -5.0);
  sunLight.castShadow = true;
  const shadowMapSize = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 22;
  sunLight.shadow.camera.bottom = -22;
  sunLight.shadow.camera.near = 2.0;
  sunLight.shadow.camera.far = 140.0;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;
  giGroup.add(sunLight);
  giGroup.add(sunLight.target);

  // ---------------------------------------------------------------------------
  // 3. Konbini Interior-to-Exterior GI Spill (RectAreaLights)
  // ---------------------------------------------------------------------------
  const k = LAYOUT.konbini;
  const facadeZ = k.frontZ + 0.25; // Just outside storefront glass, facing +Z
  const fasciaY = (k.fasciaBottomY + k.fasciaTopY) * 0.5;
  const fasciaZ = k.canopyFrontZ + 0.14;

  let windowSpillLeft;
  let windowSpillRight;
  let fasciaBlueLeft;
  let fasciaBlueRight;

  if (isMobile) {
    // Merged single wide storefront panel + single wide cobalt-blue fascia strip
    // (cuts LTC shader lookups per fragment in half on mobile/iPad with identical GI area)
    const windowSpill = new THREE.RectAreaLight(0xfff6ea, 0.90, 15.0, 2.4);
    windowSpill.name = 'KonbiniWindowSpill_Merged';
    windowSpill.position.set(k.centerX, 1.68, facadeZ);
    windowSpill.lookAt(k.centerX, 1.58, facadeZ + 12.0);
    giGroup.add(windowSpill);
    windowSpillLeft = windowSpill;
    windowSpillRight = windowSpill;

    const fasciaBlue = new THREE.RectAreaLight(0x1674ff, 1.30, 17.6, 0.8);
    fasciaBlue.name = 'KonbiniFasciaBlue_Merged';
    fasciaBlue.position.set(k.centerX, fasciaY, fasciaZ);
    fasciaBlue.lookAt(k.centerX, fasciaY - 1.3, fasciaZ + 10.0);
    giGroup.add(fasciaBlue);
    fasciaBlueLeft = fasciaBlue;
    fasciaBlueRight = fasciaBlue;
  } else {
    // Two subtle horizontally-aimed storefront window spill panels (lights walkway, cars & curb
    // without blasting a white specular sheet across the parking lot asphalt)
    windowSpillLeft = new THREE.RectAreaLight(0xfff6ea, 0.85, 7.5, 2.4);
    windowSpillLeft.name = 'KonbiniWindowSpill_Left';
    windowSpillLeft.position.set(k.centerX - 4.2, 1.68, facadeZ);
    windowSpillLeft.lookAt(k.centerX - 4.2, 1.58, facadeZ + 12.0);
    giGroup.add(windowSpillLeft);

    windowSpillRight = new THREE.RectAreaLight(0xfff6ea, 0.85, 7.5, 2.4);
    windowSpillRight.name = 'KonbiniWindowSpill_Right';
    windowSpillRight.position.set(k.centerX + 4.2, 1.68, facadeZ);
    windowSpillRight.lookAt(k.centerX + 4.2, 1.58, facadeZ + 12.0);
    giGroup.add(windowSpillRight);

    // Two cobalt-blue fascia sign strips illuminating canopy soffit, sidewalk & car roofs
    fasciaBlueLeft = new THREE.RectAreaLight(0x1674ff, 1.25, 8.8, 0.8);
    fasciaBlueLeft.name = 'KonbiniFasciaBlue_Left';
    fasciaBlueLeft.position.set(k.centerX - 4.5, fasciaY, fasciaZ);
    fasciaBlueLeft.lookAt(k.centerX - 4.5, fasciaY - 1.3, fasciaZ + 10.0);
    giGroup.add(fasciaBlueLeft);

    fasciaBlueRight = new THREE.RectAreaLight(0x1674ff, 1.25, 8.8, 0.8);
    fasciaBlueRight.name = 'KonbiniFasciaBlue_Right';
    fasciaBlueRight.position.set(k.centerX + 4.5, fasciaY, fasciaZ);
    fasciaBlueRight.lookAt(k.centerX + 4.5, fasciaY - 1.3, fasciaZ + 10.0);
    giGroup.add(fasciaBlueRight);
  }

  // ---------------------------------------------------------------------------
  // 4. Interior GI Fill & Bounce (Even crisp konbini interior lighting)
  // ---------------------------------------------------------------------------
  const interiorLights = [];
  const interiorXs = [k.minX + 3.2, k.centerX, k.maxX - 3.2];
  const interiorZ = (k.frontZ + k.backZ) * 0.5 + 0.6; // -15.1m (richly illuminating shelves & front aisles)

  for (let i = 0; i < interiorXs.length; i++) {
    const pt = new THREE.PointLight(0xfff8ee, 5.5, 13.0, 1.6);
    pt.name = `KonbiniInteriorFill_${i}`;
    pt.position.set(interiorXs[i], 3.05, interiorZ);
    giGroup.add(pt);
    interiorLights.push(pt);
  }

  // Warm amber hot-food warmer bounce near checkout counter
  const checkoutWarmLight = new THREE.PointLight(0xffaa44, 2.0, 5.0, 1.8);
  checkoutWarmLight.name = 'CheckoutHotFoodBounce';
  checkoutWarmLight.position.set(k.centerX + 3.2, 1.55, k.frontZ - 3.2);
  giGroup.add(checkoutWarmLight);

  // ---------------------------------------------------------------------------
  // 5. Indirect Ground-Bounce GI Rig + Vending Machine + Pole Sign Spill
  // ---------------------------------------------------------------------------
  const bounceConfigs = [
    { x: k.centerX - 3.6, z: k.walkwayFrontZ - 0.25, color: 0xaaccff, intensity: 0.9 },
    { x: k.centerX + 3.6, z: k.walkwayFrontZ - 0.25, color: 0xffe8d0, intensity: 0.9 },
  ];

  const groundBounceLights = [];
  for (let i = 0; i < bounceConfigs.length; i++) {
    const b = bounceConfigs[i];
    const bounce = new THREE.PointLight(b.color, b.intensity, 9.0, 1.6);
    bounce.name = `WalkwayGroundBounce_${i}`;
    bounce.position.set(b.x, 0.35, b.z);
    giGroup.add(bounce);
    groundBounceLights.push(bounce);
  }

  // Merged vending machine warm-pink/white bounce light (near X = 8.8, Z = -9.6, Y = 1.4)
  const vendingBounce = new THREE.PointLight(0xffc6c2, 1.4, 5.5, 1.8);
  vendingBounce.name = 'VendingMachineBounce';
  vendingBounce.position.set(8.8, 1.4, -9.55);
  giGroup.add(vendingBounce);

  // Standalone pole sign soft blue-white glow spill (X = 12.9, Z = 0.55, Y = 6.8)
  const poleSignLight = new THREE.PointLight(0x88ccff, 1.4, 12.0, 1.6);
  poleSignLight.name = 'PoleSignGlowSpill';
  poleSignLight.position.set(LAYOUT.poleSign.x, 6.8, LAYOUT.poleSign.z);
  giGroup.add(poleSignLight);

  const lights = {
    group: giGroup,
    hemiLight,
    sunLight,
    rectArea: {
      windowSpillLeft,
      windowSpillRight,
      fasciaBlueLeft,
      fasciaBlueRight,
    },
    interiorLights,
    checkoutWarmLight,
    groundBounceLights,
    vendingBounce,
    vendingWarmBounce: vendingBounce,
    poleSignLight,
  };

  // Subtle organic fluorescent/neon micro-modulation so lighting feels alive
  function update(time = 0) {
    const poleShimmer = 1.0 + Math.sin(time * 2.3) * 0.012 + Math.sin(time * 7.1) * 0.006;
    poleSignLight.intensity = 1.4 * poleShimmer;

    const vendShimmer = 1.0 + Math.sin(time * 3.1 + 1.2) * 0.015;
    vendingBounce.intensity = 1.4 * vendShimmer;

    // Subtle warm shimmer inside hot-food display
    checkoutWarmLight.intensity = 2.0 * (1.0 + Math.sin(time * 1.9) * 0.02);
  }

  function dispose() {
    scene.environment = null;
    envRT.dispose();
    scene.remove(giGroup);
  }

  return { envMap, lights, update, dispose };
}

/**
 * Generates a prefiltered HDR PMREM cube map matching the twilight sky dome,
 * warm western horizon glow, bright konbini storefront panels, cobalt fascia,
 * and dark wet asphalt hemisphere for accurate PBR diffuse & specular IBL.
 */
function buildTwilightHDREnvironment(renderer) {
  const envScene = new THREE.Scene();
  const sunDir = LAYOUT.sunDirection.clone().normalize();

  // Twilight HDR sky dome inside mini environment scene
  const domeGeo = new THREE.SphereGeometry(40, 32, 24);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uSunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float elev = d.y;
        float posElev = max(elev, 0.0);
        float sunAz = dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz + vec2(1e-5)));
        float west = smoothstep(-0.4, 0.95, sunAz);
        float sunDot = max(dot(d, uSunDir), 0.0);

        vec3 zenith = vec3(0.022, 0.048, 0.16);
        vec3 mid = vec3(0.065, 0.115, 0.28);
        vec3 eastH = vec3(0.15, 0.18, 0.32);
        vec3 westH = vec3(1.55, 0.58, 0.28);

        vec3 horiz = mix(eastH, vec3(0.55, 0.28, 0.35), smoothstep(-0.6, 0.45, sunAz));
        horiz = mix(horiz, westH, pow(west, 1.55));

        vec3 col = mix(horiz, mid, smoothstep(0.02, 0.36, posElev));
        col = mix(col, zenith, smoothstep(0.32, 0.88, posElev));
        col += vec3(1.25, 0.52, 0.24) * pow(sunDot, 7.0) * exp(-posElev * 6.0);

        if (elev < 0.0) {
          vec3 wetGround = vec3(0.028, 0.036, 0.056);
          col = mix(horiz * 0.45, wetGround, smoothstep(0.0, -0.18, elev));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(domeMesh);

  // Bright HDR konbini interior window light card (for glossy car paint & chrome specular reflections)
  const panelGeo = new THREE.PlaneGeometry(16, 3.0);
  const windowPanelMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.4, 3.15, 2.75),
    side: THREE.DoubleSide,
  });
  const windowPanel = new THREE.Mesh(panelGeo, windowPanelMat);
  windowPanel.position.set(2.0, 2.1, -13.5);
  envScene.add(windowPanel);

  // Glowing HDR cobalt-blue konbini fascia strip
  const fasciaGeo = new THREE.PlaneGeometry(18, 1.1);
  const fasciaPanelMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.32, 1.85, 5.4),
    side: THREE.DoubleSide,
  });
  const fasciaPanel = new THREE.Mesh(fasciaGeo, fasciaPanelMat);
  fasciaPanel.position.set(2.0, 4.1, -13.0);
  envScene.add(fasciaPanel);

  // Subtle streetlamp & pole sign specular accents for vehicle roof reflections
  const lampGeo = new THREE.SphereGeometry(0.45, 10, 8);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 3.5, 2.1) });
  const lampPositions = [
    [-12, 8.5, 12],
    [15, 8.5, 12],
    [13, 7.2, 0.8],
  ];
  for (const [lx, ly, lz] of lampPositions) {
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(lx, ly, lz);
    envScene.add(lamp);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const envRT = pmrem.fromScene(envScene, 0.02);

  // Clean up temporary resources
  domeGeo.dispose();
  domeMat.dispose();
  panelGeo.dispose();
  windowPanelMat.dispose();
  fasciaGeo.dispose();
  fasciaPanelMat.dispose();
  lampGeo.dispose();
  lampMat.dispose();
  pmrem.dispose();

  return envRT;
}
