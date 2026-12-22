import { afterEach, describe, expect, it } from 'vitest';
import { MemorySaveStore } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { Torus, WORLD_BLOCKS, configureWorld, world } from '../../src/world/Torus';
import { World } from '../../src/world/World';

/** Eine Welt mit ungleichem Umfang (R6) wird gespeichert und mit demselben Umfang wiederhergestellt. */
describe('Weltumfang im Spielstand', () => {
  afterEach(() => configureWorld(new Torus(WORLD_BLOCKS, WORLD_BLOCKS)));

  it('speichert Umfang X und Z und stellt beide beim Laden wieder her', async () => {
    const store = new MemorySaveStore();
    configureWorld(new Torus(4096, 512));
    const w1 = new World();
    await new WorldPersistence(w1, store, 'welt', 6).save(null, 0);
    const stored = await store.readMeta('welt');
    expect(stored?.topology).toEqual({ sizeX: 4096, sizeZ: 512 });

    configureWorld(new Torus(WORLD_BLOCKS, WORLD_BLOCKS)); // andere Welt aktiv
    await new WorldPersistence(new World(), store, 'welt', 6).load();
    expect(world().sizeX).toBe(4096);
    expect(world().sizeZ).toBe(512);
  });

  it('Welten ohne Umfang im Spielstand bekommen die Standardwelt', async () => {
    const store = new MemorySaveStore();
    await store.write('alt', { generatorVersion: 6, savedAt: 0, dayTime: 0, player: null }, []);
    configureWorld(new Torus(4096, 512));
    await new WorldPersistence(new World(), store, 'alt', 6).load();
    expect(world().sizeX).toBe(WORLD_BLOCKS);
    expect(world().sizeZ).toBe(WORLD_BLOCKS);
  });
});
