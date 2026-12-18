/**
 * Ruhige Hintergrundmusik, vollständig im Browser erzeugt (Web Audio, keine Audiodateien).
 * Ein weicher Akkordteppich mit langsamen Wechseln und gelegentliche Einzeltöne aus der
 * C-Dur-Pentatonik, dazu Hall. Ein- und ausschaltbar; die Wahl bleibt im Browser gespeichert.
 */

const STORAGE_KEY = 'voxel-worlds:music';
const MASTER_LEVEL = 0.5;
const CHORD_SECONDS = 9;

/** Akkorde (Frequenzen in Hz): Cmaj7, Am7, Fmaj7, G6. */
const CHORDS: number[][] = [
  [130.81, 164.81, 196.0, 246.94],
  [110.0, 130.81, 164.81, 196.0],
  [87.31, 110.0, 130.81, 164.81],
  [98.0, 123.47, 146.83, 164.81],
];

/** C-Dur-Pentatonik über zwei Oktaven. */
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 784.0];

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function writeStored(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch {
    // Speicher nicht verfügbar: die Wahl gilt nur für diese Sitzung
  }
}

function impulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

export class AmbientMusic {
  private enabledFlag: boolean;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private voices: OscillatorNode[][] = [];
  private chordTimer = 0;
  private noteTimer = 0;
  private suspendTimer = 0;
  private chordIndex = 0;
  private playing = false;
  private voicesStarted = false;
  /** Wird bei jeder Änderung aufgerufen, z. B. um die Schaltfläche zu aktualisieren. */
  onChange: ((on: boolean) => void) | null = null;

  constructor() {
    this.enabledFlag = readStored();
  }

  get enabled(): boolean {
    return this.enabledFlag;
  }

  toggle(): boolean {
    this.setEnabled(!this.enabledFlag);
    return this.enabledFlag;
  }

  setEnabled(on: boolean): void {
    this.enabledFlag = on;
    writeStored(on);
    if (on) this.start();
    else this.stop();
    this.onChange?.(on);
  }

  /**
   * Browser erlauben Ton erst nach einer Nutzereingabe. Diese Methode bei jeder Eingabe aufrufen;
   * sie startet die Musik nur, wenn sie eingeschaltet ist und noch nicht läuft.
   */
  unlock(): void {
    if (this.enabledFlag && !this.playing) this.start();
  }

  private ensureGraph(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Trockener Bus und Hall-Bus laufen zusammen in den Master.
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(master);
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 3.5);
    const wet = ctx.createGain();
    wet.gain.value = 0.6;
    bus.connect(reverb);
    reverb.connect(wet);
    wet.connect(master);

    // Akkordteppich: je Stimme zwei leicht verstimmte Oszillatoren (warmer Klang).
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0.03;
    voiceGain.connect(bus);
    this.voices = CHORDS[0].map((f) => {
      const a = ctx.createOscillator();
      a.type = 'sine';
      a.frequency.value = f;
      const b = ctx.createOscillator();
      b.type = 'triangle';
      b.frequency.value = f;
      b.detune.value = 4;
      a.connect(voiceGain);
      b.connect(voiceGain);
      return [a, b];
    });

    this.ctx = ctx;
    this.master = master;
    this.bus = bus;
    return ctx;
  }

  private start(): void {
    if (this.playing) return;
    const ctx = this.ensureGraph();
    this.playing = true;
    window.clearTimeout(this.suspendTimer);
    void ctx.resume();
    // Oszillatoren laufen dauerhaft; gestoppt wird über den Master-Pegel und das Anhalten des Kontexts.
    if (!this.voicesStarted) {
      this.voicesStarted = true;
      for (const v of this.voices) for (const o of v) o.start(ctx.currentTime);
    }
    const now = ctx.currentTime;
    this.master!.gain.cancelScheduledValues(now);
    this.master!.gain.setTargetAtTime(MASTER_LEVEL, now, 1.5);

    this.chordTimer = window.setInterval(() => this.nextChord(), CHORD_SECONDS * 1000);
    this.scheduleNote();
  }

  private stop(): void {
    if (!this.playing) return;
    this.playing = false;
    window.clearInterval(this.chordTimer);
    window.clearTimeout(this.noteTimer);
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    // Nach dem Ausklingen den Kontext anhalten, damit er keine Rechenzeit verbraucht.
    this.suspendTimer = window.setTimeout(() => {
      if (!this.playing) void ctx.suspend();
    }, 2500);
  }

  private nextChord(): void {
    if (!this.ctx || !this.playing) return;
    this.chordIndex = (this.chordIndex + 1) % CHORDS.length;
    const now = this.ctx.currentTime;
    CHORDS[this.chordIndex].forEach((f, i) => {
      for (const o of this.voices[i]) o.frequency.setTargetAtTime(f, now, 1.4);
    });
  }

  /** Einzelton aus der Pentatonik, zufällig gesetzt; manchmal Pause. */
  private scheduleNote(): void {
    if (!this.playing) return;
    if (this.ctx && Math.random() < 0.7) this.playNote();
    this.noteTimer = window.setTimeout(() => this.scheduleNote(), 1600 + Math.random() * 2200);
  }

  private playNote(): void {
    const ctx = this.ctx!;
    const bus = this.bus!;
    const now = ctx.currentTime;
    const freq = SCALE[Math.floor(Math.random() * SCALE.length)];
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 4.5);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 4.6);
  }
}
