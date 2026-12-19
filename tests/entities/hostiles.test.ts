import { Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { Hostile, Hostiles, HOSTILE_CAP, HOSTILE_DAMAGE, isDark } from '../../src/entities/Hostiles';
import { Chunk } from '../../src/world/Chunk';
import { LIGHT_CELLS, packLight } from '../../src/world/Lighting';
import { chunkKey, World } from '../../src/world/World';

/** 7×7 Chunks mit Stein bis y = 5 und gleichmäßigem Licht. */
function groundWorld(light: number): World {
  const w = new World();
  for (let cx = -3; cx <= 3; cx++) {
    for (let cz = -3; cz <= 3; cz++) {
      const c = new Chunk(cx, cz);
      c.blocks = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
      for (let y = 0; y <= 5; y++) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
        c.blocks[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x] = BlockType.STONE;
      }
      c.light = new Uint8Array(LIGHT_CELLS).fill(light);
      c.lightDirty = false;
      c.state = 'ready';
      w.chunks.set(chunkKey(cx, cz), c);
    }
  }
  return w;
}

const DARK = packLight(0, 0);
const LIT = packLight(15, 0);

describe('Gegner: Licht und Dunkelheit', () => {
  it('Tageslicht unter freiem Himmel ist nicht dunkel, Nacht schon', () => {
    expect(isDark(LIT, 1)).toBe(false);
    expect(isDark(LIT, 0)).toBe(true);
  });

  it('Höhlen sind immer dunkel, Fackellicht nie', () => {
    expect(isDark(DARK, 1)).toBe(true);
    expect(isDark(packLight(0, 14), 0)).toBe(false);
    expect(isDark(packLight(0, 10), 0)).toBe(false);
  });
});

describe('Gegner: Spawn', () => {
  afterEach(() => vi.restoreAllMocks());

  it('spawnt im Dunkeln auf einer festen Fläche', () => {
    // Zufallswerte auf 0,5 festlegen: die Stelle wird deterministisch
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const hs = new Hostiles(new Scene(), groundWorld(DARK), { onHitPlayer: () => {} });
    hs.update(3, 0.5, 6, 0.5, 6, 0, true);
    expect(hs.list.length).toBeGreaterThan(0);
    expect(hs.list.length).toBeLessThanOrEqual(HOSTILE_CAP);
    // Standfläche ist der Stein bei y = 5, der Gegner steht darauf
    expect(hs.list[0].pos[1]).toBeCloseTo(6, 3);
  });

  it('spawnt nicht im Hellen', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const hs = new Hostiles(new Scene(), groundWorld(LIT), { onHitPlayer: () => {} });
    hs.update(3, 0.5, 6, 0.5, 6, 1, true);
    expect(hs.list.length).toBe(0);
  });
});

describe('Gegner: Verhalten', () => {
  it('ein Gegner in Reichweite schlägt zu und wartet danach die Abklingzeit ab', () => {
    const w = groundWorld(DARK);
    const h = new Hostile('zombie', 1.5, 6, 0.5);
    expect(h.update(0.1, w, 0.5, 6, 0.5)).toBe(true);
    expect(h.update(0.1, w, 0.5, 6, 0.5)).toBe(false);
  });

  it('Schaden über mehrere Schläge führt zum Tod', () => {
    const h = new Hostile('zombie', 0.5, 6, 0.5);
    expect(h.hurt(4, 0, 0)).toBe(false);
    expect(h.hurt(6, 0, 0)).toBe(true);
  });

  it('der Manager meldet Treffer auf den Spieler mit dem Schaden eines Angriffs', () => {
    const hits: number[] = [];
    const hs = new Hostiles(new Scene(), groundWorld(DARK), { onHitPlayer: (n) => hits.push(n) });
    hs.add('zombie', 1.5, 6, 0.5);
    hs.update(0.1, 0.5, 6, 0.5, 6, 0, true);
    expect(hits).toEqual([HOSTILE_DAMAGE]);
  });

  it('im Hellen verschwindet ein Gegner nach wenigen Sekunden', () => {
    const hs = new Hostiles(new Scene(), groundWorld(LIT), { onHitPlayer: () => {} });
    hs.add('zombie', 10.5, 6, 0.5);
    for (let i = 0; i < 9; i++) hs.update(0.5, 0.5, 6, 0.5, 6, 1, true);
    expect(hs.list.length).toBe(0);
  });

  it('im Kreativmodus gibt es keine Gegner', () => {
    const hs = new Hostiles(new Scene(), groundWorld(DARK), { onHitPlayer: () => {} });
    hs.add('zombie', 1.5, 6, 0.5);
    hs.update(0.1, 0.5, 6, 0.5, 6, 0, false);
    expect(hs.list.length).toBe(0);
  });
});
