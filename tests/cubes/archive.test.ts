import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { exportCubeWorld, importCubeWorld } from '../../src/cubes/archive';
import { CUBE_GENERATOR, shapeOfId, toSaved, worldId } from '../../src/cubes/save';
import { MemoryCubeStore } from '../../src/cubes/store';
import { cubeIndex, CUBE_CELLS, instantiateCubes } from '../../src/kern/cube';
import type { WorldMeta } from '../../src/persistence/SaveStore';

const kern = await instantiateCubes(readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url)));
const shape = { seed: 77n, form: 'klein' as const, sizeX: 8192, sizeZ: 8192 };
const meta: WorldMeta = {
  seed: 'abc', name: 'Meine Welt', generatorVersion: 6, cubeGenerator: CUBE_GENERATOR, savedAt: 1, dayTime: 0.5, player: null,
};

async function world() {
  const store = new MemoryCubeStore();
  const cells = new Uint32Array(CUBE_CELLS);
  cells[cubeIndex(1, 2, 3)] = BlockType.STONE;
  const id = worldId(shape, 'meine-welt-abc123');
  await store.writeWorld(id, meta, [['-1,2,3', toSaved(kern, { cells, placed: new Set([cubeIndex(1, 2, 3)]), entities: new Map() })]]);
  return { store, id };
}

describe('Welt-ID', () => {
  it('unterscheidet Welten mit gleichem Seed und bleibt lesbar (B14)', () => {
    expect(worldId(shape, 'a')).not.toBe(worldId(shape, 'b'));
    expect(shapeOfId(worldId(shape, 'a'))).toEqual({ seed: 77n, form: 'klein', size: '8192x8192' });
    expect(shapeOfId(worldId(shape))).toEqual({ seed: 77n, form: 'klein', size: '8192x8192' });
    expect(shapeOfId('alte-welt')).toBeNull();
  });
});

describe('Export und Import einer Würfelwelt (B17)', () => {
  it('legt aus der Datei eine zweite, gleiche Welt an', async () => {
    const { store, id } = await world();
    const copy = await importCubeWorld(store, kern, await exportCubeWorld(store, id));
    expect(copy.id).not.toBe(id);
    expect(copy.name).toBe('Meine Welt (Import)');
    expect(shapeOfId(copy.id)).toEqual(shapeOfId(id));
    expect(await store.readCubes(copy.id)).toEqual(await store.readCubes(id));
    expect((await store.readMeta(copy.id))?.seed).toBe('abc');
  });

  it('schreibt bei Unlesbarem nichts', async () => {
    const { store, id } = await world();
    const good = JSON.parse(await exportCubeWorld(store, id));
    const bad = [
      { ...good, format: 'elmocraft-world' },
      { ...good, meta: { ...good.meta, cubeGenerator: CUBE_GENERATOR + 1 } },
      { ...good, shape: { ...good.shape, sizeX: 5 } },
      { ...good, cubes: [['0,0', good.cubes[0][1]]] },
      { ...good, cubes: [good.cubes[0], ['0,0,0', { ...good.cubes[0][1], data: 'AAAA' }]] },
    ];
    for (const b of bad) await expect(importCubeWorld(store, kern, JSON.stringify(b))).rejects.toThrow();
    expect(await store.listWorlds()).toHaveLength(1);
  });
});

describe('Ausgelieferter Server (B18)', () => {
  it('lässt den Weltkern immer neu prüfen', () => {
    const conf = readFileSync(new URL('../../deploy/nginx-container.conf', import.meta.url), 'utf8');
    expect(conf).toMatch(/location ~\* \\\.wasm\$ \{\s+add_header Cache-Control "no-cache" always;/);
  });
});
