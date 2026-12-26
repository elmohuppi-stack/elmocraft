import { describe, expect, it } from 'vitest';
import { FineMap } from '../../karte/fein';
import { generate, RIVER } from '../../karte/generator';

const WORLD = 2 ** 22;
const map = generate('test', 256);
const fine = new FineMap(map, WORLD);

/** Stellen quer über die Welt, ohne Zufall. */
const spot = (k: number): [number, number] => [(k * 1_234_567) % WORLD, (k * 3_456_789) % WORLD];
/** Landzellen mit einem richtigen Fluss. */
const rivers = [...map.height.keys()].filter((i) => map.height[i] > 0 && map.discharge[i] > RIVER);

/** Die Blockposition, deren verbogene Koordinate (`qx`, `qz`) ist. */
function unbend(qx: number, qz: number): [number, number] {
  let x = qx, z = qz;
  for (let k = 0; k < 60; k++) {
    const [dx, dz] = fine.bend(x, z);
    x += (qx - dx - x) * 0.5;
    z += (qz - dz - z) * 0.5;
  }
  return [x * fine.cell, z * fine.cell];
}

describe('2D-Kartenprototyp, feine Stufe (2²² Blöcke)', { timeout: 30_000 }, () => {
  it('ein Punkt ist derselbe, egal was vorher berechnet wurde', () => {
    const points = rivers.slice(0, 40).map((i) => [(i % map.n) * fine.cell + 100, Math.floor(i / map.n) * fine.cell + 100]);
    const first = points.map(([x, z]) => fine.sample(x, z));
    const other = new FineMap(map, WORLD);
    expect([...points].reverse().map(([x, z]) => other.sample(x, z)).reverse()).toEqual(first);
  });

  it('am Weltrand geht es ohne Sprung weiter', () => {
    for (let k = 1; k < 40; k++) {
      const [x, z] = spot(k);
      expect(fine.sample(x + WORLD, z - WORLD)).toEqual(fine.sample(x, z));
      expect(Math.abs(fine.sample(0, z).h - fine.sample(WORLD - 1, z).h)).toBeLessThan(8);
      expect(Math.abs(fine.sample(x, 0).h - fine.sample(x, WORLD - 1).h)).toBeLessThan(8);
    }
  });

  it('an den Grenzen grober Zellen ist das Gelände nicht rauer als daneben', () => {
    let border = 0, inside = 0;
    for (const i of rivers.filter((_, k) => k % 7 === 0).slice(0, 150)) {
      const x = (i % map.n) * fine.cell, z = Math.floor(i / map.n) * fine.cell;
      for (let t = 0; t < fine.cell; t += fine.cell / 8) {
        // Die Grenzen liegen in verbogenen Koordinaten
        const [bx, bz] = unbend(x / fine.cell, (z + t + 7) / fine.cell);
        const [ix, iz] = unbend(x / fine.cell + 0.37, (z + t + 7) / fine.cell);
        border += Math.abs(fine.sample(bx - 0.5, bz).h - fine.sample(bx + 0.5, bz).h);
        inside += Math.abs(fine.sample(ix - 0.5, iz).h - fine.sample(ix + 0.5, iz).h);
      }
    }
    expect(border).toBeLessThan(inside * 1.5);
  });

  it('Flüsse führen auf ganzer Länge Wasser bis ins Meer', () => {
    let dry = 0, points = 0, uphill = 0, steps = 0;
    for (const start of rivers.filter((_, k) => k % 29 === 0).slice(0, 25)) {
      let i = start, level = Infinity;
      while (map.height[i] > 0) {
        const r = fine.trunk(i % map.n, Math.floor(i / map.n))!;
        for (let t = 0; t < 1; t += 0.1) {
          const p = fine.sample(...unbend(r.ax + (r.bx - r.ax) * t, r.az + (r.bz - r.az) * t));
          points++;
          if (p.water === null && p.h > 0) dry++;
          const own = r.la + (r.lb - r.la) * t;
          if (own > level + 0.01) uphill++;
          level = own;
          // Bekannter Mangel: berühren sich zwei Gewässer, gilt der tiefere Spiegel (Stufe im Wasser)
          if (p.water !== null && p.water < own - 1) steps++;
        }
        i = map.flow[i];
      }
    }
    expect(points).toBeGreaterThan(500);
    expect({ dry, uphill }).toEqual({ dry: 0, uphill: 0 });
    expect(steps).toBeLessThan(points * 0.01);
  });
});
