import { describe, expect, it } from 'vitest';
import { findCraft, resultOf } from '../../src/crafting/Recipes';
import { makeStack, type ItemStack } from '../../src/items/Items';
import { FUEL_TIME } from '../../src/items/Items';
import { TREE_WOOD, BlockRegistry, blockKey } from '../../src/blocks/BlockRegistry';

/** Ein einzelnes Holzstück im 2×2-Raster. */
const oneLog = (key: string): (ItemStack | null)[] => [makeStack(key), null, null, null];

describe('Alle Holzarten ergeben Bretter (Phase 0, B3)', () => {
  for (const id of TREE_WOOD) {
    it(`${BlockRegistry.get(id).name} (${blockKey(id)}) wird zu Brettern`, () => {
      const r = findCraft(oneLog(blockKey(id)), 2);
      expect(r).not.toBeNull();
      expect(resultOf(r!).key).toBe('voxel:planks');
      expect(resultOf(r!).count).toBe(4);
    });

    it(`${blockKey(id)} brennt im Ofen`, () => {
      expect(FUEL_TIME[blockKey(id)]).toBeGreaterThan(0);
    });
  }
});
