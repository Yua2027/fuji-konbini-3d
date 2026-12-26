/**
 * Procedural Web Audio API sound effects for live Japanese traffic & collisions.
 * Zero external audio assets; gracefully no-ops when AudioContext is unavailable or locked.
 */
export function createSoundFx() {
  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let unlocked = false;

  function ensureContext() {
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
      // Gentle compressor prevents clipping when horn + screech + thud overlap
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.92, ctx.currentTime);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      // Pre-build 2s reusable white-noise buffer for tire screech & impact burst
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 2.0);
      noiseBuffer = ctx.createBuffer(1, length, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } catch {
      ctx = null;
      masterGain = null;
      noiseBuffer = null;
    }
    return ctx;
  }

  /**
   * Unlocks/resumes AudioContext on the first user gesture (iOS/iPadOS Safari safe).
   */
  function unlock() {
    const audio = ensureContext();
    if (!audio) return false;

    try {
      if (audio.state === 'suspended') {
        const res = audio.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
      if (!unlocked) {
        // Play a 1-sample silent buffer to guarantee unlock on iOS/iPadOS Safari
        const silentBuf = audio.createBuffer(1, 1, audio.sampleRate || 44100);
        const src = audio.createBufferSource();
        src.buffer = silentBuf;
        src.connect(audio.destination);
        src.start(0);
        unlocked = true;
      }
      return audio.state === 'running';
    } catch {
      return false;
    }
  }

  function isReady() {
    return !!(ctx && masterGain && ctx.state === 'running');
  }

  /**
   * Authentic Japanese dual-tone car horn (400Hz & 500Hz * pitchScale).
   */
  function playHorn(duration = 0.35, pitchScale = 1.0) {
    if (!isReady()) return;

    const dur = Math.max(0.08, Math.min(duration, 2.0));
    const scale = Math.max(0.65, Math.min(pitchScale, 1.55));
    const now = ctx.currentTime;

    try {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1800, now);
      filter.Q.setValueAtTime(1.35, now);

      const env = ctx.createGain();
      const peak = 0.18;
      const attack = 0.015;
      const release = Math.min(0.06, dur * 0.25);
      const releaseStart = Math.max(now + attack, now + dur - release);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + attack);
      env.gain.setValueAtTime(peak, releaseStart);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.015);

      filter.connect(env);
      env.connect(masterGain);

      const freqs = [400 * scale, 500 * scale];
      const stopTime = now + dur + 0.03;

      freqs.forEach((f, idx) => {
        // Primary detuned sawtooth voice
        const saw = ctx.createOscillator();
        saw.type = 'sawtooth';
        saw.frequency.setValueAtTime(f, now);
        saw.detune.setValueAtTime(idx === 0 ? -4 : 4, now);

        const sawGain = ctx.createGain();
        sawGain.gain.setValueAtTime(0.32, now);
        saw.connect(sawGain);
        sawGain.connect(filter);

        // Warm triangle reinforcement
        const tri = ctx.createOscillator();
        tri.type = 'triangle';
        tri.frequency.setValueAtTime(f, now);
        tri.detune.setValueAtTime(idx === 0 ? 3 : -3, now);

        const triGain = ctx.createGain();
        triGain.gain.setValueAtTime(0.26, now);
        tri.connect(triGain);
        triGain.connect(filter);

        saw.start(now);
        tri.start(now);
        saw.stop(stopTime);
        tri.stop(stopTime);

        if (idx === freqs.length - 1) {
          saw.onended = () => {
            try {
              filter.disconnect();
              env.disconnect();
            } catch {
              // ignore cleanup errors
            }
          };
        }
      });
    } catch {
      // ignore Web Audio runtime issues
    }
  }

  /**
   * Realistic wet/damp asphalt emergency brake tire squeal.
   */
  function playTireScreech(duration = 0.65) {
    if (!isReady() || !noiseBuffer) return;

    const dur = Math.max(0.15, Math.min(duration, 2.5));
    const now = ctx.currentTime;
    const stopTime = now + dur + 0.04;

    try {
      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(0.22, now + 0.025);
      outGain.gain.setValueAtTime(0.19, now + dur * 0.45);
      outGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      outGain.connect(masterGain);

      // 1. White noise through high-Q sweeping bandpass (1400Hz -> 900Hz)
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(900, now + dur);
      bp.Q.setValueAtTime(12.0, now);

      const bpGain = ctx.createGain();
      bpGain.gain.setValueAtTime(0.85, now);

      noise.connect(bp);
      bp.connect(bpGain);
      bpGain.connect(outGain);

      // Secondary upper tire scrub band for realistic gravel/asphalt texture
      const scrubBp = ctx.createBiquadFilter();
      scrubBp.type = 'bandpass';
      scrubBp.frequency.setValueAtTime(2450, now);
      scrubBp.frequency.exponentialRampToValueAtTime(1550, now + dur);
      scrubBp.Q.setValueAtTime(4.5, now);

      const scrubGain = ctx.createGain();
      scrubGain.gain.setValueAtTime(0.24, now);

      noise.connect(scrubBp);
      scrubBp.connect(scrubGain);
      scrubGain.connect(outGain);

      // 2. Subtle harmonic whine at 1150Hz gliding slightly down as wheel locks
      const whine = ctx.createOscillator();
      whine.type = 'triangle';
      whine.frequency.setValueAtTime(1150, now);
      whine.frequency.exponentialRampToValueAtTime(860, now + dur);

      const whineFilter = ctx.createBiquadFilter();
      whineFilter.type = 'bandpass';
      whineFilter.frequency.setValueAtTime(1150, now);
      whineFilter.Q.setValueAtTime(3.0, now);

      const whineGain = ctx.createGain();
      whineGain.gain.setValueAtTime(0.0001, now);
      whineGain.gain.linearRampToValueAtTime(0.16, now + 0.04);
      whineGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.92);

      whine.connect(whineFilter);
      whineFilter.connect(whineGain);
      whineGain.connect(outGain);

      noise.start(now, Math.random() * 0.8);
      whine.start(now);
      noise.stop(stopTime);
      whine.stop(stopTime);

      noise.onended = () => {
        try {
          outGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  /**
   * Heavy bodycam impact thump (sine pitch drop 125Hz -> 36Hz + lowpass 220Hz burst).
   */
  function playImpactThud(severity = 1.0) {
    if (!isReady()) return;

    const sev = Math.max(0.25, Math.min(severity, 1.6));
    const now = ctx.currentTime;

    try {
      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(Math.min(0.65, 0.42 * sev), now);
      outGain.connect(masterGain);

      // 1. Sub-heavy body thump: sine 125Hz -> 36Hz
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.19);

      const oscEnv = ctx.createGain();
      oscEnv.gain.setValueAtTime(0.0001, now);
      oscEnv.gain.linearRampToValueAtTime(0.95, now + 0.006);
      oscEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);

      osc.connect(oscEnv);
      oscEnv.connect(outGain);

      osc.start(now);
      osc.stop(now + 0.34);

      // 2. Muffled lowpass impact noise burst (220Hz)
      if (noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuffer;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(220, now);
        lp.Q.setValueAtTime(1.1, now);

        const nEnv = ctx.createGain();
        nEnv.gain.setValueAtTime(0.0001, now);
        nEnv.gain.linearRampToValueAtTime(0.75, now + 0.005);
        nEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

        noise.connect(lp);
        lp.connect(nEnv);
        nEnv.connect(outGain);

        noise.start(now, Math.random() * 0.8);
        noise.stop(now + 0.22);
      }

      osc.onended = () => {
        try {
          outGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
  }

  return {
    unlock,
    playHorn,
    playTireScreech,
    playImpactThud,
  };
}
