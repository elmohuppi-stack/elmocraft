import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT, LEGACY_CHUNK_HEIGHT } from '../../src/core/Config';
import { CHUNK_FORMAT, decodeChunk, encodeChunk } from '../../src/persistence/chunkCodec';

describe('Migration von 128 auf 256 Blöcke Höhe', () => {
  it('ein alter Spielstand bleibt erhalten, darüber ist Luft', () => {
    // Alter Chunk: 128 hoch, mit einem gebauten Block auf Höhe 100
    const old = new Uint16Array(16 * 16 * LEGACY_CHUNK_HEIGHT);
    old[(100 * 16 + 3) * 16 + 5] = BlockType.PLANKS;
    old[(2 * 16 + 1) * 16 + 1] = BlockType.STONE;
    const saved = encodeChunk(old, new Map(), new Set([(100 * 16 + 3) * 16 + 5]));
    // Speicherformat wie aus einer früheren Version
    const legacy = { ...saved, format: CHUNK_FORMAT, cells: saved.cells.subarray(0, 16 * 16 * LEGACY_CHUNK_HEIGHT) };
    const d = decodeChunk(legacy)!;
    expect(d.blocks.length).toBe(16 * 16 * CHUNK_HEIGHT);
    expect(d.blocks[(100 * 16 + 3) * 16 + 5]).toBe(BlockType.PLANKS);
    expect(d.blocks[(2 * 16 + 1) * 16 + 1]).toBe(BlockType.STONE);
    expect(d.blocks[(LEGACY_CHUNK_HEIGHT + 10) * 256]).toBe(BlockType.AIR);
    expect(d.placed.has((100 * 16 + 3) * 16 + 5)).toBe(true);
  });

  it('ein Spielstand mit anderer Größe wird weiterhin abgewiesen', () => {
    const saved = encodeChunk(new Uint16Array(16 * 16 * 7), new Map());
    expect(decodeChunk(saved)).toBeNull();
  });
});
