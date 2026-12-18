import { describe, expect, it } from 'vitest';
import { findCraft, resultOf } from '../../src/crafting/Recipes';
import { attackDamage, hasItem, makeStack, type ItemStack } from '../../src/items/Items';

const s = (key: string): ItemStack => makeStack(key);
const map: Record<string, string> = {
  P: 'voxel:planks', T: 'voxel:stick', I: 'voxel:iron_ingot', S: 'voxel:stone', W: 'voxel:wool',
};
/** 3×3-Raster aus Zeichen; ' ' = leer. */
function grid(rows: string[]): (ItemStack | null)[] {
  return rows.flatMap((row) => [...row].map((ch) => (ch === ' ' ? null : s(map[ch]))));
}

describe('Schwerter', () => {
  it('Holzschwert: zwei Bretter übereinander und ein Stock an der Werkbank', () => {
    expect(findCraft(grid([' P ', ' P ', ' T ']), 3)?.id).toBe('wood_sword');
  });

  it('Eisenschwert aus Barren und Stock', () => {
    const r = findCraft(grid([' I ', ' I ', ' T ']), 3);
    expect(r?.id).toBe('iron_sword');
    expect(resultOf(r!).key).toBe('voxel:iron_sword');
  });

  it('Schwerter brauchen die Werkbank', () => {
    // Im 2×2-Inventarraster gibt es kein Schwert-Rezept
    expect(findCraft([s('voxel:planks'), s('voxel:planks'), s('voxel:stick'), null], 2)).toBeNull();
  });

  it('Schaden steigt mit dem Material, Fäuste und Werkzeuge sind keine Waffen', () => {
    expect(attackDamage('voxel:wood_sword')).toBeLessThan(attackDamage('voxel:stone_sword'));
    expect(attackDamage('voxel:stone_sword')).toBeLessThan(attackDamage('voxel:iron_sword'));
    expect(attackDamage('voxel:iron_pickaxe')).toBe(0);
    expect(attackDamage('voxel:stone')).toBe(0);
  });

  it('ein Schwert startet mit voller Haltbarkeit', () => {
    expect(makeStack('voxel:iron_sword').durability).toBe(251);
  });
});

describe('Bett', () => {
  it('drei Wolle über drei Bretter an der Werkbank', () => {
    expect(findCraft(grid(['WWW', 'PPP', '   ']), 3)?.id).toBe('bed');
  });

  it('Bett ist als Item und Block vorhanden', () => {
    expect(hasItem('voxel:bed')).toBe(true);
    expect(hasItem('voxel:wool')).toBe(true);
  });
});
