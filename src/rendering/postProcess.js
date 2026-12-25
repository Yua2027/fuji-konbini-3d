import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

/**
 * Pure Three.js HDR Post-Processing & Bodycam Imaging Pipeline:
 *  1. Main HalfFloat HDR MSAA render target (with graceful samples fallback)
 *  2. GPU Auto Exposure (32x32 center-weighted log-luminance metering + 1x1 ping-pong eye adaptation)
 *  3. Multi-Level HDR Bloom (soft-knee bright pass -> 3 Kawase downsample -> 3 tent upsample + halation)
 *  4. Final AgX Filmic Tone Mapping + Gritty Bodycam Composite (subtle wide-angle barrel distortion,
 *     edge radial chromatic aberration, exact AgX inset/sigmoid/outset + sRGB, vignette, animated grain)
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 */
export function createPostProcessor(renderer, scene, camera) {
  const drawSize = new THREE.Vector2();
  renderer.getDrawingBufferSize(drawSize);
  let width = Math.max(2, drawSize.x || window.innerWidth);
  let height = Math.max(2, drawSize.y || window.innerHeight);

  let effectsEnabled = true;
  let elapsedTime = 0;
  let isFirstFrame = true;

  // Smooth tracked EV estimate for HUD display (mirrors GPU metering with zero GPU readback stall)
  let smoothedEV = 0.0;
  const _camForward = new THREE.Vector3();
  const _toStore = new THREE.Vector3();
  const _storeCenter = new THREE.Vector3(LAYOUT.konbini.centerX, 2.2, LAYOUT.konbini.frontZ);

  // Determine supported MSAA sample count (disable MSAA on software WebGL like SwiftShader/llvmpipe)
  let isSoftwareWebGL = false;
  try {
    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = String(
      (debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) : '') ||
      gl.getParameter(gl.RENDERER) ||
      ''
    );
    isSoftwareWebGL = /swiftshader|llvmpipe/i.test(rendererStr);
  } catch {
    isSoftwareWebGL = false;
  }

  const maxSamples = (!isSoftwareWebGL && renderer.capabilities.isWebGL2)
    ? Math.min(4, renderer.capabilities.maxSamples || 0)
    : 0;

  const sceneTarget = createSceneTarget(width, height, maxSamples);

  // ---------------------------------------------------------------------------
  // GPU Auto-Exposure Targets (32x32 log-lum + 1x1 ping-pong adaptation)
  // ---------------------------------------------------------------------------
  const lumTarget = new THREE.WebGLRenderTarget(32, 32, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const adaptTargetOpts = {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const adaptTargets = [
    new THREE.WebGLRenderTarget(1, 1, adaptTargetOpts),
    new THREE.WebGLRenderTarget(1, 1, adaptTargetOpts),
  ];
  let adaptReadIdx = 0;
  let adaptWriteIdx = 1;

  // ---------------------------------------------------------------------------
  // Multi-Level HDR Bloom Pyramid (4 levels: 1/2, 1/4, 1/8, 1/16)
  // ---------------------------------------------------------------------------
  const bloomOpts = {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };

  const bloomDown = [];
  const bloomUp = [];
  for (let i = 0; i < 4; i++) {
    const scale = Math.pow(2, i + 1);
    const bw = Math.max(2, Math.floor(width / scale));
    const bh = Math.max(2, Math.floor(height / scale));
    bloomDown.push(new THREE.WebGLRenderTarget(bw, bh, bloomOpts));
    if (i < 3) {
      bloomUp.push(new THREE.WebGLRenderTarget(bw, bh, bloomOpts));
    }
  }

  // Shared fullscreen quad infrastructure
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadScene = new THREE.Scene();
  const quadMesh = new THREE.Mesh(quadGeo, null);
  quadMesh.frustumCulled = false;
  quadScene.add(quadMesh);

  const FULLSCREEN_VERT = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Pass 1: Center-Weighted 32x32 Log-Luminance Metering
  // ---------------------------------------------------------------------------
  const lumMat = new THREE.ShaderMaterial({
    name: 'AutoExposureLuminancePass',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneTarget.texture },
      uTexelSize: { value: new THREE.Vector2(1 / width, 1 / height) },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform vec2 uTexelSize;
      varying vec2 vUv;

      void main() {
        // 4-tap box supersample per 32x32 cell to avoid headlight/sign flicker
        vec2 off = vec2(1.0 / 64.0) * 0.5;
        vec3 c0 = texture2D(tScene, clamp(vUv + vec2(-off.x, -off.y), 0.001, 0.999)).rgb;
        vec3 c1 = texture2D(tScene, clamp(vUv + vec2( off.x, -off.y), 0.001, 0.999)).rgb;
        vec3 c2 = texture2D(tScene, clamp(vUv + vec2(-off.x,  off.y), 0.001, 0.999)).rgb;
        vec3 c3 = texture2D(tScene, clamp(vUv + vec2( off.x,  off.y), 0.001, 0.999)).rgb;
        vec3 col = 0.25 * (c0 + c1 + c2 + c3);

        // Rec.709 luminance clamped safely against extreme emissive outliers
        float lum = dot(max(col, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
        lum = clamp(lum, 0.002, 24.0);
        float logLum = log(lum);

        // Center-weighted metering: strongest weight inside central 55% of frame
        vec2 centered = (vUv - 0.5) * 2.0;
        float r2 = dot(centered, centered);
        float weight = 0.22 + 0.78 * exp(-r2 * 4.8);

        gl_FragColor = vec4(logLum * weight, weight, 0.0, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------------------
  // Pass 2: 1x1 Temporal Eye-Adaptation Pass
  // ---------------------------------------------------------------------------
  const adaptMat = new THREE.ShaderMaterial({
    name: 'AutoExposureAdaptPass',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tLumMap: { value: lumTarget.texture },
      tPrevAdapt: { value: adaptTargets[0].texture },
      uDt: { value: 0.016 },
      uAdaptSpeed: { value: 2.4 },
      uFirstFrame: { value: 1.0 },
      uMinLum: { value: 0.08 },
      uMaxLum: { value: 3.5 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tLumMap;
      uniform sampler2D tPrevAdapt;
      uniform float uDt;
      uniform float uAdaptSpeed;
      uniform float uFirstFrame;
      uniform float uMinLum;
      uniform float uMaxLum;
      varying vec2 vUv;

      void main() {
        // 8x8 bilinear tap grid across the 32x32 luminance map (executes only 1 fragment!)
        float sumWeightedLogLum = 0.0;
        float sumWeight = 0.0;
        for (int y = 0; y < 8; y++) {
          for (int x = 0; x < 8; x++) {
            vec2 sampleUv = (vec2(float(x), float(y)) + 0.5) / 8.0;
            vec2 data = texture2D(tLumMap, sampleUv).rg;
            sumWeightedLogLum += data.r;
            sumWeight += data.g;
          }
        }

        float avgLogLum = sumWeightedLogLum / max(sumWeight, 0.0001);
        float currentLum = clamp(exp(avgLogLum), uMinLum, uMaxLum);

        float prevLum = texture2D(tPrevAdapt, vec2(0.5)).r;
        if (uFirstFrame > 0.5 || prevLum <= 0.0001) {
          prevLum = currentLum;
        }

        // Slightly faster iris stop-down when entering bright lights, smoother recovery in dark
        float speed = (currentLum > prevLum) ? (uAdaptSpeed * 1.3) : (uAdaptSpeed * 0.85);
        float alpha = 1.0 - exp(-clamp(uDt, 0.0, 0.25) * speed);
        float adaptedLum = clamp(mix(prevLum, currentLum, alpha), uMinLum, uMaxLum);

        gl_FragColor = vec4(adaptedLum, currentLum, 0.0, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------------------
  // Pass 3: Bloom Bright-Pass Extraction (Soft Knee Threshold)
  // ---------------------------------------------------------------------------
  const brightPassMat = new THREE.ShaderMaterial({
    name: 'HDRBloomBrightPass',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneTarget.texture },
      uTexelSize: { value: new THREE.Vector2(1 / width, 1 / height) },
      uThreshold: { value: 1.40 },
      uKnee: { value: 0.5 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform vec2 uTexelSize;
      uniform float uThreshold;
      uniform float uKnee;
      varying vec2 vUv;

      vec3 softThreshold(vec3 col) {
        float br = max(col.r, max(col.g, col.b));
        float soft = br - uThreshold + uKnee;
        soft = clamp(soft, 0.0, 2.0 * uKnee);
        soft = (soft * soft) / max(4.0 * uKnee, 0.0001);
        float contrib = max(soft, br - uThreshold) / max(br, 0.0001);
        return min(col * contrib, vec3(14.0));
      }

      void main() {
        // Karis-weighted 4-tap anti-firefly downsample during bright extraction
        vec2 d = uTexelSize * 0.5;
        vec3 s0 = softThreshold(max(texture2D(tScene, vUv + vec2(-d.x, -d.y)).rgb, vec3(0.0)));
        vec3 s1 = softThreshold(max(texture2D(tScene, vUv + vec2( d.x, -d.y)).rgb, vec3(0.0)));
        vec3 s2 = softThreshold(max(texture2D(tScene, vUv + vec2(-d.x,  d.y)).rgb, vec3(0.0)));
        vec3 s3 = softThreshold(max(texture2D(tScene, vUv + vec2( d.x,  d.y)).rgb, vec3(0.0)));

        float w0 = 1.0 / (1.0 + max(s0.r, max(s0.g, s0.b)));
        float w1 = 1.0 / (1.0 + max(s1.r, max(s1.g, s1.b)));
        float w2 = 1.0 / (1.0 + max(s2.r, max(s2.g, s2.b)));
        float w3 = 1.0 / (1.0 + max(s3.r, max(s3.g, s3.b)));

        vec3 outCol = (s0 * w0 + s1 * w1 + s2 * w2 + s3 * w3) / max(w0 + w1 + w2 + w3, 0.0001);
        gl_FragColor = vec4(outCol, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------------------
  // Pass 4: Dual-Kawase Progressive Downsample Blur
  // ---------------------------------------------------------------------------
  const kawaseDownMat = new THREE.ShaderMaterial({
    name: 'HDRBloomKawaseDown',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tInput: { value: null },
      uTexelSize: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tInput;
      uniform vec2 uTexelSize;
      varying vec2 vUv;

      void main() {
        // 13-tap Call of Duty / Kawase downsample filter
        vec2 t = uTexelSize;
        vec3 a = texture2D(tInput, vUv + vec2(-2.0 * t.x,  2.0 * t.y)).rgb;
        vec3 b = texture2D(tInput, vUv + vec2( 0.0,        2.0 * t.y)).rgb;
        vec3 c = texture2D(tInput, vUv + vec2( 2.0 * t.x,  2.0 * t.y)).rgb;

        vec3 d = texture2D(tInput, vUv + vec2(-2.0 * t.x,  0.0)).rgb;
        vec3 e = texture2D(tInput, vUv).rgb;
        vec3 f = texture2D(tInput, vUv + vec2( 2.0 * t.x,  0.0)).rgb;

        vec3 g = texture2D(tInput, vUv + vec2(-2.0 * t.x, -2.0 * t.y)).rgb;
        vec3 h = texture2D(tInput, vUv + vec2( 0.0,       -2.0 * t.y)).rgb;
        vec3 i = texture2D(tInput, vUv + vec2( 2.0 * t.x, -2.0 * t.y)).rgb;

        vec3 j = texture2D(tInput, vUv + vec2(-t.x,  t.y)).rgb;
        vec3 k = texture2D(tInput, vUv + vec2( t.x,  t.y)).rgb;
        vec3 l = texture2D(tInput, vUv + vec2(-t.x, -t.y)).rgb;
        vec3 m = texture2D(tInput, vUv + vec2( t.x, -t.y)).rgb;

        vec3 col = e * 0.125;
        col += (a + c + g + i) * 0.03125;
        col += (b + d + f + h) * 0.0625;
        col += (j + k + l + m) * 0.125;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------------------
  // Pass 5: 9-Tap Tent Upsample + Additive Combine (with subtle warm halation)
  // ---------------------------------------------------------------------------
  const kawaseUpMat = new THREE.ShaderMaterial({
    name: 'HDRBloomTentUp',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tLowRes: { value: null },
      tHighRes: { value: null },
      uTexelSize: { value: new THREE.Vector2(1, 1) },
      uWeight: { value: 0.72 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tLowRes;
      uniform sampler2D tHighRes;
      uniform vec2 uTexelSize;
      uniform float uWeight;
      varying vec2 vUv;

      void main() {
        vec2 t = uTexelSize * 1.35;
        vec3 sum = vec3(0.0);
        sum += texture2D(tLowRes, vUv + vec2(-t.x,  t.y)).rgb * 1.0;
        sum += texture2D(tLowRes, vUv + vec2( 0.0,  t.y)).rgb * 2.0;
        sum += texture2D(tLowRes, vUv + vec2( t.x,  t.y)).rgb * 1.0;

        sum += texture2D(tLowRes, vUv + vec2(-t.x,  0.0)).rgb * 2.0;
        sum += texture2D(tLowRes, vUv).rgb                    * 4.0;
        sum += texture2D(tLowRes, vUv + vec2( t.x,  0.0)).rgb * 2.0;

        sum += texture2D(tLowRes, vUv + vec2(-t.x, -t.y)).rgb * 1.0;
        sum += texture2D(tLowRes, vUv + vec2( 0.0, -t.y)).rgb * 2.0;
        sum += texture2D(tLowRes, vUv + vec2( t.x, -t.y)).rgb * 1.0;

        vec3 upBlurred = sum * (1.0 / 16.0);
        vec3 highRes = texture2D(tHighRes, vUv).rgb;

        gl_FragColor = vec4(highRes + upBlurred * uWeight, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------------------
  // Pass 6: Final AgX Filmic + Gritty Bodycam Composite Pass
  // ---------------------------------------------------------------------------
  const compositeMat = new THREE.ShaderMaterial({
    name: 'AgXBodycamCompositePass',
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneTarget.texture },
      tBloom: { value: bloomUp[0].texture },
      tAdapt: { value: adaptTargets[0].texture },
      uBloomStrength: { value: 0.20 },
      uKeyValue: { value: 0.175 },
      uDistortionK: { value: 0.032 },
      uDistortionZoom: { value: 0.985 },
      uChromaticAberration: { value: 0.0018 },
      uTime: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(width, height) },
      uEffectsEnabled: { value: 1.0 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform sampler2D tAdapt;
      uniform float uBloomStrength;
      uniform float uKeyValue;
      uniform float uDistortionK;
      uniform float uDistortionZoom;
      uniform float uChromaticAberration;
      uniform float uTime;
      uniform vec2 uResolution;
      uniform float uEffectsEnabled;

      varying vec2 vUv;

      // Exact Troy Sobotka / Blender AgX Inset & Outset Matrices (column-major GLSL)
      const mat3 AGX_INSET_MATRIX = mat3(
        0.842479062253094,  0.0423282422610123, 0.0423756549057051,
        0.0784335999999992, 0.878468636469772,  0.0784336,
        0.0792237451477643, 0.0791661274605434, 0.879142973793104
      );

      const mat3 AGX_OUTSET_MATRIX = mat3(
         1.19687900512017,   -0.0528968517574562, -0.0529716355144438,
        -0.0980208811401368,  1.15190312990417,   -0.0980434501171241,
        -0.0990297440797205, -0.0989611768448433,  1.15107367264116
      );

      vec3 agxDefaultContrastApprox(vec3 x) {
        vec3 x2 = x * x;
        vec3 x4 = x2 * x2;
        return + 15.5     * x4 * x2
               - 40.14    * x4 * x
               + 31.96    * x4
               - 6.868    * x2 * x
               + 0.4298   * x2
               + 0.1191   * x
               - 0.00232;
      }

      // AgX Filmic Tone Mapping (returns linear display-referred color ready for sRGB OETF)
      vec3 agxToneMapping(vec3 val) {
        const float minEv = -12.47393;
        const float maxEv = 4.026069;

        val = max(val, vec3(0.0));
        val = AGX_INSET_MATRIX * val;
        val = max(val, vec3(1e-10));
        val = log2(val);
        val = (val - minEv) / (maxEv - minEv);
        val = clamp(val, 0.0, 1.0);

        // Apply AgX sigmoid contrast curve
        val = agxDefaultContrastApprox(val);
        val = AGX_OUTSET_MATRIX * val;
        val = clamp(val, 0.0, 1.0);

        // Subtle AgX Punchy look to keep cobalt signs, taillights & alpenglow rich
        vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);
        float luma = dot(val, lumaWeights);
        val = pow(val, vec3(1.08));
        val = mix(vec3(luma), val, 1.14);
        val = clamp(val, 0.0, 1.0);

        // Convert AgX display-encoded (~2.2) back to linear before exact sRGB OETF
        return pow(val, vec3(2.2));
      }

      vec3 linearToSRGB(vec3 c) {
        c = clamp(c, 0.0, 1.0);
        vec3 low = c * 12.92;
        vec3 high = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
        return mix(low, high, step(vec3(0.0031308), c));
      }

      // Animated high-frequency film grain hash
      float grainHash(vec2 p, float t) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031 + fract(t * 7.13));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec2 barrelDistort(vec2 uv) {
        vec2 c = uv - 0.5;
        float r2 = dot(c, c);
        // Subtle wide-angle bodycam lens curvature + slight zoom so corners never clip black
        c *= (1.0 + uDistortionK * r2) * uDistortionZoom;
        return clamp(c + 0.5, 0.0005, 0.9995);
      }

      void main() {
        vec2 uv = (uEffectsEnabled > 0.5) ? barrelDistort(vUv) : vUv;
        vec2 centered = uv - 0.5;
        float r2 = dot(centered, centered);

        // Read HDR scene with subtle radial corner chromatic aberration
        vec3 sceneCol;
        if (uEffectsEnabled > 0.5) {
          vec2 caOffset = centered * (uChromaticAberration * (0.4 + 2.8 * r2));
          float r = texture2D(tScene, clamp(uv + caOffset, 0.0005, 0.9995)).r;
          float g = texture2D(tScene, uv).g;
          float b = texture2D(tScene, clamp(uv - caOffset, 0.0005, 0.9995)).b;
          sceneCol = vec3(r, g, b);
        } else {
          sceneCol = texture2D(tScene, uv).rgb;
        }

        // Read multi-level bloom + subtle photographic halation tint
        vec3 bloomCol = texture2D(tBloom, uv).rgb;
        // Faint warm crimson-amber lens halation on high-energy highlights
        vec3 halation = bloomCol * vec3(1.04, 0.99, 0.98);

        vec3 hdr = sceneCol + ((uEffectsEnabled > 0.5) ? (halation * uBloomStrength) : vec3(0.0));

        // GPU Auto-Exposure multiplication
        float adaptedLum = clamp(texture2D(tAdapt, vec2(0.5)).r, 0.08, 3.5);
        float exposure = uKeyValue / adaptedLum;
        hdr *= exposure;

        // AgX Filmic Tone Mapping -> Linear Display
        vec3 linearCol = agxToneMapping(hdr);

        if (uEffectsEnabled > 0.5) {
          // Subtle wide-angle lens vignette (in linear space)
          float dist = length(centered * vec2(1.05, 1.0));
          float vig = 1.0 - smoothstep(0.32, 0.92, dist) * 0.28;
          linearCol *= vig;
        }

        // Exact Linear -> sRGB encoding
        vec3 srgbCol = linearToSRGB(linearCol);

        if (uEffectsEnabled > 0.5) {
          // Luminance-weighted animated film grain (noticeable in shadows like a twilight bodycam sensor)
          float g1 = grainHash(gl_FragCoord.xy, uTime);
          float g2 = grainHash(gl_FragCoord.xy + vec2(37.0, 17.0), uTime + 0.37);
          float grain = (g1 + g2 - 1.0); // Triangular PDF zero-mean [-1, 1]
          float lum = dot(srgbCol, vec3(0.2126, 0.7152, 0.0722));
          float shadowWeight = mix(1.0, 0.25, smoothstep(0.05, 0.75, lum));
          srgbCol = clamp(srgbCol + grain * 0.020 * shadowWeight, 0.0, 1.0);
        }

        gl_FragColor = vec4(srgbCol, 1.0);
      }
    `,
  });

  // ---------------------------------------------------------------------------
  // Render Pipeline Execution
  // ---------------------------------------------------------------------------
  function render(dt = 0.016) {
    const safeDt = Math.max(0.001, Math.min(0.1, dt || 0.016));
    elapsedTime += safeDt;

    // Update lightweight analytic EV readout synchronized with camera direction & adaptation speed
    updateAnalyticEV(safeDt);

    const prevToneMapping = renderer.toneMapping;
    const prevTarget = renderer.getRenderTarget();

    // 1. Render full HDR linear scene into MSAA HalfFloat render target
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(sceneTarget);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);

    // 2. GPU Auto-Exposure Pass 1: 32x32 center-weighted log-luminance map
    lumMat.uniforms.tScene.value = sceneTarget.texture;
    lumMat.uniforms.uTexelSize.value.set(1 / width, 1 / height);
    quadMesh.material = lumMat;
    renderer.setRenderTarget(lumTarget);
    renderer.render(quadScene, quadCamera);

    // 3. GPU Auto-Exposure Pass 2: 1x1 ping-pong temporal adaptation
    adaptMat.uniforms.tLumMap.value = lumTarget.texture;
    adaptMat.uniforms.tPrevAdapt.value = adaptTargets[adaptReadIdx].texture;
    adaptMat.uniforms.uDt.value = safeDt;
    adaptMat.uniforms.uFirstFrame.value = isFirstFrame ? 1.0 : 0.0;
    quadMesh.material = adaptMat;
    renderer.setRenderTarget(adaptTargets[adaptWriteIdx]);
    renderer.render(quadScene, quadCamera);

    // Swap ping-pong buffers
    const tmp = adaptReadIdx;
    adaptReadIdx = adaptWriteIdx;
    adaptWriteIdx = tmp;
    isFirstFrame = false;

    // 4. Multi-Level HDR Bloom (Bright Pass -> 3 Downsample -> 3 Upsample)
    if (effectsEnabled) {
      // Bright extract -> bloomDown[0] (1/2 res)
      brightPassMat.uniforms.tScene.value = sceneTarget.texture;
      brightPassMat.uniforms.uTexelSize.value.set(1 / width, 1 / height);
      quadMesh.material = brightPassMat;
      renderer.setRenderTarget(bloomDown[0]);
      renderer.render(quadScene, quadCamera);

      // Progressive Kawase Downsample: 0->1, 1->2, 2->3
      quadMesh.material = kawaseDownMat;
      for (let i = 0; i < 3; i++) {
        const src = bloomDown[i];
        const dst = bloomDown[i + 1];
        kawaseDownMat.uniforms.tInput.value = src.texture;
        kawaseDownMat.uniforms.uTexelSize.value.set(1 / src.width, 1 / src.height);
        renderer.setRenderTarget(dst);
        renderer.render(quadScene, quadCamera);
      }

      // Progressive 9-Tap Tent Upsample Additive Combine: 3->2, 2->1, 1->0
      quadMesh.material = kawaseUpMat;
      const upWeights = [0.68, 0.74, 0.80]; // Slightly stronger broad halation glow on coarser mips
      for (let i = 2; i >= 0; i--) {
        const lowSrc = i === 2 ? bloomDown[3] : bloomUp[i + 1];
        const highSrc = bloomDown[i];
        const dst = bloomUp[i];
        kawaseUpMat.uniforms.tLowRes.value = lowSrc.texture;
        kawaseUpMat.uniforms.tHighRes.value = highSrc.texture;
        kawaseUpMat.uniforms.uTexelSize.value.set(1 / lowSrc.width, 1 / lowSrc.height);
        kawaseUpMat.uniforms.uWeight.value = upWeights[i];
        renderer.setRenderTarget(dst);
        renderer.render(quadScene, quadCamera);
      }
    }

    // 5. Final AgX Filmic + Gritty Bodycam Composite Pass to screen
    compositeMat.uniforms.tScene.value = sceneTarget.texture;
    compositeMat.uniforms.tBloom.value = bloomUp[0].texture;
    compositeMat.uniforms.tAdapt.value = adaptTargets[adaptReadIdx].texture;
    compositeMat.uniforms.uTime.value = elapsedTime;
    compositeMat.uniforms.uResolution.value.set(width, height);
    compositeMat.uniforms.uEffectsEnabled.value = effectsEnabled ? 1.0 : 0.0;

    quadMesh.material = compositeMat;
    renderer.setRenderTarget(null);
    renderer.render(quadScene, quadCamera);

    // Restore renderer toneMapping state
    renderer.toneMapping = prevToneMapping;
    if (prevTarget) {
      renderer.setRenderTarget(prevTarget);
    }
  }

  /**
   * Computes a smooth live EV estimate reflecting exposure shifts between
   * the bright glowing konbini windows, the balanced twilight panorama, and dark sky.
   */
  function updateAnalyticEV(dt) {
    if (!camera) return;
    camera.getWorldDirection(_camForward);
    _toStore.subVectors(_storeCenter, camera.position);
    const distToStore = _toStore.length();
    _toStore.normalize();

    const storeAlign = Math.max(0, _camForward.dot(_toStore));
    const storeProximity = Math.exp(-Math.max(0, distToStore - 4.0) * 0.065);
    const skyPitch = Math.max(0, _camForward.y);
    const groundPitch = Math.max(0, -_camForward.y);

    // Estimated scene luminance in linear units (mirrors calibrated GPU metering)
    const estLum = THREE.MathUtils.clamp(
      0.16 + storeAlign * storeAlign * (0.18 + 0.45 * storeProximity) - skyPitch * 0.07 - groundPitch * 0.04,
      0.08,
      2.0
    );
    const targetExposure = 0.175 / estLum;
    const targetEV = Math.log2(Math.max(0.1, targetExposure));

    const alpha = 1.0 - Math.exp(-dt * 2.4);
    if (isFirstFrame) {
      smoothedEV = targetEV;
    } else {
      smoothedEV += (targetEV - smoothedEV) * alpha;
    }
  }

  function resize(w, h) {
    const dpr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
    width = Math.max(2, Math.round(w * dpr));
    height = Math.max(2, Math.round(h * dpr));

    sceneTarget.setSize(width, height);
    for (let i = 0; i < 4; i++) {
      const scale = Math.pow(2, i + 1);
      const bw = Math.max(2, Math.floor(width / scale));
      const bh = Math.max(2, Math.floor(height / scale));
      bloomDown[i].setSize(bw, bh);
      if (i < 3) {
        bloomUp[i].setSize(bw, bh);
      }
    }
  }

  function getExposureEV() {
    return smoothedEV;
  }

  function setEffectsEnabled(enabled) {
    effectsEnabled = Boolean(enabled);
  }

  function dispose() {
    sceneTarget.dispose();
    lumTarget.dispose();
    adaptTargets[0].dispose();
    adaptTargets[1].dispose();
    for (const rt of bloomDown) rt.dispose();
    for (const rt of bloomUp) rt.dispose();
    quadGeo.dispose();
    lumMat.dispose();
    adaptMat.dispose();
    brightPassMat.dispose();
    kawaseDownMat.dispose();
    kawaseUpMat.dispose();
    compositeMat.dispose();
  }

  return {
    render,
    resize,
    getExposureEV,
    setEffectsEnabled,
    dispose,
  };
}

function createSceneTarget(w, h, samples) {
  try {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: true,
      stencilBuffer: false,
      samples,
    });
  } catch {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
    });
  }
}
