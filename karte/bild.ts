/** Die Karte als Bild: Landschaft, Seen und Flüsse; dazu eine Regenkarte. */
import type { FineMap, FinePoint } from './fein';
import { RIVER, type WorldMap } from './generator';
export { RIVER };

export type RGB = [number, number, number];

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
export function land(t: number, r: number, h: number): RGB {
  // Regen je Zelle ist eine kleine Zahl; hier auf etwa 0 (Wüste) bis 1 (Regenwald) gebracht
  const wet = Math.min(1, r * 260);
  const dry = ramp(DRY, t), mid = ramp(MID, t), lush = ramp(WET, t);
  const c = wet < 0.45 ? mix(dry, mid, Math.max(0, (wet - 0.1) / 0.35)) : mix(mid, lush, Math.min(1, (wet - 0.45) / 0.3));
  return t < -3 ? c : mix(c, [140, 132, 122], Math.max(0, Math.min(1, (h - 1700) / 600)));
}

export function sea(h: number): RGB {
  const d = Math.min(1, -h / 2000);
  return [Math.round(60 - 40 * d), Math.round(115 - 70 * d), Math.round(170 - 70 * d)];
}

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

/** Ein Ausschnitt der feinen Karte: `span` Blöcke Kantenlänge um (`cx`, `cz`), `px` Bildpunkte je Seite. */
export function renderTile(fine: FineMap, cx: number, cz: number, span: number, px: number): Uint8Array {
  const step = span / px, x0 = cx - span / 2, z0 = cz - span / 2;
  const points = new Array<FinePoint>((px + 1) * (px + 1));
  for (let z = 0; z <= px; z++) for (let x = 0; x <= px; x++) {
    points[z * (px + 1) + x] = fine.sample(x0 + (x - 1) * step, z0 + (z - 1) * step, step * 0.55);
  }
  const out = new Uint8Array(px * px * 3);
  for (let z = 0; z < px; z++) for (let x = 0; x < px; x++) {
    const k = (z + 1) * (px + 1) + x + 1, p = points[k];
    let c: RGB;
    if (p.water !== null && p.water > 0) c = SEE;
    else if (p.h <= 0) c = sea(p.h);
    else {
      c = land(p.temperature, p.rain, p.h);
      // Überhöhte Schummerung, Licht aus Nordwesten
      const slope = (2 * p.h - points[k - 1].h - points[k - px - 1].h) / step;
      const s = Math.max(0.6, Math.min(1.35, 1 + slope * 2.5));
      c = [Math.min(255, c[0] * s), Math.min(255, c[1] * s), Math.min(255, c[2] * s)];
    }
    out.set(c, (z * px + x) * 3);
  }
  return out;
}
