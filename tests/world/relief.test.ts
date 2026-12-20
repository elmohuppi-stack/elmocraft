import { describe, expect, it } from 'vitest';
import { PEAK_CELL, peakAt } from '../../src/world/Relief';

/** Mittelpunkte der Gitterzellen, in denen Gipfel liegen können. */
function cellCenters(n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push([(i + 0.5) * PEAK_CELL, (j + 0.5) * PEAK_CELL]);
  return out;
}

describe('Einsame Gipfel (Phase 0, B1)', () => {
  const samples = cellCenters(30).map(([x, z]) => peakAt(4242, x, z));

  it('liegen nicht alle gleich: Höhe und Ort wechseln zwischen den Zellen', () => {
    const distinct = new Set(samples.filter((v) => v > 0).map((v) => v.toFixed(3)));
    expect(distinct.size).toBeGreaterThan(20);
  });

  it('stehen nicht in jeder Zelle: nur ein Teil der Zellen bekommt einen Gipfel', () => {
    const nonzero = samples.filter((v) => v > 0).length / samples.length;
    expect(nonzero).toBeGreaterThan(0.05);
    expect(nonzero).toBeLessThan(0.6);
  });

  it('liegen im erwarteten Höhenbereich', () => {
    for (const v of samples) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(110);
    }
  });

  it('bleiben deterministisch für denselben Seed', () => {
    expect(peakAt(4242, 100, 200)).toBe(peakAt(4242, 100, 200));
  });
});
