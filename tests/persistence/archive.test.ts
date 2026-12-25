import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_CELLS, encodeChunk } from '../../src/persistence/chunkCodec';
import { MemorySaveStore, type WorldMeta } from '../../src/persistence/SaveStore';
import { exportWorld, importWorld } from '../../src/persistence/WorldArchive';

const META: WorldMeta = { generatorVersion: 6, savedAt: 1, dayTime: 0.3, player: null, topology: { sizeX: 2048, sizeZ: 2048 } };

async function filled() {
  const store = new MemorySaveStore();
  const blocks = new Uint16Array(CHUNK_CELLS);
  blocks[1234] = BlockType.STONE;
  await store.write('alt', META, [{ cx: 3, cz: -2, data: encodeChunk(blocks, new Map()) }], [{ cx: 3, cz: -2, version: 6 }]);
  return store;
}

describe('B11: Export und Import', () => {
  it('eine exportierte Welt lässt sich als neue Welt wieder einlesen', async () => {
    const store = await filled();
    const { id } = await importWorld(store, await exportWorld(store, 'alt'));
    expect(id).not.toBe('alt');
    expect(await store.readChunks(id)).toEqual(await store.readChunks('alt'));
    expect(await store.readGenerated(id)).toEqual(await store.readGenerated('alt'));
    // Ohne gespeicherten Seed war die ID der Seed: das Gelände muss gleich bleiben
    expect((await store.readMeta(id))!.seed).toBe('alt');
  });

  it('kaputte oder fremde Dateien werden abgelehnt und legen nichts an', async () => {
    const store = await filled();
    const good = JSON.parse(await exportWorld(store, 'alt'));
    good.chunks[0].data.format = 99;
    for (const text of ['kein json', '{}', JSON.stringify(good)]) {
      await expect(importWorld(store, text)).rejects.toThrow();
    }
    expect((await store.listWorlds()).length).toBe(1);
  });
});
