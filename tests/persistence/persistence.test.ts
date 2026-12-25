import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { MemorySaveStore, type GeneratedEntry, type PlayerSave, type SaveStore, type StoredChunk, type WorldMeta } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

const PLAYER: PlayerSave = { x: 12.5, z: -40.25, yaw: 1.2, pitch: -0.3, health: 14, hunger: 9.5, inventory: [] };

function readyChunk(w: World, cx: number, cz: number): Chunk {
  const c = new Chunk(cx, cz);
  c.blocks = new Uint16Array(CHUNK_CELLS);
  c.state = 'ready';
  w.chunks.set(chunkKey(cx, cz), c);
  return c;
}

/** Zählt Schreibvorgänge und kann einmal scheitern. */
class FlakyStore implements SaveStore {
  inner = new MemorySaveStore();
  writes: StoredChunk[][] = [];
  failNext = false;
  readMeta(id: string): Promise<WorldMeta | null> {
    return this.inner.readMeta(id);
  }
  readChunks(id: string): Promise<StoredChunk[]> {
    return this.inner.readChunks(id);
  }
  readChunkKeys(id: string) {
    return this.inner.readChunkKeys(id);
  }
  readChunk(id: string, cx: number, cz: number) {
    return this.inner.readChunk(id, cx, cz);
  }
  readGenerated(id: string) {
    return this.inner.readGenerated(id);
  }
  async write(id: string, meta: WorldMeta, chunks: StoredChunk[], generated: GeneratedEntry[] = []): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Speicher voll');
    }
    this.writes.push(chunks);
    return this.inner.write(id, meta, chunks, generated);
  }

  listWorlds() {
    return this.inner.listWorlds();
  }
  deleteWorld(id: string) {
    return this.inner.deleteWorld(id);
  }
}

describe('Welt speichern und laden', () => {
  it('ein veränderter Chunk überlebt Speichern, neue Welt und Laden', async () => {
    const store = new MemorySaveStore();
    const w1 = new World();
    const c1 = readyChunk(w1, 2, -1);
    w1.setBlock(34, 10, -5, BlockType.GLASS);
    await new WorldPersistence(w1, store, 'seed-a', 1).save(PLAYER, 0.4);

    const w2 = new World();
    const meta = await new WorldPersistence(w2, store, 'seed-a', 1).load();
    expect(meta!.dayTime).toBe(0.4);
    expect(meta!.generatorVersion).toBe(1);
    expect(meta!.player).toEqual(PLAYER);

    const c2 = new Chunk(2, -1);
    expect(await w2.restoreStored(c2)).toBe(true);
    expect(c2.state).toBe('ready');
    expect(c2.modified).toBe(true);
    expect(Array.from(c2.blocks!)).toEqual(Array.from(c1.blocks!));
  });

  it('nur veränderte Chunks werden geschrieben, und nur einmal', async () => {
    const f = new FlakyStore();
    const w = new World();
    readyChunk(w, 0, 0);
    const c = readyChunk(w, 1, 0);
    w.setBlock(16 + 3, 5, 3, BlockType.STONE); // verändert Chunk (1,0)
    const p = new WorldPersistence(w, f, 'seed-b', 1);

    await p.save(PLAYER, 0.5);
    expect(f.writes[0].map((x) => `${x.cx},${x.cz}`)).toEqual(['1,0']);

    await p.save(PLAYER, 0.6);
    expect(f.writes[1]).toEqual([]);

    w.setBlock(16 + 4, 5, 3, BlockType.STONE);
    await p.save(PLAYER, 0.7);
    expect(f.writes[2].map((x) => `${x.cx},${x.cz}`)).toEqual(['1,0']);
    expect(c.saveDirty).toBe(false);
  });

  it('ein fehlgeschlagenes Schreiben wird beim nächsten Mal wiederholt', async () => {
    const f = new FlakyStore();
    const w = new World();
    readyChunk(w, 0, 0);
    w.setBlock(3, 5, 3, BlockType.STONE);
    const p = new WorldPersistence(w, f, 'seed-c', 1);

    f.failNext = true;
    await expect(p.save(PLAYER, 0.5)).rejects.toThrow('Speicher voll');
    await p.save(PLAYER, 0.5);
    expect(f.writes[0].map((x) => `${x.cx},${x.cz}`)).toEqual(['0,0']);
  });

  it('ein entladener veränderter Chunk wird noch gespeichert, ein geladener aus dem Speicher nicht erneut', async () => {
    const f = new FlakyStore();
    const w = new World();
    const c = readyChunk(w, 0, 0);
    w.setBlock(3, 5, 3, BlockType.STONE);
    w.removeChunk(c);

    const p = new WorldPersistence(w, f, 'seed-d', 1);
    await p.save(PLAYER, 0.5);
    expect(f.writes[0].map((x) => `${x.cx},${x.cz}`)).toEqual(['0,0']);

    // Neu geladen aus dem Speicher: noch nicht geändert, also nichts zu schreiben
    const restored = new Chunk(0, 0);
    w.chunks.set(chunkKey(0, 0), restored);
    expect(await w.restoreStored(restored)).toBe(true);
    expect(restored.saveDirty).toBe(false);
    await p.save(PLAYER, 0.5);
    expect(f.writes[1]).toEqual([]);
  });

  it('ein entladener, noch nicht gespeicherter Chunk bleibt nach Wiederherstellung zum Speichern vorgemerkt', async () => {
    const store = new MemorySaveStore();
    const w = new World();
    const c = readyChunk(w, 0, 0);
    w.setBlock(3, 5, 3, BlockType.STONE);
    w.removeChunk(c);
    const restored = new Chunk(0, 0);
    w.chunks.set(chunkKey(0, 0), restored); // wie der ChunkManager: erst einhängen, dann wiederherstellen
    expect(w.takeSavedInto(restored)).toBe(true);
    expect(restored.saveDirty).toBe(true);
    await new WorldPersistence(w, store, 'seed-e', 1).save(PLAYER, 0.5);
    expect(await store.readChunks('seed-e')).toHaveLength(1);
  });

  it('eine leere Welt liefert keine Metadaten', async () => {
    const meta = await new WorldPersistence(new World(), new MemorySaveStore(), 'neu', 1).load();
    expect(meta).toBeNull();
  });
});
