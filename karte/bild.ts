/** Die Karte als Bild: Landschaft, Seen und Flüsse; dazu eine Regenkarte. */
import type { WorldMap } from './generator';

type RGB = [number, number, number];

const SEE: RGB = [70, 140, 200];

function land(t: number, r: number, h: number): RGB {
  // Regen je Zelle ist eine kleine Zahl; hier auf etwa 0 (Wüste) bis 1 (Regenwald) gebracht
  const wet = Math.min(1, r * 260);
  if (t < -6) return [240, 244, 248];
  if (h > 2200) return t < 6 ? [235, 238, 242] : [140, 132, 122];
  if (t < 1) return [170, 170, 150];
  if (wet < 0.18) return t > 12 ? [224, 200, 130] : [180, 165, 125];
  if (t < 8) return wet < 0.45 ? [150, 160, 110] : [62, 105, 82];
  if (t < 20) return wet < 0.45 ? [158, 178, 96] : [70, 130, 66];
  return wet < 0.45 ? [190, 176, 88] : [36, 110, 50];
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
