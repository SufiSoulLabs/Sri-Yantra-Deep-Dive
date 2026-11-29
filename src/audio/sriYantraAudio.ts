/**
 * Procedural Web Audio Geometric Synthesizer for the Sri Yantra
 *
 * Maps the 9 solved primary triangles and 43 sub-triangles directly to Web Audio
 * oscillators, spatial panners, and a procedurally synthesized acoustic chamber reverb.
 * Zero external audio files — 100% Web Audio API.
 */

import {
  FrequencyMappingMode,
  HarmonicVoiceSpec,
  SriYantraSolution,
  SubTriangle,
  deriveHarmonicVoices,
  deriveSubTriangleFrequency,
} from '../math/sriYantraSolver';

interface VoiceNodes {
  oscPrimary: OscillatorNode;
  oscOvertone: OscillatorNode;
  overtoneGain: GainNode;
  voiceGain: GainNode;
  panner: StereoPannerNode;
}

export interface AudioTelemetry {
  rms: number;
  bass: number;
  mid: number;
  high: number;
  active: boolean;
}

export class SriYantraAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private voices: Map<string, VoiceNodes> = new Map();
  private mutedIds: Set<string> = new Set();
  private soloId: string | null = null;

  private isPlaying = false;
  private fundamentalHz = 130.81;
  private mappingMode: FrequencyMappingMode = 'area';
  private snapToShruti = false;
  private masterVolume = 0.42;

  private arpeggioTimer: number | null = null;
  private currentSolution: SriYantraSolution | null = null;

  /** Lazily create Web Audio graph on first user gesture */
  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master warm lowpass to prevent harsh digital aliasing on high overtones
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 3400;
    filter.Q.value = 0.7;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.65;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.42;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.createChamberImpulse(ctx, 2.8, 2.6);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    // Routing: voices -> filter -> dry/wet -> masterGain -> analyser -> destination
    filter.connect(dryGain);
    filter.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(masterGain);
    wetGain.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.filter = filter;
    this.masterGain = masterGain;
    this.dryGain = dryGain;
    this.wetGain = wetGain;
    this.convolver = convolver;
    this.analyser = analyser;

    return ctx;
  }

  /** Synthesize a smooth, dark-toned acoustic temple/chamber impulse response */
  private createChamberImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.015));
        const white = Math.random() * 2 - 1;
        // One-pole low-pass filtering inside the reverb tail for natural warmth
        lp = lp * 0.78 + white * 0.22;
        data[i] = lp * env * 0.55;
      }
    }
    return buffer;
  }

  public start(
    solution: SriYantraSolution,
    fundamentalHz: number,
    mappingMode: FrequencyMappingMode,
    snapToShruti = false
  ): void {
    this.currentSolution = solution;
    this.fundamentalHz = fundamentalHz;
    this.mappingMode = mappingMode;
    this.snapToShruti = snapToShruti;

    const ctx = this.ensureContext();
    const specs = deriveHarmonicVoices(
      solution.triangles,
      fundamentalHz,
      mappingMode,
      snapToShruti
    );

    if (this.voices.size === 0) {
      this.buildVoices(ctx, specs);
    } else {
      this.applySpecs(specs);
    }

    this.isPlaying = true;
    const now = ctx.currentTime;
    this.masterGain!.gain.cancelScheduledValues(now);
    this.masterGain!.gain.setValueAtTime(Math.max(0.0001, this.masterGain!.gain.value), now);
    this.masterGain!.gain.exponentialRampToValueAtTime(this.masterVolume, now + 0.55);
  }

  public stop(): void {
    this.stopSweep();
    if (!this.ctx || !this.masterGain) {
      this.isPlaying = false;
      return;
    }
    this.isPlaying = false;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private buildVoices(ctx: AudioContext, specs: HarmonicVoiceSpec[]): void {
    const now = ctx.currentTime;
    for (const spec of specs) {
      const oscPrimary = ctx.createOscillator();
      oscPrimary.type = spec.polarity === 'shiva' ? 'sine' : 'triangle';
      oscPrimary.frequency.setValueAtTime(spec.frequencyHz, now);

      // Subtle harmonic overtone (octave for Shiva, 1.5x fifth shimmer for Shakti)
      const oscOvertone = ctx.createOscillator();
      oscOvertone.type = 'sine';
      oscOvertone.frequency.setValueAtTime(
        spec.frequencyHz * (spec.polarity === 'shiva' ? 2.0 : 1.5),
        now
      );

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = spec.polarity === 'shiva' ? 0.14 : 0.1;

      const voiceGain = ctx.createGain();
      voiceGain.gain.value = this.targetVoiceGain(spec);

      const panner = ctx.createStereoPanner();
      panner.pan.value = spec.pan;

      oscPrimary.connect(voiceGain);
      oscOvertone.connect(overtoneGain);
      overtoneGain.connect(voiceGain);
      voiceGain.connect(panner);
      panner.connect(this.filter!);

      oscPrimary.start(now);
      oscOvertone.start(now);

      this.voices.set(spec.id, {
        oscPrimary,
        oscOvertone,
        overtoneGain,
        voiceGain,
        panner,
      });
    }
  }

  private targetVoiceGain(spec: HarmonicVoiceSpec): number {
    if (this.soloId && this.soloId !== spec.id) return 0.0001;
    if (this.mutedIds.has(spec.id)) return 0.0001;
    // Equal-loudness compensation: gently attenuate higher-pitched inner triangles
    const weight = 0.14 / Math.pow(Math.max(1, spec.ratio), 0.45);
    return Math.max(0.015, Math.min(0.16, weight));
  }

  private applySpecs(specs: HarmonicVoiceSpec[]): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const spec of specs) {
      const v = this.voices.get(spec.id);
      if (!v) continue;
      v.oscPrimary.frequency.setTargetAtTime(spec.frequencyHz, now, 0.08);
      v.oscOvertone.frequency.setTargetAtTime(
        spec.frequencyHz * (spec.polarity === 'shiva' ? 2.0 : 1.5),
        now,
        0.08
      );
      v.voiceGain.gain.setTargetAtTime(this.targetVoiceGain(spec), now, 0.08);
      v.panner.pan.setTargetAtTime(spec.pan, now, 0.08);
    }
  }

  public updateParameters(
    solution: SriYantraSolution,
    fundamentalHz: number,
    mappingMode: FrequencyMappingMode,
    snapToShruti = false
  ): void {
    this.currentSolution = solution;
    this.fundamentalHz = fundamentalHz;
    this.mappingMode = mappingMode;
    this.snapToShruti = snapToShruti;
    if (!this.ctx || this.voices.size === 0) return;
    const specs = deriveHarmonicVoices(
      solution.triangles,
      fundamentalHz,
      mappingMode,
      snapToShruti
    );
    this.applySpecs(specs);
  }

  public setMutedIds(mutedIds: Set<string>, soloId: string | null): void {
    this.mutedIds = new Set(mutedIds);
    this.soloId = soloId;
    if (this.currentSolution && this.ctx && this.voices.size > 0) {
      const specs = deriveHarmonicVoices(
        this.currentSolution.triangles,
        this.fundamentalHz,
        this.mappingMode,
        this.snapToShruti
      );
      this.applySpecs(specs);
    }
  }

  /** Play a resonant bell/chime pluck for any clicked triangle or sweep step */
  public pluckFrequency(freqHz: number, pan = 0, durationSec = 1.4, volume = 0.16): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freqHz, now);
    osc2.frequency.setValueAtTime(freqHz * 2.0, now);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.18, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + durationSec * 0.45);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));

    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    env.connect(panner);
    panner.connect(this.filter!);

    // Ensure master gain is audible for one-shot plucks even if continuous drone is off
    if (!this.isPlaying && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.masterVolume, now, 0.02);
    }

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec + 0.05);
    osc2.stop(now + durationSec + 0.05);
  }

  /**
   * Sweep acoustically through all 43 sub-triangles in either Srishti (center-out)
   * or Samhara (outer-in) order, notifying the UI/3D scene on every chamber.
   */
  public startSubTriangleSweep(
    solution: SriYantraSolution,
    fundamentalHz: number,
    direction: 'outward' | 'inward',
    onStep: (sub: SubTriangle | null) => void
  ): void {
    this.stopSweep();
    this.ensureContext();

    const ordered =
      direction === 'outward'
        ? [...solution.subTriangles]
        : [...solution.subTriangles].reverse();
    const maxSubArea = Math.max(...solution.subTriangles.map((s) => s.area), 1e-4);

    let cursor = 0;
    const stepMs = 155;

    const fire = () => {
      if (cursor >= ordered.length) {
        onStep(null);
        this.arpeggioTimer = null;
        return;
      }
      const sub = ordered[cursor];
      const freq = deriveSubTriangleFrequency(sub, maxSubArea, fundamentalHz);
      this.pluckFrequency(freq, sub.centroid[0] * 0.75, 0.95, 0.15);
      onStep(sub);
      cursor++;
      this.arpeggioTimer = window.setTimeout(fire, stepMs);
    };

    fire();
  }

  public stopSweep(): void {
    if (this.arpeggioTimer !== null) {
      window.clearTimeout(this.arpeggioTimer);
      this.arpeggioTimer = null;
    }
  }

  /** Read live FFT telemetry for audio-coupled 3D holographic wave modulation */
  public getTelemetry(): AudioTelemetry {
    if (!this.analyser || !this.freqData || (!this.isPlaying && this.arpeggioTimer === null)) {
      return { rms: 0, bass: 0, mid: 0, high: 0, active: false };
    }
    this.analyser.getByteFrequencyData(this.freqData);
    const n = this.freqData.length;
    let sum = 0;
    let bass = 0;
    let mid = 0;
    let high = 0;
    for (let i = 0; i < n; i++) {
      const v = this.freqData[i] / 255;
      sum += v * v;
      if (i < n * 0.2) bass += v;
      else if (i < n * 0.55) mid += v;
      else high += v;
    }
    return {
      rms: Math.sqrt(sum / n),
      bass: bass / Math.max(1, n * 0.2),
      mid: mid / Math.max(1, n * 0.35),
      high: high / Math.max(1, n * 0.45),
      active: true,
    };
  }

  /** Fill a normalized [0..1] spectrum array for live harmonic visualization */
  public getSpectrumBins(out: Float32Array): boolean {
    if (!this.analyser || !this.freqData) {
      out.fill(0);
      return false;
    }
    this.analyser.getByteFrequencyData(this.freqData);
    const usable = Math.max(out.length, Math.floor(this.freqData.length * 0.65));
    const stride = usable / out.length;
    let peak = 0;
    for (let i = 0; i < out.length; i++) {
      const idx = Math.min(this.freqData.length - 1, Math.floor(i * stride));
      const val = this.freqData[idx] / 255;
      out[i] = val;
      if (val > peak) peak = val;
    }
    return peak > 0.01;
  }

  public dispose(): void {
    this.stopSweep();
    for (const v of this.voices.values()) {
      try {
        v.oscPrimary.stop();
        v.oscOvertone.stop();
        v.oscPrimary.disconnect();
        v.oscOvertone.disconnect();
      } catch {
        // Ignore already stopped oscillators
      }
    }
    this.voices.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
