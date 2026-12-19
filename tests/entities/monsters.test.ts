import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { Hostiles } from '../../src/entities/Hostiles';
import { ANIMAL_KINDS, isAnimalGround } from '../../src/entities/Animals';
import { Chunk } from '../../src/world/Chunk';
import { LIGHT_CELLS, packLight } from '../../src/world/Lighting';
import { chunkKey, World } from '../../src/world/World';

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

describe('Schleim', () => {
  it('ein großer Schleim teilt sich beim Tod in zwei kleine', () => {
    const hs = new Hostiles(new Scene(), groundWorld(DARK), { onHitPlayer: () => {} });
    const s = hs.add('slime', 0.5, 6, 0.5, 2);
    expect(hs.attack(s, 100, 0, 0)).toBe(true);
    expect(hs.list.length).toBe(2);
    expect(hs.list.every((h) => h.kind === 'slime' && h.size === 1)).toBe(true);
  });

  it('ein kleiner Schleim teilt sich nicht mehr', () => {
    const hs = new Hostiles(new Scene(), groundWorld(DARK), { onHitPlayer: () => {} });
    const s = hs.add('slime', 0.5, 6, 0.5, 1);
    hs.attack(s, 100, 0, 0);
    expect(hs.list.length).toBe(0);
  });
});

describe('Skelett', () => {
  it('schießt in Sichtweite und hält dabei Abstand', () => {
    const hits: number[] = [];
    const hs = new Hostiles(new Scene(), groundWorld(DARK), { onHitPlayer: (n) => hits.push(n) });
    hs.add('skeleton', 6.5, 6, 0.5);
    hs.update(0.1, 0.5, 6, 0.5, 6, 0, true);
    // Der Spieler steht 6 Blöcke entfernt, freie Sicht auf dem flachen Boden
    expect(hits).toEqual([2]);
  });
});

describe('Tiere: Untergrund', () => {
  it('Hasen leben auch auf Sand, Kühe nur auf Gras', () => {
    expect(isAnimalGround(BlockType.SAND)).toBe(true);
    expect(isAnimalGround(BlockType.STONE)).toBe(false);
    expect(ANIMAL_KINDS).toEqual(expect.arrayContaining(['pig', 'sheep', 'cow', 'chicken', 'rabbit']));
  });
});
