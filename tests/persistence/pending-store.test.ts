import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { clearPending, readPending, writePending } from '../../src/persistence/PendingStore';
import { MemorySaveStore } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { Torus, WORLD_BLOCKS, configureWorld } from '../../src/world/Torus';
import { World } from '../../src/world/World';

/** Einfacher localStorage-Ersatz für die Testumgebung ohne Browser. */
class FakeStorage {
  private data = new Map<string, string>();
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
  removeItem(k: string) { this.data.delete(k); }
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  clear() { this.data.clear(); }
}

const cellsPerChunk = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;

describe('Zwischenspeicher beim Verlassen der Seite (B5)', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new FakeStorage();
    configureWorld(new Torus(WORLD_BLOCKS, WORLD_BLOCKS));
  });
  afterEach(() => {
    delete (globalThis as any).localStorage;
  });

  it('schreibt Chunks und liest sie unverändert zurück', () => {
    const blocks = new Uint16Array(cellsPerChunk);
    blocks[5] = BlockType.STONE;
    blocks[cellsPerChunk - 1] = BlockType.STONE;
    const ok = writePending('welt', [{ cx: 2, cz: -3, blocks, entities: new Map(), placed: new Set([5]), states: null }]);
    expect(ok).toBe(true);

    const [p] = readPending('welt');
    expect(p.cx).toBe(2);
    expect(p.cz).toBe(-3);
    expect(p.blocks[5]).toBe(BlockType.STONE);
    expect(p.blocks[cellsPerChunk - 1]).toBe(BlockType.STONE);
    expect(p.blocks[6]).toBe(BlockType.AIR);
    expect([...p.placed]).toEqual([5]);
  });

  it('leert sich nach dem Speichern', () => {
    writePending('welt', [{ cx: 0, cz: 0, blocks: new Uint16Array(cellsPerChunk), entities: new Map(), placed: new Set(), states: null }]);
    clearPending('welt');
    expect(readPending('welt')).toEqual([]);
  });

  it('spielt die Änderung nach einem Neuladen ein, ohne dass der Speicherweg sie vorher kannte', async () => {
    const store = new MemorySaveStore();
    const w1 = new World();
    // Chunk anlegen und eine Änderung machen, dann die Seite „verlassen“ (nur Zwischenspeicher)
    w1.putSaved(0, 0, new Uint16Array(cellsPerChunk), new Map(), true, new Set(), null);
    const p1 = new WorldPersistence(w1, store, 'welt', 6);
    p1.backupSync(null);
    expect(readPending('welt').length).toBe(1);

    const w2 = new World();
    await new WorldPersistence(w2, store, 'welt', 6).load();
    expect(w2.hasDirty()).toBe(true);
  });

  it('stellt den Spielerstand vom Verlassen der Seite wieder her, wenn Metadaten vorliegen', async () => {
    const store = new MemorySaveStore();
    await new WorldPersistence(new World(), store, 'welt', 6).save(
      { x: 1, z: 1, yaw: 0, pitch: 0, health: 20, hunger: 20, inventory: [], bed: null, armor: [] }, 0,
    );
    const leaving = { x: 77, z: -12, yaw: 1, pitch: 0, health: 15, hunger: 9, inventory: [], bed: null, armor: [] };
    new WorldPersistence(new World(), store, 'welt', 6).backupSync(leaving);

    const meta = await new WorldPersistence(new World(), store, 'welt', 6).load();
    expect(meta?.player?.x).toBe(77);
    expect(meta?.player?.z).toBe(-12);
  });
});
