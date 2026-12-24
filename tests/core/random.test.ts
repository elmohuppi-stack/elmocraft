import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/Random';

describe('Zentrale Zufallsquelle (Phase 1c)', () => {
  it('liefert bei gleichem Startzustand dieselbe Folge', () => {
    const a = new Rng(42), b = new Rng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  it('bleibt im Bereich [0, 1)', () => {
    const r = new Rng(7);
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('läuft nach dem Speichern und Laden des Zustands weiter, wo es aufgehört hat', () => {
    const r = new Rng(1234);
    for (let i = 0; i < 50; i++) r.next();
    const saved = r.state;
    const expected = [r.next(), r.next(), r.next()];
    const restored = new Rng(0);
    restored.state = saved;
    expect([restored.next(), restored.next(), restored.next()]).toEqual(expected);
  });

  it('int() liefert ganze Zahlen von min bis max, beide eingeschlossen', () => {
    const r = new Rng(99);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = r.int(2, 5);
      expect(Number.isInteger(v)).toBe(true);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });
});
