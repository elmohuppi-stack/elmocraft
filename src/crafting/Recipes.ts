import { makeStack, type ItemStack } from '../items/Items';
import type { ItemContainer } from '../inventory/ItemContainer';

/**
 * Rezepte als Daten. `hand` = 2×2-Raster im Inventar, `workbench` = 3×3 an der Werkbank.
 * Ein 2×2-Rezept funktioniert auch im 3×3-Raster, ein Werkbank-Rezept nicht im 2×2-Raster.
 */
export type Station = 'hand' | 'workbench';

interface RecipeBase {
  id: string;
  station: Station;
  result: { key: string; count: number };
}

export interface ShapedRecipe extends RecipeBase {
  kind: 'shaped';
  pattern: string[]; // Zeichen je Zelle, ' ' = leer; wird auf die Bounding-Box zugeschnitten
  keys: Record<string, string>; // Zeichen -> Item-Schlüssel
}

export interface ShapelessRecipe extends RecipeBase {
  kind: 'shapeless';
  ingredients: string[]; // jede Zutat belegt genau eine Zelle, Reihenfolge egal
}

export type Recipe = ShapedRecipe | ShapelessRecipe;

export interface SmeltRecipe {
  input: string;
  result: string;
  time: number; // Sekunden Kochzeit
}

const v = (name: string) => `voxel:${name}`;

/** Schneidet leere Ränder ab, damit Muster unabhängig von ihrer Position passen. */
function trim(pattern: string[]): string[] {
  let minR = Infinity, maxR = -1, minC = Infinity, maxC = -1;
  pattern.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === ' ') return;
      minR = Math.min(minR, r); maxR = Math.max(maxR, r);
      minC = Math.min(minC, c); maxC = Math.max(maxC, c);
    });
  });
  const width = maxC - minC + 1;
  return pattern.slice(minR, maxR + 1).map((row) => row.slice(minC, maxC + 1).padEnd(width, ' '));
}

const shaped = (
  id: string, station: Station, pattern: string[], keys: Record<string, string>,
  result: string, count = 1,
): ShapedRecipe => ({ id, kind: 'shaped', station, pattern: trim(pattern), keys, result: { key: result, count } });

const shapeless = (id: string, station: Station, ingredients: string[], result: string, count = 1): ShapelessRecipe =>
  ({ id, kind: 'shapeless', station, ingredients, result: { key: result, count } });

const PLANKS = v('planks');
const STONE = v('stone');
const STICK = v('stick');
const IRON = v('iron_ingot');

const TOOL_MATERIALS = [
  { id: 'wood', material: PLANKS },
  { id: 'stone', material: STONE },
  { id: 'iron', material: IRON },
  { id: 'crystal', material: v('crystal') },
];

export const RECIPES: Recipe[] = [
  shapeless('planks', 'hand', [v('wood')], PLANKS, 4),
  // Jede Holzart der Stämme ergibt Bretter (Phase 0, B3)
  shapeless('planks_birch', 'hand', [v('birch_log')], PLANKS, 4),
  shapeless('planks_spruce', 'hand', [v('spruce_log')], PLANKS, 4),
  shapeless('planks_palm', 'hand', [v('palm_log')], PLANKS, 4),
  shaped('stick', 'hand', ['P', 'P'], { P: PLANKS }, STICK, 4),
  shaped('workbench', 'hand', ['PP', 'PP'], { P: PLANKS }, v('workbench')),
  shaped('chest', 'workbench', ['PPP', 'P P', 'PPP'], { P: PLANKS }, v('chest')),
  shaped('plank_slab', 'hand', ['PPP'], { P: PLANKS }, v('plank_slab'), 6),
  shaped('stairs', 'workbench', ['P  ', 'PP ', 'PPP'], { P: PLANKS }, v('stairs'), 4),
  shaped('door', 'workbench', ['PP', 'PP', 'PP'], { P: PLANKS }, v('door'), 3),
  shapeless('campfire', 'hand', [STICK, STICK, v('coal')], v('campfire')),
  shaped('furnace', 'workbench', ['SSS', 'S S', 'SSS'], { S: STONE }, v('furnace')),
  shaped('torch', 'hand', ['C', 'S'], { C: v('coal'), S: STICK }, v('torch'), 4),
  shaped('bed', 'workbench', ['WWW', 'PPP'], { W: v('wool'), P: PLANKS }, v('bed')),
];

for (const m of TOOL_MATERIALS) {
  const keys = { M: m.material, T: STICK };
  RECIPES.push(
    shaped(`${m.id}_pickaxe`, 'workbench', ['MMM', ' T ', ' T '], keys, v(`${m.id}_pickaxe`)),
    shaped(`${m.id}_axe`, 'workbench', ['MM', 'MT', ' T'], keys, v(`${m.id}_axe`)),
    shaped(`${m.id}_shovel`, 'workbench', ['M', 'T', 'T'], keys, v(`${m.id}_shovel`)),
    shaped(`${m.id}_sword`, 'workbench', ['M', 'M', 'T'], keys, v(`${m.id}_sword`)),
  );
}

/** Rüstung aus Barren bzw. Kristall, je Teil in dieser Reihenfolge: Helm, Brustpanzer, Beinschienen, Stiefel. */
const ARMOR_PATTERNS = [
  ['MMM', 'M M'],
  ['M M', 'MMM', 'MMM'],
  ['MMM', 'M M', 'M M'],
  ['M M', 'M M'],
];
const ARMOR_NAMES = ['helmet', 'chestplate', 'leggings', 'boots'];
for (const m of [{ id: 'iron', material: IRON }, { id: 'crystal', material: v('crystal') }]) {
  ARMOR_PATTERNS.forEach((pattern, i) => {
    RECIPES.push(shaped(`${m.id}_${ARMOR_NAMES[i]}`, 'workbench', pattern, { M: m.material }, v(`${m.id}_${ARMOR_NAMES[i]}`)));
  });
}

export const SMELTING: SmeltRecipe[] = [
  { input: v('iron_ore'), result: IRON, time: 10 },
  { input: v('gold_ore'), result: v('gold_ingot'), time: 10 },
  { input: v('sand'), result: v('glass'), time: 8 },
  { input: v('raw_meat'), result: v('cooked_meat'), time: 10 },
];

/** Prüft, ob das Raster einem Muster entspricht. Die Position im Raster spielt keine Rolle. */
function matchesShaped(r: ShapedRecipe, cells: (ItemStack | null)[], width: number): boolean {
  const height = cells.length / width;
  let minX = width, maxX = -1, minY = height, maxY = -1;
  cells.forEach((s, i) => {
    if (!s) return;
    const x = i % width, y = Math.floor(i / width);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  });
  if (maxX < 0) return false;
  const bw = maxX - minX + 1, bh = maxY - minY + 1;
  if (bw !== r.pattern[0].length || bh !== r.pattern.length) return false;
  for (let row = 0; row < bh; row++) {
    for (let col = 0; col < bw; col++) {
      const ch = r.pattern[row][col];
      const s = cells[(minY + row) * width + minX + col];
      if (ch === ' ') {
        if (s) return false;
      } else if (!s || s.key !== r.keys[ch]) return false;
    }
  }
  // Belegte Zellen außerhalb der Bounding-Box dürfen nicht existieren.
  const filled = cells.filter((s) => s !== null).length;
  const expected = r.pattern.join('').replace(/ /g, '').length;
  return filled === expected;
}

function matchesShapeless(r: ShapelessRecipe, cells: (ItemStack | null)[]): boolean {
  const need = new Map<string, number>();
  for (const k of r.ingredients) need.set(k, (need.get(k) ?? 0) + 1);
  let filled = 0;
  for (const s of cells) {
    if (!s) continue;
    filled++;
    const left = need.get(s.key) ?? 0;
    if (left <= 0) return false;
    need.set(s.key, left - 1);
  }
  return filled === r.ingredients.length;
}

/** Passendes Rezept für ein Raster (2 Spalten = Inventar, 3 = Werkbank). */
export function findCraft(cells: (ItemStack | null)[], width: number): Recipe | null {
  const pool = width === 2 ? RECIPES.filter((r) => r.station === 'hand') : RECIPES;
  for (const r of pool) {
    const ok = r.kind === 'shaped' ? matchesShaped(r, cells, width) : matchesShapeless(r, cells);
    if (ok) return r;
  }
  return null;
}

export function resultOf(r: Recipe): ItemStack {
  return makeStack(r.result.key, r.result.count);
}

/** Verbraucht eine Einheit aus jeder belegten Zelle des Rasters. */
export function consumeGrid(grid: ItemContainer): void {
  for (let i = 0; i < grid.size; i++) if (grid.get(i)) grid.consume(i, 1);
}

export function findSmelting(inputKey: string): SmeltRecipe | undefined {
  return SMELTING.find((s) => s.input === inputKey);
}
