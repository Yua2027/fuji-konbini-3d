import * as THREE from 'three';

const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0.0, 0.0, 0.5,
  0.0, 0.5, 0.0, 0.5,
  0.0, 0.0, 0.5, 0.5,
  0.0, 0.0, 0.0, 1.0
);

/**
 * Real-time HDR Planar Reflection system for wet asphalt roads, parking lots,
 * and rain puddles at Y = groundY.
 *
 * Features:
 *  - HalfFloatType planar reflection pass (0.5x res, capped at 960x540)
 *  - 2-pass separable blur with subtle vertical stretch for realistic wet-asphalt light streaks
 *  - World-space seamless puddle blending, wet porosity albedo darkening, dynamic PBR roughness,
 *    normal flattening + faint rain-drip ripples, and Schlick Fresnel reflection injection
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {number} [groundY=0.0]
 * @param {{ isMobile?: boolean }} [perf={}]
 */
export function createWetReflectionSystem(renderer, scene, groundY = 0.0, perf = {}) {
  const isMobile = Boolean(perf && perf.isMobile);
  let frameIndex = 0;
  let forceNextUpdate = false;

  const drawSize = new THREE.Vector2();
  renderer.getDrawingBufferSize(drawSize);
  const initialDims = computeTargetDims(
    drawSize.x || window.innerWidth,
    drawSize.y || window.innerHeight,
    isMobile
  );

  const rtOpts = {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: true,
    stencilBuffer: false,
  };

  const blurRtOpts = {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };

  const reflectionTarget = new THREE.WebGLRenderTarget(initialDims.rw, initialDims.rh, rtOpts);
  const blurTempTarget = new THREE.WebGLRenderTarget(initialDims.bw, initialDims.bh, blurRtOpts);
  const blurredTarget = new THREE.WebGLRenderTarget(initialDims.bw, initialDims.bh, blurRtOpts);

  // Fallback 1x1 puddle texture in case applyToWetMaterial is called without a map
  const fallbackPuddleData = new Uint8Array([128, 128, 128, 255]);
  const fallbackPuddleTex = new THREE.DataTexture(fallbackPuddleData, 1, 1, THREE.RGBAFormat);
  fallbackPuddleTex.needsUpdate = true;

  // Virtual mirrored camera and clipping plane above groundY
  const reflectCamera = new THREE.PerspectiveCamera();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY + 0.02);
  const textureMatrix = new THREE.Matrix4();

  // Reusable scratch vectors (zero per-frame GC allocation)
  const _camPos = new THREE.Vector3();
  const _camQuat = new THREE.Quaternion();
  const _camScale = new THREE.Vector3();
  const _camForward = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _refPos = new THREE.Vector3();
  const _refForward = new THREE.Vector3();
  const _refUp = new THREE.Vector3();
  const _refTarget = new THREE.Vector3();
  const _hiddenObjects = [];

  // Shared uniforms injected into every wet material
  const sharedUniforms = {
    uReflectTex: { value: reflectionTarget.texture },
    uBlurredReflectTex: { value: blurredTarget.texture },
    uReflectMatrix: { value: textureMatrix },
    uWetTime: { value: 0 },
  };

  // ---------------------------------------------------------------------------
  // 2-Pass Separable Blur Setup (slightly taller vertically for wet-road streaks)
  // ---------------------------------------------------------------------------
  const blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blurQuadGeo = new THREE.PlaneGeometry(2, 2);

  const blurMaterial = new THREE.ShaderMaterial({
    name: 'WetReflectionBlurPass',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null },
      uDirection: { value: new THREE.Vector2(1, 0) },
      uTexelSize: { value: new THREE.Vector2(1 / initialDims.rw, 1 / initialDims.rh) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uDirection;
      uniform vec2 uTexelSize;
      varying vec2 vUv;

      void main() {
        // 9-tap separable Gaussian/Kawase filter
        vec2 stepUv = uDirection * uTexelSize;
        vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.22702703;

        sum += texture2D(tDiffuse, clamp(vUv + stepUv * 1.38461538, 0.002, 0.998)).rgb * 0.31621622 * 0.5;
        sum += texture2D(tDiffuse, clamp(vUv - stepUv * 1.38461538, 0.002, 0.998)).rgb * 0.31621622 * 0.5;

        sum += texture2D(tDiffuse, clamp(vUv + stepUv * 3.23076923, 0.002, 0.998)).rgb * 0.07027027 * 0.5;
        sum += texture2D(tDiffuse, clamp(vUv - stepUv * 3.23076923, 0.002, 0.998)).rgb * 0.07027027 * 0.5;

        sum += texture2D(tDiffuse, clamp(vUv + stepUv * 5.20, 0.002, 0.998)).rgb * 0.18648648 * 0.5;
        sum += texture2D(tDiffuse, clamp(vUv - stepUv * 5.20, 0.002, 0.998)).rgb * 0.18648648 * 0.5;

        sum += texture2D(tDiffuse, clamp(vUv + stepUv * 7.80, 0.002, 0.998)).rgb * 0.12000000 * 0.5;
        sum += texture2D(tDiffuse, clamp(vUv - stepUv * 7.80, 0.002, 0.998)).rgb * 0.12000000 * 0.5;

        // Normalize weights (sum = 0.227027 + 0.316216 + 0.070270 + 0.186486 + 0.12 = 0.92)
        gl_FragColor = vec4(sum / 0.92, 1.0);
      }
    `,
  });

  const blurScene = new THREE.Scene();
  const blurMesh = new THREE.Mesh(blurQuadGeo, blurMaterial);
  blurMesh.frustumCulled = false;
  blurScene.add(blurMesh);

  // ---------------------------------------------------------------------------
  // Material Injection Helper
  // ---------------------------------------------------------------------------
  let materialCounter = 0;

  /**
   * Enhances a MeshStandardMaterial with world-space seamless puddles,
   * wet asphalt albedo darkening, dynamic PBR roughness, puddle normal
   * flattening + gentle rain ripples, and HDR planar reflection injection.
   *
   * @param {THREE.MeshStandardMaterial} material
   * @param {THREE.Texture | null} [puddleMap]
   * @param {object} [options]
   * @returns {THREE.MeshStandardMaterial}
   */
  function applyToWetMaterial(material, puddleMap = null, options = {}) {
    if (!material) return material;

    if (puddleMap) {
      puddleMap.wrapS = THREE.RepeatWrapping;
      puddleMap.wrapT = THREE.RepeatWrapping;
    }

    const opts = {
      puddleScale: options.puddleScale ?? 0.042,
      puddleStrength: options.puddleStrength ?? 1.0,
      wetness: options.wetness ?? 0.78,
      reflectIntensity: options.reflectIntensity ?? options.reflectionStrength ?? 1.0,
      rippleStrength: options.rippleStrength ?? 0.0020,
      dampDistortion: options.dampDistortion ?? 0.0075,
      darkeningStrength: options.darkeningStrength ?? 0.66,
      puddleThresholdLow: options.puddleThresholdLow ?? 0.56,
      puddleThresholdHigh: options.puddleThresholdHigh ?? 0.74,
    };

    const prevCompile = material.onBeforeCompile;
    const prevCacheKey = material.customProgramCacheKey;
    const cacheTag = `wet-planar-v3-${puddleMap ? 'map' : 'proc'}`;

    material.customProgramCacheKey = function () {
      const base = prevCacheKey ? prevCacheKey.call(this) : '';
      return `${base}|${cacheTag}`;
    };

    material.onBeforeCompile = function (shader, webglRenderer) {
      if (prevCompile) {
        prevCompile.call(this, shader, webglRenderer);
      }

      // Attach shared reflection uniforms
      shader.uniforms.uReflectTex = sharedUniforms.uReflectTex;
      shader.uniforms.uBlurredReflectTex = sharedUniforms.uBlurredReflectTex;
      shader.uniforms.uReflectMatrix = sharedUniforms.uReflectMatrix;
      shader.uniforms.uWetTime = sharedUniforms.uWetTime;

      // Per-material tuning uniforms
      shader.uniforms.uPuddleMap = { value: puddleMap || fallbackPuddleTex };
      shader.uniforms.uHasPuddleMap = { value: puddleMap ? 1.0 : 0.0 };
      shader.uniforms.uPuddleScale = { value: opts.puddleScale };
      shader.uniforms.uPuddleStrength = { value: opts.puddleStrength };
      shader.uniforms.uWetness = { value: opts.wetness };
      shader.uniforms.uReflectIntensity = { value: opts.reflectIntensity };
      shader.uniforms.uRippleStrength = { value: opts.rippleStrength };
      shader.uniforms.uDampDistortion = { value: opts.dampDistortion };
      shader.uniforms.uDarkeningStrength = { value: opts.darkeningStrength };
      shader.uniforms.uPuddleThresh = { value: new THREE.Vector2(opts.puddleThresholdLow, opts.puddleThresholdHigh) };

      // Expose uniform handle on material userData for live tweaking if needed
      material.userData.wetUniforms = shader.uniforms;

      // --- Vertex Shader ---
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform mat4 uReflectMatrix;
          varying vec4 vReflectCoord;
          varying vec3 vWetWorldPos;
          `
        )
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
          #include <project_vertex>
          vec4 wetWorldPosition = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            wetWorldPosition = instanceMatrix * wetWorldPosition;
          #endif
          wetWorldPosition = modelMatrix * wetWorldPosition;
          vWetWorldPos = wetWorldPosition.xyz;
          vReflectCoord = uReflectMatrix * wetWorldPosition;
          `
        );

      // --- Fragment Shader ---
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uReflectTex;
          uniform sampler2D uBlurredReflectTex;
          uniform sampler2D uPuddleMap;
          uniform float uHasPuddleMap;
          uniform float uPuddleScale;
          uniform float uPuddleStrength;
          uniform float uWetness;
          uniform float uReflectIntensity;
          uniform float uRippleStrength;
          uniform float uDampDistortion;
          uniform float uDarkeningStrength;
          uniform vec2 uPuddleThresh;
          uniform float uWetTime;

          varying vec4 vReflectCoord;
          varying vec3 vWetWorldPos;

          float wetHash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.53);
            return fract(p.x * p.y);
          }

          float wetNoise2D(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(wetHash21(i), wetHash21(i + vec2(1.0, 0.0)), u.x),
              mix(wetHash21(i + vec2(0.0, 1.0)), wetHash21(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          float wetFbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
            for (int i = 0; i < 3; i++) {
              v += a * wetNoise2D(p);
              p = rot * p * 2.07 + vec2(13.7, 29.3);
              a *= 0.5;
            }
            return v * 1.0714286;
          }

          float wetFbm2(vec2 p) {
            mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
            float v = 0.5 * wetNoise2D(p);
            p = rot * p * 2.07 + vec2(13.7, 29.3);
            v += 0.25 * wetNoise2D(p);
            return v * 1.25;
          }

          // Fast loop-free analytical 3-wave concentric + breeze puddle ripples
          vec2 computePuddleRipple(vec2 worldXZ, float t) {
            // Wave 1: Expanding concentric raindrop ring layer A (seam-free inside cell)
            vec2 g1 = worldXZ * 0.75;
            vec2 f1 = fract(g1) - 0.5;
            float r1 = wetHash21(floor(g1));
            vec2 c1 = (vec2(fract(r1 * 17.3), fract(r1 * 43.7)) - 0.5) * 0.24;
            vec2 d1v = f1 - c1;
            float d1 = length(d1v);
            float ph1 = fract(t * (0.32 + fract(r1 * 11.1) * 0.22) + fract(r1 * 7.3));
            float ring1 = d1 - ph1 * 0.30;
            float env1 = exp(-ring1 * ring1 * 90.0) * (1.0 - ph1) * smoothstep(0.0, 0.08, ph1)
                       * smoothstep(0.37, 0.24, d1) * step(0.42, r1);
            vec2 grad = (d1v / max(d1, 0.001)) * (sin(ring1 * 40.0) * env1 * 0.85);

            // Wave 2: Staggered concentric raindrop ring layer B
            vec2 g2 = worldXZ * 0.56 + vec2(4.37, 2.91);
            vec2 f2 = fract(g2) - 0.5;
            float r2 = wetHash21(floor(g2) + 19.3);
            vec2 c2 = (vec2(fract(r2 * 29.1), fract(r2 * 53.3)) - 0.5) * 0.24;
            vec2 d2v = f2 - c2;
            float d2 = length(d2v);
            float ph2 = fract(t * (0.26 + fract(r2 * 13.7) * 0.20) + fract(r2 * 5.9));
            float ring2 = d2 - ph2 * 0.30;
            float env2 = exp(-ring2 * ring2 * 80.0) * (1.0 - ph2) * smoothstep(0.0, 0.08, ph2)
                       * smoothstep(0.37, 0.24, d2) * step(0.48, r2);
            grad += (d2v / max(d2, 0.001)) * (sin(ring2 * 34.0) * env2 * 0.72);

            // Wave 3: Gentle breeze micro-undulation across standing water
            float wA = sin(worldXZ.x * 2.3 + t * 1.1) * cos(worldXZ.y * 2.7 - t * 0.85);
            float wB = cos(worldXZ.x * 3.1 - worldXZ.y * 2.2 + t * 1.45);
            grad += vec2(wA * 0.18 + wB * 0.08, -wA * 0.13 + wB * 0.07);
            return grad;
          }
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>

          // Seamless world-space puddle + dampness field (zero tiling seams across road & lot)
          vec2 wetWorldXZ = vWetWorldPos.xz;
          float fbmMacro = wetFbm(wetWorldXZ * 0.11 + vec2(3.1, -1.7));
          float fbmMid   = wetFbm2(wetWorldXZ * 0.29 + vec2(-5.4, 8.2));
          float fbmMicro = wetNoise2D(wetWorldXZ * 1.45);

          float mapSample = 0.5;
          if (uHasPuddleMap > 0.5) {
            vec2 pUv1 = wetWorldXZ * uPuddleScale;
            vec2 pUv2 = (mat2(0.866, -0.5, 0.5, 0.866) * wetWorldXZ) * (uPuddleScale * 0.63) + vec2(0.37, 0.19);
            float m1 = texture2D(uPuddleMap, pUv1).r;
            float m2 = texture2D(uPuddleMap, pUv2).r;
            mapSample = mix(m1, m2, 0.35);
          }

          // Combine puddleMap with organic multi-frequency world FBM
          float puddleRaw = mix(fbmMacro * 0.68 + fbmMid * 0.32, mapSample * 0.62 + fbmMacro * 0.26 + fbmMid * 0.12, uHasPuddleMap);
          // Subtle localized drainage depressions for selective hero puddles
          float heroLotBias = exp(-pow((wetWorldXZ.x + 1.5) * 0.13, 2.0)) * exp(-pow((wetWorldXZ.y + 3.0) * 0.25, 2.0)) * 0.05;
          float heroRoadBias = exp(-pow((wetWorldXZ.y - 6.2) * 0.42, 2.0)) * 0.04;
          puddleRaw += heroLotBias + heroRoadBias + (fbmMicro - 0.5) * 0.03;

          // Selective crisp mirror puddle pools (~22% coverage) contrasted against dark matte charcoal tarmac
          float wetPuddleMask = smoothstep(0.63, 0.77, puddleRaw) * uPuddleStrength;
          float wetDampMask = clamp(smoothstep(0.42, 0.72, puddleRaw) * uWetness + wetPuddleMask, 0.0, 1.0);

          // Rich dark charcoal wet asphalt darkening
          float wetZone = clamp(max(wetDampMask, wetPuddleMask), 0.0, 1.0);
          diffuseColor.rgb *= mix(0.68, 0.28, wetZone);
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          // Keep non-puddle tarmac matte/charcoal, while standing puddles become glass-smooth mirrors
          roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.56), wetDampMask * 0.45);
          roughnessFactor = mix(roughnessFactor, 0.035, wetPuddleMask);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          // Dampen high-frequency normal sparkles on wet/damp borders & flatten inside puddles
          vec2 puddleRippleGrad = vec2(0.0);
          if (wetPuddleMask > 0.02) {
            puddleRippleGrad = computePuddleRipple(wetWorldXZ, uWetTime);
          }
          vec3 flatUpView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          normal = normalize(mix(normal, flatUpView, wetDampMask * 0.48));
          vec3 rippleView = normalize((viewMatrix * vec4(puddleRippleGrad.x * 0.028, 1.0, puddleRippleGrad.y * 0.028, 0.0)).xyz);
          normal = normalize(mix(normal, rippleView, wetPuddleMask * 0.92));
          `
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          // --- Real-Time HDR Planar Reflection Injection ---
          if (vReflectCoord.w > 0.001) {
            vec2 baseReflUv = vReflectCoord.xy / vReflectCoord.w;

            // World-space view vector & Schlick Fresnel
            vec3 wetViewDir = normalize(cameraPosition - vWetWorldPos);
            vec3 asphaltMicroN = normalize(vec3(
              (fbmMid - 0.5) * 0.085 + (fbmMicro - 0.5) * 0.045,
              1.0,
              (wetNoise2D(wetWorldXZ * 1.1 + 4.2) - 0.5) * 0.085
            ));
            vec3 puddleWaterN = normalize(vec3(
              puddleRippleGrad.x * 0.035,
              1.0,
              puddleRippleGrad.y * 0.035
            ));
            vec3 wetWorldN = normalize(mix(asphaltMicroN, puddleWaterN, wetPuddleMask));

            float wetNdotV = clamp(dot(wetWorldN, wetViewDir), 0.0, 1.0);
            float wetF0 = mix(0.028, 0.022, wetPuddleMask);
            float wetFresnel = wetF0 + (1.0 - wetF0) * pow(1.0 - wetNdotV, 5.0);

            // Subtle UV distortion: clean smooth streaks on damp asphalt, calm ripples in puddles
            vec2 dampUvOff = asphaltMicroN.xz * uDampDistortion * (1.0 - wetPuddleMask * 0.85);
            vec2 puddleUvOff = puddleRippleGrad * uRippleStrength;

            vec2 sharpUv = clamp(baseReflUv + puddleUvOff, 0.002, 0.998);
            vec2 blurUv  = clamp(baseReflUv + dampUvOff,  0.002, 0.998);

            vec3 sharpRefl = max(texture2D(uReflectTex, sharpUv).rgb, vec3(0.0));
            vec3 blurRefl  = max(texture2D(uBlurredReflectTex, blurUv).rgb, vec3(0.0));

            // Specular highlight compression so bright storefront windows & cobalt sign
            // keep rich color and photographic contrast without turning into whiteout
            sharpRefl = sharpRefl / (1.0 + 0.52 * sharpRefl);
            blurRefl  = blurRefl  / (1.0 + 0.58 * blurRefl);

            // Blend sharp mirror reflection in puddles with vertically-streaked blurred reflection on damp asphalt
            vec3 planarRefl = mix(blurRefl, sharpRefl, smoothstep(0.15, 0.82, wetPuddleMask));

            // Smooth edge mask inside reflection frustum
            float uvValid = smoothstep(0.0, 0.015, baseReflUv.x) * smoothstep(1.0, 0.985, baseReflUv.x)
                          * smoothstep(0.0, 0.015, baseReflUv.y) * smoothstep(1.0, 0.985, baseReflUv.y);

            // Keep damp tarmac dark charcoal with subtle colorful streaks; distinct puddles shine like dark glass
            float dampReflWeight = wetFresnel * wetDampMask * 0.095;
            float puddleReflWeight = mix(0.14, 0.58, wetFresnel);
            float finalReflWeight = mix(dampReflWeight, puddleReflWeight, wetPuddleMask) * uReflectIntensity * uvValid;

            // Attenuate underlying diffuse/IBL cleanly across damp & puddle zones before adding reflection
            float baseAtten = mix(1.0, max(0.18, 1.0 - finalReflWeight * 0.88), max(wetPuddleMask, wetDampMask * 0.45));
            outgoingLight *= baseAtten;
            outgoingLight += planarRefl * finalReflWeight;
          }
          #include <opaque_fragment>
          `
        );
    };

    material.needsUpdate = true;
    materialCounter++;
    return material;
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Reflection & Blur Pass
  // ---------------------------------------------------------------------------
  function update(mainCamera, time = 0) {
    sharedUniforms.uWetTime.value = time;

    if (!mainCamera) return;

    mainCamera.updateMatrixWorld();
    mainCamera.matrixWorld.decompose(_camPos, _camQuat, _camScale);

    // Skip reflection rendering if camera dips below the ground plane
    if (_camPos.y <= groundY + 0.01) return;

    // On mobile, render planar reflection + blur pass every 2nd frame
    // (always rendering on initial frames 0/1 or when forceNextUpdate is set after resize())
    const shouldRender = !isMobile || frameIndex < 2 || forceNextUpdate || (frameIndex % 2 === 0);
    frameIndex++;
    if (!shouldRender) return;
    forceNextUpdate = false;

    // Extract main camera world forward (-Z) and up (+Y)
    _camForward.set(0, 0, -1).applyQuaternion(_camQuat).normalize();
    _camUp.set(0, 1, 0).applyQuaternion(_camQuat).normalize();

    // Exact right-handed mirror across horizontal plane y = groundY:
    //  P_ref = (Px, 2*groundY - Py, Pz)
    //  D_ref = (Dx, -Dy, Dz)
    //  U_ref = (-Ux, +Uy, -Uz)  [so D_ref x U_ref = +reflectDir(Right), det = +1]
    _refPos.set(_camPos.x, 2.0 * groundY - _camPos.y, _camPos.z);
    _refForward.set(_camForward.x, -_camForward.y, _camForward.z);
    _refUp.set(-_camUp.x, _camUp.y, -_camUp.z);
    _refTarget.copy(_refPos).add(_refForward);

    reflectCamera.fov = mainCamera.fov;
    reflectCamera.aspect = mainCamera.aspect;
    reflectCamera.near = mainCamera.near;
    reflectCamera.far = mainCamera.far;
    reflectCamera.zoom = mainCamera.zoom;
    reflectCamera.updateProjectionMatrix();

    reflectCamera.position.copy(_refPos);
    reflectCamera.up.copy(_refUp);
    reflectCamera.lookAt(_refTarget);
    reflectCamera.updateMatrixWorld(true);

    // Compute projective texture matrix: bias * P_ref * V_ref
    textureMatrix
      .copy(BIAS_MATRIX)
      .multiply(reflectCamera.projectionMatrix)
      .multiply(reflectCamera.matrixWorldInverse);

    // Temporarily hide reflective ground meshes and skipReflection objects during reflection capture
    _hiddenObjects.length = 0;
    scene.traverse((obj) => {
      if (
        obj.visible &&
        obj.userData &&
        (obj.userData.isReflectiveGround === true || obj.userData.skipReflection === true)
      ) {
        obj.visible = false;
        _hiddenObjects.push(obj);
      }
    });

    // Save renderer state (avoid toggling renderer.clippingPlanes per-frame, which doubles shader programs
    // and hurts mobile Safari performance; all reflected scene geometry sits cleanly at y >= groundY)
    const prevTarget = renderer.getRenderTarget();
    const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
    const prevXrEnabled = renderer.xr.enabled;
    const prevToneMapping = renderer.toneMapping;

    renderer.shadowMap.autoUpdate = false;
    renderer.xr.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping;

    // 1. Render sharp HDR planar reflection
    renderer.setRenderTarget(reflectionTarget);
    renderer.clear(true, true, false);
    renderer.render(scene, reflectCamera);

    // Restore scene visibility immediately after main reflection pass
    for (let i = 0; i < _hiddenObjects.length; i++) {
      _hiddenObjects[i].visible = true;
    }
    _hiddenObjects.length = 0;

    // 2. Separable Blur Pass 1: Horizontal (subtle width)
    blurMaterial.uniforms.tDiffuse.value = reflectionTarget.texture;
    blurMaterial.uniforms.uDirection.value.set(0.85, 0.0);
    blurMaterial.uniforms.uTexelSize.value.set(1 / reflectionTarget.width, 1 / reflectionTarget.height);
    renderer.setRenderTarget(blurTempTarget);
    renderer.render(blurScene, blurCamera);

    // 3. Separable Blur Pass 2: Vertical (stretched for realistic wet-asphalt reflection streaks)
    blurMaterial.uniforms.tDiffuse.value = blurTempTarget.texture;
    blurMaterial.uniforms.uDirection.value.set(0.0, 2.35);
    blurMaterial.uniforms.uTexelSize.value.set(1 / blurTempTarget.width, 1 / blurTempTarget.height);
    renderer.setRenderTarget(blurredTarget);
    renderer.render(blurScene, blurCamera);

    // Restore renderer state
    renderer.toneMapping = prevToneMapping;
    renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    renderer.xr.enabled = prevXrEnabled;
    renderer.setRenderTarget(prevTarget);
  }

  function resize(w, h) {
    const dims = computeTargetDims(w, h, isMobile);
    reflectionTarget.setSize(dims.rw, dims.rh);
    blurTempTarget.setSize(dims.bw, dims.bh);
    blurredTarget.setSize(dims.bw, dims.bh);
    forceNextUpdate = true;
  }

  function dispose() {
    reflectionTarget.dispose();
    blurTempTarget.dispose();
    blurredTarget.dispose();
    fallbackPuddleTex.dispose();
    blurQuadGeo.dispose();
    blurMaterial.dispose();
  }

  return {
    reflectionTarget,
    blurredTarget,
    applyToWetMaterial,
    update,
    resize,
    dispose,
  };
}

function computeTargetDims(w, h, isMobile = false) {
  const aspect = Math.max(0.25, w / Math.max(1, h));
  const scale = isMobile ? 0.30 : 0.4;
  const maxW = isMobile ? 420 : 640;
  const maxH = isMobile ? 236 : 360;

  let rw = Math.round(w * scale);
  let rh = Math.round(h * scale);

  // Cap resolution while preserving aspect ratio for crisp speed & soft streaks
  if (rw > maxW) {
    rw = maxW;
    rh = Math.round(rw / aspect);
  }
  if (rh > maxH) {
    rh = maxH;
    rw = Math.round(rh * aspect);
  }

  rw = Math.max(64, rw);
  rh = Math.max(64, rh);

  const bw = Math.max(64, Math.round(rw * 0.65));
  const bh = Math.max(64, Math.round(rh * 0.65));
  return { rw, rh, bw, bh };
}
