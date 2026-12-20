/**
 * EINGEFROREN für Generatorversion 5 (siehe docs/ROADMAP.md, D4). Diese Datei nicht ändern.
 * Welten, die mit Version 5 Gelände erzeugt haben, müssen dieses Gelände unverändert wieder
 * erzeugen. Die Fehler dieser Fassung (Gipfel im Raster, Math.pow/hypot) bleiben absichtlich drin.
 * Neue Geländeformen gehören in src/world/Relief.ts und bekommen eine neue Generatorversion.
 */
import { Noise } from '../Noise';
import { hash2 } from '../WorldSeed';

/**
 * Geländeformen. Ein langsames Charakterfeld bestimmt, welche Form an einer Stelle gilt.
 * Zwischen den Formen wird weich übergeblendet, deshalb gibt es keine Sprünge zwischen Regionen.
 * Einzelne Gipfel und Plateaus werden zusätzlich über das Gitter gelegt.
 */

export type ReliefKind = 'flach' | 'huegel' | 'mittelgebirge' | 'hochgebirge';

export interface Relief {
  /** Endhöhe der Oberfläche (vor Wasser und Biomen). */
  height: number;
  kind: ReliefKind;
  /** 0 bis 1: wie stark die Stelle Gebirge ist. */
  mountainness: number;
  plateau: boolean;
  lonePeak: boolean;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Gratförmige Erhebung: 1 auf dem Grat, 0 in den Tälern. */
function ridge(f: number, power: number): number {
  const r = 1 - Math.min(1, Math.abs(f) * 2);
  return Math.pow(r * r, power);
}

/** Stützstellen des Charakterfelds: flach, Hügel, Mittelgebirge, Hochgebirge. */
const KNOTS = [-0.25, -0.06, 0.1, 0.28];

/** Einsame Gipfel: Ein Gitter aus Zellen, jede Zelle hat mit einer Wahrscheinlichkeit einen Gipfel. */
const PEAK_CELL = 340;
const PEAK_CHANCE = 0.22;

function peakAt(seed: number, wx: number, wz: number): number {
  const cx0 = Math.floor(wx / PEAK_CELL), cz0 = Math.floor(wz / PEAK_CELL);
  let best = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = cx0 + dx, cz = cz0 + dz;
      const r0 = (hash2(seed, cx, cz) >>> 0) / 4294967296;
      if (r0 > PEAK_CHANCE) continue;
      const r1 = (hash2(seed + 1, cx, cz) >>> 0) / 4294967296;
      const r2 = (hash2(seed + 2, cx, cz) >>> 0) / 4294967296;
      const r3 = (hash2(seed + 3, cx, cz) >>> 0) / 4294967296;
      const px = cx * PEAK_CELL + PEAK_CELL * (0.2 + 0.6 * r1);
      const pz = cz * PEAK_CELL + PEAK_CELL * (0.2 + 0.6 * r2);
      const radius = 80 + 60 * r3;
      const d = Math.hypot(wx - px, wz - pz);
      if (d >= radius) continue;
      const height = 60 + 50 * ((hash2(seed + 4, cx, cz) >>> 0) / 4294967296);
      const v = height * Math.pow(1 - d / radius, 1.8);
      if (v > best) best = v;
    }
  }
  return best;
}

/**
 * Höhe aus Geländeform. `base` ist die Grundhöhe des Kontinents (ohne Gebirge).
 */
export function reliefAtV5(n: Noise, seed: number, wx: number, wz: number, base: number): Relief {
  const c = n.fbm2(wx * 0.0016, wz * 0.0016 + 1000, 3);

  // Offsets der vier Formen über der Grundhöhe
  const flat = 3 * n.fbm2(wx * 0.01, wz * 0.01, 3);
  const hills = 6 + 16 * n.fbm2(wx * 0.02, wz * 0.02 + 40, 4);
  const mid = 14 + 42 * ridge(n.fbm2(wx * 0.006, wz * 0.006 + 77, 4), 1.3) + 5 * n.fbm2(wx * 0.03, wz * 0.03, 2);
  const wxw = wx + 90 * n.fbm2(wx * 0.003, wz * 0.003 + 400, 2);
  const wzw = wz + 90 * n.fbm2(wx * 0.003 + 300, wz * 0.003, 2);
  const high = 28 + 85 * ridge(n.fbm2(wxw * 0.0055, wzw * 0.0055 + 77, 4), 1.4) + 8 * n.fbm2(wx * 0.03, wz * 0.03, 2);

  const offs = [flat, hills, mid, high];
  let off: number;
  let seg = 0;
  if (c <= KNOTS[0]) off = offs[0];
  else if (c >= KNOTS[3]) off = offs[3];
  else {
    while (seg < 2 && c > KNOTS[seg + 1]) seg++;
    const t = (c - KNOTS[seg]) / (KNOTS[seg + 1] - KNOTS[seg]);
    off = offs[seg] + (offs[seg + 1] - offs[seg]) * t;
  }
  let h = base + off;

  const peak = peakAt(seed, wx, wz);
  if (peak > 0) h += peak * smoothstep(0, 25, peak);

  // Plateau: ein flaches Hochland mit steilem Rand, egal was darunter liegt
  const pl = smoothstep(0.22, 0.3, n.fbm2(wx * 0.0028, wz * 0.0028 - 300, 3));
  if (pl > 0) {
    const top = 58 + 12 * n.noise2(wx * 0.01, wz * 0.01);
    h = h + (top - h) * pl;
  }

  const kind: ReliefKind = c < KNOTS[0] ? 'flach' : c < KNOTS[1] ? 'huegel' : c < KNOTS[2] ? 'mittelgebirge' : 'hochgebirge';
  return {
    height: h,
    kind,
    mountainness: smoothstep(0.1, 0.3, c),
    plateau: pl > 0.5,
    lonePeak: peak > 25,
  };
}
