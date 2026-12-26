import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generate, periodicNoise, rainFor } from '../../karte/generator';

const N = 256;
const map = generate('test', N);

describe('2D-Kartenprototyp', { timeout: 30_000 }, () => {
  it('gleicher Seed ergibt dieselbe Welt, ein anderer eine andere', () => {
    const again = generate('test', N);
    expect(Buffer.from(again.height.buffer).equals(Buffer.from(map.height.buffer))).toBe(true);
    expect(Buffer.from(again.discharge.buffer).equals(Buffer.from(map.discharge.buffer))).toBe(true);
    expect(Buffer.from(generate('anders', N).height.buffer).equals(Buffer.from(map.height.buffer))).toBe(false);
  });

  it('das Rauschen wiederholt sich nach seiner Periode', () => {
    for (const [x, y] of [[0.3, 0.7], [2.5, 3.25], [4.75, 0.5]]) {
      expect(periodicNoise(9, x + 6, y, 6, 4)).toBeCloseTo(periodicNoise(9, x, y, 6, 4), 10);
      expect(periodicNoise(9, x, y + 4, 6, 4)).toBeCloseTo(periodicNoise(9, x, y, 6, 4), 10);
    }
  });

  it('am Weltrand ist das Gelände nicht rauer als im Inneren', () => {
    const step = (a: (k: number) => number, b: (k: number) => number) => {
      let s = 0;
      for (let k = 0; k < N; k++) s += Math.abs(map.height[a(k)] - map.height[b(k)]);
      return s / N;
    };
    let inner = 0;
    for (let x = 1; x < N; x++) inner = Math.max(inner, step((z) => z * N + x, (z) => z * N + x - 1));
    expect(step((z) => z * N, (z) => z * N + N - 1)).toBeLessThanOrEqual(inner);
    expect(step((x) => x, (x) => (N - 1) * N + x)).toBeLessThanOrEqual(inner);
  });

  it('jede Landzelle entwässert ohne Kreis ins Meer und läuft dabei nie bergauf', () => {
    const state = new Uint8Array(N * N); // 1: führt ins Meer
    let broken = 0;
    for (let start = 0; start < N * N; start++) {
      const path: number[] = [];
      let i = start;
      while (map.height[i] > 0 && !state[i] && path.length <= N * N) {
        path.push(i);
        const next = map.flow[i];
        if (next < 0 || map.level[next] > map.level[i]) { broken++; break; }
        i = next;
      }
      for (const p of path) state[p] = 1;
    }
    expect(broken).toBe(0);
  });

  it('hinter einem Gebirge bleibt es trockener als davor', () => {
    const n = 128, h = new Float32Array(n * n);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      h[z * n + x] = x < 30 ? -100 : x >= 60 && x <= 70 ? 2500 - Math.abs(x - 65) * 400 : 50;
    }
    const east = rainFor(n, h, 1);
    expect(east[10 * n + 45]).toBeGreaterThan(2 * east[10 * n + 80]);
    // Weht der Wind aus der anderen Richtung, liegt die trockene Seite im Westen
    const west = rainFor(n, h, -1);
    expect(west[10 * n + 80]).toBeGreaterThan(west[10 * n + 45]);
  });

  it('nutzt keine Math-Funktionen, die je Rechner abweichen können', () => {
    // Ohne Kommentare, die dürfen die Namen nennen
    const code = ['karte/generator.ts', 'karte/fein.ts'].map((f) => readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|exp|expm1|log|log2|log10|log1p|pow|cbrt|hypot|random)\b|\*\*/);
  });
});
