import { audioContext } from './audioContext';

/**
 * Kurze, synthetisch erzeugte Soundeffekte (Abbau, Platzieren, Essen, Treffer, Schaden).
 * Ohne Audiodateien. Läuft über einen eigenen Pegel, unabhängig von der Musik.
 */
export type Sfx = 'break' | 'place' | 'eat' | 'hit' | 'hurt' | 'pop';

const LEVEL = 0.5;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;

function ensure(): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } {
  const ctx = audioContext();
  if (!out) {
    out = ctx.createGain();
    out.gain.value = LEVEL;
    out.connect(ctx.destination);
    // Ein halbe Sekunde weißes Rauschen, für Abbau- und Trefferklänge
    noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return { ctx, out, noise: noise! };
}

/** Ton mit Frequenzverlauf und abklingender Lautstärke. */
function tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
  const { ctx, out } = ensure();
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Rauschstoß mit Filter. */
function burst(freq: number, dur: number, vol: number): void {
  const { ctx, out, noise } = ensure();
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.3, dur + 0.05);
}

let sfxEnabled = true;

/** Schaltet die Soundeffekte (nicht die Musik) an oder aus. */
export function setSfxEnabled(on: boolean): void {
  sfxEnabled = on;
}

export function playSfx(name: Sfx): void {
  // Ohne Web Audio (z. B. in Tests oder alten Browsern) bleibt das Spiel stumm, läuft aber weiter.
  if (!sfxEnabled || typeof AudioContext === 'undefined') return;
  switch (name) {
    case 'break': burst(900, 0.12, 0.5); break;
    case 'place': tone(220, 170, 0.09, 'sine', 0.35); break;
    case 'eat':
      tone(520, 600, 0.08, 'triangle', 0.3);
      tone(640, 700, 0.08, 'triangle', 0.3, 0.1);
      tone(760, 820, 0.1, 'triangle', 0.3, 0.2);
      break;
    case 'hit': burst(600, 0.09, 0.45); break;
    case 'hurt': tone(260, 90, 0.28, 'sawtooth', 0.25); break;
    case 'pop': tone(500, 1100, 0.18, 'sine', 0.35); break;
  }
}
