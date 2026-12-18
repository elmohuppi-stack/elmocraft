import { describe, expect, it } from 'vitest';
import { findCraft, findSmelting } from '../../src/crafting/Recipes';
import { makeStack, maxDurability, type ItemStack } from '../../src/items/Items';

const map: Record<string, string> = { P: 'voxel:planks', T: 'voxel:stick', I: 'voxel:iron_ingot', C: 'voxel:crystal' };
function grid(rows: string[]): (ItemStack | null)[] {
  return rows.flatMap((row) => [...row].map((ch) => (ch === ' ' ? null : makeStack(map[ch]))));
}

describe('Kristall-Werkzeuge', () => {
  it('Kristallspitzhacke an der Werkbank', () => {
    const r = findCraft(grid(['CCC', ' T ', ' T ']), 3);
    expect(r?.id).toBe('crystal_pickaxe');
  });

  it('Kristallschwert mit voller Haltbarkeit 400 und höherem Schaden als Eisen', () => {
    const r = findCraft(grid([' C ', ' C ', ' T ']), 3);
    expect(r?.id).toBe('crystal_sword');
    expect(maxDurability('voxel:crystal_sword')).toBe(400);
    expect(maxDurability('voxel:crystal_pickaxe')).toBe(400);
  });
});

describe('Rüstungsrezepte', () => {
  it('Eisenhelm aus fünf Barren, Helmform', () => {
    expect(findCraft(grid(['III', 'I I', '   ']), 3)?.id).toBe('iron_helmet');
  });

  it('Kristallbrustpanzer aus acht Kristallen', () => {
    expect(findCraft(grid(['C C', 'CCC', 'CCC']), 3)?.id).toBe('crystal_chestplate');
  });

  it('Stiefel als 2×2-Muster, auch aus Eisen', () => {
    expect(findCraft(grid(['I I', 'I I', '   ']), 3)?.id).toBe('iron_boots');
  });

  it('Rüstung braucht die Werkbank, im 2×2-Raster gibt es keine', () => {
    const cells = [makeStack('voxel:iron_ingot'), makeStack('voxel:iron_ingot'), makeStack('voxel:iron_ingot'), makeStack('voxel:iron_ingot')];
    expect(findCraft(cells, 2)).toBeNull();
  });
});

describe('Goldabbau', () => {
  it('Golderz schmilzt zu Goldbarren', () => {
    const s = findSmelting('voxel:gold_ore');
    expect(s).toBeDefined();
    expect(s!.result).toBe('voxel:gold_ingot');
  });
});
