import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT } from '../../src/core/Config';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

function worldWithChunk() {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  return w;
}

describe('hasDirty (Autosave, Phase 0 B5)', () => {
  it('ist am Anfang leer und meldet nach einer Änderung true', () => {
    const w = worldWithChunk();
    expect(w.hasDirty()).toBe(false);
    w.setBlock(3, 10, 3, BlockType.STONE);
    expect(w.hasDirty()).toBe(true);
  });

  it('verändert den Zustand nicht: collectDirty danach liefert weiterhin die Änderung', () => {
    const w = worldWithChunk();
    w.setBlock(3, 10, 3, BlockType.STONE);
    expect(w.hasDirty()).toBe(true);
    expect(w.hasDirty()).toBe(true);
    expect(w.collectDirty()).toHaveLength(1);
    expect(w.hasDirty()).toBe(false);
  });
});
