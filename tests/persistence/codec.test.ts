import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_CELLS, CHUNK_FORMAT, decodeChunk, encodeChunk, type SavedChunk } from '../../src/persistence/chunkCodec';
import { createEntity, FURNACE_FUEL, FURNACE_IN } from '../../src/world/BlockEntities';
import { makeStack } from '../../src/items/Items';

function blocksWith(cells: [number, BlockType][]): Uint16Array {
  const b = new Uint16Array(CHUNK_CELLS);
  for (const [i, id] of cells) b[i] = id;
  return b;
}

describe('Chunk-Codec', () => {
  it('Blöcke und Block-Entities überleben einen Roundtrip', () => {
    const blocks = blocksWith([[0, BlockType.STONE], [7, BlockType.WATER], [100, BlockType.TORCH], [CHUNK_CELLS - 1, BlockType.GRASS]]);
    const furnace = createEntity('furnace');
    furnace.inv.set(FURNACE_IN, makeStack('voxel:iron_ore', 3));
    furnace.inv.set(FURNACE_FUEL, makeStack('voxel:coal', 2));
    furnace.burnLeft = 12.5;
    furnace.burnTotal = 80;
    furnace.cook = 4.25;

    const saved = encodeChunk(blocks, new Map([[42, furnace]]));
    const back = decodeChunk(saved)!;

    expect(back.dropped).toBe(0);
    expect(Array.from(back.blocks)).toEqual(Array.from(blocks));
    const e = back.entities.get(42)!;
    expect(e.kind).toBe('furnace');
    expect(e.inv.get(FURNACE_IN)).toEqual({ key: 'voxel:iron_ore', count: 3 });
    expect(e.inv.get(FURNACE_FUEL)).toEqual({ key: 'voxel:coal', count: 2 });
    expect(e.burnLeft).toBe(12.5);
    expect(e.burnTotal).toBe(80);
    expect(e.cook).toBe(4.25);
  });

  it('die Palette speichert Schlüssel statt Enum-Zahlen', () => {
    const saved = encodeChunk(blocksWith([[0, BlockType.STONE]]), new Map());
    expect(saved.format).toBe(CHUNK_FORMAT);
    expect(saved.palette).toContain('voxel:stone');
    expect(saved.palette).not.toContain(String(BlockType.STONE));
  });

  it('ein Block mit unbekanntem Schlüssel wird zu Luft, die übrigen Blöcke bleiben', () => {
    const saved: SavedChunk = {
      format: CHUNK_FORMAT,
      palette: ['voxel:air', 'voxel:stone', 'voxel:removed_in_future'],
      cells: new Uint16Array(CHUNK_CELLS).fill(1),
      entities: [],
    };
    saved.cells[5] = 2;
    const back = decodeChunk(saved)!;
    expect(back.blocks[0]).toBe(BlockType.STONE);
    expect(back.blocks[5]).toBe(BlockType.AIR);
    expect(back.dropped).toBe(1);
  });

  it('unbekannte Items in einer Truhe entfallen, bekannte bleiben', () => {
    const chest = createEntity('chest');
    chest.inv.set(0, makeStack('voxel:apple', 2));
    const saved = encodeChunk(new Uint16Array(CHUNK_CELLS), new Map([[0, chest]]));
    saved.entities[0].slots[1] = { key: 'voxel:gone_item', count: 1 };
    const back = decodeChunk(saved)!;
    const e = back.entities.get(0)!;
    expect(e.inv.get(0)).toEqual({ key: 'voxel:apple', count: 2 });
    expect(e.inv.get(1)).toBeNull();
    expect(back.dropped).toBe(1);
  });

  it('ein Format oder eine Größe, die nicht passt, wird abgelehnt', () => {
    const saved = encodeChunk(new Uint16Array(CHUNK_CELLS), new Map());
    expect(decodeChunk({ ...saved, format: CHUNK_FORMAT + 1 })).toBeNull();
    expect(decodeChunk({ ...saved, cells: new Uint16Array(10) })).toBeNull();
  });

  it('encodeChunk kopiert, spätere Änderungen am Chunk wirken nicht auf den Speicherstand', () => {
    const blocks = blocksWith([[0, BlockType.STONE]]);
    const saved = encodeChunk(blocks, new Map());
    blocks[0] = BlockType.DIRT;
    expect(decodeChunk(saved)!.blocks[0]).toBe(BlockType.STONE);
  });
});
