/** Die Karte als Bild: Landschaft, Seen und Flüsse; dazu eine Regenkarte. */
import type { WorldMap } from './generator';

type RGB = [number, number, number];

const SEE: RGB = [70, 140, 200];

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Farbe an der Stelle `x` eines Verlaufs aus Stützpunkten (aufsteigend). */
function ramp(stops: [number, RGB][], x: number): RGB {
  let k = 0;
  while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
  const [x0, a] = stops[k], [x1, b] = stops[k + 1];
  return mix(a, b, Math.max(0, Math.min(1, (x - x0) / (x1 - x0))));
}

const DRY: [number, RGB][] = [[-8, [240, 244, 248]], [-2, [200, 198, 185]], [3, [172, 165, 130]], [12, [200, 180, 125]], [22, [226, 200, 128]]];
const MID: [number, RGB][] = [[-8, [240, 244, 248]], [-2, [190, 196, 180]], [3, [150, 160, 112]], [13, [158, 178, 96]], [24, [188, 176, 88]]];
const WET: [number, RGB][] = [[-8, [240, 244, 248]], [-2, [160, 178, 162]], [3, [62, 105, 82]], [13, [70, 130, 66]], [24, [36, 110, 50]]];

/** Land nach Wärme und Regen, mit fließenden Übergängen; hoch oben Fels. */
function land(t: number, r: number, h: number): RGB {
  // Regen je Zelle ist eine kleine Zahl; hier auf etwa 0 (Wüste) bis 1 (Regenwald) gebracht
  const wet = Math.min(1, r * 260);
  const dry = ramp(DRY, t), mid = ramp(MID, t), lush = ramp(WET, t);
  const c = wet < 0.45 ? mix(dry, mid, Math.max(0, (wet - 0.1) / 0.35)) : mix(mid, lush, Math.min(1, (wet - 0.45) / 0.3));
  return t < -3 ? c : mix(c, [140, 132, 122], Math.max(0, Math.min(1, (h - 1700) / 600)));
}

function sea(h: number): RGB {
  const d = Math.min(1, -h / 2000);
  return [Math.round(60 - 40 * d), Math.round(115 - 70 * d), Math.round(170 - 70 * d)];
}

/** Ab so viel Abfluss wird ein Fluss gezeichnet. */
export const RIVER = 0.6;

export function renderMap(m: WorldMap, mode: 'land' | 'regen' = 'land'): Uint8Array {
  const { n } = m, out = new Uint8Array(n * n * 3);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x, h = m.height[i];
    let c: RGB;
    if (mode === 'regen') {
      const wet = Math.min(1, m.rain[i] * 260);
      c = h <= 0 ? [40, 50, 70] : [Math.round(225 - 200 * wet), Math.round(200 - 90 * wet), Math.round(130 + 80 * wet)];
    } else if (h <= 0) c = sea(h);
    else {
      if (m.level[i] - h > 8) c = SEE;
      else if (m.discharge[i] > RIVER) c = m.discharge[i] > RIVER * 6 ? [40, 100, 190] : [80, 140, 205];
      else {
        c = land(m.temperature[i], m.rain[i], h);
        // Schummerung: Licht aus Nordwesten
        const hw = m.height[z * n + ((x + n - 1) % n)], hn = m.height[((z + n - 1) % n) * n + x];
        const s = Math.max(0.6, Math.min(1.35, 1 + (2 * h - hw - hn) * 0.0016 * (n / 1024)));
        c = [Math.min(255, c[0] * s), Math.min(255, c[1] * s), Math.min(255, c[2] * s)];
      }
    }
    out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
  }
  return out;
}
