import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { MemorySaveStore, type PlayerSave, type SaveStore, type StoredChunk } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

const PLAYER: PlayerSave = { x: 0, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, inventory: [] };

function readyChunk(w: World, cx: number, cz: number): Chunk {
  const c = new Chunk(cx, cz);
  c.blocks = new Uint16Array(CHUNK_CELLS);
  c.state = 'ready';
  w.chunks.set(chunkKey(cx, cz), c);
  return c;
}

/** Schreiben lässt sich für einen Test anhalten, um den Fall „während des Schreibens entladen“ zu prüfen. */
class GatedStore implements SaveStore {
  inner = new MemorySaveStore();
  gate: Promise<void> | null = null;
  failNext = false;
  readMeta(id: string) { return this.inner.readMeta(id); }
  readChunks(id: string) { return this.inner.readChunks(id); }
  readChunkKeys(id: string) { return this.inner.readChunkKeys(id); }
  readChunk(id: string, cx: number, cz: number) { return this.inner.readChunk(id, cx, cz); }
  readGenerated(id: string) { return this.inner.readGenerated(id); }
  listWorlds() { return this.inner.listWorlds(); }
  deleteWorld(id: string) { return this.inner.deleteWorld(id); }
  async write(id: string, meta: Parameters<SaveStore['write']>[1], chunks: StoredChunk[], generated: Parameters<SaveStore['write']>[3] = []) {
    if (this.gate) await this.gate;
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Speicher voll');
    }
    return this.inner.write(id, meta, chunks, generated);
  }
}

describe('Speicher begrenzen: gespeicherte Chunks bleiben auf dem Datenträger', () => {
  it('nach dem Schreiben hält die Welt den Chunk nicht mehr im Speicher, lesen klappt trotzdem', async () => {
    const store = new MemorySaveStore();
    const w1 = new World();
    const c1 = readyChunk(w1, 2, -1);
    w1.setBlock(34, 10, -5, BlockType.GLASS);
    const p1 = new WorldPersistence(w1, store, 'lazy-a', 1);
    w1.removeChunk(c1); // entladen, bevor gespeichert wurde
    expect(w1.savedCount).toBe(1);
    await p1.save(PLAYER, 0.4);
    expect(w1.savedCount).toBe(0);
    expect(w1.hasStored(2, -1)).toBe(true);

    const w2 = new World();
    const p2 = new WorldPersistence(w2, store, 'lazy-a', 1);
    await p2.load();
    expect(w2.chunks.size).toBe(0);
    expect(w2.savedCount).toBe(0);
    expect(w2.hasStored(2, -1)).toBe(true);
    const c2 = new Chunk(2, -1);
    expect(await w2.restoreStored(c2)).toBe(true);
    expect(c2.state).toBe('ready');
    expect(Array.from(c2.blocks!)).toEqual(Array.from(c1.blocks!));
    expect(c2.saveDirty).toBe(false);
  });

  it('ein nie veränderter oder schon gespeicherter Chunk wird beim Entladen verworfen', async () => {
    const store = new MemorySaveStore();
    const w = new World();
    const clean = readyChunk(w, 0, 0);
    w.removeChunk(clean);
    expect(w.savedCount).toBe(0);
    expect(w.hasStored(0, 0)).toBe(false);

    const changed = readyChunk(w, 1, 0);
    w.setBlock(16 + 3, 5, 3, BlockType.STONE);
    await new WorldPersistence(w, store, 'lazy-b', 1).save(PLAYER, 0.5);
    w.removeChunk(changed); // schon gespeichert, nicht mehr verändert
    expect(w.savedCount).toBe(0);
    expect(w.hasStored(1, 0)).toBe(true);
  });

  it('ein Chunk, der während des Schreibens entladen wird, geht nicht verloren, wenn das Schreiben scheitert', async () => {
    const store = new GatedStore();
    const w = new World();
    const c = readyChunk(w, 0, 0);
    w.setBlock(3, 5, 3, BlockType.STONE);
    const p = new WorldPersistence(w, store, 'lazy-c', 1);

    let open!: () => void;
    store.gate = new Promise<void>((r) => (open = r));
    store.failNext = true;
    const job = p.save(PLAYER, 0.5);
    w.removeChunk(c); // während des Schreibens
    expect(w.savedCount).toBe(1);
    open();
    await expect(job).rejects.toThrow('Speicher voll');
    expect(w.savedCount).toBe(1);

    await p.save(PLAYER, 0.5); // zweiter Versuch schreibt den Chunk
    expect(w.savedCount).toBe(0);
    expect(w.hasStored(0, 0)).toBe(true);
  });
});
