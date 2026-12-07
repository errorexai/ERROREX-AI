export type MusicBedStyle = 'song' | 'naat' | 'ghazal' | 'poetry';
export type MusicBedMood = 'romantic' | 'sad' | 'devotional' | 'happy' | 'sufi';

/**
 * Pure Web Audio API musical accompaniment synthesizer.
 * Plays warm harmonium/tanpura/piano/acoustic chord pads softly underneath
 * ERROREX's singing or emotional recitation with zero external asset failures.
 */
export class VoiceMusicBed {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private activeNodes: Set<AudioNode> = new Set();
  private running = false;
  private style: MusicBedStyle = 'song';
  private mood: MusicBedMood = 'romantic';
  private stepIdx = 0;

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isPlaying(): boolean {
    return this.running;
  }

  public start(style: MusicBedStyle, mood: MusicBedMood, duckForSpeech = false): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    if (this.running && this.style === style && this.mood === mood) {
      this.setDuck(duckForSpeech);
      return;
    }

    this.stopImmediate();
    this.style = style;
    this.mood = mood;
    this.running = true;
    this.stepIdx = 0;

    const master = ctx.createGain();
    const targetGain = duckForSpeech ? 0.085 : 0.14;
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(targetGain, ctx.currentTime + 0.9);
    master.connect(ctx.destination);
    this.masterGain = master;

    if (style === 'naat' || mood === 'devotional' || mood === 'sufi') {
      this.startWarmDrone(ctx, master, [146.83, 220.0, 293.66]); // D3 - A3 - D4 tanpura/harmonium
    } else if (style === 'ghazal' || mood === 'sad') {
      this.startWarmDrone(ctx, master, [110.0, 164.81, 220.0]); // A2 - E3 - A3 soulful drone
    }

    const stepMs = style === 'song' && mood === 'happy' ? 520 : style === 'naat' ? 920 : 760;
    this.playNextMusicalStep();
    this.loopTimer = window.setInterval(() => {
      if (!this.running) return;
      this.playNextMusicalStep();
    }, stepMs);
  }

  public setDuck(duckForSpeech: boolean): void {
    if (!this.ctx || !this.masterGain || !this.running) return;
    const now = this.ctx.currentTime;
    const target = duckForSpeech ? 0.08 : 0.145;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + 0.25);
    } catch {
      // Ignore gain ramp errors
    }
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    const ctx = this.ctx;
    const master = this.masterGain;
    if (ctx && master) {
      const now = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.001, master.gain.value), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
      } catch {
        // Ignore ramp error
      }
      window.setTimeout(() => {
        if (!this.running) {
          this.teardownNodes();
        }
      }, 920);
    } else {
      this.teardownNodes();
    }
  }

  private stopImmediate(): void {
    this.running = false;
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    this.teardownNodes();
  }

  private teardownNodes(): void {
    this.activeNodes.forEach((node) => {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.activeNodes.clear();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
      this.masterGain = null;
    }
  }

  private startWarmDrone(ctx: AudioContext, dest: AudioNode, freqs: number[]): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 540;
    filter.Q.value = 0.7;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.22;
    filter.connect(droneGain);
    droneGain.connect(dest);
    this.activeNodes.add(filter);
    this.activeNodes.add(droneGain);

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = idx === 0 ? -4 : idx === 2 ? 4 : 0;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.48 : 0.26;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      this.activeNodes.add(osc);
      this.activeNodes.add(g);
    });
  }

  private triggerSoftNote(freq: number, durationSec: number, gainPeak: number, wave: OscillatorType): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || !this.running) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(wave === 'triangle' ? 1400 : 1100, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + durationSec);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);

    osc.start(now);
    osc.stop(now + durationSec + 0.05);
    this.activeNodes.add(osc);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      try {
        osc.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  private playNextMusicalStep(): void {
    if (!this.running) return;
    const idx = this.stepIdx++;

    if (this.style === 'naat' || this.mood === 'devotional' || this.mood === 'sufi') {
      // Gentle Raag Yaman / Bhairavi devotional chimes
      const pattern = [587.33, 440.0, 493.88, 523.25, 440.0, 392.0, 440.0, 587.33];
      const note = pattern[idx % pattern.length];
      this.triggerSoftNote(note, 1.5, 0.22, 'sine');
      if (idx % 4 === 0) {
        this.triggerSoftNote(293.66, 2.2, 0.2, 'triangle');
      }
      return;
    }

    if (this.style === 'ghazal' || this.mood === 'sad') {
      // Soulful A-minor harmonium + soft piano progression
      const arpeggio = [
        220.0, 261.63, 329.63, 440.0, // Am
        174.61, 220.0, 261.63, 349.23, // F
        146.83, 220.0, 293.66, 349.23, // Dm
        164.81, 246.94, 329.63, 392.0, // Em
      ];
      const note = arpeggio[idx % arpeggio.length];
      this.triggerSoftNote(note, 1.35, 0.28, 'triangle');
      if (idx % 4 === 0) {
        this.triggerSoftNote(note * 0.5, 2.1, 0.25, 'sine');
      }
      return;
    }

    if (this.style === 'poetry') {
      // Warm atmospheric felt-piano notes
      const notes = [261.63, 329.63, 392.0, 493.88, 220.0, 329.63, 392.0, 440.0];
      const note = notes[idx % notes.length];
      this.triggerSoftNote(note, 1.6, 0.26, 'sine');
      if (idx % 2 === 0) {
        this.triggerSoftNote(note * 0.5, 2.0, 0.16, 'triangle');
      }
      return;
    }

    // Melodic Song accompaniment (romantic / upbeat chords + bass)
    const songChords =
      this.mood === 'happy'
        ? [
            [196.0, 246.94, 293.66, 392.0], // G
            [146.83, 220.0, 293.66, 369.99], // D
            [164.81, 246.94, 329.63, 392.0], // Em
            [130.81, 196.0, 261.63, 329.63], // C
          ]
        : [
            [220.0, 261.63, 329.63, 440.0], // Am
            [174.61, 220.0, 261.63, 349.23], // F
            [130.81, 196.0, 261.63, 392.0], // C
            [196.0, 246.94, 293.66, 392.0], // G
          ];
    const bar = Math.floor(idx / 4) % songChords.length;
    const beat = idx % 4;
    const chord = songChords[bar];
    this.triggerSoftNote(chord[beat], 1.1, 0.28, 'triangle');
    if (beat === 0) {
      this.triggerSoftNote(chord[0] * 0.5, 1.7, 0.3, 'sine');
    } else if (beat === 2) {
      this.triggerSoftNote(chord[2], 0.9, 0.2, 'sine');
    }
  }
}
