import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

describe('Erze in der Tiefe', () => {
  const gen = new TerrainGenerator('ore-seed');
  const counts = { gold: 0, crystal: 0 };
  let crystalMaxY = -1;
  for (let cx = -2; cx < 2; cx++) {
    for (let cz = -2; cz < 2; cz++) {
      const blocks = gen.generateChunk(cx, cz);
      for (let y = 0; y < CHUNK_HEIGHT; y++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const id = blocks[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x];
            if (id === BlockType.GOLD_ORE) counts.gold++;
            if (id === BlockType.CRYSTAL_ORE) {
              counts.crystal++;
              crystalMaxY = Math.max(crystalMaxY, y);
            }
          }
        }
      }
    }
  }

  it('Golderz und Kristallerz kommen vor', () => {
    expect(counts.gold).toBeGreaterThan(0);
    expect(counts.crystal).toBeGreaterThan(0);
  });

  it('Kristallerz liegt tief, nur unter y 22', () => {
    expect(crystalMaxY).toBeLessThan(22);
  });
});
