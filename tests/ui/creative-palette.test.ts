import { describe, expect, it } from 'vitest';
import { ITEM_LIST, item, makeStack } from '../../src/items/Items';
import { ItemContainer } from '../../src/inventory/ItemContainer';
import { creativePick } from '../../src/ui/ScreenController';

function palette(): ItemContainer {
  const box = new ItemContainer(ITEM_LIST.length);
  ITEM_LIST.forEach((d, i) => box.set(i, makeStack(d.key, 1)));
  return box;
}

describe('Kreativ-Palette', () => {
  it('die Palette enthält jedes Item genau einmal, auch Werkzeuge, Waffen, Tür und Lagerfeuer', () => {
    const keys = ITEM_LIST.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ['voxel:door', 'voxel:campfire', 'voxel:stairs', 'voxel:iron_pickaxe', 'voxel:cooked_meat']) {
      expect(keys).toContain(k);
    }
  });

  it('Klick nimmt einen vollen Stapel, Rechtsklick eins, Werkzeuge mit voller Haltbarkeit', () => {
    const pal = palette();
    const cursor = { stack: null as ReturnType<typeof makeStack> | null };
    const stone = ITEM_LIST.findIndex((d) => d.key === 'voxel:stone');
    creativePick(pal, stone, 0, cursor);
    expect(cursor.stack).toEqual({ key: 'voxel:stone', count: item('voxel:stone').maxStack });
    cursor.stack = null;
    creativePick(pal, stone, 2, cursor);
    expect(cursor.stack!.count).toBe(1);
    cursor.stack = null;
    const pick = ITEM_LIST.findIndex((d) => d.key === 'voxel:iron_pickaxe');
    creativePick(pal, pick, 0, cursor);
    expect(cursor.stack!.durability).toBeGreaterThan(0);
  });

  it('mit einem Item in der Hand löscht ein Klick in die Palette das Item', () => {
    const pal = palette();
    const cursor = { stack: makeStack('voxel:dirt', 5) };
    creativePick(pal, 0, 0, cursor);
    expect(cursor.stack).toBeNull();
    expect(pal.get(0)!.count).toBe(1); // die Palette selbst ändert sich nie
  });

});
