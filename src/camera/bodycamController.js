import * as THREE from 'three';
import { LAYOUT } from '../config/layout.js';

/**
 * First-person bodycam walking controller with:
 * - Realistic eye-level elevation tracking across road, curb, sidewalk & walkway
 * - Smooth sliding AABB collision against building, cars, vending machines & pole sign
 * - Stride-synced walking head-bob, gentle lateral roll & organic idle breathing sway
 * - Both Pointer Lock (double-click) and effortless click-drag look
 * - Smooth/instant preset viewpoint transitions (keys 1-5)
 */
export function createBodycamController(camera, domElement, onPresetChange) {
  const EYE_HEIGHT = 1.62;
  const PLAYER_RADIUS = 0.42;

  const state = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    stridePhase: 0,
    moveBlend: 0,
    currentGroundY: 0,
    isDragging: false,
    lastMouseX: 0,
    lastMouseY: 0,
    keys: new Set(),
    activePreset: 0,
    transition: null,
    // Touch controls state (supports simultaneous walk + look on iPhone/iPad)
    moveTouchId: null,
    lookTouchId: null,
    lookLastX: 0,
    lookLastY: 0,
    joyX: 0,
    joyY: 0,
    joyOriginX: 0,
    joyOriginY: 0,
    pinchStartDist: 0,
    pinchStartFov: 48,
    // Impact & near-miss physical camera reaction state
    knockbackVel: new THREE.Vector3(),
    impactShake: 0,
    impactRollImpulse: 0,
    impactPitchImpulse: 0,
    stumbleDrop: 0,
    stumbleTimer: 0,
  };

  const joystickEl = document.getElementById('touch-joystick');
  const joystickKnobEl = document.getElementById('touch-joystick-knob');
  const JOY_MAX_RADIUS = 38;

  function enableTouchUi() {
    document.body.classList.add('touch-active');
  }

  function setJoystickVisual(dx, dy, active) {
    if (!joystickKnobEl) return;
    joystickKnobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    if (joystickEl) joystickEl.classList.toggle('active', active);
  }

  function getGroundHeightAt(x, z) {
    if (z >= LAYOUT.road.nearSidewalkMinZ) {
      return LAYOUT.road.nearSidewalkY;
    }
    const k = LAYOUT.konbini;
    if (z <= k.walkwayFrontZ && x >= k.walkwayMinX && x <= k.walkwayMaxX) {
      return k.walkwayY;
    }
    return LAYOUT.groundY;
  }

  function resolveCollisions(pos) {
    const b = LAYOUT.walkBounds;
    pos.x = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
    pos.z = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);

    for (const obs of b.obstacles) {
      const minX = obs.minX - PLAYER_RADIUS;
      const maxX = obs.maxX + PLAYER_RADIUS;
      const minZ = obs.minZ - PLAYER_RADIUS;
      const maxZ = obs.maxZ + PLAYER_RADIUS;

      if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZ) {
        const dxLeft = pos.x - minX;
        const dxRight = maxX - pos.x;
        const dzFront = pos.z - minZ;
        const dzBack = maxZ - pos.z;
        const minPen = Math.min(dxLeft, dxRight, dzFront, dzBack);

        if (minPen === dxLeft) pos.x = minX;
        else if (minPen === dxRight) pos.x = maxX;
        else if (minPen === dzFront) pos.z = minZ;
        else pos.z = maxZ;
      }
    }
  }

  function computeYawPitchFromLookAt(fromPos, targetVec) {
    const dir = new THREE.Vector3().subVectors(targetVec, fromPos).normalize();
    const yaw = Math.atan2(-dir.x, -dir.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
    return { yaw, pitch };
  }

  function setPose(posArr, lookAtArr, instant = true) {
    const p = new THREE.Vector3(posArr[0], posArr[1], posArr[2]);
    const t = new THREE.Vector3(lookAtArr[0], lookAtArr[1], lookAtArr[2]);
    const { yaw, pitch } = computeYawPitchFromLookAt(p, t);

    if (instant) {
      state.position.copy(p);
      state.currentGroundY = p.y - EYE_HEIGHT;
      state.yaw = yaw;
      state.pitch = pitch;
      state.targetYaw = yaw;
      state.targetPitch = pitch;
      state.transition = null;
      applyCameraTransform(0);
    } else {
      state.transition = {
        startPos: state.position.clone(),
        endPos: p,
        startYaw: state.yaw,
        endYaw: yaw,
        startPitch: state.pitch,
        endPitch: pitch,
        elapsed: 0,
        duration: 0.85,
      };
    }
  }

  function setPreset(index, instant = false) {
    const clamped = THREE.MathUtils.clamp(index, 0, LAYOUT.cameraPresets.length - 1);
    const preset = LAYOUT.cameraPresets[clamped];
    state.activePreset = clamped;
    setPose(preset.pos, preset.lookAt, instant);
    if (onPresetChange) onPresetChange(clamped);
  }

  function shortestAngleLerp(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  const _tmpRight = new THREE.Vector3();
  const _tmpForward = new THREE.Vector3();
  const _tmpWish = new THREE.Vector3();
  const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function applyCameraTransform(time) {
    // Organic bodycam chest-mount breathing & stride head-bob
    const bobAmp = state.moveBlend;
    const bobY = Math.sin(state.stridePhase * 2.0) * 0.032 * bobAmp;
    const bobX = Math.cos(state.stridePhase) * 0.022 * bobAmp;
    const rollWalk = Math.sin(state.stridePhase) * 0.011 * bobAmp;

    const idleBreathY = Math.sin(time * 1.45) * 0.0035;
    const idleSwayPitch = Math.sin(time * 0.92) * 0.0014;
    const idleSwayYaw = Math.cos(time * 0.67) * 0.0016;
    const idleRoll = Math.sin(time * 0.55) * 0.0022;

    // Impact bodycam camera shake & tumble impulse
    const shake = state.impactShake;
    const shakePitch = shake > 0.001 ? Math.sin(time * 47.0) * 0.075 * shake : 0;
    const shakeYaw = shake > 0.001 ? Math.cos(time * 39.0) * 0.065 * shake : 0;
    const shakeRoll = shake > 0.001 ? Math.sin(time * 53.0 + 1.2) * 0.14 * shake : 0;
    const shakeX = shake > 0.001 ? Math.cos(time * 43.0) * 0.045 * shake : 0;

    _tmpRight.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

    camera.position.copy(state.position);
    camera.position.addScaledVector(_tmpRight, bobX + shakeX);
    camera.position.y += bobY + idleBreathY - state.stumbleDrop;

    _tmpEuler.set(
      THREE.MathUtils.clamp(state.pitch + idleSwayPitch + state.impactPitchImpulse + shakePitch, -1.32, 1.32),
      state.yaw + idleSwayYaw + shakeYaw,
      rollWalk + idleRoll + state.impactRollImpulse + shakeRoll,
      'YXZ'
    );
    camera.quaternion.setFromEuler(_tmpEuler);
  }

  // Event listeners (Desktop PC)
  function onKeyDown(e) {
    const code = e.code;
    state.keys.add(code);

    if (code >= 'Digit1' && code <= 'Digit5') {
      const idx = parseInt(code.slice(5), 10) - 1;
      setPreset(idx, false);
    }
  }

  function onKeyUp(e) {
    state.keys.delete(e.code);
  }

  function onMouseDown(e) {
    if (e.button !== 0) return;
    state.isDragging = true;
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
    state.transition = null;
  }

  function onMouseUp() {
    state.isDragging = false;
  }

  function onMouseMove(e) {
    const sensitivity = 0.0024;
    if (document.pointerLockElement === domElement) {
      state.transition = null;
      state.targetYaw -= e.movementX * sensitivity;
      state.targetPitch = THREE.MathUtils.clamp(
        state.targetPitch - e.movementY * sensitivity,
        -1.25,
        1.25
      );
    } else if (state.isDragging) {
      const dx = e.clientX - state.lastMouseX;
      const dy = e.clientY - state.lastMouseY;
      state.lastMouseX = e.clientX;
      state.lastMouseY = e.clientY;
      state.targetYaw -= dx * sensitivity * 1.15;
      state.targetPitch = THREE.MathUtils.clamp(
        state.targetPitch - dy * sensitivity * 1.15,
        -1.25,
        1.25
      );
    }
  }

  function onDoubleClick() {
    if (document.pointerLockElement !== domElement && domElement.requestPointerLock) {
      domElement.requestPointerLock().catch?.(() => {});
    }
  }

  function onWheel(e) {
    // Subtle FOV zoom (bodycam 20mm-35mm range)
    camera.fov = THREE.MathUtils.clamp(camera.fov + e.deltaY * 0.015, 36, 66);
    camera.updateProjectionMatrix();
  }

  // Event listeners (iPhone / Touch multi-touch)
  function updateJoystickFromPoint(clientX, clientY) {
    const dx = clientX - state.joyOriginX;
    const dy = clientY - state.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, JOY_MAX_RADIUS);
    const scale = dist > 0.001 ? clampedDist / dist : 0;
    const clampedX = dx * scale;
    const clampedY = dy * scale;

    const normX = clampedX / JOY_MAX_RADIUS;
    const normY = clampedY / JOY_MAX_RADIUS;
    const mag = Math.hypot(normX, normY);

    if (mag < 0.1) {
      state.joyX = 0;
      state.joyY = 0;
    } else {
      state.joyX = normX;
      state.joyY = normY;
    }
    setJoystickVisual(clampedX, clampedY, true);
  }

  function onJoystickTouchStart(e) {
    enableTouchUi();
    e.preventDefault();
    e.stopPropagation();
    if (state.moveTouchId !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;

    state.moveTouchId = touch.identifier;
    state.transition = null;
    const rect = joystickEl.getBoundingClientRect();
    state.joyOriginX = rect.left + rect.width * 0.5;
    state.joyOriginY = rect.top + rect.height * 0.5;
    updateJoystickFromPoint(touch.clientX, touch.clientY);
  }

  function onCanvasTouchStart(e) {
    enableTouchUi();
    e.preventDefault();

    // Two-finger pinch zoom when joystick is not engaged
    if (state.moveTouchId === null && e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      state.pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      state.pinchStartFov = camera.fov;
      state.lookTouchId = null;
      return;
    }

    for (const touch of e.changedTouches) {
      if (state.lookTouchId === null && touch.identifier !== state.moveTouchId) {
        state.lookTouchId = touch.identifier;
        state.lookLastX = touch.clientX;
        state.lookLastY = touch.clientY;
        state.transition = null;
      }
    }
  }

  function onWindowTouchMove(e) {
    let handled = false;

    if (state.moveTouchId === null && e.touches.length === 2 && state.pinchStartDist > 10) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const ratio = state.pinchStartDist / Math.max(dist, 10);
      camera.fov = THREE.MathUtils.clamp(state.pinchStartFov * ratio, 36, 66);
      camera.updateProjectionMatrix();
      e.preventDefault();
      return;
    }

    const lookSensitivity = 0.0044;
    for (const touch of e.changedTouches) {
      if (touch.identifier === state.moveTouchId) {
        updateJoystickFromPoint(touch.clientX, touch.clientY);
        handled = true;
      } else if (touch.identifier === state.lookTouchId) {
        const dx = touch.clientX - state.lookLastX;
        const dy = touch.clientY - state.lookLastY;
        state.lookLastX = touch.clientX;
        state.lookLastY = touch.clientY;
        state.targetYaw += dx * lookSensitivity;
        state.targetPitch = THREE.MathUtils.clamp(
          state.targetPitch + dy * lookSensitivity,
          -1.25,
          1.25
        );
        handled = true;
      }
    }

    if (handled) {
      e.preventDefault();
    }
  }

  function onWindowTouchEnd(e) {
    for (const touch of e.changedTouches) {
      if (touch.identifier === state.moveTouchId) {
        state.moveTouchId = null;
        state.joyX = 0;
        state.joyY = 0;
        setJoystickVisual(0, 0, false);
      }
      if (touch.identifier === state.lookTouchId) {
        state.lookTouchId = null;
      }
    }
    if (e.touches.length < 2) {
      state.pinchStartDist = 0;
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  domElement.addEventListener('dblclick', onDoubleClick);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  if (joystickEl) {
    joystickEl.addEventListener('touchstart', onJoystickTouchStart, { passive: false });
  }
  domElement.addEventListener('touchstart', onCanvasTouchStart, { passive: false });
  window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
  window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onWindowTouchEnd, { passive: true });

  // Initialize to hero viewpoint 0
  setPreset(0, true);

  function update(dt, elapsedTime) {
    const safeDt = Math.min(dt, 0.05);

    if (state.transition) {
      const tr = state.transition;
      tr.elapsed += safeDt;
      const rawT = Math.min(tr.elapsed / tr.duration, 1.0);
      // Cubic smoothstep
      const t = rawT * rawT * (3.0 - 2.0 * rawT);
      state.position.lerpVectors(tr.startPos, tr.endPos, t);
      state.yaw = shortestAngleLerp(tr.startYaw, tr.endYaw, t);
      state.pitch = THREE.MathUtils.lerp(tr.startPitch, tr.endPitch, t);
      state.targetYaw = state.yaw;
      state.targetPitch = state.pitch;
      state.currentGroundY = state.position.y - EYE_HEIGHT;
      state.moveBlend = THREE.MathUtils.lerp(state.moveBlend, 0, safeDt * 8.0);
      if (rawT >= 1.0) state.transition = null;
      applyCameraTransform(elapsedTime);
      return;
    }

    // Smooth look interpolation
    const lookSmooth = 1.0 - Math.exp(-safeDt * 18.0);
    state.yaw = shortestAngleLerp(state.yaw, state.targetYaw, lookSmooth);
    state.pitch = THREE.MathUtils.lerp(state.pitch, state.targetPitch, lookSmooth);

    // Decay impact knockback, stumble drop & camera shake smoothly
    const knockDamp = Math.exp(-safeDt * 4.2);
    state.knockbackVel.multiplyScalar(knockDamp);
    if (state.knockbackVel.lengthSq() < 0.0004) state.knockbackVel.set(0, 0, 0);

    state.impactShake = Math.max(0, state.impactShake - safeDt * 1.35);
    const impulseDecay = Math.exp(-safeDt * 4.8);
    state.impactRollImpulse *= impulseDecay;
    state.impactPitchImpulse *= impulseDecay;

    if (state.stumbleTimer > 0) {
      state.stumbleTimer = Math.max(0, state.stumbleTimer - safeDt);
      // Drop low quickly on hit, then gradually climb back up to eye level
      const targetDrop = state.stumbleTimer > 0.65 ? 0.72 : (state.stumbleTimer / 0.65) * 0.72;
      state.stumbleDrop = THREE.MathUtils.lerp(state.stumbleDrop, targetDrop, 1.0 - Math.exp(-safeDt * 10.0));
    } else {
      state.stumbleDrop = THREE.MathUtils.lerp(state.stumbleDrop, 0, 1.0 - Math.exp(-safeDt * 6.0));
    }

    // Mobility reduced briefly while stumbling after impact
    const mobilityScale = state.stumbleTimer > 0.45 ? 0.22 : state.stumbleTimer > 0 ? 0.55 : 1.0;

    // Keyboard + Touch Joystick locomotion
    const kbForward =
      (state.keys.has('KeyW') || state.keys.has('ArrowUp') ? 1 : 0) -
      (state.keys.has('KeyS') || state.keys.has('ArrowDown') ? 1 : 0);
    const kbRight =
      (state.keys.has('KeyD') || state.keys.has('ArrowRight') ? 1 : 0) -
      (state.keys.has('KeyA') || state.keys.has('ArrowLeft') ? 1 : 0);

    const forwardInput = THREE.MathUtils.clamp(kbForward - state.joyY, -1, 1);
    const rightInput = THREE.MathUtils.clamp(kbRight + state.joyX, -1, 1);

    const joyMag = Math.hypot(state.joyX, state.joyY);
    const isFast =
      state.keys.has('ShiftLeft') || state.keys.has('ShiftRight') || joyMag > 0.88;
    const maxSpeed = (isFast ? 4.2 : 2.15) * mobilityScale;

    _tmpForward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    _tmpRight.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
    _tmpWish.set(0, 0, 0)
      .addScaledVector(_tmpForward, forwardInput)
      .addScaledVector(_tmpRight, rightInput);

    const wishMag = _tmpWish.length();
    if (wishMag > 1.0) {
      _tmpWish.divideScalar(wishMag);
    }

    const accel = 1.0 - Math.exp(-safeDt * 10.0);
    state.velocity.x = THREE.MathUtils.lerp(state.velocity.x, _tmpWish.x * maxSpeed, accel);
    state.velocity.z = THREE.MathUtils.lerp(state.velocity.z, _tmpWish.z * maxSpeed, accel);

    state.position.x += (state.velocity.x + state.knockbackVel.x) * safeDt;
    state.position.z += (state.velocity.z + state.knockbackVel.z) * safeDt;
    resolveCollisions(state.position);

    const targetGroundY = getGroundHeightAt(state.position.x, state.position.z);
    state.currentGroundY = THREE.MathUtils.lerp(
      state.currentGroundY,
      targetGroundY,
      1.0 - Math.exp(-safeDt * 12.0)
    );
    state.position.y = state.currentGroundY + EYE_HEIGHT;

    const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
    const targetMoveBlend = THREE.MathUtils.clamp(horizSpeed / 2.2, 0, 1.35);
    state.moveBlend = THREE.MathUtils.lerp(state.moveBlend, targetMoveBlend, 1.0 - Math.exp(-safeDt * 8.0));

    if (horizSpeed > 0.08) {
      state.stridePhase += safeDt * (isFast ? 7.8 : 5.4);
    }

    applyCameraTransform(elapsedTime);
  }

  function triggerImpact({ impulseX = 0, impulseZ = 0, severity = 1.0 } = {}) {
    const sev = THREE.MathUtils.clamp(severity, 0.35, 1.25);
    state.transition = null;
    state.knockbackVel.x += impulseX;
    state.knockbackVel.z += impulseZ;
    // Clamp max launch speed so player stays within playable road/sidewalk bounds
    const kbSpeed = Math.hypot(state.knockbackVel.x, state.knockbackVel.z);
    if (kbSpeed > 9.5) {
      state.knockbackVel.multiplyScalar(9.5 / kbSpeed);
    }
    state.impactShake = Math.min(1.0, Math.max(state.impactShake, 0.72 * sev));
    const rollSign = impulseX >= 0 ? -1 : 1;
    state.impactRollImpulse = rollSign * 0.42 * sev;
    state.impactPitchImpulse = -0.26 * sev;
    state.stumbleTimer = Math.max(state.stumbleTimer, 0.95 + 0.45 * sev);
  }

  function triggerNearMiss({ side = 1 } = {}) {
    state.impactShake = Math.max(state.impactShake, 0.22);
    state.impactRollImpulse += side * 0.07;
  }

  function applyPush(dx, dz) {
    state.position.x += dx;
    state.position.z += dz;
    resolveCollisions(state.position);
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    domElement.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('mousemove', onMouseMove);
    domElement.removeEventListener('dblclick', onDoubleClick);
    domElement.removeEventListener('wheel', onWheel);
    if (joystickEl) {
      joystickEl.removeEventListener('touchstart', onJoystickTouchStart);
    }
    domElement.removeEventListener('touchstart', onCanvasTouchStart);
    window.removeEventListener('touchmove', onWindowTouchMove);
    window.removeEventListener('touchend', onWindowTouchEnd);
    window.removeEventListener('touchcancel', onWindowTouchEnd);
  }

  return {
    update,
    setPreset,
    setPose,
    triggerImpact,
    triggerNearMiss,
    applyPush,
    getPositionRef: () => state.position,
    dispose,
    getState: () => ({
      position: state.position.toArray(),
      yaw: state.yaw,
      pitch: state.pitch,
      activePreset: state.activePreset,
      stumbleTimer: state.stumbleTimer,
    }),
  };
}
