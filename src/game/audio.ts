import type { DealerMood, GameEventType, GamePhase } from './types';

interface AtmosphereTarget {
  phase: GamePhase;
  cycle: number;
  lowVital: boolean;
  allIn: boolean;
}

/**
 * Multi-bus procedural Web Audio engine for Deadman's 21:
 * - Ambience Bus (fluorescent ballast hum, dark cellar air, low sub-drone)
 * - Adaptive Industrial Music Bus (Buckshot-inspired dark bass ostinato escalating per round)
 * - Dread Heartbeat Layer (deep lub-dub bass pulse at 1 Vital or All-In)
 * - Layered Foley Bus (cards, clay chips, brass bell, pen scratch, door slam, hydraulic steam, combo chimes)
 * - Dealer Voice Bus (distorted low-pitched analog radio/tape garble whispers)
 */
class AnalogAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private foleyGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;

  private humOscA: OscillatorNode | null = null;
  private humOscB: OscillatorNode | null = null;
  private pulseTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private stepIndex = 0;

  private muted = false;
  private atmosphere: AtmosphereTarget = {
    phase: 'TITLE',
    cycle: 1,
    lowVital: false,
    allIn: false,
  };
  private lastWhisperAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.16;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.88;

        this.ambienceGain = this.ctx.createGain();
        this.ambienceGain.gain.value = 0.65;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.58;

        this.foleyGain = this.ctx.createGain();
        this.foleyGain.gain.value = 0.95;

        this.voiceGain = this.ctx.createGain();
        this.voiceGain.gain.value = 0.82;

        this.ambienceGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.foleyGain.connect(this.masterGain);
        this.voiceGain.connect(this.masterGain);
        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getDistortionCurve(): Float32Array<ArrayBuffer> {
    if (this.distortionCurve) return this.distortionCurve;
    const samples = 512;
    const buf = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buf);
    const k = 28;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    this.distortionCurve = curve;
    return curve;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.muted) {
      this.startAmbienceAndMusic();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(next ? 0 : 0.88, this.ctx.currentTime, 0.04);
    }
    if (next) {
      this.stopLoops();
    } else {
      this.startAmbienceAndMusic();
    }
  }

  public setAtmosphere(target: AtmosphereTarget): void {
    this.atmosphere = target;
    if (this.muted || !this.ctx) return;

    // Start or stop dread heartbeat dynamically
    const dread = (target.lowVital || target.allIn) && target.phase !== 'TITLE' && target.phase !== 'GAME_OVER';
    if (dread && this.heartbeatTimer === null) {
      this.startHeartbeat();
    } else if (!dread && this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    // Subtly pull back music brightness when hydraulic rig is open
    if (this.musicGain) {
      const targetVol =
        target.phase === 'GAME_OVER'
          ? 0.2
          : target.phase === 'BENCH'
            ? 0.42
            : target.phase === 'TITLE'
              ? 0.64
              : 0.56;
      this.musicGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.25);
    }
  }

  private startAmbienceAndMusic(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceGain) return;

    if (!this.humOscA) {
      try {
        // 55Hz deep basement mains drone + 110.6Hz detuned ballast overtone
        const oscA = ctx.createOscillator();
        const oscB = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        oscA.type = 'sawtooth';
        oscA.frequency.value = 55;
        oscB.type = 'triangle';
        oscB.frequency.value = 110.7;

        filter.type = 'lowpass';
        filter.frequency.value = 135;
        filter.Q.value = 2.2;

        gain.gain.value = 0.028;

        oscA.connect(filter);
        oscB.connect(filter);
        filter.connect(gain);
        gain.connect(this.ambienceGain);

        oscA.start();
        oscB.start();
        this.humOscA = oscA;
        this.humOscB = oscB;
      } catch {
        // ignore in headless restricted environments
      }
    }

    if (this.pulseTimer === null && typeof window !== 'undefined') {
      // Adaptive dark industrial bass & tension pulse (~92 BPM 8th-note steps -> 325ms)
      this.pulseTimer = window.setInterval(() => {
        if (this.muted || !this.ctx || !this.musicGain) return;
        this.tickIndustrialPulse();
      }, 325);
    }
  }

  private stopLoops(): void {
    if (this.humOscA) {
      try {
        this.humOscA.stop();
        this.humOscA.disconnect();
      } catch {
        // ignore
      }
      this.humOscA = null;
    }
    if (this.humOscB) {
      try {
        this.humOscB.stop();
        this.humOscB.disconnect();
      } catch {
        // ignore
      }
      this.humOscB = null;
    }
    if (this.pulseTimer !== null) {
      window.clearInterval(this.pulseTimer);
      this.pulseTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private startHeartbeat(): void {
    if (typeof window === 'undefined' || this.heartbeatTimer !== null) return;
    const thump = () => {
      if (this.muted || !this.ctx || !this.foleyGain) return;
      // Realistic lub-dub low sub-bass chest thump
      this.playBusTone(this.foleyGain, 64, 34, 0.16, 'sine', 0.24, 0);
      this.playBusTone(this.foleyGain, 54, 30, 0.2, 'sine', 0.17, 0.21);
    };
    thump();
    this.heartbeatTimer = window.setInterval(thump, 880);
  }

  /** Adaptive Buckshot-inspired dark synth-bass ostinato & escalating basement tension pulse */
  private tickIndustrialPulse(): void {
    const ctx = this.ctx;
    const bus = this.musicGain;
    if (!ctx || !bus) return;

    const step = this.stepIndex % 16;
    this.stepIndex += 1;

    const { phase, cycle, lowVital, allIn } = this.atmosphere;
    if (phase === 'GAME_OVER') return;

    // Dark industrial Phrygian bassline (D1=36.7, Eb1=38.9, C1=32.7, A0=27.5)
    const titleNotes = [36.71, 0, 36.71, 0, 43.65, 0, 38.89, 0, 36.71, 0, 0, 32.7, 36.71, 0, 27.5, 0];
    const tableNotes = [36.71, 0, 0, 36.71, 38.89, 0, 0, 0, 32.7, 0, 36.71, 0, 27.5, 0, 38.89, 0];
    const seq = phase === 'TITLE' ? titleNotes : tableNotes;
    const freq = seq[step];

    if (freq > 0) {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = phase === 'TITLE' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      const cutoff = phase === 'TITLE' ? 210 : 160 + Math.min(cycle, 5) * 32 + (allIn ? 75 : 0);
      filter.frequency.setValueAtTime(cutoff, now);
      filter.frequency.exponentialRampToValueAtTime(75, now + 0.28);
      filter.Q.value = 3.2;

      const vol = phase === 'TITLE' ? 0.11 : 0.085;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.31);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.33);
    }

    // Muted industrial mechanical sub-kick on beat 1 and 9 (stronger on Title & Round 2+)
    if ((step === 0 || step === 8) && (phase === 'TITLE' || cycle >= 2 || allIn)) {
      this.playBusTone(bus, 88, 32, 0.14, 'sine', phase === 'TITLE' ? 0.13 : 0.09, 0);
    }

    // Metallic cellar tick on off-beats starting Round 2+ or under high dread
    if ((step % 4 === 2) && (cycle >= 2 || lowVital || allIn) && phase !== 'TITLE') {
      this.playBusNoise(bus, 0.025, 3400, 0.022, 4.5, 0);
    }

    // Eerie minor-second bowed metallic drone stab every 2 bars on Round 3+
    if (step === 0 && cycle >= 3 && phase !== 'TITLE') {
      this.playBusTone(bus, 293.66, 291.5, 1.4, 'sine', 0.024, 0);
      this.playBusTone(bus, 311.13, 310.0, 1.4, 'sine', 0.018, 0.04);
    }
  }

  private playBusNoise(
    bus: GainNode,
    duration: number,
    filterFreq: number,
    volume: number,
    q = 1.2,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass'
  ): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / bufferSize) * 3.6);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, volume), now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    noise.start(now);
  }

  private playBusTone(
    bus: GainNode,
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Dry analog relay tick for Buckshot-style stark menu hover / selection */
  public playMenuTick(confirm = false): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    if (confirm) {
      this.playBusTone(this.foleyGain, 320, 140, 0.06, 'square', 0.09, 0);
      this.playBusNoise(this.foleyGain, 0.04, 2400, 0.1, 2.5, 0);
    } else {
      this.playBusTone(this.foleyGain, 680, 420, 0.025, 'square', 0.04, 0);
      this.playBusNoise(this.foleyGain, 0.018, 3200, 0.045, 3.0, 0);
    }
  }

  /** Buckshot-style cellar iron door latch slam + overhead sodium lamp click-on */
  public playDoorIntro(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    // Heavy steel door slam in concrete room
    this.playBusTone(this.foleyGain, 110, 32, 0.34, 'triangle', 0.26, 0);
    this.playBusNoise(this.foleyGain, 0.16, 480, 0.24, 0.9, 0, 'lowpass');
    // Iron bolt lock click
    this.playBusNoise(this.foleyGain, 0.045, 2900, 0.15, 2.8, 0.12);
    // Overhead sodium lamp mechanical pull-chain click + ballast buzz swell
    this.playBusNoise(this.foleyGain, 0.03, 4200, 0.12, 3.5, 0.42);
    this.playBusTone(this.foleyGain, 120, 118, 0.38, 'sawtooth', 0.045, 0.44);
  }

  /** Authentic ink-pen scratch squiggle on coarse waiver paper + felt slide */
  public playWaiverSign(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    const strokes = [0, 0.075, 0.15, 0.24, 0.31];
    strokes.forEach((d, idx) => {
      this.playBusNoise(this.foleyGain!, 0.06, 2200 + (idx % 3) * 520, 0.11, 3.2, d);
    });
    // Paper slid swiftly across felt into darkness
    this.playBusNoise(this.foleyGain, 0.24, 950, 0.12, 1.1, 0.44);
  }

  /** Balatro-style ascending combo trigger chime scaling up with chain length */
  public playComboTick(pitchIndex: number, isRetrigger = false): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    // Ascending dark Dorian/minor harmonic scale steps
    const semitones = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19, 21, 24];
    const semi = semitones[Math.min(pitchIndex, semitones.length - 1)];
    const baseFreq = 293.66 * Math.pow(2, semi / 12);

    this.playBusTone(this.foleyGain, baseFreq, baseFreq * 1.02, 0.2, 'triangle', 0.15, 0);
    this.playBusTone(this.foleyGain, baseFreq * 2, baseFreq * 2.01, 0.16, 'sine', 0.08, 0.015);
    if (isRetrigger) {
      this.playBusTone(this.foleyGain, baseFreq * 1.5, baseFreq * 3, 0.14, 'sine', 0.07, 0.03);
      this.playBusNoise(this.foleyGain, 0.035, 3800, 0.06, 3.0, 0);
    }
  }

  /**
   * Distorted low-pitched analog radio / cassette-tape garble whisper when the Dealer speaks.
   * Throttled gently so rapid state ticks never stack overlapping radio bursts.
   */
  public playDealerWhisper(text: string, mood: DealerMood): void {
    if (this.muted || !text) return;
    const nowMs = performance.now();
    if (nowMs - this.lastWhisperAt < 550) return;
    this.lastWhisperAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) return;

    const words = Math.min(7, Math.max(3, Math.ceil(text.split(/\s+/).length * 0.7)));
    const basePitch =
      mood === 'LETHAL' ? 68 : mood === 'RATTLED' ? 92 : mood === 'MOCKING' ? 78 : 74;

    const startTime = ctx.currentTime + 0.02;

    // Brief analog radio squelch open
    this.playBusNoise(this.voiceGain, 0.04, 2100, 0.055, 2.2, 0);

    for (let i = 0; i < words; i++) {
      const sylStart = startTime + 0.04 + i * 0.095 + (Math.random() - 0.5) * 0.018;
      const sylDur = 0.062 + Math.random() * 0.032;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const pitch = basePitch * (0.9 + Math.random() * 0.24) * (1 - i * 0.025);
      osc.frequency.setValueAtTime(pitch, sylStart);
      osc.frequency.exponentialRampToValueAtTime(Math.max(42, pitch * 0.84), sylStart + sylDur);

      const shaper = ctx.createWaveShaper();
      shaper.curve = this.getDistortionCurve();

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      const fFreq = 360 + ((text.charCodeAt(i % text.length) * 37) % 620);
      formant.frequency.setValueAtTime(fFreq, sylStart);
      formant.Q.value = 3.6;

      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 980;
      band.Q.value = 0.9;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, sylStart);
      gain.gain.linearRampToValueAtTime(0.11, sylStart + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, sylStart + sylDur);

      osc.connect(shaper);
      shaper.connect(formant);
      formant.connect(band);
      band.connect(gain);
      gain.connect(this.voiceGain);

      osc.start(sylStart);
      osc.stop(sylStart + sylDur + 0.015);
    }

    // Subtle tape crackle tail
    this.playBusNoise(this.voiceGain, 0.05, 1650, 0.04, 1.8, 0.05 + words * 0.095);
  }

  public playEvent(type: GameEventType): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    const bus = this.foleyGain;
    const jitter = 0.94 + Math.random() * 0.12;

    switch (type) {
      case 'WAIVER_SIGNED':
        this.playWaiverSign();
        break;
      case 'CARD_DEALT':
        // Crisp cardstock snap + felt landing slap
        this.playBusNoise(bus, 0.075, 1850 * jitter, 0.15, 1.8, 0);
        this.playBusNoise(bus, 0.04, 620 * jitter, 0.1, 1.0, 0.045, 'lowpass');
        this.playBusTone(bus, 185 * jitter, 85, 0.055, 'triangle', 0.065, 0.03);
        break;
      case 'SLEEVE_SLIPPED':
        // Wool coat rustle + swift card slide + unsettling dark swell
        this.playBusNoise(bus, 0.18, 920 * jitter, 0.14, 1.9, 0);
        this.playBusNoise(bus, 0.07, 2600 * jitter, 0.09, 2.4, 0.07);
        this.playBusTone(bus, 240 * jitter, 510, 0.17, 'sine', 0.075, 0.04);
        break;
      case 'BELL_RING':
        // Tactile striker hit + rich layered brass bell resonance
        this.playBusNoise(bus, 0.025, 4200, 0.11, 3.2, 0);
        this.playBusTone(bus, 1560 * jitter, 1552, 0.78, 'sine', 0.15, 0);
        this.playBusTone(bus, 3118 * jitter, 3102, 0.44, 'sine', 0.065, 0);
        this.playBusTone(bus, 4695 * jitter, 4660, 0.22, 'sine', 0.03, 0);
        break;
      case 'CHIP_BET':
        // Layered heavy casino clay chip clink + secondary stack rattle
        this.playBusTone(bus, 2140 * jitter, 1680, 0.042, 'triangle', 0.09, 0);
        this.playBusTone(bus, 3380 * jitter, 2860, 0.035, 'sine', 0.05, 0.016);
        this.playBusNoise(bus, 0.022, 4600, 0.06, 3.8, 0);
        break;
      case 'ALL_IN':
        // Heavy stack shove + dramatic heartbeat slam
        this.playBusNoise(bus, 0.14, 1200, 0.12, 1.3, 0);
        this.playBusTone(bus, 74, 42, 0.2, 'sine', 0.22, 0);
        this.playBusTone(bus, 66, 36, 0.24, 'sine', 0.18, 0.21);
        break;
      case 'PLAYER_WIN':
      case 'DEALER_BUST':
        this.playBusTone(bus, 330, 440, 0.14, 'triangle', 0.1, 0);
        this.playBusTone(bus, 440, 554, 0.24, 'triangle', 0.11, 0.11);
        this.playBusTone(bus, 2100, 1750, 0.045, 'triangle', 0.06, 0.18);
        break;
      case 'BLACKJACK':
        this.playBusTone(bus, 392, 523, 0.14, 'triangle', 0.12, 0);
        this.playBusTone(bus, 523, 659, 0.16, 'triangle', 0.12, 0.1);
        this.playBusTone(bus, 659, 784, 0.32, 'sine', 0.14, 0.2);
        break;
      case 'PUSH':
        this.playBusTone(bus, 240, 220, 0.15, 'sine', 0.08, 0);
        break;
      case 'PLAYER_BUST':
        this.playBusNoise(bus, 0.24, 420, 0.18, 0.85, 0);
        this.playBusTone(bus, 145, 52, 0.32, 'sawtooth', 0.12, 0);
        break;
      case 'VITAL_LOST':
        // Glass vacuum bulb shatter + electrical arc pop + sub drop
        this.playBusNoise(bus, 0.36, 2400, 0.24, 0.9, 0);
        this.playBusNoise(bus, 0.14, 5200, 0.16, 2.2, 0.03);
        this.playBusTone(bus, 115, 34, 0.48, 'sawtooth', 0.17, 0);
        this.playBusTone(bus, 920, 110, 0.28, 'square', 0.065, 0.04);
        break;
      case 'QUOTA_CLEARED':
        this.playBusTone(bus, 294, 440, 0.16, 'triangle', 0.11, 0);
        this.playBusTone(bus, 440, 587, 0.28, 'triangle', 0.12, 0.14);
        this.playBusNoise(bus, 0.09, 2200, 0.09, 2, 0.06);
        break;
      case 'STAMP_APPLIED':
        // Heavy brass ink press slamming down into table wood
        this.playBusTone(bus, 140, 44, 0.15, 'triangle', 0.22, 0);
        this.playBusNoise(bus, 0.065, 1150, 0.16, 1.5, 0);
        this.playBusNoise(bus, 0.04, 3400, 0.09, 2.8, 0.07);
        break;
      case 'CARD_BURNED':
      case 'SHORT_FUSE_BURN':
        // Ignition whoosh + ember crackle pops
        this.playBusNoise(bus, 0.3, 720, 0.18, 0.85, 0);
        this.playBusNoise(bus, 0.05, 3600, 0.09, 3.0, 0.11);
        this.playBusNoise(bus, 0.04, 4400, 0.08, 3.4, 0.19);
        this.playBusTone(bus, 210, 88, 0.22, 'sawtooth', 0.08, 0);
        break;
      case 'CHIP_SIPHON':
        this.playBusTone(bus, 980, 1340, 0.1, 'sine', 0.085, 0);
        break;
    }
  }

  /** Sharp mechanical latch snap + hydraulic pneumatic steam hiss as the center table rig pops up */
  public playRigOpen(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    const bus = this.foleyGain;
    // Steel latch unclip + twin iron doors snapping open
    this.playBusNoise(bus, 0.06, 2600, 0.22, 2.4, 0);
    this.playBusTone(bus, 175, 55, 0.15, 'sawtooth', 0.16, 0);
    // Twin hydraulic piston steam hiss
    this.playBusNoise(bus, 0.36, 1850, 0.18, 0.9, 0.05, 'highpass');
    // Heavy tray top-stop iron lock clunk
    this.playBusTone(bus, 122, 40, 0.18, 'triangle', 0.22, 0.18);
    this.playBusNoise(bus, 0.06, 900, 0.16, 1.5, 0.18);
  }

  /** Punchy red mechanical button slam + steam vent + heavy iron hatch seal as the Dealer returns */
  public playRigSlam(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.foleyGain) return;
    const bus = this.foleyGain;
    // Mechanical red dome switch detent click
    this.playBusTone(bus, 560, 185, 0.065, 'square', 0.13, 0);
    this.playBusNoise(bus, 0.04, 3200, 0.16, 2.8, 0);
    // Pneumatic retraction steam vent & twin iron doors slamming flush into felt
    this.playBusNoise(bus, 0.28, 1300, 0.17, 1.0, 0.04, 'highpass');
    this.playBusTone(bus, 94, 32, 0.3, 'sawtooth', 0.22, 0.15);
  }
}

export const soundEngine = new AnalogAudioEngine();
