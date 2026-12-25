/**
 * Stufe 2: die feine Karte. Jeder Punkt wird allein aus seiner Lage und der groben Karte berechnet,
 * nie aus einem Ausschnitt. Deshalb kann es an Ausschnitts- und Regionsgrenzen keine Naht geben.
 *
 * - Gelände: dieselbe Funktion wie grob, dazu Hügel und Kleinformen.
 * - Flüsse: die grobe Zelle gibt vor, wohin das Wasser fließt; hier werden daraus Täler mit Gerinne.
 * - Nebenflüsse: je grobe Zelle ein kleines Netz, das in deren Hauptfluss mündet.
 */
import { fbm, LAKE_DEPTH, periodicNoise, RIVER, rawAt, shape, type WorldMap } from './generator';

/** Ein Stück Wasserlauf, Koordinaten in groben Zellen. `l` Wasserspiegel in Metern, `w` halbe Breite in Zellen. */
interface Reach {
  ax: number; az: number; bx: number; bz: number;
  la: number; lb: number;
  w: number;
  /** Talbreite je Seite, in Zellen. */
  valley: number;
  kind: 'fluss' | 'see' | 'bach';
}

export interface FinePoint {
  /** Geländehöhe in Metern. */
  h: number;
  /** Wasserspiegel, wenn hier ein Fluss oder See ist, sonst null. */
  water: number | null;
  temperature: number;
  rain: number;
}

/** Nebenfluss-Stützpunkte je grober Zelle und Richtung. */
const SUB = 8;

const hash = (seed: number, x: number, z: number, k: number): number => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(seed + k, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class FineMap {
  /** Kantenlänge einer groben Zelle in Blöcken. */
  readonly cell: number;
  private readonly trunks = new Map<number, Reach | null>();
  private readonly brooks = new Map<number, Reach[]>();
  private readonly near = new Map<number, Reach[]>();

  constructor(readonly map: WorldMap, readonly blocks: number) {
    this.cell = blocks / map.n;
  }

  /** Grobe Felder zwischen den Zellen, `x`, `z` in Zellen. */
  private lerp(field: Float32Array, x: number, z: number): number {
    const n = this.map.n, x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
    const i = (ix: number, iz: number) => field[(((iz % n) + n) % n) * n + (((ix % n) + n) % n)];
    const a = i(x0, z0), b = i(x0 + 1, z0), c = i(x0, z0 + 1), d = i(x0 + 1, z0 + 1);
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
  }

  /** Gelände ohne Flüsse, `bx`, `bz` in Blöcken (schon auf die Welt zurückgeführt). */
  ground(bx: number, bz: number): number {
    const { map } = this, u = bx / this.blocks, v = bz / this.blocks;
    const p = rawAt(map.seed, u, v);
    let h = shape(map.seed, u, v, p.raw, p.ridge, map.sea) + this.lerp(map.fill, u * map.n, v * map.n);
    // Hügel und Kleinformen: Wellen von 2048 bis 32 Blöcken, in den Bergen kräftiger
    let amp = (24 + 90 * Math.min(1, p.ridge * 2)) * (0.3 + 0.7 * smoothstep(Math.abs(h) / 60));
    for (let wave = 2048; wave >= 32; wave /= 2) {
      const f = this.blocks / wave;
      if (f >= 1) h += amp * periodicNoise(map.seed + 300 + wave, u * f, v * f, f, f);
      amp *= 0.55;
    }
    return h;
  }

  /**
   * Die Wasserläufe leben in verbogenen Koordinaten, damit man weder Zellen noch gerade Strecken sieht.
   * Liefert die Verschiebung in Zellen.
   */
  bend(x: number, z: number): [number, number] {
    const { n, seed } = this.map;
    let dx = 0, dz = 0, amp = 0.25, f = 0.5;
    for (let o = 0; o < 7; o++) {
      const p = n * f;
      if (p >= 1) {
        dx += amp * periodicNoise(seed + 500 + o, (x / n) * p, (z / n) * p, p, p);
        dz += amp * periodicNoise(seed + 600 + o, (x / n) * p, (z / n) * p, p, p);
      }
      amp *= 0.5;
      f *= 2;
    }
    return [dx, dz];
  }

  private wrap(i: number): number {
    const n = this.map.n;
    return ((i % n) + n) % n;
  }

  /** Stützpunkt der Zelle (nicht zurückgeführt, `cx`, `cz` dürfen außerhalb liegen). */
  private node(cx: number, cz: number): [number, number] {
    const { map } = this, x = this.wrap(cx), z = this.wrap(cz);
    if (map.height[z * map.n + x] <= 0) {
      // Im Meer genau die Stelle, an der die grobe Karte Wasser gesehen hat
      const [dx, dz] = this.bend(x, z);
      return [cx + dx, cz + dz];
    }
    return [cx + 0.2 + 0.6 * hash(map.seed, x, z, 1), cz + 0.2 + 0.6 * hash(map.seed, x, z, 2)];
  }

  /** Lauf von einer Landzelle zur nächsten (Hauptfluss oder Bach). */
  trunk(cx: number, cz: number): Reach | null {
    const { map } = this, n = map.n, x = this.wrap(cx), z = this.wrap(cz), i = z * n + x;
    let r = this.trunks.get(i);
    if (r === undefined) {
      const j = map.flow[i];
      if (j < 0) r = null;
      else {
        let dx = (j % n) - x, dz = ((j / n) | 0) - z;
        if (dx > 1) dx -= n; if (dx < -1) dx += n;
        if (dz > 1) dz -= n; if (dz < -1) dz += n;
        const [ax, az] = this.node(x, z), [bx, bz] = this.node(x + dx, z + dz);
        const q = map.discharge[i] / RIVER;
        const lake = map.level[i] - map.height[i] > 8 || (map.height[j] > 0 && map.level[j] - map.height[j] > 8);
        const river = 0.009 * Math.sqrt(Math.min(q, 200));
        r = {
          ax, az, bx, bz, la: map.level[i], lb: map.level[j],
          w: lake ? 0.45 : q >= 1 ? river : Math.min(river, 3 / this.cell + 0.002),
          valley: lake ? 0.3 : 0.04 + Math.min(0.3, 3 * river),
          kind: lake ? 'see' : q >= 1 ? 'fluss' : 'bach',
        };
      }
      this.trunks.set(i, r);
    }
    // Zurück in die Umgebung der gefragten Zelle
    return r && { ...r, ax: r.ax + (cx - x), az: r.az + (cz - z), bx: r.bx + (cx - x), bz: r.bz + (cz - z) };
  }

  /**
   * Nebenflüsse einer Zelle: 8×8 Stützpunkte, entwässert zum Hauptfluss, der durch die Zelle läuft.
   * Hängt nur von der Zelle und ihren Nachbarn ab.
   */
  private brooksOf(cx: number, cz: number): Reach[] {
    const { map } = this, n = map.n, x = this.wrap(cx), z = this.wrap(cz), i = z * n + x;
    let out = this.brooks.get(i);
    if (!out) {
      out = [];
      if (map.height[i] > 0 && map.level[i] - map.height[i] <= 8 && this.cell >= 256) out = this.buildBrooks(x, z);
      this.brooks.set(i, out);
    }
    const sx = cx - x, sz = cz - z;
    return sx || sz ? out.map((r) => ({ ...r, ax: r.ax + sx, az: r.az + sz, bx: r.bx + sx, bz: r.bz + sz })) : out;
  }

  private buildBrooks(x: number, z: number): Reach[] {
    const { map } = this, count = SUB * SUB;
    const px: number[] = [], pz: number[] = [], ground: number[] = [];
    for (let k = 0; k < count; k++) {
      const gx = x * SUB + (k % SUB), gz = z * SUB + ((k / SUB) | 0);
      px[k] = (gx + 0.15 + 0.7 * hash(map.seed, gx, gz, 3)) / SUB;
      pz[k] = (gz + 0.15 + 0.7 * hash(map.seed, gx, gz, 4)) / SUB;
      const [dx, dz] = this.bend(px[k], pz[k]);
      const wrap = (b: number) => ((b % this.blocks) + this.blocks) % this.blocks;
      ground[k] = this.ground(wrap((px[k] - dx) * this.cell), wrap((pz[k] - dz) * this.cell));
    }
    // Hauptläufe, die durch diese Zelle führen
    const mains: Reach[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const r = this.trunk(x + dx, z + dz);
      if (r) mains.push(r);
    }
    const level = new Array<number>(count).fill(Infinity);
    const parent = new Array<number>(count).fill(-1);
    const mouth: ([number, number] | null)[] = new Array(count).fill(null);
    const done = new Uint8Array(count);
    for (let k = 0; k < count; k++) {
      for (const r of mains) {
        const t = closest(r, px[k], pz[k]);
        const qx = r.ax + (r.bx - r.ax) * t, qz = r.az + (r.bz - r.az) * t;
        const l = r.la + (r.lb - r.la) * t;
        const ex = qx - px[k], ez = qz - pz[k];
        if (Math.sqrt(ex * ex + ez * ez) < 0.9 / SUB && l < level[k]) {
          level[k] = l;
          mouth[k] = [qx, qz];
        }
      }
      if (ground[k] <= 0) { level[k] = 0; mouth[k] = [px[k], pz[k]]; }
    }
    const order: number[] = [];
    for (;;) {
      let best = -1;
      for (let k = 0; k < count; k++) if (!done[k] && level[k] < Infinity && (best < 0 || level[k] < level[best])) best = k;
      if (best < 0) break;
      done[best] = 1;
      order.push(best);
      const bx = best % SUB, bz = (best / SUB) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = bx + dx, nz = bz + dz;
        if (nx < 0 || nz < 0 || nx >= SUB || nz >= SUB) continue;
        const k = nz * SUB + nx;
        if (done[k] || mouth[k]) continue;
        const l = Math.max(level[best] + 0.5, Math.min(ground[k] - 2, level[best] + 120));
        if (l < level[k]) { level[k] = l; parent[k] = best; }
      }
    }
    const size = new Array<number>(count).fill(1);
    for (let o = order.length - 1; o >= 0; o--) if (parent[order[o]] >= 0) size[parent[order[o]]] += size[order[o]];
    const out: Reach[] = [];
    for (const k of order) {
      const p = parent[k];
      // Nur wo sich Wasser gesammelt hat; die äußersten Zweige bleiben trockene Mulden
      if (size[k] < 3) continue;
      const end = p >= 0 ? ([px[p], pz[p]] as [number, number]) : mouth[k]!;
      const lb = p >= 0 ? level[p] : level[k];
      const w = Math.min(0.006, (1.5 * Math.sqrt(size[k])) / this.cell);
      const valley = 0.015 + 0.008 * Math.sqrt(size[k]);
      out.push({ ax: px[k], az: pz[k], bx: end[0], bz: end[1], la: level[k], lb, w, valley, kind: 'bach' });
    }
    return out;
  }

  /** Alle Läufe, die eine Zelle berühren können. */
  private reaches(cx: number, cz: number): Reach[] {
    const key = this.wrap(cz) * this.map.n + this.wrap(cx);
    const x = this.wrap(cx), z = this.wrap(cz);
    let list = this.near.get(key);
    if (!list) {
      list = [];
      const touches = (r: Reach) => {
        const m = r.valley * 1.9 + r.w * 2.1;
        return Math.min(r.ax, r.bx) - m < x + 1 && Math.max(r.ax, r.bx) + m > x
          && Math.min(r.az, r.bz) - m < z + 1 && Math.max(r.az, r.bz) + m > z;
      };
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const t = this.trunk(x + dx, z + dz);
        if (t && touches(t)) list.push(t);
        if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) for (const b of this.brooksOf(x + dx, z + dz)) if (touches(b)) list.push(b);
      }
      this.near.set(key, list);
    }
    const sx = cx - x, sz = cz - z;
    return sx || sz ? list.map((r) => ({ ...r, ax: r.ax + sx, az: r.az + sz, bx: r.bx + sx, bz: r.bz + sz })) : list;
  }

  /** `minRiver`: halbe Mindestbreite großer Flüsse in Blöcken, damit Übersichtsbilder sie zeigen. */
  sample(blockX: number, blockZ: number, minRiver = 0): FinePoint {
    const { map, blocks } = this;
    const bx = ((blockX % blocks) + blocks) % blocks, bz = ((blockZ % blocks) + blocks) % blocks;
    let h = this.ground(bx, bz);
    const x = bx / this.cell, z = bz / this.cell;
    const [dx, dz] = this.bend(x, z);
    const qx = x + dx, qz = z + dz;
    // Ufer und Talränder unruhig machen, sonst sind Seen, Flüsse und Täler glatte Schläuche
    const u = x / map.n, v = z / map.n;
    const rough = fbm(map.seed + 700, u, v, map.n * 4, 4, 0.6);
    const shore = Math.max(-0.4, Math.min(0.4, fbm(map.seed + 710, u, v, map.n * 2, 6, 0.65)));

    let water = Infinity, cap = Infinity, bank = -Infinity, bankDist = Infinity;
    for (const r of this.reaches(Math.floor(qx), Math.floor(qz))) {
      const t = closest(r, qx, qz);
      const ex = r.ax + (r.bx - r.ax) * t - qx, ez = r.az + (r.bz - r.az) * t - qz;
      const d = Math.sqrt(ex * ex + ez * ez), l = r.la + (r.lb - r.la) * t;
      let w = r.kind === 'see' ? r.w * Math.max(0.1, 1 + 2 * shore) : r.w * (1 + 0.5 * rough);
      if (r.kind === 'fluss') w = Math.max(w, minRiver / this.cell);
      const valley = r.valley * Math.max(0.3, 1 + 1.6 * shore);
      if (d < w) water = Math.min(water, l);
      else if (d < w + valley) {
        cap = Math.min(cap, l + 1 + smoothstep((d - w) / valley) * Math.max(0, h - l - 1));
        if (d - w < bankDist && d - w < 0.02) { bankDist = d - w; bank = l + 0.5; }
      }
    }
    let surface: number | null = null;
    if (water < Infinity) {
      if (water > 0 || h > 0) {
        h = Math.min(h, water - Math.min(LAKE_DEPTH, 3));
        surface = water;
      }
    } else {
      h = Math.min(h, cap);
      if (h > 0 && bank > -Infinity) h = Math.max(h, bank);
    }
    return {
      h,
      water: surface,
      temperature: this.lerp(map.temperature, x, z) - 0.0065 * (Math.max(0, h) - Math.max(0, this.lerp(map.height, x, z))),
      rain: this.lerp(map.rain, x, z),
    };
  }
}

/** Anteil des Weges (0 bis 1) zum nächsten Punkt auf der Strecke. */
function closest(r: Reach, x: number, z: number): number {
  const dx = r.bx - r.ax, dz = r.bz - r.az, len = dx * dx + dz * dz;
  if (len === 0) return 0;
  const t = ((x - r.ax) * dx + (z - r.az) * dz) / len;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
