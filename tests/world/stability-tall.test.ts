import { describe, expect, it, vi } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { Chunk } from '../../src/world/Chunk';
import { attachStability } from '../../src/world/Stability';
import { chunkKey, World } from '../../src/world/World';

function groundWorld() {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * 128);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  for (let y = 0; y <= 4; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  return w;
}

describe('hohe Bauwerke', () => {
  it('ein Bauwerk mit mehr als 512 Blöcken fällt, wenn der Sockel fehlt', () => {
    const w = groundWorld();
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    // Pfeiler am Boden, darauf drei Lagen 16x16 Sand (768 Blöcke), alles in einer Chunk-Säule
    for (let y = 5; y <= 9; y++) w.setBlock(1, y, 1, BlockType.STONE);
    for (let y = 10; y <= 13; y++)
      for (let x = 1; x <= 14; x++) for (let z = 1; z <= 14; z++) w.setBlock(x, y, z, BlockType.SAND);
    w.applyCommand({ kind: 'setBlock', x: 1, y: 5, z: 1, id: BlockType.AIR });
    let gone = 0;
    for (let x = 1; x <= 14; x++) for (let z = 1; z <= 14; z++) if (w.getBlock(x, 13, z) === BlockType.AIR) gone++;
    expect(gone).toBe(196);
  });

  it('auch ein Bauwerk mit 3000 Blöcken wird in angemessener Zeit geprüft', () => {
    const w = groundWorld();
    attachStability(w, () => {});
    for (let y = 5; y <= 9; y++) w.setBlock(1, y, 1, BlockType.STONE);
    for (let y = 10; y <= 23; y++)
      for (let x = 1; x <= 14; x++) for (let z = 1; z <= 14; z++) w.setBlock(x, y, z, BlockType.SAND);
    const t0 = performance.now();
    w.applyCommand({ kind: 'setBlock', x: 1, y: 5, z: 1, id: BlockType.AIR });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(1500); // allein etwa 200 ms, unter Last der Gesamtsuite bis etwa 1,3 s
    expect(w.getBlock(8, 23, 8)).toBe(BlockType.AIR);
  });
});
