import { describe, expect, it, afterEach } from 'vitest';
import { CHUNK_SIZE } from '../../src/core/Config';
import { Torus, WORLD_BLOCKS, configureWorld, world, deltaX, wrapX } from '../../src/world/Torus';

const SMALL = 1024; // Test-Welt mit kleinem Umfang
const t = new Torus(SMALL, SMALL);

describe('Torus-Geometrie', () => {
  afterEach(() => configureWorld(new Torus(WORLD_BLOCKS, WORLD_BLOCKS)));

  it('Standardwelt hat 2²² Blöcke je Richtung (R6)', () => {
    expect(WORLD_BLOCKS).toBe(4194304);
    expect(world().sizeX).toBe(WORLD_BLOCKS);
    expect(world().sizeZ).toBe(WORLD_BLOCKS);
  });

  it('bringt Werte in [0, Umfang), auch negative', () => {
    expect(t.wrapX(5)).toBe(5);
    expect(t.wrapX(SMALL)).toBe(0);
    expect(t.wrapX(-1)).toBe(SMALL - 1);
    expect(t.wrapX(-SMALL - 3)).toBe(SMALL - 3);
    expect(t.wrapX(2.5 - SMALL)).toBeCloseTo(2.5);
  });

  it('kürzester Weg geht über die Naht, wenn das kürzer ist', () => {
    expect(t.deltaX(10, 1014)).toBe(-20);
    expect(t.deltaX(1014, 10)).toBe(20);
    expect(t.deltaX(100, 300)).toBe(200);
    expect(t.deltaX(300, 100)).toBe(-200);
  });

  it('kürzester Weg ist bei genau halbem Umfang eindeutig', () => {
    expect(t.deltaX(0, SMALL / 2)).toBe(SMALL / 2);
  });

  it('Chunk-Koordinaten liegen in [0, Chunks je Seite)', () => {
    expect(t.chunksX).toBe(SMALL / CHUNK_SIZE);
    expect(t.wrapChunkX(t.chunksX)).toBe(0);
    expect(t.wrapChunkZ(-1)).toBe(t.chunksZ - 1);
  });

  it('gleiche Stelle, gleicher Schlüssel: Chunks um eine Welt-Länge verschoben', () => {
    const n = t.chunksX;
    expect(t.chunkKey(3, 5)).toBe(t.chunkKey(3 + n, 5));
    expect(t.chunkKey(3, 5)).toBe(t.chunkKey(3, 5 - n));
    expect(t.chunkKey(-1, 0)).toBe(t.chunkKey(n - 1, 0));
  });

  it('verschiedene Stellen bekommen verschiedene Schlüssel', () => {
    const keys = new Set<number>();
    for (let cx = -2; cx < t.chunksX + 2; cx++) {
      for (let cz = -2; cz < t.chunksZ + 2; cz++) keys.add(t.chunkKey(cx, cz));
    }
    expect(keys.size).toBe(t.chunksX * t.chunksZ);
  });

  it('Schlüssel bleiben bei 2²² Blöcken je Richtung innerhalb einer sicheren ganzen Zahl', () => {
    const big = new Torus(WORLD_BLOCKS, WORLD_BLOCKS);
    const top = big.chunkKey(big.chunksX - 1, big.chunksZ - 1);
    expect(Number.isSafeInteger(top)).toBe(true);
    expect(top).toBeLessThan(2 ** 36);
  });

  it('Größe, die sich nicht in Chunks teilt, wird abgelehnt', () => {
    expect(() => new Torus(1000, SMALL)).toThrow();
    expect(() => new Torus(SMALL, 0)).toThrow();
  });

  it('zwei Richtungen dürfen verschieden groß sein (R6)', () => {
    const wide = new Torus(4096, 512);
    expect(wide.wrapX(4096 + 3)).toBe(3);
    expect(wide.wrapZ(512 + 3)).toBe(3);
    expect(wide.wrapX(512)).toBe(512);
    expect(wide.deltaX(0, 3000)).toBe(-1096);
    expect(wide.deltaZ(0, 300)).toBe(-212);
    expect(wide.chunksX).toBe(256);
    expect(wide.chunksZ).toBe(32);
  });

  it('die aktive Welt bestimmt die freien Funktionen', () => {
    configureWorld(new Torus(SMALL, SMALL));
    expect(wrapX(SMALL + 1)).toBe(1);
    expect(deltaX(10, 1014)).toBe(-20);
  });
});
