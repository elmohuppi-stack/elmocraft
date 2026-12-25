import { describe, expect, it } from 'vitest';
import { Rng, RNG_STREAMS, seedStreams, streamStates, worldRandom } from '../../src/core/Random';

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

describe('Getrennte Zufallsfolgen (K19)', () => {
  const draw = (r: Rng) => [r.next(), r.next(), r.next()];

  it('Würfe eines Systems verschieben die anderen Folgen nicht', () => {
    seedStreams(5);
    const expected = draw(worldRandom.mining);
    seedStreams(5);
    for (let i = 0; i < 100; i++) worldRandom.animals.next();
    expect(draw(worldRandom.mining)).toEqual(expected);
  });

  it('jedes System hat eine eigene Folge', () => {
    seedStreams(5);
    const first = RNG_STREAMS.map((n) => worldRandom[n].next());
    expect(new Set(first).size).toBe(RNG_STREAMS.length);
  });

  it('gespeicherte Zustände laufen weiter, eine fehlende Folge kommt aus dem Grundwert', () => {
    seedStreams(9);
    worldRandom.hostiles.next();
    const saved = streamStates();
    const expected = draw(worldRandom.hostiles);
    seedStreams(9, saved);
    expect(draw(worldRandom.hostiles)).toEqual(expected);
    delete saved.loot;
    seedStreams(9, saved);
    const fromBase = streamStates().loot;
    seedStreams(9);
    expect(fromBase).toBe(streamStates().loot);
  });
});
