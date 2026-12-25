import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { MemorySaveStore, type PlayerSave } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

const PLAYER: PlayerSave = { x: 0, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, inventory: [] };

function addChunk(w: World): Chunk {
  const c = new Chunk(0, 0);
  w.chunks.set(chunkKey(0, 0), c);
  return c;
}

function generate(c: Chunk): void {
  c.blocks = new Uint16Array(CHUNK_CELLS);
  c.state = 'ready';
}

async function storeWithBuilding(): Promise<MemorySaveStore> {
  const store = new MemorySaveStore();
  const w = new World();
  generate(addChunk(w));
  w.applyCommand({ kind: 'setBlock', x: 1, y: 100, z: 1, id: BlockType.STONE });
  await new WorldPersistence(w, store, 'b9', 1).save(PLAYER, 0);
  return store;
}

/** Wie ChunkManager: lesen, sonst erzeugen; danach etwas ändern und speichern. */
async function visit(store: MemorySaveStore) {
  const w = new World();
  const p = new WorldPersistence(w, store, 'b9', 1);
  await p.load();
  const c = addChunk(w);
  if (!(await w.restoreStored(c))) generate(c);
  const changed = w.applyCommand({ kind: 'setBlock', x: 2, y: 50, z: 2, id: BlockType.STONE });
  c.modified = true; // auch eine versehentliche Markierung darf nicht gespeichert werden
  w.removeChunk(c);
  await p.save(PLAYER, 0);
  return { changed, chunk: c };
}

const stored = async (store: MemorySaveStore) => (await store.readChunk('b9', 0, 0))!.data;

describe('B9: nicht lesbare Stände werden nie überschrieben', () => {
  it('Lesefehler: Chunk wird gesperrt, der Stand bleibt unverändert', async () => {
    const store = await storeWithBuilding();
    const before = await stored(store);
    const read = store.readChunk.bind(store);
    store.readChunk = async () => { throw new Error('Lesefehler'); };
    const { changed, chunk } = await visit(store);
    store.readChunk = read;
    expect(chunk.locked).toBe(true);
    expect(changed).toBe(false);
    expect(await stored(store)).toEqual(before);
  });

  it('einmaliger Lesefehler wird durch erneutes Lesen überbrückt', async () => {
    const store = await storeWithBuilding();
    const read = store.readChunk.bind(store);
    let fail = true;
    store.readChunk = async (...a) => {
      if (fail) { fail = false; throw new Error('Lesefehler'); }
      return read(...a);
    };
    const { chunk } = await visit(store);
    expect(chunk.locked).toBe(false);
  });

  it.each([
    ['unbekanntes Format', (d: any) => { d.format = 99; }],
    ['unbekannter Block', (d: any) => { d.palette[0] = 'voxel:aus_der_zukunft'; }],
  ])('%s: gesperrt und unverändert', async (_name, damage) => {
    const store = await storeWithBuilding();
    const rec = (await store.readChunk('b9', 0, 0))!;
    damage(rec.data);
    await store.write('b9', (await store.readMeta('b9'))!, [rec]);
    const { changed, chunk } = await visit(store);
    expect(chunk.locked).toBe(true);
    expect(changed).toBe(false);
    expect(await stored(store)).toEqual(rec.data);
  });
});
