import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

/**
 * Creates the twilight atmospheric scattering sky dome, high-resolution 3D
 * Mount Fuji with custom HDR snow/alpenglow/aerial-perspective shader, and
 * drifting wispy foothill mist ribbons.
 *
 * @param {THREE.Scene} scene
 * @returns {{
 *   skyMesh: THREE.Mesh,
 *   fujiMesh: THREE.Mesh,
 *   mistGroup: THREE.Group,
 *   update: (time: number, camera?: THREE.Camera) => void,
 *   dispose: () => void,
 * }}
 */
export function createSkyAndFuji(scene) {
  const sunDir = LAYOUT.sunDirection.clone().normalize();

  // ---------------------------------------------------------------------------
  // 1. Twilight Atmospheric Scattering Sky Dome (HDR)
  // ---------------------------------------------------------------------------
  const skyUniforms = {
    uSunDir: { value: sunDir.clone() },
    uTime: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(4800, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    name: 'TwilightSkyShader',
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldDir;

      // Smooth 2D value noise & FBM for backlit stratocumulus evening wisps
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          v += a * noise2D(p);
          p = rot * p * 2.04 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);

        float elev = dir.y;
        float posElev = max(elev, 0.0);

        // Azimuth alignment relative to low western sunset (-X, -Z)
        vec2 horizDir = normalize(dir.xz + vec2(1e-6));
        vec2 horizSun = normalize(sunDir.xz + vec2(1e-6));
        float sunAzimuth = dot(horizDir, horizSun); // -1..1
        float sunWest = smoothstep(-0.45, 0.95, sunAzimuth);
        float sunDot = max(dot(dir, sunDir), 0.0);

        // Base twilight vertical sky gradient (Linear HDR)
        vec3 zenithCol      = vec3(0.016, 0.036, 0.125); // Deep twilight cobalt-indigo
        vec3 midSkyCol      = vec3(0.052, 0.098, 0.255); // Clear evening cobalt
        vec3 lavenderCol    = vec3(0.240, 0.185, 0.340); // Dusty twilight lavender-violet
        vec3 roseBeltCol    = vec3(0.560, 0.275, 0.335); // Soft magic-hour rose-pink
        vec3 eastHorizonCol = vec3(0.135, 0.165, 0.295); // Cool eastern blue-violet haze
        vec3 westHorizonCol = vec3(1.380, 0.520, 0.235); // Warm glowing apricot-peach sunset

        // Blend horizon color around azimuth
        vec3 horizonBase = mix(eastHorizonCol, roseBeltCol, smoothstep(-0.7, 0.45, sunAzimuth));
        horizonBase = mix(horizonBase, westHorizonCol, pow(sunWest, 1.65));

        // Vertical atmospheric scattering curve
        vec3 skyCol = horizonBase;
        float roseBand = smoothstep(0.0, 0.14, posElev);
        vec3 lowerMid = mix(vec3(0.21, 0.19, 0.33), vec3(0.46, 0.25, 0.34), sunWest * 0.85);
        skyCol = mix(skyCol, lowerMid, pow(roseBand, 0.85));

        float midMix = smoothstep(0.09, 0.38, posElev);
        skyCol = mix(skyCol, midSkyCol, midMix);

        float zenithMix = smoothstep(0.30, 0.88, posElev);
        skyCol = mix(skyCol, zenithCol, zenithMix);

        // Subtle lavender-rose anti-twilight glow behind Mt. Fuji (-Z)
        float fujiBackGlow = smoothstep(0.25, 1.0, -horizDir.y) * exp(-posElev * 8.5);
        skyCol += vec3(0.14, 0.085, 0.14) * fujiBackGlow;

        // Low western sunset Mie scattering & solar afterglow
        float horizonMask = exp(-posElev * 7.5);
        float wideMie = pow(sunDot, 5.0) * horizonMask;
        float tightMie = pow(sunDot, 28.0) * exp(-posElev * 11.0);
        skyCol += vec3(0.95, 0.38, 0.16) * wideMie * 0.85;
        skyCol += vec3(1.65, 0.82, 0.42) * tightMie * 0.65;

        // Backlit stratocumulus evening cloud wisps (concentrated left/west horizon,
        // fading smoothly toward zenith and clearing near Fuji's crisp summit)
        if (elev > 0.002) {
          vec2 cloudUv = dir.xz / (posElev + 0.155);
          vec2 drift = vec2(uTime * 0.0038, -uTime * 0.0014);

          // Stretched along horizon bands like real stratocumulus layers
          vec2 p = cloudUv * vec2(0.55, 0.92) + drift;
          float n1 = fbm(p);
          float n2 = fbm(p * 2.15 - drift * 1.4 + vec2(n1 * 0.65));
          float rawCloud = mix(n1, n2, 0.48);

          // Elevation window: strongest 2.5..24 deg, fades gently near zenith and ground
          float elevMask = smoothstep(0.008, 0.048, posElev) * (1.0 - smoothstep(0.20, 0.46, posElev));

          // Bias clouds toward western/left side so Fuji's upper cone remains sharp and majestic
          float westBias = smoothstep(-0.25, 0.72, sunAzimuth);
          // Carve gentle clear corridor directly above Mt. Fuji summit (-Z, elev > 0.13)
          float fujiConeAz = smoothstep(0.92, 0.992, -horizDir.y);
          float fujiClear = 1.0 - fujiConeAz * smoothstep(0.11, 0.24, posElev) * 0.84;

          float density = smoothstep(0.42, 0.74, rawCloud) * elevMask * (0.24 + 0.76 * westBias) * fujiClear;

          // Directional cloud lighting (sample offset toward sun for warm coral-gold undersides)
          float nSun = fbm(p + horizSun * 0.18);
          float edgeLit = clamp((nSun - rawCloud) * 2.6 + 0.50, 0.0, 1.0);
          float underside = clamp(1.0 - posElev * 3.5, 0.0, 1.0);

          vec3 cloudDark = mix(vec3(0.060, 0.068, 0.132), vec3(0.130, 0.095, 0.158), sunWest);
          vec3 cloudGlow = mix(vec3(0.64, 0.31, 0.36), vec3(1.75, 0.68, 0.30), pow(sunWest, 1.20));
          vec3 cloudCol = mix(cloudDark, cloudGlow, clamp(edgeLit * 0.75 + underside * sunWest * 0.48, 0.0, 1.0));
          cloudCol += vec3(0.95, 0.40, 0.19) * pow(sunDot, 5.5) * (1.0 - density * 0.45) * 0.62;

          skyCol = mix(skyCol, cloudCol, clamp(density * 0.88, 0.0, 0.90));
        }

        // Faint earliest twilight stars high in clear zenith
        if (elev > 0.32) {
          vec2 starCell = floor(dir.xz / (dir.y + 0.1) * 190.0);
          float starRnd = hash21(starCell);
          if (starRnd > 0.9965) {
            float twinkle = 0.7 + 0.3 * sin(uTime * 1.8 + starRnd * 900.0);
            float starFade = smoothstep(0.32, 0.68, elev);
            skyCol += vec3(0.32, 0.38, 0.52) * starFade * twinkle * (starRnd - 0.9965) * 220.0;
          }
        }

        // Smooth dark twilight ground hemisphere below horizon
        if (elev < 0.0) {
          vec3 belowCol = vec3(0.022, 0.028, 0.048);
          skyCol = mix(horizonBase * 0.55, belowCol, smoothstep(0.0, -0.14, elev));
        }

        gl_FragColor = vec4(skyCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'TwilightSkyDome';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -100;
  scene.add(skyMesh);

  // ---------------------------------------------------------------------------
  // 2. Hero 3D Mount Fuji Mesh + Custom HDR Shader
  // ---------------------------------------------------------------------------
  const fujiGeo = buildFujiGeometry(LAYOUT.fuji);

  const fujiUniforms = {
    uSunDir: { value: sunDir.clone() },
    uTime: { value: 0 },
    uBaseY: { value: LAYOUT.fuji.baseY },
    uPeakHeight: { value: LAYOUT.fuji.peakHeight },
    uFujiCenter: { value: new THREE.Vector3(LAYOUT.fuji.centerX, LAYOUT.fuji.baseY, LAYOUT.fuji.centerZ) },
  };

  const fujiMat = new THREE.ShaderMaterial({
    name: 'MountFujiHDRShader',
    fog: false,
    uniforms: fujiUniforms,
    vertexShader: /* glsl */ `
      attribute float aHeightT;
      attribute float aGully;
      attribute float aAngle;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightT;
      varying float vGully;
      varying float vAngle;

      void main() {
        vHeightT = aHeightT;
        vGully = aGully;
        vAngle = aAngle;

        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uBaseY;
      uniform float uPeakHeight;
      uniform vec3 uFujiCenter;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightT;
      varying float vGully;
      varying float vAngle;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          sum += amp * noise2D(p);
          p = rot * p * 2.05 + vec2(11.3, 27.9);
          amp *= 0.5;
        }
        return sum;
      }

      float fbm3(vec3 p) {
        // Seamless 3D-like noise via blended 2D planes so polar angle has zero seam
        float a = fbm(p.xy + p.z * 0.73);
        float b = fbm(p.zy - p.x * 0.61 + vec2(19.4, 7.2));
        return mix(a, b, 0.5);
      }

      // Domain-warped multi-octave ridged FBM in seamless cylindrical-radial coordinates
      // Positive = exposed volcanic basalt ridge/rib, Negative = eroded snow-holding gully
      float volcanicRelief(float ang, float hT) {
        // Seamless periodic circle coordinates (zero seam at 0 / 2*PI)
        vec2 circ = vec2(cos(ang), sin(ang));

        // Domain warp varies organically down the slope so chutes branch & meander naturally
        vec2 warpCoord = circ * 3.2 + vec2(hT * 2.4, -hT * 1.9);
        float w1 = (fbm(warpCoord) - 0.5) * 0.42;
        float w2 = (fbm(warpCoord * 2.3 + vec2(9.1, 4.7)) - 0.5) * 0.24;

        // Warped radial angle coordinate (stretched vertically so chutes run downslope)
        vec2 pMacro = (circ + vec2(-circ.y, circ.x) * w1) * (4.6 + hT * 1.8) + vec2(hT * 0.85, -hT * 0.65);
        vec2 pMid   = (circ + vec2(-circ.y, circ.x) * (w1 * 0.7 + w2)) * 10.5 + vec2(hT * 1.6, hT * 1.1);
        vec2 pFine  = (circ + vec2(-circ.y, circ.x) * w2) * 21.0 + vec2(-hT * 2.3, hT * 1.8);

        // Ridged multifractal creates crisp rocky ribs & sharp eroded valleys (NO regular sine spokes!)
        float rMacro = 1.0 - abs(fbm(pMacro) * 2.0 - 1.0);
        float rMid   = 1.0 - abs(fbm(pMid)   * 2.0 - 1.0);
        float rFine  = 1.0 - abs(noise2D(pFine) * 2.0 - 1.0);

        // Combine multi-scale irregular ridges & chutes centered around 0
        float ridges = (rMacro * 0.46 + rMid * 0.36 + rFine * 0.18) * 2.0 - 1.12;
        float env = smoothstep(0.08, 0.30, hT) * (1.0 - smoothstep(0.96, 1.0, hT));
        return ridges * env;
      }

      void main() {
        vec3 sunDir = normalize(uSunDir);
        vec3 viewVec = cameraPosition - vWorldPos;
        float viewDist = length(viewVec);
        vec3 V = viewVec / max(viewDist, 0.001);

        // Seamless periodic angular coordinates
        vec2 relXZ = vWorldPos.xz - uFujiCenter.xz;
        float radDist = length(relXZ);
        vec2 radialDir = relXZ / max(radDist, 1.0);
        vec2 tangentDir = vec2(-radialDir.y, radialDir.x);

        // Compute domain-warped FBM ridge/gully normals for crisp 3D faceted snow & rock relief
        float epsA = 0.0055;
        float epsH = 0.0055;
        float rC = volcanicRelief(vAngle, vHeightT);
        float rA = volcanicRelief(vAngle + epsA, vHeightT);
        float rH = volcanicRelief(vAngle, vHeightT + epsH);

        float dA = (rA - rC) / epsA;
        float dH = (rH - rC) / epsH;

        vec3 baseN = normalize(vWorldNormal);
        vec3 worldTang = normalize(vec3(tangentDir.x, 0.0, tangentDir.y));
        vec3 worldUpSlope = normalize(cross(worldTang, baseN));
        // Strong faceted normal relief so sun-lit west vs shaded east snow ridges pop unmistakably
        vec3 N = normalize(baseN - worldTang * (dA * 0.048) - worldUpSlope * (dH * 0.030));

        // Seamless periodic rock/snow micro-texture
        vec2 circ = vec2(cos(vAngle), sin(vAngle));
        float rockNoise = fbm(circ * 9.5 + vec2(vHeightT * 14.0, -vHeightT * 9.0));
        float snowDetail = fbm(circ * 16.0 + vec2(-vHeightT * 18.0, vHeightT * 15.0));
        float fineJagged = fbm(circ * 26.0 + vec2(vHeightT * 9.0, vHeightT * 22.0));

        // Combined ridge/gully index (>0 = rocky rib/crest, <0 = sheltered snow-filled gully)
        float ribField = rC * 0.85 + vGully * 0.25;

        // Authentic Kawaguchiko Mount Fuji Snow Cap:
        // 1) Contiguous bright snow cap across the entire upper ~32% (heightT > 0.68 -> 85-98% snow),
        //    broken only by subtle narrow shadowed rocky volcanic crease ribs!
        float upperCapBase = smoothstep(0.62, 0.72, vHeightT + (snowDetail - 0.5) * 0.06 - ribField * 0.08);
        // Subtle narrow rocky volcanic rib scars poking delicately through the upper snow cap (up to ~0.88)
        float upperRockScars = smoothstep(0.42, 0.72, ribField + (fineJagged - 0.5) * 0.22)
                             * (1.0 - smoothstep(0.76, 0.91, vHeightT))
                             * 0.58;
        float contiguousCap = clamp(upperCapBase - upperRockScars, 0.0, 1.0);

        // 2) Organic jagged serrated snowline between heightT = 0.44 and 0.72:
        //    dozens of irregular wind-scoured snow veins & gullies driven by domain-warped FBM
        float warpOffset = (fbm(circ * 6.5 + vec2(vHeightT * 4.0, 2.1)) - 0.5) * 0.14;
        float flankBias = clamp(radialDir.x * 0.025, -0.025, 0.025);
        float jaggedSnowline = 0.59 - flankBias + ribField * 0.19 + warpOffset + (fineJagged - 0.5) * 0.09;

        float serratedVeins = smoothstep(jaggedSnowline - 0.026, jaggedSnowline + 0.026, vHeightT);
        // Narrow deep gully snow fingers reaching down to ~0.44..0.54
        float gullyFingers = smoothstep(-0.18, -0.58, ribField + (fineJagged - 0.5) * 0.24)
                           * smoothstep(0.44, 0.56, vHeightT + warpOffset * 0.6);

        float snowMask = clamp(max(contiguousCap, max(serratedVeins, gullyFingers * 0.95)), 0.0, 1.0);
        // Clean lower bound around 43-48% height
        snowMask *= smoothstep(0.42, 0.49, vHeightT + (rockNoise - 0.5) * 0.05);

        // Albedo colors (Linear)
        vec3 lowerForestAlbedo = vec3(0.020, 0.030, 0.048); // Deep twilight subalpine conifer
        vec3 basaltRockAlbedo  = mix(
          vec3(0.036, 0.044, 0.074),
          vec3(0.072, 0.075, 0.106),
          rockNoise
        );
        float forestToRock = smoothstep(0.24, 0.46, vHeightT + (rockNoise - 0.5) * 0.08);
        vec3 rockCol = mix(lowerForestAlbedo, basaltRockAlbedo, forestToRock);

        vec3 snowAlbedo = mix(vec3(0.80, 0.84, 0.92), vec3(0.97, 0.98, 1.00), snowDetail);
        vec3 albedo = mix(rockCol, snowAlbedo, snowMask);

        // Crisp 3D Alpenglow (紅富士) vs Twilight Shadow Relief:
        // West-facing (-X) snow slopes glow soft warm peach-rose (1.12, 0.90, 0.84),
        // shaded east-facing (+X) snow facets cool into twilight blue-lavender (0.68, 0.77, 0.96).
        float NdotL = dot(N, sunDir);
        float westSlope = smoothstep(-0.22, 0.52, -N.x + NdotL * 0.65);
        float sunLit = smoothstep(-0.08, 0.50, NdotL);
        float alpenglowHeight = smoothstep(0.38, 0.82, vHeightT);

        // Snow facet illumination palette calibrated for crisp photographic relief
        vec3 warmPeachSnow = vec3(1.12, 0.90, 0.84) * (1.05 + 0.45 * alpenglowHeight);
        vec3 coolBlueSnow  = vec3(0.68, 0.77, 0.96) * (0.48 + 0.22 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0));

        // Rock facet illumination (darker twilight basalt catching warm grazing edge on west)
        vec3 rockSunLit = vec3(1.18, 0.62, 0.48) * sunLit * (0.42 + 0.55 * alpenglowHeight);
        vec3 rockAmb    = mix(vec3(0.10, 0.14, 0.28), vec3(0.22, 0.30, 0.54), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));

        // Blend snow & rock lighting seamlessly, emphasizing ridge-crest vs valley-shadow relief
        float creaseAO = mix(0.76, 1.08, smoothstep(-0.55, 0.45, ribField));
        vec3 snowLitCol = mix(coolBlueSnow, warmPeachSnow, clamp(sunLit * 0.72 + westSlope * 0.38, 0.0, 1.0)) * creaseAO;
        vec3 rockLitCol = rockSunLit + rockAmb;

        vec3 totalLight = mix(rockLitCol, snowLitCol, snowMask);

        // Crisp grazing snow specular sheen on sun-facing ridges
        vec3 H = normalize(sunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 34.0) * snowMask * sunLit * alpenglowHeight;
        vec3 snowSpec = vec3(1.35, 0.88, 0.72) * spec * 0.22;

        // Subtle atmospheric rim separation along the snow silhouette
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(0.46, 0.95, vHeightT);
        vec3 rimGlow = mix(vec3(0.16, 0.24, 0.48), vec3(0.58, 0.36, 0.36), smoothstep(-0.2, 0.7, -radialDir.x)) * rim * 0.18;

        vec3 litCol = albedo * totalLight + snowSpec + rimGlow;

        // Physical Aerial Perspective: lower flanks melt seamlessly into cool lavender-blue
        // twilight atmospheric mist while the upper snow cap stays crisp and monumental
        float heightAboveBase = max(vWorldPos.y - uBaseY, 0.0);
        float normY = clamp(heightAboveBase / uPeakHeight, 0.0, 1.0);

        float distFactor = 1.0 - exp(-viewDist * 0.00055);
        float baseHaze = exp(-normY * 3.75);
        float aerialMix = clamp(distFactor * (0.16 + 0.76 * baseHaze), 0.0, 0.90);

        float westTint = smoothstep(-0.6, 0.8, -radialDir.x);
        vec3 hazeCool = vec3(0.155, 0.200, 0.375);
        vec3 hazeWarm = vec3(0.340, 0.240, 0.365);
        vec3 hazeCol = mix(hazeCool, hazeWarm, westTint * (0.45 + 0.45 * (1.0 - normY)));

        float skirtVeil = smoothstep(0.28, 0.0, normY) * 0.60;
        vec3 finalCol = mix(litCol, hazeCol, clamp(aerialMix + skirtVeil, 0.0, 0.94));

        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
  fujiMesh.name = 'MountFujiHero';
  fujiMesh.position.set(LAYOUT.fuji.centerX, LAYOUT.fuji.baseY, LAYOUT.fuji.centerZ);
  fujiMesh.frustumCulled = false;
  scene.add(fujiMesh);

  // ---------------------------------------------------------------------------
  // 3. Foothill Mist / Low Cloud Ribbons (mistGroup) — ~1.6x boosted visibility
  // ---------------------------------------------------------------------------
  const mistGroup = new THREE.Group();
  mistGroup.name = 'FujiFoothillMist';
  const mistMaterials = [];

  const mistSpecs = [
    { x: -340, y: 44,  z: -870,  w: 920,  h: 102, speed: 0.0065, seed: 1.3,  opacity: 0.54 },
    { x: 240,  y: 38,  z: -910,  w: 980,  h: 96,  speed: 0.0052, seed: 4.7,  opacity: 0.48 },
    { x: -120, y: 64,  z: -985,  w: 1160, h: 120, speed: 0.0044, seed: 8.2,  opacity: 0.58 },
    { x: 420,  y: 56,  z: -1025, w: 1020, h: 110, speed: 0.0058, seed: 12.9, opacity: 0.45 },
    { x: -490, y: 76,  z: -1060, w: 1080, h: 124, speed: 0.0038, seed: 19.4, opacity: 0.52 },
    { x: 45,   y: 88,  z: -1115, w: 1300, h: 130, speed: 0.0032, seed: 25.1, opacity: 0.50 },
    { x: -240, y: 28,  z: -855,  w: 820,  h: 78,  speed: 0.0072, seed: 31.6, opacity: 0.42 },
    { x: 310,  y: 96,  z: -1145, w: 1140, h: 116, speed: 0.0035, seed: 38.8, opacity: 0.39 },
  ];

  const mistGeo = new THREE.PlaneGeometry(1, 1, 1, 1);

  for (let i = 0; i < mistSpecs.length; i++) {
    const spec = mistSpecs[i];
    const mat = new THREE.ShaderMaterial({
      name: `FoothillMistRibbon_${i}`,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: spec.speed },
        uSeed: { value: spec.seed },
        uOpacity: { value: spec.opacity },
        uSunDir: { value: sunDir.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uSpeed;
        uniform float uSeed;
        uniform float uOpacity;
        uniform vec3 uSunDir;

        varying vec2 vUv;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 41.7);
          return fract(p.x * p.y);
        }

        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * noise2D(p);
            p = r * p * 2.02 + vec2(7.3, 19.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          // Ultra-soft elliptical feathering so zero hard card edges are ever visible
          vec2 c = vUv * 2.0 - 1.0;
          float edgeX = smoothstep(1.0, 0.18, abs(c.x));
          float edgeY = smoothstep(1.0, 0.12, abs(c.y));
          float radial = smoothstep(1.05, 0.25, length(c * vec2(0.95, 1.05)));
          float mask = edgeX * edgeY * radial;

          // Layered drifting wispy mist noise
          vec2 p1 = vec2(vUv.x * 3.4 - uTime * uSpeed + uSeed, vUv.y * 1.9 + uSeed * 0.7);
          vec2 p2 = vec2(vUv.x * 6.2 - uTime * uSpeed * 1.55 - uSeed, vUv.y * 3.1);
          float wisp = fbm(p1) * 0.68 + fbm(p2) * 0.32;
          float alpha = smoothstep(0.28, 0.78, wisp) * mask * uOpacity;

          if (alpha < 0.002) discard;

          // Faint twilight lavender-blue glow with warm sunset peach hint toward west (-X)
          float westGlow = smoothstep(450.0, -550.0, vWorldPos.x);
          vec3 coolMist = vec3(0.20, 0.24, 0.42);
          vec3 warmMist = vec3(0.42, 0.27, 0.36);
          vec3 mistCol = mix(coolMist, warmMist, westGlow * (0.35 + 0.55 * vUv.y));

          // Slight silver-rose top edge catching residual twilight sky
          mistCol += vec3(0.12, 0.10, 0.16) * smoothstep(0.35, 0.85, vUv.y) * wisp;

          gl_FragColor = vec4(mistCol, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const card = new THREE.Mesh(mistGeo, mat);
    card.position.set(spec.x, spec.y, spec.z);
    card.scale.set(spec.w, spec.h, 1);
    card.renderOrder = 2;
    mistGroup.add(card);
    mistMaterials.push(mat);
  }

  scene.add(mistGroup);

  // ---------------------------------------------------------------------------
  // Update & Dispose
  // ---------------------------------------------------------------------------
  function update(time, camera) {
    skyUniforms.uTime.value = time;
    fujiUniforms.uTime.value = time;

    for (let i = 0; i < mistMaterials.length; i++) {
      mistMaterials[i].uniforms.uTime.value = time;
    }

    if (camera) {
      skyMesh.position.set(camera.position.x, 0, camera.position.z);
    }
  }

  function dispose() {
    skyGeo.dispose();
    skyMat.dispose();
    fujiGeo.dispose();
    fujiMat.dispose();
    mistGeo.dispose();
    for (const m of mistMaterials) {
      m.dispose();
    }
  }

  return { skyMesh, fujiMesh, mistGroup, update, dispose };
}

/**
 * Builds a high-resolution polar/radial displaced Mount Fuji geometry
 * (180 radial segments x 90 height rings + inner summit crater rings)
 * with authentic concave catenary profile, Kengamine summit asymmetry,
 * and volcanic flank gullies/ridges (Osawa & radial chutes).
 */
function buildFujiGeometry(cfg) {
  const radialSegs = 180;
  const slopeRings = 90;
  const craterRings = 4;
  const totalRings = slopeRings + craterRings;

  const baseRadius = cfg.baseRadius;
  const peakHeight = cfg.peakHeight;
  const summitRadius = baseRadius * 0.056; // ~72m crater radius -> iconic truncated summit proportion

  const vertCount = (totalRings + 1) * (radialSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const heightTs = new Float32Array(vertCount);
  const gullies = new Float32Array(vertCount);
  const angles = new Float32Array(vertCount);

  let vIdx = 0;

  for (let ring = 0; ring <= totalRings; ring++) {
    const isCrater = ring > slopeRings;
    const t = isCrater ? 1.0 : ring / slopeRings;
    const craterT = isCrater ? (ring - slopeRings) / craterRings : 0.0;

    // Authentic concave catenary Fujisan profile:
    // sweeps broadly at base (~16 deg) and steepens gracefully to ~34.5 deg at the summit rim
    const oneMinusT = 1.0 - t;
    const profileFrac = 0.64 * oneMinusT + 0.36 * Math.pow(oneMinusT, 2.45);
    let baseR = summitRadius + (baseRadius - summitRadius) * profileFrac;
    let baseY = peakHeight * t;

    // Subtle rim shoulder rounding right at the very top edge
    if (!isCrater && t > 0.96) {
      const shoulder = (t - 0.96) / 0.04;
      baseY -= shoulder * shoulder * 3.2;
    }

    // Inner crater caldera dip so the summit silhouette is a true rim with zero flat cap seams
    if (isCrater) {
      baseR = summitRadius * (1.0 - craterT * 0.92);
      baseY = peakHeight - 3.2 - Math.sin(craterT * Math.PI * 0.5) * 32.0;
    }

    for (let seg = 0; seg <= radialSegs; seg++) {
      const u = seg / radialSegs;
      const theta = u * Math.PI * 2.0; // 0 = +X (east), PI = -X (west), PI/2 = +Z (front toward camera)
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Organic volcanic crater rim silhouette (Hasshinpo / Eight Peaks of Fuji):
      // Higher Kengamine peak on west-left (-X, theta ~ 2.75..3.15), secondary natural crags
      // (Hakusan-dake / Kusushi-dake / Izu-dake) with a gentle saddle dip near front-center
      // so the summit silhouette reads like a real volcanic caldera (NOT a ruler-flat cut!)
      const kengamineDist = Math.atan2(Math.sin(theta - 2.85), Math.cos(theta - 2.85));
      const kengaminePeak = Math.exp(-kengamineDist * kengamineDist * 3.8) * 18.5;

      const eastPeakDist = Math.atan2(Math.sin(theta - 0.55), Math.cos(theta - 0.55));
      const eastPeak = Math.exp(-eastPeakDist * eastPeakDist * 5.2) * 9.5;

      const frontSaddleDist = Math.atan2(Math.sin(theta - 1.55), Math.cos(theta - 1.55));
      const frontSaddle = -Math.exp(-frontSaddleDist * frontSaddleDist * 7.5) * 6.5;

      const cragUndulation =
        Math.sin(theta * 4.0 + 0.9) * 3.2 +
        Math.cos(theta * 7.0 - 0.6) * 2.1 +
        Math.sin(theta * 11.0 + 1.7) * 1.15;

      const summitMod = Math.pow(t, 2.8) * (kengaminePeak + eastPeak + frontSaddle + cragUndulation);

      // Subtle broad Hoei-zan shoulder swell on the southeast/right flank (cosT > 0, sinT > 0)
      const hoeiAng = Math.exp(-Math.pow(theta - 0.68, 2.0) * 14.0);
      const hoeiElev = Math.exp(-Math.pow((t - 0.56) / 0.14, 2.0));
      const hoeiBulge = hoeiAng * hoeiElev * 36.0;

      // Subtle macro volcanic flank valleys/ribs (fragment shader supplies high-res domain-warped FBM flutes)
      const chuteEnv =
        smoothstepJS(0.08, 0.34, t) *
        (1.0 - smoothstepJS(0.78, 0.95, t));

      // Major Osawa-kuzure erosional valley on the west-southwest flank (theta ~ 2.65 rad)
      const osawaDist = Math.abs(Math.atan2(Math.sin(theta - 2.65), Math.cos(theta - 2.65)));
      const osawaValley = -Math.exp(-osawaDist * osawaDist * 80.0) * smoothstepJS(0.24, 0.70, t) * 0.85;

      // Irregular non-harmonic macro slope undulations
      const ridgeWave =
        Math.sin(theta * 7.0 + Math.sin(t * 3.2) * 0.45) * 0.26 +
        Math.cos(theta * 13.0 - t * 1.6 + 1.1) * 0.22 +
        Math.sin(theta * 23.0 + t * 2.1 - 0.4) * 0.15;

      const gullyVal = (ridgeWave + osawaValley) * chuteEnv;

      // Displace radius outward on ridges, inward in gullies
      const radialDisp = isCrater ? 0.0 : gullyVal * 16.0 + hoeiBulge;
      const r = Math.max(0.5, baseR + radialDisp);

      const y = baseY + summitMod + (isCrater ? 0.0 : gullyVal * 2.0);

      positions[vIdx * 3] = cosT * r;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = sinT * r;

      uvs[vIdx * 2] = u;
      uvs[vIdx * 2 + 1] = t;

      heightTs[vIdx] = isCrater ? 0.99 : t;
      gullies[vIdx] = isCrater ? -0.35 : gullyVal;
      angles[vIdx] = theta;
      vIdx++;
    }
  }

  // Build triangle indices (CCW outward-facing)
  const indices = [];
  const stride = radialSegs + 1;
  for (let ring = 0; ring < totalRings; ring++) {
    for (let seg = 0; seg < radialSegs; seg++) {
      const a = ring * stride + seg;
      const b = a + 1;
      const c = (ring + 1) * stride + seg;
      const d = c + 1;

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aHeightT', new THREE.BufferAttribute(heightTs, 1));
  geo.setAttribute('aGully', new THREE.BufferAttribute(gullies, 1));
  geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Stitch seam normals cleanly at seg = 0 and seg = radialSegs
  const normAttr = geo.getAttribute('normal');
  for (let ring = 0; ring <= totalRings; ring++) {
    const i0 = ring * stride;
    const iLast = i0 + radialSegs;
    const nx = normAttr.getX(i0) + normAttr.getX(iLast);
    const ny = normAttr.getY(i0) + normAttr.getY(iLast);
    const nz = normAttr.getZ(i0) + normAttr.getZ(iLast);
    const len = Math.hypot(nx, ny, nz) || 1;
    normAttr.setXYZ(i0, nx / len, ny / len, nz / len);
    normAttr.setXYZ(iLast, nx / len, ny / len, nz / len);
  }
  normAttr.needsUpdate = true;

  return geo;
}

function smoothstepJS(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
