import * as THREE from 'three';
import { LAYOUT } from './config/layout.js';
import { createTextureLibrary } from './textures/pbrTextures.js';
import { createSkyAndFuji } from './rendering/skyAndFuji.js';
import { createWetReflectionSystem } from './rendering/wetReflections.js';
import { createGISystem } from './rendering/giSystem.js';
import { createPostProcessor } from './rendering/postProcess.js';
import { createKonbini } from './world/konbini.js';
import { createVehicles } from './world/vehicles.js';
import { createStreetAndProps } from './world/streetAndProps.js';
import { createTrafficSystem } from './world/traffic.js';
import { createBodycamController } from './camera/bodycamController.js';
import { createSoundFx } from './utils/soundFx.js';

const canvas = document.getElementById('scene-canvas');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBar = document.getElementById('loading-bar');
const loadingStatus = document.getElementById('loading-status');
const hudEl = document.getElementById('hud');
const hudClock = document.getElementById('hud-clock');
const hudEv = document.getElementById('hud-ev');
const hudFps = document.getElementById('hud-fps');
const impactAlertEl = document.getElementById('impact-alert');
const impactAlertTextEl = document.getElementById('impact-alert-text');
const presetButtons = Array.from(document.querySelectorAll('#hud-presets button'));

function setProgress(pct, msg) {
  if (loadingBar) loadingBar.style.width = `${pct}%`;
  if (loadingStatus) loadingStatus.textContent = msg;
}

function detectMobileOrTablet() {
  const ua = navigator.userAgent || '';
  const isTouchMac = navigator.maxTouchPoints > 1 && /Macintosh|Mac OS X/i.test(ua);
  const isMobileUA = /iPad|iPhone|iPod|Android|Mobile/i.test(ua);
  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return isTouchMac || isMobileUA || isCoarse;
}

async function init() {
  setProgress(15, 'Initializing WebGL2 HDR Renderer...');

  const isMobile = detectMobileOrTablet();
  const isCaptureMode = new URLSearchParams(window.location.search).has('capture');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // MSAA handled inside HDR render target on desktop
    powerPreference: 'high-performance',
    stencil: false,
    // preserveDrawingBuffer=true forces expensive full-frame copy on iPad/iPhone Safari; enable only in capture mode
    preserveDrawingBuffer: isCaptureMode,
  });

  const gl = renderer.getContext();
  const dbgExt = gl.getExtension('WEBGL_debug_renderer_info');
  const glRenderer = dbgExt
    ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) || '')
    : String(gl.getParameter(gl.RENDERER) || '');
  const isSoftwareGL = /swiftshader|llvmpipe|software/i.test(glRenderer);

  const perfProfile = { isMobile, isSoftwareGL };

  // Cap DPR tightly on iPad/iPhone Retina so Apple mobile GPUs stay locked at smooth 60 FPS
  const targetDpr = isSoftwareGL
    ? 1
    : isMobile
      ? Math.min(window.devicePixelRatio || 1, 1.15)
      : Math.min(window.devicePixelRatio || 1, 1.75);

  renderer.setPixelRatio(targetDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // Handled by custom AgX HDR post-processor
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  // Subtle twilight atmospheric fog for mid-distance depth (Fuji shader handles its own long-range aerial perspective)
  scene.fog = new THREE.FogExp2(0x1f263c, 0.0022);

  // 26mm wide-angle bodycam optic (~48 deg vertical FOV on 16:9)
  const camera = new THREE.PerspectiveCamera(
    48,
    window.innerWidth / window.innerHeight,
    0.12,
    6500
  );

  // Yield briefly so progress bar updates
  await new Promise((r) => setTimeout(r, 10));
  setProgress(32, 'Generating procedural PBR textures, puddles & signage...');
  const textures = createTextureLibrary(renderer);

  await new Promise((r) => setTimeout(r, 10));
  setProgress(50, 'Building twilight atmosphere, Mount Fuji & HDR GI...');
  const skyAndFuji = createSkyAndFuji(scene);
  const giSystem = createGISystem(renderer, scene, perfProfile);
  const wetReflections = createWetReflectionSystem(renderer, scene, LAYOUT.groundY, perfProfile);

  await new Promise((r) => setTimeout(r, 10));
  setProgress(68, 'Constructing convenience store architecture & interior...');
  const konbini = createKonbini(textures);
  scene.add(konbini.group);

  await new Promise((r) => setTimeout(r, 10));
  setProgress(82, 'Placing wet asphalt, parked vehicles, live traffic & neighborhood...');
  const vehicles = createVehicles(textures);
  scene.add(vehicles.group);

  const streetAndProps = createStreetAndProps(textures, wetReflections);
  scene.add(streetAndProps.group);

  const soundFx = createSoundFx();
  const traffic = createTrafficSystem(textures, soundFx);
  scene.add(traffic.group);

  // Bake static shadows once after all static geometry is mounted (huge FPS win on iPad/mobile)
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  setProgress(92, 'Setting up HDR Auto-Exposure & Bodycam optics...');
  const postProcessor = createPostProcessor(renderer, scene, camera, perfProfile);

  function highlightPreset(idx) {
    presetButtons.forEach((btn, i) => {
      btn.classList.toggle('active', i === idx);
    });
  }

  const controller = createBodycamController(camera, canvas, highlightPreset);

  // Unlock Web Audio SFX cleanly on first user interaction (iOS/iPadOS Safari requirement)
  const unlockAudioOnce = () => {
    soundFx.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { once: true, passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { once: true, passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { once: true, passive: true });

  presetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.preset || '0', 10);
      controller.setPreset(idx, false);
    });
  });

  // Toggle HUD visibility with H
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') {
      hudEl?.classList.toggle('hidden');
    }
  });

  // Resize handler
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    wetReflections.resize(w, h);
    postProcessor.resize(w, h);
  });

  let impactAlertTimer = 0;
  function showImpactAlert(text, duration = 1.8) {
    impactAlertTimer = Math.max(impactAlertTimer, duration);
    if (impactAlertTextEl) impactAlertTextEl.textContent = text;
    if (impactAlertEl) impactAlertEl.classList.add('visible');
  }

  const trafficCallbacks = {
    onImpact(info) {
      controller.triggerImpact(info);
      if (postProcessor.triggerImpact) {
        postProcessor.triggerImpact(info.severity ?? 1.0);
      }
      const kmh = Math.round((info.speed || 0) * 3.6);
      showImpactAlert(`IMPACT DETECTED // ${kmh} km/h EMERGENCY BRAKE`, 2.0);
    },
    onNearMiss(info) {
      controller.triggerNearMiss(info);
      showImpactAlert('PROXIMITY WARNING // WATCH TRAFFIC', 0.9);
    },
    onPush(dx, dz) {
      controller.applyPush(dx, dz);
    },
  };

  let paused = false;
  const clock = new THREE.Clock();
  let elapsed = 0;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let hudTimer = 0;
  const baseEpoch = new Date('2026-10-18T17:42:09').getTime();

  function renderFrame(dt) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    elapsed += safeDt;

    controller.update(safeDt, elapsed);
    traffic.update(safeDt, elapsed, controller.getPositionRef(), trafficCallbacks);

    skyAndFuji.update(elapsed, camera);
    if (giSystem.update) giSystem.update(elapsed);
    if (konbini.update) konbini.update(elapsed);
    if (vehicles.update) vehicles.update(elapsed);
    if (streetAndProps.update) streetAndProps.update(elapsed);

    // 1. Real-time planar HDR wet-ground reflection pass
    wetReflections.update(camera, elapsed);

    // 2. Main HDR render + GPU Auto Exposure + Bloom + AgX Bodycam Post-Process
    postProcessor.render(safeDt);

    if (impactAlertTimer > 0) {
      impactAlertTimer -= safeDt;
      if (impactAlertTimer <= 0 && impactAlertEl) {
        impactAlertEl.classList.remove('visible');
      }
    }

    // Update HUD telemetry at ~4Hz
    fpsAccum += safeDt;
    fpsFrames += 1;
    hudTimer += safeDt;
    if (hudTimer >= 0.25) {
      const fps = fpsAccum > 0 ? Math.round(fpsFrames / fpsAccum) : 0;
      if (hudFps) hudFps.textContent = `${fps} FPS`;
      if (hudEv && postProcessor.getExposureEV) {
        const ev = postProcessor.getExposureEV();
        hudEv.textContent = `EV ${ev >= 0 ? '+' : ''}${ev.toFixed(2)}`;
      }
      if (hudClock) {
        const d = new Date(baseEpoch + Math.floor(elapsed * 1000));
        const pad = (n) => String(n).padStart(2, '0');
        hudClock.textContent =
          `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
          `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      }
      fpsAccum = 0;
      fpsFrames = 0;
      hudTimer = 0;
    }
  }

  // Expose deterministic inspection API for visual verification & interactive testing
  window.__fujiApp = {
    scene,
    camera,
    renderer,
    controller,
    postProcessor,
    traffic,
    perfProfile,
    setPreset: (idx, instant = true) => controller.setPreset(idx, instant),
    setPose: (pos, lookAt) => controller.setPose(pos, lookAt, true),
    setHudVisible: (visible) => {
      if (hudEl) hudEl.classList.toggle('hidden', !visible);
    },
    getExposureEV: () => postProcessor.getExposureEV(),
    getTrafficDebug: () => traffic.getVehiclesDebug(),
    setPaused: (p) => {
      paused = !!p;
      if (!paused) clock.getDelta();
    },
    stepFrame: (dt = 0.05) => renderFrame(dt),
    ready: true,
  };

  setProgress(100, 'Ready');
  setTimeout(() => loadingOverlay?.classList.add('done'), 180);

  function animate() {
    requestAnimationFrame(animate);
    if (paused) return;
    renderFrame(clock.getDelta());
  }

  animate();
}

init().catch((err) => {
  console.error('Failed to initialize Fuji Konbini scene:', err);
  if (loadingStatus) {
    loadingStatus.textContent = `Init Error: ${err?.message || err}`;
    loadingStatus.style.color = '#ff7878';
  }
});
