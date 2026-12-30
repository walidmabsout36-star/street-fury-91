/**
 * Zero-asset Web Audio API CPS-1 / FM-style retro fighting game synthesizer
 * for STREET FURY '91.
 *
 * Safe to construct before a user gesture and safe to import/instantiate in
 * headless/Node environments without Web Audio support.
 */

const MASTER_GAIN = 0.85;
const SFX_BUS_GAIN = 0.44;
const MUSIC_BUS_GAIN = 0.21;
const NOISE_DURATION_SEC = 1.6;

// 3 distinct 16-step stage soundtrack patterns (MIDI-inspired frequencies in Hz).
// 0 = rest, null = rest.
const STAGE_THEMES = [
  {
    name: 'harbor',
    bpm: 138,
    bass: [
      82.41, 0, 82.41, 98.0,
      82.41, 0, 110.0, 98.0,
      73.42, 0, 73.42, 82.41,
      98.0, 0, 92.5, 73.42,
    ],
    kick: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0],
    stab: [
      [164.81, 246.94], 0, 0, 0, 0, 0, 0, 0,
      [146.83, 220.0], 0, 0, 0, 0, 0, [196.0, 293.66], 0,
    ],
    bassWave: 'sawtooth',
    bassCutoff: 420,
    accentMode: 'hat',
  },
  {
    name: 'rooftop',
    bpm: 146,
    bass: [
      110.0, 110.0, 130.81, 0,
      110.0, 98.0, 87.31, 0,
      82.41, 82.41, 98.0, 110.0,
      130.81, 0, 110.0, 98.0,
    ],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0],
    hat: [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1],
    stab: [
      [220.0, 261.63], 0, 0, 0, 0, 0, [196.0, 246.94], 0,
      [174.61, 220.0], 0, 0, 0, [164.81, 246.94], 0, 0, 0,
    ],
    bassWave: 'square',
    bassCutoff: 480,
    accentMode: 'hat',
  },
  {
    name: 'dojo',
    bpm: 132,
    // Hirajoshi/In-sen flavored tension pulse in D.
    bass: [
      73.42, 0, 77.78, 0,
      98.0, 0, 110.0, 0,
      116.54, 0, 110.0, 98.0,
      77.78, 0, 73.42, 0,
    ],
    kick: [1, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0],
    hat: [1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0],
    stab: [
      [146.83, 220.0], 0, 0, 0, 0, 0, 0, 0,
      [155.56, 233.08], 0, 0, 0, [146.83, 207.65], 0, 0, 0,
    ],
    bassWave: 'triangle',
    bassCutoff: 340,
    accentMode: 'wood',
  },
];

function getAudioContextClass() {
  if (typeof window !== 'undefined') {
    return window.AudioContext || window.webkitAudioContext || null;
  }
  if (typeof globalThis !== 'undefined') {
    return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  }
  return null;
}

function normalizeStageIndex(stageIndex) {
  const num = Number(stageIndex);
  if (!Number.isFinite(num)) return 0;
  return ((Math.trunc(num) % STAGE_THEMES.length) + STAGE_THEMES.length) % STAGE_THEMES.length;
}

export class FightAudio {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._sfxGain = null;
    this._musicGain = null;
    this._compressor = null;
    this._noiseBuffer = null;

    this._muted = false;
    this._musicTimer = null;
    this._stageIndex = 0;
    this._musicStep = 0;
  }

  /**
   * Lazily initializes and resumes the AudioContext on first user gesture.
   * Safe to call repeatedly; swallows all browser/environment errors.
   */
  unlock() {
    try {
      if (!this._ctx) {
        const AudioCtx = getAudioContextClass();
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const masterGain = ctx.createGain();
        const sfxGain = ctx.createGain();
        const musicGain = ctx.createGain();

        masterGain.gain.value = this._muted ? 0 : MASTER_GAIN;
        sfxGain.gain.value = SFX_BUS_GAIN;
        musicGain.gain.value = MUSIC_BUS_GAIN;

        sfxGain.connect(masterGain);
        musicGain.connect(masterGain);

        if (typeof ctx.createDynamicsCompressor === 'function') {
          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -12;
          compressor.knee.value = 16;
          compressor.ratio.value = 10;
          compressor.attack.value = 0.002;
          compressor.release.value = 0.12;

          masterGain.connect(compressor);
          compressor.connect(ctx.destination);
          this._compressor = compressor;
        } else {
          masterGain.connect(ctx.destination);
        }

        this._ctx = ctx;
        this._masterGain = masterGain;
        this._sfxGain = sfxGain;
        this._musicGain = musicGain;
        this._noiseBuffer = this._createNoiseBuffer(ctx);
      }

      if (this._ctx.state === 'suspended' && typeof this._ctx.resume === 'function') {
        const p = this._ctx.resume();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      }
    } catch {
      // Graceful silent degradation.
    }
  }

  /**
   * Enables or disables all sound. Immediately stops music when muted.
   * @param {boolean} muted
   */
  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._muted) {
      this.stopMusic();
    }

    if (this._ctx && this._masterGain) {
      try {
        const now = this._ctx.currentTime;
        this._masterGain.gain.cancelScheduledValues(now);
        this._masterGain.gain.setValueAtTime(this._muted ? 0 : MASTER_GAIN, now);
      } catch {
        // Ignore disposed context errors.
      }
    }
  }

  /**
   * @returns {boolean}
   */
  isMuted() {
    return this._muted;
  }

  /**
   * Toggles mute state and returns the new boolean.
   * @returns {boolean}
   */
  toggleMute() {
    this.setMuted(!this._muted);
    return this._muted;
  }

  /**
   * Crisp subtle UI blip for menu navigation.
   */
  playMenuTick() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 820,
      endFreq: 1080,
      startOffset: 0,
      duration: 0.045,
      type: 'square',
      gain: 0.14,
    });
  }

  /**
   * Arcade coin / fighter lock-in chime.
   */
  playSelect() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 987.77, // B5
      startOffset: 0,
      duration: 0.065,
      type: 'square',
      gain: 0.16,
    });
    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 1318.51, // E6
      startOffset: 0.06,
      duration: 0.19,
      type: 'square',
      gain: 0.18,
    });
    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 659.25, // E5
      startOffset: 0.06,
      duration: 0.21,
      type: 'triangle',
      gain: 0.14,
    });
  }

  /**
   * Dramatic arcade gong / power chord for ROUND intro.
   */
  playRoundStart() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;

      // Low resonant brassy fifth chord
      const freqs = [110.0, 164.81, 220.0];
      for (const f of freqs) {
        this._scheduleTone(ctx, {
          dest: this._sfxGain,
          freq: f,
          endFreq: f * 0.985,
          startOffset: 0,
          duration: 0.62,
          type: 'sawtooth',
          gain: 0.14,
          cutoff: 920,
        });
      }

      // Metallic FM gong shimmer
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(240, now);
      carrier.frequency.exponentialRampToValueAtTime(195, now + 0.72);

      mod.type = 'triangle';
      mod.frequency.setValueAtTime(598, now);

      modGain.gain.setValueAtTime(340, now);
      modGain.gain.exponentialRampToValueAtTime(24, now + 0.65);

      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(this._sfxGain);

      this._autoDisconnect(carrier, env);
      mod.start(now);
      carrier.start(now);
      mod.stop(now + 0.8);
      carrier.stop(now + 0.8);

      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.42,
        filterType: 'bandpass',
        filterStart: 1200,
        filterEnd: 320,
        q: 1.4,
        gain: 0.18,
      });
    } catch {
      // Safe no-op.
    }
  }

  /**
   * Punchy rising brass-like stab for "FIGHT!".
   */
  playFight() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const chord = [293.66, 369.99, 440.0, 587.33]; // D major arcade stab
    chord.forEach((freq, i) => {
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: freq * 0.94,
        endFreq: freq,
        startOffset: i * 0.012,
        duration: 0.34,
        type: i % 2 === 0 ? 'sawtooth' : 'square',
        gain: 0.13,
        cutoff: 1650,
      });
    });

    this._playNoiseBurst(ctx, {
      dest: this._sfxGain,
      duration: 0.11,
      filterType: 'bandpass',
      filterStart: 2200,
      filterEnd: 680,
      q: 1.2,
      gain: 0.18,
    });
  }

  /**
   * Filtered air whoosh for missed attacks.
   * @param {boolean} [heavy=false]
   */
  playWhiff(heavy = false) {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    if (heavy) {
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.19,
        filterType: 'bandpass',
        filterStart: 1350,
        filterEnd: 260,
        q: 2.0,
        gain: 0.25,
      });
    } else {
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.11,
        filterType: 'bandpass',
        filterStart: 2400,
        filterEnd: 620,
        q: 2.4,
        gain: 0.17,
      });
    }
  }

  /**
   * Snappy CPS-1 style impact crunch + low body thump.
   * @param {'light' | 'heavy' | 'special'} [strength='light']
   */
  playHit(strength = 'light') {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const jitter = 0.94 + Math.random() * 0.12;

    if (strength === 'special') {
      // Big crunchy super impact
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.28,
        filterType: 'lowpass',
        filterStart: 2900,
        filterEnd: 180,
        q: 1.6,
        gain: 0.45,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 220 * jitter,
        endFreq: 38,
        startOffset: 0,
        duration: 0.25,
        type: 'sawtooth',
        gain: 0.36,
        cutoff: 480,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 920 * jitter,
        endFreq: 160,
        startOffset: 0,
        duration: 0.12,
        type: 'square',
        gain: 0.18,
      });
    } else if (strength === 'heavy') {
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.17,
        filterType: 'lowpass',
        filterStart: 2200,
        filterEnd: 240,
        q: 1.3,
        gain: 0.36,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 195 * jitter,
        endFreq: 48,
        startOffset: 0,
        duration: 0.16,
        type: 'triangle',
        gain: 0.34,
      });
    } else {
      // Light snappy jab
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.085,
        filterType: 'bandpass',
        filterStart: 1850,
        filterEnd: 460,
        q: 1.5,
        gain: 0.28,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 200 * jitter,
        endFreq: 72,
        startOffset: 0,
        duration: 0.085,
        type: 'triangle',
        gain: 0.25,
      });
    }
  }

  playGrunt() {
    this._playVocalization('grunt');
  }

  playScream() {
    this._playVocalization('scream');
  }

  _playVocalization(kind) {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const isScream = kind === 'scream';
    const start = ctx.currentTime;
    const duration = isScream ? 0.62 : 0.17;
    const end = start + duration;

    try {
      const voice = ctx.createOscillator();
      const formantLow = ctx.createBiquadFilter();
      const formantHigh = ctx.createBiquadFilter();
      const mixLow = ctx.createGain();
      const mixHigh = ctx.createGain();
      const envelope = ctx.createGain();

      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(isScream ? 170 : 138, start);
      if (isScream) {
        voice.frequency.exponentialRampToValueAtTime(340, start + duration * 0.38);
        voice.frequency.exponentialRampToValueAtTime(205, end);
      } else {
        voice.frequency.exponentialRampToValueAtTime(82, end);
      }

      formantLow.type = 'bandpass';
      formantLow.frequency.value = isScream ? 680 : 760;
      formantLow.Q.value = 4;
      formantHigh.type = 'bandpass';
      formantHigh.frequency.value = isScream ? 1420 : 1180;
      formantHigh.Q.value = 5;
      mixLow.gain.value = isScream ? 0.62 : 0.72;
      mixHigh.gain.value = 0.38;
      envelope.gain.setValueAtTime(0.001, start);
      envelope.gain.linearRampToValueAtTime(isScream ? 0.19 : 0.16, start + 0.018);
      envelope.gain.exponentialRampToValueAtTime(0.0001, end);

      voice.connect(formantLow);
      voice.connect(formantHigh);
      formantLow.connect(mixLow);
      formantHigh.connect(mixHigh);
      mixLow.connect(envelope);
      mixHigh.connect(envelope);
      envelope.connect(this._sfxGain);

      this._autoDisconnect(voice, envelope);
      voice.start(start);
      voice.stop(end + 0.015);
    } catch {
      // Safe no-op.
    }
  }

  /**
   * Metallic crisp clank for blocked strikes.
   */
  playBlock() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const jitter = 0.96 + Math.random() * 0.08;
    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 860 * jitter,
      endFreq: 540 * jitter,
      startOffset: 0,
      duration: 0.08,
      type: 'square',
      gain: 0.18,
    });
    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 1490 * jitter,
      endFreq: 980 * jitter,
      startOffset: 0,
      duration: 0.075,
      type: 'triangle',
      gain: 0.2,
    });
    this._playNoiseBurst(ctx, {
      dest: this._sfxGain,
      duration: 0.055,
      filterType: 'highpass',
      filterStart: 2400,
      filterEnd: 1600,
      q: 2.2,
      gain: 0.18,
    });
  }

  /**
   * Signature sound effects for each fighter's special move.
   * @param {'wave' | 'surge' | 'vortex' | 'quake'} [type='wave']
   */
  playSpecial(type = 'wave') {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    if (type === 'surge') {
      // High-voltage rocket dash surge
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 180,
        endFreq: 940,
        startOffset: 0,
        duration: 0.28,
        type: 'sawtooth',
        gain: 0.24,
        cutoff: 1600,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 92,
        endFreq: 420,
        startOffset: 0.02,
        duration: 0.24,
        type: 'square',
        gain: 0.16,
      });
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.28,
        filterType: 'bandpass',
        filterStart: 700,
        filterEnd: 2800,
        q: 1.8,
        gain: 0.28,
      });
    } else if (type === 'vortex') {
      // Rapid multi-pulse hurricane spin
      for (let i = 0; i < 4; i++) {
        this._playNoiseBurst(ctx, {
          dest: this._sfxGain,
          startOffset: i * 0.08,
          duration: 0.11,
          filterType: 'bandpass',
          filterStart: 900 + i * 260,
          filterEnd: 2100 + i * 220,
          q: 2.8,
          gain: 0.24,
        });
        this._scheduleTone(ctx, {
          dest: this._sfxGain,
          freq: 360 + i * 95,
          endFreq: 680 + i * 110,
          startOffset: i * 0.08,
          duration: 0.075,
          type: 'triangle',
          gain: 0.14,
        });
      }
    } else if (type === 'quake') {
      // Seismic ground slam
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 170,
        endFreq: 28,
        startOffset: 0,
        duration: 0.48,
        type: 'sawtooth',
        gain: 0.36,
        cutoff: 320,
      });
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.52,
        filterType: 'lowpass',
        filterStart: 920,
        filterEnd: 90,
        q: 1.8,
        gain: 0.44,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 110,
        endFreq: 32,
        startOffset: 0.14,
        duration: 0.34,
        type: 'triangle',
        gain: 0.26,
      });
    } else {
      // 'wave' — classic fireball energy launch
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 620,
        endFreq: 185,
        startOffset: 0,
        duration: 0.26,
        type: 'sawtooth',
        gain: 0.22,
        cutoff: 1200,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: 310,
        endFreq: 740,
        startOffset: 0,
        duration: 0.14,
        type: 'triangle',
        gain: 0.18,
      });
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        duration: 0.3,
        filterType: 'bandpass',
        filterStart: 2200,
        filterEnd: 460,
        q: 2.0,
        gain: 0.28,
      });
    }
  }

  /**
   * Springy retro jump blip.
   */
  playJump() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 180,
      endFreq: 510,
      startOffset: 0,
      duration: 0.13,
      type: 'triangle',
      gain: 0.18,
    });
  }

  /**
   * Soft grounded footstep/landing thud.
   */
  playLand() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 115,
      endFreq: 48,
      startOffset: 0,
      duration: 0.085,
      type: 'triangle',
      gain: 0.2,
    });
    this._playNoiseBurst(ctx, {
      dest: this._sfxGain,
      duration: 0.065,
      filterType: 'lowpass',
      filterStart: 420,
      filterEnd: 110,
      q: 1.0,
      gain: 0.14,
    });
  }

  /**
   * Heavy canvas body slam on sweep or knockdown.
   */
  playKnockdown() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 145,
      endFreq: 34,
      startOffset: 0,
      duration: 0.26,
      type: 'triangle',
      gain: 0.34,
    });
    this._playNoiseBurst(ctx, {
      dest: this._sfxGain,
      duration: 0.24,
      filterType: 'lowpass',
      filterStart: 680,
      filterEnd: 120,
      q: 1.2,
      gain: 0.3,
    });
  }

  /**
   * Dramatic descending K.O. boom with decaying arcade echo hits.
   */
  playKO() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const hits = [
      { offset: 0.0, vol: 1.0, startFreq: 210, endFreq: 28, dur: 0.65 },
      { offset: 0.22, vol: 0.56, startFreq: 165, endFreq: 32, dur: 0.42 },
      { offset: 0.44, vol: 0.3, startFreq: 130, endFreq: 34, dur: 0.34 },
    ];

    for (const h of hits) {
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: h.startFreq,
        endFreq: h.endFreq,
        startOffset: h.offset,
        duration: h.dur,
        type: 'sawtooth',
        gain: 0.34 * h.vol,
        cutoff: 560,
      });
      this._playNoiseBurst(ctx, {
        dest: this._sfxGain,
        startOffset: h.offset,
        duration: h.dur * 0.9,
        filterType: 'lowpass',
        filterStart: 1800 * h.vol + 300,
        filterEnd: 95,
        q: 1.4,
        gain: 0.4 * h.vol,
      });
    }
  }

  /**
   * Heroic brief 5-note arcade victory fanfare.
   */
  playVictory() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const notes = [
      { freq: 523.25, offset: 0.0, duration: 0.1 }, // C5
      { freq: 659.25, offset: 0.11, duration: 0.1 }, // E5
      { freq: 783.99, offset: 0.22, duration: 0.1 }, // G5
      { freq: 1046.5, offset: 0.34, duration: 0.18 }, // C6
      { freq: 783.99, offset: 0.54, duration: 0.42 }, // G5 resolve
    ];

    for (const n of notes) {
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: n.freq,
        startOffset: n.offset,
        duration: n.duration,
        type: 'square',
        gain: 0.16,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: n.freq * 0.5,
        startOffset: n.offset,
        duration: n.duration,
        type: 'triangle',
        gain: 0.13,
      });
    }

    // Final bright octave cap
    this._scheduleTone(ctx, {
      dest: this._sfxGain,
      freq: 1046.5,
      startOffset: 0.54,
      duration: 0.46,
      type: 'sawtooth',
      gain: 0.12,
      cutoff: 1800,
    });
  }

  /**
   * Somber 4-note descending defeat motif.
   */
  playDefeat() {
    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const notes = [
      { freq: 440.0, offset: 0.0, duration: 0.19 }, // A4
      { freq: 415.3, offset: 0.21, duration: 0.19 }, // Ab4
      { freq: 392.0, offset: 0.42, duration: 0.21 }, // G4
      { freq: 349.23, offset: 0.65, duration: 0.56, endFreq: 329.63 }, // F4 sag
    ];

    for (const n of notes) {
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: n.freq,
        endFreq: n.endFreq,
        startOffset: n.offset,
        duration: n.duration,
        type: 'square',
        gain: 0.15,
      });
      this._scheduleTone(ctx, {
        dest: this._sfxGain,
        freq: n.freq * 0.5,
        endFreq: n.endFreq ? n.endFreq * 0.5 : undefined,
        startOffset: n.offset,
        duration: n.duration,
        type: 'triangle',
        gain: 0.14,
      });
    }
  }

  /**
   * Starts the driving stage bass/percussion loop (0=Harbor, 1=Rooftop, 2=Dojo).
   * Safe when called repeatedly. Respects mute state and no-ops without AudioContext.
   * @param {number} [stageIndex=0]
   */
  startMusic(stageIndex = 0) {
    const nextStage = normalizeStageIndex(stageIndex);

    if (this._muted || !this._ctx) {
      this._stageIndex = nextStage;
      this.stopMusic();
      return;
    }

    if (this._musicTimer !== null && this._stageIndex === nextStage) {
      return;
    }

    this.stopMusic();
    this._stageIndex = nextStage;
    this._musicStep = 0;

    const theme = STAGE_THEMES[this._stageIndex];
    const stepMs = Math.round(60000 / theme.bpm / 4);

    this._playMusicStep();
    this._musicTimer = setInterval(() => {
      this._playMusicStep();
    }, stepMs);
  }

  /**
   * Immediately halts the stage music loop. Safe when already stopped.
   */
  stopMusic() {
    if (this._musicTimer !== null) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  /**
   * @private
   */
  _playMusicStep() {
    if (this._muted) {
      this.stopMusic();
      return;
    }

    const ctx = this._getPlayableContext();
    if (!ctx) return;

    const theme = STAGE_THEMES[this._stageIndex];
    const step = this._musicStep % 16;
    this._musicStep = (this._musicStep + 1) % 16;

    const bassFreq = theme.bass[step];
    if (bassFreq) {
      this._scheduleTone(ctx, {
        dest: this._musicGain,
        freq: bassFreq,
        endFreq: bassFreq * 0.985,
        startOffset: 0,
        duration: 0.13,
        type: theme.bassWave,
        gain: 0.28,
        cutoff: theme.bassCutoff,
      });
    }

    if (theme.kick[step]) {
      this._scheduleTone(ctx, {
        dest: this._musicGain,
        freq: theme.name === 'dojo' ? 128 : 148,
        endFreq: 42,
        startOffset: 0,
        duration: 0.11,
        type: 'sine',
        gain: 0.34,
      });
    }

    if (theme.snare[step]) {
      this._playNoiseBurst(ctx, {
        dest: this._musicGain,
        duration: 0.085,
        filterType: 'bandpass',
        filterStart: theme.name === 'dojo' ? 1200 : 1900,
        filterEnd: 650,
        q: 1.4,
        gain: 0.2,
      });
      this._scheduleTone(ctx, {
        dest: this._musicGain,
        freq: theme.name === 'dojo' ? 220 : 185,
        endFreq: 110,
        startOffset: 0,
        duration: 0.055,
        type: 'triangle',
        gain: 0.12,
      });
    }

    if (theme.hat[step]) {
      if (theme.accentMode === 'wood' && step % 4 === 3) {
        this._scheduleTone(ctx, {
          dest: this._musicGain,
          freq: 780,
          endFreq: 690,
          startOffset: 0,
          duration: 0.032,
          type: 'square',
          gain: 0.08,
        });
      } else {
        this._playNoiseBurst(ctx, {
          dest: this._musicGain,
          duration: 0.032,
          filterType: 'highpass',
          filterStart: 5800,
          filterEnd: 4600,
          q: 1.2,
          gain: 0.09,
        });
      }
    }

    const stabChord = theme.stab[step];
    if (Array.isArray(stabChord)) {
      for (const f of stabChord) {
        this._scheduleTone(ctx, {
          dest: this._musicGain,
          freq: f,
          startOffset: 0,
          duration: 0.14,
          type: 'sawtooth',
          gain: 0.08,
          cutoff: 920,
        });
      }
    }
  }

  /**
   * @private
   */
  _scheduleTone(
    ctx,
    { dest, freq, endFreq, startOffset = 0, duration = 0.1, type = 'square', gain = 0.14, cutoff }
  ) {
    try {
      const start = Math.max(ctx.currentTime, ctx.currentTime + startOffset);
      const end = start + duration;

      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (typeof endFreq === 'number' && endFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, end);
      }

      env.gain.setValueAtTime(0.001, start);
      env.gain.linearRampToValueAtTime(gain, start + Math.min(0.007, duration * 0.22));
      env.gain.exponentialRampToValueAtTime(0.0001, end);

      if (typeof cutoff === 'number' && cutoff > 0) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoff, start);
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.45), end);
        filter.Q.value = 1.6;

        osc.connect(filter);
        filter.connect(env);
      } else {
        osc.connect(env);
      }

      env.connect(dest);
      this._autoDisconnect(osc, env);
      osc.start(start);
      osc.stop(end + 0.015);
    } catch {
      // Safe no-op.
    }
  }

  /**
   * @private
   */
  _playNoiseBurst(
    ctx,
    { dest, startOffset = 0, duration = 0.12, filterType = 'lowpass', filterStart = 1800, filterEnd = 300, q = 1.2, gain = 0.2 }
  ) {
    if (!this._noiseBuffer) return;
    try {
      const start = Math.max(ctx.currentTime, ctx.currentTime + startOffset);
      const end = start + duration;

      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, filterStart), start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), end);
      filter.Q.value = q;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, start);
      env.gain.linearRampToValueAtTime(gain, start + Math.min(0.006, duration * 0.2));
      env.gain.exponentialRampToValueAtTime(0.0001, end);

      src.connect(filter);
      filter.connect(env);
      env.connect(dest);

      this._autoDisconnect(src, env);
      src.start(start);
      src.stop(end + 0.015);
    } catch {
      // Safe no-op.
    }
  }

  /**
   * @private
   */
  _getPlayableContext() {
    if (this._muted || !this._ctx || !this._masterGain) return null;
    if (this._ctx.state !== 'running') return null;
    return this._ctx;
  }

  /**
   * @private
   */
  _createNoiseBuffer(ctx) {
    const sampleCount = Math.floor(ctx.sampleRate * NOISE_DURATION_SEC);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * @private
   */
  _autoDisconnect(sourceNode, tailNode) {
    sourceNode.onended = () => {
      try {
        tailNode.disconnect();
      } catch {
        // Ignore already-disconnected node.
      }
    };
  }
}
