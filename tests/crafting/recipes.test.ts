import { describe, expect, it } from 'vitest';
import { consumeGrid, findCraft, findSmelting, resultOf, RECIPES } from '../../src/crafting/Recipes';
import { ItemContainer } from '../../src/inventory/ItemContainer';
import { makeStack, type ItemStack } from '../../src/items/Items';

const s = (key: string, count = 1): ItemStack => makeStack(key, count);
const PLANKS = 'voxel:planks';
const STICK = 'voxel:stick';
const STONE = 'voxel:stone';
const IRON = 'voxel:iron_ingot';

/** Baut ein Raster aus einer Zeichenmatrix: P = Bretter, S = Stein, T = Stock, I = Eisenbarren, W = Holz, ' ' = leer. */
function grid(rows: string[]): (ItemStack | null)[] {
  const map: Record<string, string> = { P: PLANKS, S: STONE, T: STICK, I: IRON, W: 'voxel:wood' };
  return rows.flatMap((row) => [...row].map((ch) => (ch === ' ' ? null : s(map[ch]))));
}

describe('Rezepte im 2×2-Inventarraster', () => {
  it('Holz wird zu vier Brettern', () => {
    const r = findCraft(grid(['W ', '  ']), 2);
    expect(r?.id).toBe('planks');
    expect(resultOf(r!).count).toBe(4);
  });

  it('zwei Bretter senkrecht ergeben Stöcke', () => {
    expect(findCraft(grid(['P ', 'P ']), 2)?.id).toBe('stick');
    expect(findCraft(grid([' P', ' P']), 2)?.id).toBe('stick');
  });

  it('Werkzeuge brauchen die Werkbank und sind im 2×2-Raster nicht zu finden', () => {
    expect(findCraft(grid(['PPP', ' T ', ' T ']), 2)).toBeNull();
  });
});

describe('Rezepte an der Werkbank (3×3)', () => {
  it('Holzspitzhacke aus Brettern und Stock', () => {
    expect(findCraft(grid(['PPP', ' T ', ' T ']), 3)?.id).toBe('wood_pickaxe');
  });

  it('fehlt eine Zutat, passt kein Rezept', () => {
    expect(findCraft(grid(['PP ', ' T ', ' T ']), 3)).toBeNull();
  });

  it('Schaufel passt auch verschoben in eine Ecke', () => {
    const cells = grid(['P  ', ' T ', '  T']);
    expect(findCraft(cells, 3)).toBeNull();
    const ok = grid(['  P', '  T', '  T']);
    expect(findCraft(ok, 3)?.id).toBe('wood_shovel');
  });

  it('Eisenspitzhacke aus Barren und Stock', () => {
    expect(findCraft(grid(['III', ' T ', ' T ']), 3)?.id).toBe('iron_pickaxe');
  });

  it('Ofen aus acht Steinen, Truhe aus acht Brettern', () => {
    expect(findCraft(grid(['SSS', 'S S', 'SSS']), 3)?.id).toBe('furnace');
    expect(findCraft(grid(['PPP', 'P P', 'PPP']), 3)?.id).toBe('chest');
  });

  it('ein Ring mit falschem Material ergibt nichts', () => {
    expect(findCraft(grid(['SSS', 'SPS', 'SSS']), 3)).toBeNull();
  });

  it('leeres Raster ergibt nichts', () => {
    expect(findCraft(grid(['   ', '   ', '   ']), 3)).toBeNull();
  });
});

describe('Verbrauch und Ausgabe', () => {
  it('consumeGrid verbraucht eine Einheit je belegter Zelle', () => {
    const g = new ItemContainer(9);
    grid(['PPP', ' T ', ' T ']).forEach((st, i) => st && g.set(i, s(st.key, 2)));
    consumeGrid(g);
    expect(g.countOf(PLANKS)).toBe(3);
    expect(g.countOf(STICK)).toBe(2);
  });

  it('Werkzeug-Ausgabe trägt volle Haltbarkeit', () => {
    const r = findCraft(grid(['PPP', ' T ', ' T ']), 3)!;
    expect(resultOf(r).durability).toBeGreaterThan(0);
  });

  it('jedes Rezept hat ein gültiges Ergebnis', () => {
    expect(RECIPES.length).toBeGreaterThan(10);
    for (const r of RECIPES) expect(() => resultOf(r)).not.toThrow();
  });
});

describe('Schmelzen', () => {
  it('Eisenerz wird zu Eisenbarren, Sand zu Glas', () => {
    expect(findSmelting('voxel:iron_ore')?.result).toBe(IRON);
    expect(findSmelting('voxel:sand')?.result).toBe('voxel:glass');
    expect(findSmelting(STONE)).toBeUndefined();
  });
});
