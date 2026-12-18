import { describe, expect, it } from 'vitest';
import { findCraft, resultOf } from '../../src/crafting/Recipes';
import { item, makeStack } from '../../src/items/Items';

describe('Fackel-Rezept', () => {
  it('Kohle über Stock ergibt vier Fackeln im 2×2-Raster', () => {
    const cells = [makeStack('voxel:coal'), null, makeStack('voxel:stick'), null];
    const r = findCraft(cells, 2);
    expect(r).not.toBeNull();
    expect(resultOf(r!)).toMatchObject({ key: 'voxel:torch', count: 4 });
  });

  it('Die Fackel ist als platzierbares Item registriert', () => {
    expect(item('voxel:torch').placesBlock).toBeDefined();
  });
});
