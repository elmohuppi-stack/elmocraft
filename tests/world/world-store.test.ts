import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

function makeWorld(cx = 0, cz = 0) {
  const w = new World();
  const c = new Chunk(cx, cz);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(cx, cz), c);
  return { w, c };
}

describe('veränderte Chunks überleben das Entladen', () => {
  it('setBlock markiert den Chunk als verändert', () => {
    const { w, c } = makeWorld();
    expect(c.modified).toBe(false);
    w.setBlock(3, 10, 4, BlockType.STONE);
    expect(c.modified).toBe(true);
  });

  it('removeChunk behält veränderte Daten, takeSaved liefert sie zurück', () => {
    const { w, c } = makeWorld(2, -1);
    w.setBlock(34, 10, -5, BlockType.GLASS);
    w.removeChunk(c);
    expect(w.getChunk(2, -1)).toBeUndefined();
    expect(w.savedCount).toBe(1);
    const data = w.takeSaved(2, -1)!;
    expect(data[(10 * 16 + 11) * 16 + 2]).toBe(BlockType.GLASS);
    expect(w.savedCount).toBe(0);
  });

  it('unveränderte Chunks werden nicht gespeichert (sie werden neu generiert)', () => {
    const { w, c } = makeWorld();
    w.removeChunk(c);
    expect(w.savedCount).toBe(0);
  });
});
