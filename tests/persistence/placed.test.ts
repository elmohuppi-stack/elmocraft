import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { decodeChunk, encodeChunk, CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

describe('Markierung „gesetzt“ (Statik)', () => {
  it('applyCommand markiert gebaute Blöcke, Abbau löscht die Markierung', () => {
    const w = new World();
    const c = new Chunk(0, 0);
    c.blocks = new Uint16Array(CHUNK_CELLS);
    c.state = 'ready';
    w.chunks.set(chunkKey(0, 0), c);
    w.setBlock(1, 1, 1, BlockType.STONE);
    expect(w.isPlaced(1, 1, 1)).toBe(false);
    w.applyCommand({ kind: 'setBlock', x: 2, y: 1, z: 1, id: BlockType.PLANKS });
    expect(w.isPlaced(2, 1, 1)).toBe(true);
    w.applyCommand({ kind: 'setBlock', x: 2, y: 1, z: 1, id: BlockType.AIR });
    expect(w.isPlaced(2, 1, 1)).toBe(false);
  });

  it('übersteht Speichern und Laden', () => {
    const blocks = new Uint16Array(CHUNK_CELLS);
    blocks[10] = BlockType.PLANKS;
    blocks[20] = BlockType.STONE;
    const saved = encodeChunk(blocks, new Map(), new Set([10, 30])); // 30 ist Luft und entfällt
    expect(saved.placed).toEqual([10]);
    const d = decodeChunk(saved)!;
    expect([...d.placed]).toEqual([10]);
  });

  it('alte Spielstände ohne Markierung laden, alles gilt dann als natürlich', () => {
    const saved = encodeChunk(new Uint16Array(CHUNK_CELLS), new Map());
    delete saved.placed;
    expect(decodeChunk(saved)!.placed.size).toBe(0);
  });

  it('bleibt erhalten, wenn ein veränderter Chunk entladen und wieder geladen wird', () => {
    const w = new World();
    const c = new Chunk(0, 0);
    c.blocks = new Uint16Array(CHUNK_CELLS);
    c.state = 'ready';
    w.chunks.set(chunkKey(0, 0), c);
    w.applyCommand({ kind: 'setBlock', x: 3, y: 3, z: 3, id: BlockType.PLANKS });
    w.removeChunk(c);
    const again = new Chunk(0, 0);
    expect(w.takeSavedInto(again)).toBe(true);
    w.chunks.set(chunkKey(0, 0), again);
    expect(w.isPlaced(3, 3, 3)).toBe(true);
  });
});
