import { Noise } from './Noise';
import { hash2 } from './WorldSeed';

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

/**
 * Gratförmige Erhebung: 1 auf dem Grat, 0 in den Tälern. Die Form ist r³ (Potenz 1,5 auf r²),
 * nur mit Multiplikation und Wurzel gerechnet: das ist in jeder Engine auf dasselbe Ergebnis gerundet.
 */
function ridge(f: number): number {
  const r = 1 - Math.min(1, Math.abs(f) * 2);
  const q = r * r;
  return q * Math.sqrt(q);
}

/** Stützstellen des Charakterfelds: flach, Hügel, Mittelgebirge, Hochgebirge. */
const KNOTS = [-0.25, -0.06, 0.1, 0.28];

/** Einsame Gipfel: Ein Gitter aus Zellen, jede Zelle hat mit einer Wahrscheinlichkeit einen Gipfel. */
export const PEAK_CELL = 340;
const PEAK_CHANCE = 0.22;

/**
 * Höhe des höchsten einsamen Gipfels an dieser Stelle (0, wenn keiner in der Nähe ist).
 * `hash2` liefert schon Werte von 0 bis 1 (Phase 0, B1: vorher wurden alle Gipfel gleich).
 */
export function peakAt(seed: number, wx: number, wz: number): number {
  const cx0 = Math.floor(wx / PEAK_CELL), cz0 = Math.floor(wz / PEAK_CELL);
  let best = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = cx0 + dx, cz = cz0 + dz;
      if (hash2(seed, cx, cz) > PEAK_CHANCE) continue;
      const r1 = hash2(seed + 1, cx, cz);
      const r2 = hash2(seed + 2, cx, cz);
      const r3 = hash2(seed + 3, cx, cz);
      const px = cx * PEAK_CELL + PEAK_CELL * (0.2 + 0.6 * r1);
      const pz = cz * PEAK_CELL + PEAK_CELL * (0.2 + 0.6 * r2);
      const radius = 80 + 60 * r3;
      const d = Math.sqrt((wx - px) * (wx - px) + (wz - pz) * (wz - pz));
      if (d >= radius) continue;
      const height = 60 + 50 * hash2(seed + 4, cx, cz);
      // Abfall mit Potenz 1,5 (t · √t), siehe ridge
      const t = 1 - d / radius;
      const v = height * (t * Math.sqrt(t));
      if (v > best) best = v;
    }
  }
  return best;
}

/**
 * Höhe aus Geländeform. `base` ist die Grundhöhe des Kontinents (ohne Gebirge).
 */
export function reliefAt(n: Noise, seed: number, wx: number, wz: number, base: number): Relief {
  const c = n.fbm2(wx * 0.0016, wz * 0.0016 + 1000, 3);

  // Offsets der vier Formen über der Grundhöhe
  const flat = 3 * n.fbm2(wx * 0.01, wz * 0.01, 3);
  const hills = 6 + 16 * n.fbm2(wx * 0.02, wz * 0.02 + 40, 4);
  const mid = 14 + 42 * ridge(n.fbm2(wx * 0.006, wz * 0.006 + 77, 4)) + 5 * n.fbm2(wx * 0.03, wz * 0.03, 2);
  const wxw = wx + 90 * n.fbm2(wx * 0.003, wz * 0.003 + 400, 2);
  const wzw = wz + 90 * n.fbm2(wx * 0.003 + 300, wz * 0.003, 2);
  const high = 28 + 85 * ridge(n.fbm2(wxw * 0.0055, wzw * 0.0055 + 77, 4)) + 8 * n.fbm2(wx * 0.03, wz * 0.03, 2);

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
