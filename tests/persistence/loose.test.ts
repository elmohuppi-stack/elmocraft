import { describe, expect, it, vi, afterEach } from 'vitest';
import { Scene } from 'three';
import { BlockType } from '../../src/blocks/BlockTypes';
import { FallingBlocks } from '../../src/entities/FallingBlocks';
import { ItemDrops } from '../../src/entities/ItemDrops';
import { makeStack } from '../../src/items/Items';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { MemorySaveStore, type PlayerSave, type SaveStore } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

const PLAYER: PlayerSave = { x: 0, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, inventory: [] };

function session(store: SaveStore) {
  const world = new World();
  const falling = new FallingBlocks(null, world);
  const drops = new ItemDrops(new Scene(), world);
  const persistence = new WorldPersistence(world, store, 'b10', 1);
  persistence.looseProvider = () => ({ falling: falling.snapshot(), drops: drops.snapshot() });
  return { world, falling, drops, persistence };
}

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  } as Storage;
}

describe('B10: Bewegliches übersteht das Neuladen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fallende Blöcke und Gegenstände werden gespeichert und wiederhergestellt', async () => {
    const store = new MemorySaveStore();
    const a = session(store);
    a.falling.spawn(BlockType.STONE, 3, 90, 4);
    a.drops.spawn(makeStack('voxel:coal', 5), 1.5, 70, 2.5);
    a.drops.list[0].age = 30;
    await a.persistence.save(PLAYER, 0);

    const b = session(store);
    const meta = (await b.persistence.load())!;
    b.falling.restore(meta.loose!.falling);
    b.drops.restore(meta.loose!.drops);
    expect(b.falling.snapshot()).toEqual(a.falling.snapshot());
    expect(b.drops.snapshot()).toEqual(a.drops.snapshot());
  });

  it('eine sofort verlassene neue Welt behält das Bewegliche', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const store = new MemorySaveStore();
    const a = session(store);
    a.drops.spawn(makeStack('voxel:coal', 1), 1, 70, 1);
    a.persistence.backupSync(PLAYER); // noch nie gespeichert
    const b = session(store);
    expect(await b.persistence.load()).toBeNull();
    expect(b.persistence.orphanedLoose!.drops).toEqual(a.drops.snapshot());
  });

  it('Zwischenspeicher während eines laufenden Schreibens enthält dessen Chunks und bleibt erhalten', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const inner = new MemorySaveStore();
    await session(inner).persistence.save(PLAYER, 0); // Welt anlegen
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = Object.create(inner) as MemorySaveStore;
    slow.write = async (...args) => { await gate; return inner.write(...args); };
    const a = session(slow);
    const c = new Chunk(0, 0);
    c.blocks = new Uint16Array(CHUNK_CELLS);
    c.state = 'ready';
    a.world.chunks.set(chunkKey(0, 0), c);
    a.world.applyCommand({ kind: 'setBlock', x: 1, y: 100, z: 1, id: BlockType.STONE });

    const running = a.persistence.save(PLAYER, 0);
    await new Promise((r) => setTimeout(r)); // Schreiben hängt am Gate
    a.persistence.backupSync(PLAYER); // Seite wird verlassen
    const pending = localStorage.getItem('elmo2.pending.b10');
    expect(pending).not.toBeNull();
    release();
    await running;
    expect(localStorage.getItem('elmo2.pending.b10')).toBe(pending);
  });
});
