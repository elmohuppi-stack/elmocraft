import { describe, expect, it } from 'vitest';
import { canonical, cubeNear } from '../../src/cubes/form';
import { MemoryCubeStore } from '../../src/cubes/store';
import type { SavedCube } from '../../src/persistence/cubeStorage';
import type { WorldMeta } from '../../src/persistence/SaveStore';

describe('Welche gespeicherten Würfel in der Nähe liegen (K28)', () => {
  it.each(['torus', 'klein', 'projective'] as const)('%s: jedes Abbild in Reichweite zählt', (form) => {
    const n = 64;
    for (const [px, pz] of [[0, 0], [70, -5], [-40, 100]]) {
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const c = canonical(form, px + dx, pz + dz, n, n);
        expect(cubeNear(form, c.x, c.z, px, pz, n, n, 3)).toBe(true);
      }
    }
    expect(cubeNear(form, 32, 32, 0, 0, n, n, 3)).toBe(false);
  });

  it('der Speicher gibt Schlüssel und einzelne Würfel heraus', async () => {
    const store = new MemoryCubeStore();
    const cube = { format: 2, palette: [], data: new Uint8Array([1]), entities: [], placed: [] } satisfies SavedCube;
    await store.writeWorld('w', {} as WorldMeta, [['0,0,0', cube], ['1,0,0', cube]]);
    expect(await store.readCubeKeys('w')).toEqual(['0,0,0', '1,0,0']);
    expect([...(await store.readCubes('w', ['1,0,0', '9,9,9'])).keys()]).toEqual(['1,0,0']);
  });
});
