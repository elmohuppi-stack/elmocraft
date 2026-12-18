import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { VoxelBody } from '../../src/engine/VoxelBody';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';

/** Welt mit einem Chunk, dessen Boden aus Stein bis y = 5 besteht. */
function floorWorld(): World {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
  for (let y = 0; y <= 5; y++) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
    c.blocks[(y * CHUNK_SIZE + z) * CHUNK_SIZE + x] = BlockType.STONE;
  }
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  return w;
}

describe('VoxelBody', () => {
  it('fällt auf den Boden und bleibt dort stehen', () => {
    const w = floorWorld();
    const b = new VoxelBody(0.6, 1.8);
    b.pos = [8.5, 12, 8.5];
    for (let i = 0; i < 120; i++) {
      b.vel[1] = Math.max(b.vel[1] - 28 / 60, -40);
      b.sweep(1 / 60, w);
    }
    expect(b.pos[1]).toBeCloseTo(6, 3); // Oberkante des Steins bei y = 6
    expect(b.onGround).toBe(true);
  });

  it('wird von einer Wand angehalten', () => {
    const w = floorWorld();
    // Wand aus Stein bei x = 11, reicht hoch genug
    for (let y = 6; y <= 9; y++) {
      w.setBlock(11, y, 8, BlockType.STONE);
    }
    const b = new VoxelBody(0.6, 1.8);
    b.pos = [8.5, 6, 8.5];
    b.vel = [10, 0, 0];
    b.sweep(1, w);
    // Vorderkante bei halber Breite 0.3 vor der Wand (x = 11)
    expect(b.pos[0]).toBeLessThanOrEqual(11 - 0.3 + 1e-3);
    expect(b.pos[0]).toBeGreaterThan(10);
  });
});
