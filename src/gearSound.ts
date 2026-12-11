/**
 * Migrated original Brothforge Workshop Web Audio mechanical sound engine:
 * - Short metallic gear detents (760Hz + 1620Hz harmonic decay + highpass tap)
 * - Quiet brushed bearing friction bed during continuous ring / dial rotation
 * - Crisp 3-position mechanical toggle detent for the Priority Dial
 */
export class GearSound {
  private context: AudioContext | null = null;
  private friction: AudioBufferSourceNode | null = null;
  private frictionGain: GainNode | null = null;
  private lastTick = 0;
  private lastTooth = 0;
  private enabled = true;
  private noise: AudioBuffer | null = null;

  setEnabled(value: boolean) {
    this.enabled = value;
    if (!value) this.stop();
  }

  prepare(resume = false) {
    this.ensureContext(resume);
  }

  private ensureContext(resume = true): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.context ??= new Ctx();
      if (resume && this.context.state === 'suspended' && navigator.userActivation?.hasBeenActive !== false) {
        void this.context.resume().catch(() => {});
      }
      if (!this.noise) {
        const noise = this.context.createBuffer(
          1,
          Math.ceil(this.context.sampleRate * 0.32),
          this.context.sampleRate
        );
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.noise = noise;
      }
      return this.context;
    } catch {
      this.dispose();
      return null;
    }
  }

  begin(angle: number) {
    const context = this.ensureContext();
    if (!context || !this.noise) return;
    try {
      this.lastTooth = Math.floor(angle / 8);
      if (!this.friction) {
        const source = context.createBufferSource();
        const filter = context.createBiquadFilter();
        const gain = context.createGain();
        source.buffer = this.noise;
        source.loop = true;
        filter.type = 'bandpass';
        filter.frequency.value = 1150;
        filter.Q.value = 0.65;
        gain.gain.value = 0;
        source.connect(filter).connect(gain).connect(context.destination);
        source.start();
        this.friction = source;
        this.frictionGain = gain;
      }
    } catch {
      this.dispose();
    }
  }

  move(angle: number, speed: number) {
    const context = this.context;
    if (!this.enabled || !context || context.state !== 'running') return;
    const now = context.currentTime;
    this.frictionGain?.gain.setTargetAtTime(Math.min(0.009, Math.abs(speed) * 0.014), now, 0.025);
    const tooth = Math.floor(angle / 8);
    if (tooth === this.lastTooth || now - this.lastTick < 0.035) return;
    this.lastTooth = tooth;
    this.lastTick = now;
    this.triggerMetallicTick(context, now, [760, 1620], 0.018);
  }

  /** Heavy tactile click for 3-detent mechanical priority switch (pitch varies by Low/Med/High). */
  playDetent(level: 0 | 1 | 2) {
    const context = this.ensureContext();
    if (!context) return;
    const now = context.currentTime;
    const freqs: [number, number] =
      level === 0 ? [540, 1180] : level === 1 ? [740, 1560] : [940, 1980];
    this.triggerMetallicTick(context, now, freqs, 0.028);
  }

  private triggerMetallicTick(
    context: AudioContext,
    now: number,
    frequencies: [number, number],
    peakGain: number
  ) {
    try {
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);
      gain.connect(context.destination);

      for (const frequency of frequencies) {
        const oscillator = context.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, now);
        oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.83, now + 0.05);
        oscillator.connect(gain);
        oscillator.start(now);
        oscillator.stop(now + 0.062);
        oscillator.onended = () => oscillator.disconnect();
      }

      if (this.noise) {
        const tap = context.createBufferSource();
        const filter = context.createBiquadFilter();
        tap.buffer = this.noise;
        filter.type = 'highpass';
        filter.frequency.value = 1900;
        tap.connect(filter).connect(gain);
        tap.start(now, 0, 0.017);
        tap.onended = () => {
          tap.disconnect();
          filter.disconnect();
        };
      }
      setTimeout(() => gain.disconnect(), 110);
    } catch {
      // ignore transient audio errors
    }
  }

  stop() {
    if (this.friction) {
      try {
        this.friction.stop();
      } catch {
        // already stopped
      }
      this.friction.disconnect();
      this.friction = null;
    }
    this.frictionGain?.disconnect();
    this.frictionGain = null;
  }

  suspend() {
    this.stop();
    if (this.context?.state === 'running') {
      void this.context.suspend().catch(() => {});
    }
  }

  dispose() {
    this.stop();
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
    this.noise = null;
  }
}

/** Shared singleton for mechanical UI detents across Home Ring & Priority Dial. */
export const workshopGearSound = new GearSound();
