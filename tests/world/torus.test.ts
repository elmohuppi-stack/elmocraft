import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../../src/core/Config';
import { WORLD_BLOCKS, chunksPerSide, shortestDelta, torusChunkKey, wrap, wrapChunk } from '../../src/world/Torus';

const SMALL = 1024; // Test-Welt mit kleinem Umfang

describe('Torus-Geometrie', () => {
  it('hat 2²² Blöcke je Richtung (R6)', () => {
    expect(WORLD_BLOCKS).toBe(4194304);
  });

  it('bringt Werte in [0, Umfang), auch negative', () => {
    expect(wrap(5, SMALL)).toBe(5);
    expect(wrap(SMALL, SMALL)).toBe(0);
    expect(wrap(-1, SMALL)).toBe(SMALL - 1);
    expect(wrap(-SMALL - 3, SMALL)).toBe(SMALL - 3);
    expect(wrap(2.5 - SMALL, SMALL)).toBeCloseTo(2.5);
  });

  it('kürzester Weg geht über die Naht, wenn das kürzer ist', () => {
    // von x=10 nach x=1014 ist der Weg über den Rand (20 Blöcke) kürzer als direkt (1004)
    expect(shortestDelta(10, 1014, SMALL)).toBe(-20);
    expect(shortestDelta(1014, 10, SMALL)).toBe(20);
    expect(shortestDelta(100, 300, SMALL)).toBe(200);
    expect(shortestDelta(300, 100, SMALL)).toBe(-200);
  });

  it('kürzester Weg ist bei genau halbem Umfang eindeutig', () => {
    expect(shortestDelta(0, SMALL / 2, SMALL)).toBe(SMALL / 2);
  });

  it('Chunk-Koordinaten liegen in [0, Chunks je Seite)', () => {
    const n = chunksPerSide(WORLD_BLOCKS);
    expect(n).toBe(WORLD_BLOCKS / CHUNK_SIZE);
    expect(wrapChunk(n)).toBe(0);
    expect(wrapChunk(-1)).toBe(n - 1);
  });

  it('gleiche Stelle, gleicher Schlüssel: Chunks um eine Welt-Länge verschoben', () => {
    const n = chunksPerSide(SMALL);
    expect(torusChunkKey(3, 5, SMALL)).toBe(torusChunkKey(3 + n, 5, SMALL));
    expect(torusChunkKey(3, 5, SMALL)).toBe(torusChunkKey(3, 5 - n, SMALL));
    expect(torusChunkKey(-1, 0, SMALL)).toBe(torusChunkKey(n - 1, 0, SMALL));
  });

  it('verschiedene Stellen bekommen verschiedene Schlüssel', () => {
    const n = chunksPerSide(SMALL);
    const keys = new Set<number>();
    for (let cx = -2; cx < n + 2; cx++) {
      for (let cz = -2; cz < n + 2; cz++) keys.add(torusChunkKey(cx, cz, SMALL));
    }
    expect(keys.size).toBe(n * n);
  });

  it('Schlüssel bleiben bei Welt-Größe 2²² innerhalb einer sicheren ganzen Zahl', () => {
    const top = torusChunkKey(chunksPerSide() - 1, chunksPerSide() - 1);
    expect(Number.isSafeInteger(top)).toBe(true);
    expect(top).toBeLessThan(2 ** 53);
  });

  it('Größe, die sich nicht in Chunks teilt, wird abgelehnt', () => {
    expect(() => chunksPerSide(1000)).toThrow();
  });
});
