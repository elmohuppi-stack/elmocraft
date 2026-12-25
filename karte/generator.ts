/**
 * 2D-Kartenprototyp (ROADMAP Schritt 4, K22), Stufe 1: die ganze Welt grob in einem Stück.
 * Gelände, Flüsse und Klima auf einem Torus. Gehört noch nicht zum Spiel.
 *
 * Wie im Generator des Spiels: nur + − × ÷, sqrt und Ganzzahl-Hashes, damit dieselbe Welt überall entsteht.
 */
import { seedToNumber } from '../src/world/WorldSeed';

/** 64 Richtungen rund um den Kreis (Länge 1,4), ohne Winkelfunktionen: Punkte auf einem Quadrat, normiert. */
const DIRS = new Float64Array(128);
for (let k = 0; k < 64; k++) {
  const side = k >> 4, t = ((k & 15) - 7.5) / 8;
  const x = side === 0 ? 1 : side === 1 ? -t : side === 2 ? -1 : t;
  const y = side === 0 ? t : side === 1 ? 1 : side === 2 ? -t : -1;
  const len = Math.sqrt(x * x + y * y) / 1.4;
  DIRS[2 * k] = x / len;
  DIRS[2 * k + 1] = y / len;
}

/**
 * Gradientenrauschen auf zufällig versetzten Stützpunkten, wiederholt sich nach `px` bzw. `py` Zellen.
 * Die Versetzung nimmt dem Muster das Gitter: Küsten laufen nicht mehr bevorzugt waagrecht oder senkrecht.
 * Werte etwa −1 bis 1.
 */
export function periodicNoise(seed: number, x: number, y: number, px: number, py: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  let sum = 0;
  // Ein Stützpunkt wirkt eine Zelle weit, deshalb genügen die neun Nachbarzellen
  for (let iy = y0 - 1; iy <= y0 + 1; iy++) for (let ix = x0 - 1; ix <= x0 + 1; ix++) {
    const gx = ((ix % px) + px) % px, gy = ((iy % py) + py) % py;
    let h = Math.imul(gx, 0x27d4eb2d) ^ Math.imul(gy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    const dx = x - ix - (h & 255) / 256, dy = y - iy - ((h >>> 8) & 255) / 256;
    const f = 1 - dx * dx - dy * dy;
    if (f <= 0) continue;
    const k = (h >>> 16) & 63;
    sum += f * f * f * (DIRS[2 * k] * dx + DIRS[2 * k + 1] * dy);
  }
  return sum * SCALE;
}
const SCALE = 1.3;

/** Fraktale Summe über den Torus. `u`, `v` in 0..1 der Welt, `base` Zellen der gröbsten Lage je Umfang. */
export function fbm(seed: number, u: number, v: number, base: number, octaves: number, gain = 0.5): number {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const p = base << o;
    sum += amp * periodicNoise(seed + o * 101, u * p, v * p, p, p);
    norm += amp;
    amp *= gain;
  }
  return sum / norm;
}

export interface WorldMap {
  n: number;
  seed: number;
  /** Rohwert der Geländefunktion an der Küste. */
  sea: number;
  /** Sediment, das kleine Senken gefüllt hat (Höhe nach dem Füllen minus davor). */
  fill: Float32Array;
  /** Höhe in Metern, Meeresspiegel 0. */
  height: Float32Array;
  /** Wasserspiegel nach dem Auffüllen der Senken; über `height` steht ein See. */
  level: Float32Array;
  /** Index der Zelle, in die das Wasser fließt; −1 im Meer. */
  flow: Int32Array;
  /** Abflussmenge: Niederschlag aller Zellen flussaufwärts. */
  discharge: Float32Array;
  temperature: Float32Array;
  rain: Float32Array;
}

/** Anteil der Welt, der Meer ist. */
export const SEA_SHARE = 0.62;

/** Die Geländefunktion an einer beliebigen Stelle: grobe und feine Stufe rechnen mit derselben. */
export function rawAt(seed: number, u: number, v: number): { raw: number; ridge: number; wu: number; wv: number } {
  // Verzerren, damit die Küsten nicht wie Rauschen aussehen:
  // erst großräumig (Form der Kontinente), dann kleinräumig (Buchten, Halbinseln, Inseln)
  const cu = u + 0.065 * fbm(seed + 7, u, v, 3, 5), cv = v + 0.065 * fbm(seed + 8, u, v, 3, 5);
  const wu = cu + 0.012 * fbm(seed + 10, cu, cv, 16, 5), wv = cv + 0.012 * fbm(seed + 11, cu, cv, 16, 5);
  const raw = fbm(seed + 1, wu, wv, 3, 9, 0.55);
  // Gebirgszüge: schmale Grate entlang der Nulllinien, nur in einem Teil der Welt
  const r = 1 - Math.abs(fbm(seed + 2, wu, wv, 5, 5)) * 3;
  const mask = Math.max(0, Math.min(1, fbm(seed + 3, u, v, 4, 3) * 3 + 0.2));
  return { raw, ridge: r > 0 ? r * r * mask : 0, wu, wv };
}

/** Höhe in Metern aus dem Rohwert; `sea` ist der Rohwert an der Küste. */
export function shape(seed: number, u: number, v: number, raw: number, ridge: number, sea: number): number {
  const d = raw - sea;
  if (d <= 0) return d * 6000;
  // Land steigt von der Küste an, Gebirge wachsen mit dem Abstand zum Meeresspiegel
  const fine = 40 * fbm(seed + 5, u, v, 64, 4);
  return Math.max(1, d * 1800 + ridge * 2600 * Math.min(1, d * 12) + fine * Math.min(1, d * 30) + 1);
}

function terrain(seed: number, n: number): { height: Float32Array; sea: number } {
  const raw = new Float32Array(n * n), ridge = new Float32Array(n * n);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const p = rawAt(seed, x / n, z / n);
    raw[z * n + x] = p.raw;
    ridge[z * n + x] = p.ridge;
  }
  const sea = Float32Array.from(raw).sort()[Math.floor(n * n * SEA_SHARE)];
  const height = raw.map((r, i) => shape(seed, (i % n) / n, ((i / n) | 0) / n, r, ridge[i], sea));
  return { height, sea };
}

/** Acht Nachbarn auf dem Torus. */
function neighbors(n: number, i: number, out: Int32Array): void {
  const x = i % n, z = (i / n) | 0;
  const w = x === 0 ? n - 1 : x - 1, e = x === n - 1 ? 0 : x + 1;
  const up = (z === 0 ? n - 1 : z - 1) * n, row = z * n, down = (z === n - 1 ? 0 : z + 1) * n;
  out[0] = row + w; out[1] = row + e; out[2] = up + x; out[3] = down + x;
  out[4] = up + w; out[5] = up + e; out[6] = down + w; out[7] = down + e;
}

/**
 * Entwässerung (Priority-Flood): vom Meer aus landeinwärts, immer an der niedrigsten Stelle weiter.
 * Dadurch hat jede Landzelle einen Weg ins Meer; Senken werden bis zum Überlauf gefüllt (Seen).
 */
export function drain(n: number, height: Float32Array): { level: Float32Array; flow: Int32Array; order: Int32Array } {
  const size = n * n;
  const level = Float32Array.from(height), flow = new Int32Array(size).fill(-1), order = new Int32Array(size);
  const seen = new Uint8Array(size), heap: number[] = [];
  const less = (a: number, b: number) => level[a] < level[b] || (level[a] === level[b] && a < b);
  const push = (i: number) => {
    let k = heap.push(i) - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (!less(i, heap[p])) break;
      heap[k] = heap[p];
      k = p;
    }
    heap[k] = i;
  };
  const pop = (): number => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++;
        if (!less(heap[c], last)) break;
        heap[k] = heap[c];
        k = c;
      }
      heap[k] = last;
    }
    return top;
  };

  for (let i = 0; i < size; i++) if (height[i] <= 0) { seen[i] = 1; level[i] = 0; push(i); }
  const nb = new Int32Array(8), rank = new Int32Array(size).fill(-1);
  let count = 0;
  while (heap.length) {
    const i = pop();
    order[count] = i;
    rank[i] = count++;
    neighbors(n, i, nb);
    if (height[i] > 0) {
      // Steilster Weg unter den schon entwässerten Nachbarn: so entsteht kein Kreis
      let best = -Infinity;
      for (let k = 0; k < 8; k++) {
        const j = nb[k];
        if (rank[j] < 0) continue;
        const slope = (level[i] - level[j]) / (k < 4 ? 1 : 1.41421356);
        if (slope > best) { best = slope; flow[i] = j; }
      }
    }
    for (let k = 0; k < 8; k++) {
      const j = nb[k];
      if (seen[j]) continue;
      seen[j] = 1;
      // Auf Ebenen ein zufällig unebenes Gefälle, sonst laufen die Flüsse schnurgerade
      level[j] = Math.max(height[j], level[i] + 0.01 + (((Math.imul(j, 0x9e3779b1) >>> 0) % 1024) / 1024) * 0.6);
      push(j);
    }
  }
  return { level, flow, order };
}

/** 0 = kältester, 1 = wärmster Gürtel; Dreieckswelle in Z, damit die Welt ohne Pole auskommt. */
export const warmth = (v: number): number => 1 - Math.abs(2 * v - 1);

/**
 * Regen: Luft zieht in Windrichtung über die Welt, nimmt über dem Meer Feuchte auf, verliert sie über Land
 * und besonders beim Aufsteigen. Hinter Gebirgen bleibt es trocken. `dir` +1 = Wind nach Osten.
 */
export function rainFor(n: number, height: Float32Array, dir: 1 | -1): Float32Array {
  const rain = new Float32Array(n * n), air = new Float32Array(n).fill(0.5), next = new Float32Array(n);
  const prev = new Float32Array(n);
  const scale = 1024 / n;
  // Drei Runden um die Welt, damit der Anfang keine Rolle mehr spielt; gemerkt wird die letzte
  for (let step = 0; step < 3 * n; step++) {
    const x = dir > 0 ? step % n : n - 1 - (step % n);
    for (let z = 0; z < n; z++) {
      // Etwas Querverteilung, sonst entstehen Streifen
      let m = 0.25 * air[(z + n - 1) % n] + 0.5 * air[z] + 0.25 * air[(z + 1) % n];
      const h = height[z * n + x];
      let fall: number;
      if (h <= 0) {
        m += (1 - m) * 0.03 * scale;
        fall = m * 0.004;
      } else {
        const climb = Math.max(0, h - prev[z]);
        fall = Math.min(m, m * (0.006 * scale + climb * 0.0009));
        m = Math.min(1, m - fall + fall * 0.4); // ein Teil verdunstet wieder
      }
      next[z] = m;
      prev[z] = Math.max(0, h);
      if (step >= 2 * n) rain[z * n + x] = fall / scale;
    }
    air.set(next);
  }
  return rain;
}

/** Weichzeichnen auf dem Torus: die Luft reagiert auf Gebirge, nicht auf jede Unebenheit. */
function smooth(n: number, height: Float32Array, r: number): Float32Array {
  const pass = (src: Float32Array, step: (i: number, k: number) => number) => src.map((_, i) => {
    let s = 0;
    for (let k = -r; k <= r; k++) s += Math.max(0, src[step(i, k)]);
    return s / (2 * r + 1);
  });
  const rows = pass(height, (i, k) => i - (i % n) + (((i % n) + k + n) % n));
  return pass(rows, (i, k) => (i + k * n + n * n) % (n * n));
}

/** Kleine Senken sind mit Sediment gefüllt; als See bleiben nur die tiefen. */
function settle(n: number, height: Float32Array): void {
  const { level } = drain(n, height);
  for (let i = 0; i < height.length; i++) {
    if (height[i] > 0 && level[i] - height[i] < LAKE_DEPTH) height[i] = level[i];
  }
}
export const LAKE_DEPTH = 30;
/** Ab so viel Abfluss wird ein Fluss gezeichnet (bei 1024 Zellen). */
export const RIVER = 0.6;

export function generate(seedText: string, n = 1024): WorldMap {
  const seed = seedToNumber(seedText) | 0;
  const { height, sea } = terrain(seed, n);
  const fill = Float32Array.from(height);
  settle(n, height);
  for (let i = 0; i < fill.length; i++) fill[i] = height[i] - fill[i];
  const air = smooth(n, height, Math.max(1, Math.round(n / 256)));
  const east = rainFor(n, air, 1), west = rainFor(n, air, -1);
  const temperature = new Float32Array(n * n), rain = new Float32Array(n * n);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      // Die Gürtel verlaufen nicht schnurgerade
      const lat = z / n + 0.11 * fbm(seed + 9, x / n, z / n, 4, 7, 0.6);
      const w = warmth(lat - Math.floor(lat));
      // Passatwinde im warmen Gürtel wehen nach Westen, sonst nach Osten; dazwischen weicher Übergang
      const trade = Math.max(0, Math.min(1, (w - 0.6) * 5));
      temperature[i] = -12 + 40 * w + 3 * fbm(seed + 4, x / n, z / n, 8, 3) - Math.max(0, height[i]) * 0.0065;
      // Am warmen Gürtel regnet es zusätzlich, an seinen Rändern weniger
      const belt = 1 + 1.2 * Math.max(0, w - 0.85) * 6 - 0.6 * Math.max(0, 1 - Math.abs(w - 0.68) * 8);
      rain[i] = (west[i] * trade + east[i] * (1 - trade)) * belt;
    }
  }
  const { level, flow, order } = drain(n, height);
  const discharge = Float32Array.from(rain);
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    if (flow[i] >= 0) discharge[flow[i]] += discharge[i];
  }
  return { n, seed, sea, fill, height, level, flow, discharge, temperature, rain };
}
