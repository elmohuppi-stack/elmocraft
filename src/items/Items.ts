import { BlockRegistry, blockKey, isPlaceable, type ToolKind } from '../blocks/BlockRegistry';
import type { BlockType } from '../blocks/BlockTypes';

export interface ToolProps {
  kind: ToolKind;
  tier: number; // Holz 1, Stein 2, Eisen 3
  speed: number; // Divisor der Abbauzeit bei passender Werkzeugart
  durability: number; // Abnutzung bis zum Bruch
}

export interface ItemDefinition {
  key: string; // z. B. 'voxel:iron_pickaxe'
  name: string;
  maxStack: number;
  placesBlock?: BlockType;
  tool?: ToolProps;
  label: string; // Kurzbeschriftung im Slot, wenn kein Block-Icon existiert
  color: string;
  food?: number; // Hunger-Punkte, die das Essen stillt
  /** Waffe: Schaden je Schlag auf ein Tier oder einen Gegner, Haltbarkeit in Schlägen. */
  weapon?: { damage: number; durability: number };
}

/** Ein Stapel im Inventar. `durability` gibt es nur bei Werkzeugen. */
export interface ItemStack {
  key: string;
  count: number;
  durability?: number;
}

const ITEMS = new Map<string, ItemDefinition>();

function register(def: ItemDefinition): void {
  if (ITEMS.has(def.key)) throw new Error(`Item-Schlüssel doppelt vergeben: ${def.key}`);
  ITEMS.set(def.key, def);
}

// Blöcke, die man platzieren kann, sind automatisch auch Items.
for (const b of BlockRegistry.all()) {
  if (!isPlaceable(b.id)) continue;
  register({ key: blockKey(b.id), name: b.name, maxStack: 64, placesBlock: b.id, label: '', color: '' });
}

register({ key: 'voxel:stick', name: 'Stock', maxStack: 64, label: 'St', color: '#8a6a3c' });
register({ key: 'voxel:coal', name: 'Kohle', maxStack: 64, label: 'Ko', color: '#2e2e33' });
register({ key: 'voxel:iron_ingot', name: 'Eisenbarren', maxStack: 64, label: 'Ei', color: '#d4d4da' });
register({ key: 'voxel:apple', name: 'Apfel', maxStack: 64, label: 'Ap', color: '#c8322e', food: 4 });
register({ key: 'voxel:raw_meat', name: 'Rohes Fleisch', maxStack: 64, label: 'Ro', color: '#e07a7a', food: 2 });
register({ key: 'voxel:cooked_meat', name: 'Gebratenes Fleisch', maxStack: 64, label: 'Ge', color: '#8a4a20', food: 8 });
register({ key: 'voxel:wool', name: 'Wolle', maxStack: 64, label: 'Wo', color: '#f2f2ee' });

const MATERIAL_TIERS = [
  { id: 'wood', name: 'Holz', tier: 1, speed: 2, durability: 60, color: '#b8925c' },
  { id: 'stone', name: 'Stein', tier: 2, speed: 4, durability: 132, color: '#8e8e96' },
  { id: 'iron', name: 'Eisen', tier: 3, speed: 6, durability: 251, color: '#e2e2e8' },
] as const;

/** Schaden je Schwert-Stufe. Mit bloßer Hand sind es 1 Punkt. */
const SWORD_DAMAGE: Record<(typeof MATERIAL_TIERS)[number]['id'], number> = { wood: 4, stone: 5, iron: 7 };

const TOOL_KINDS = [
  { kind: 'pickaxe', name: 'Spitzhacke', label: 'Sp' },
  { kind: 'axe', name: 'Axt', label: 'Ax' },
  { kind: 'shovel', name: 'Schaufel', label: 'Sc' },
] as const;

for (const m of MATERIAL_TIERS) {
  for (const t of TOOL_KINDS) {
    register({
      key: `voxel:${m.id}_${t.kind}`,
      name: `${m.name}-${t.name}`,
      maxStack: 1,
      tool: { kind: t.kind, tier: m.tier, speed: m.speed, durability: m.durability },
      label: t.label,
      color: m.color,
    });
  }
  register({
    key: `voxel:${m.id}_sword`,
    name: `${m.name}-Schwert`,
    maxStack: 1,
    weapon: { damage: SWORD_DAMAGE[m.id], durability: m.durability },
    label: 'Sw',
    color: m.color,
  });
}

/** Brennzeit in Sekunden je Brennstoff im Ofen. */
export const FUEL_TIME: Record<string, number> = {
  'voxel:coal': 80,
  'voxel:planks': 15,
  'voxel:wood': 15,
  'voxel:stick': 5,
};

/** Brennzeit eines Items in Sekunden, 0 wenn es nicht brennt. */
export function fuelTime(key: string): number {
  return FUEL_TIME[key] ?? 0;
}

/** Gibt es ein Item mit diesem Schlüssel in dieser Version? (Für Spielstände.) */
export function hasItem(key: string): boolean {
  return ITEMS.has(key);
}

/** Liefert die Definition eines Items; unbekannte Schlüssel sind ein Programmierfehler. */
export function item(key: string): ItemDefinition {
  const def = ITEMS.get(key);
  if (!def) throw new Error(`Unbekanntes Item: ${key}`);
  return def;
}

export const ITEM_LIST: readonly ItemDefinition[] = [...ITEMS.values()];

/** Schaden eines Schlags mit diesem Item, 0 wenn es keine Waffe ist. */
export function attackDamage(key: string): number {
  return ITEMS.get(key)?.weapon?.damage ?? 0;
}

/** Hunger-Punkte eines Items, 0 wenn es nicht essbar ist. */
export function foodPoints(key: string): number {
  return ITEMS.get(key)?.food ?? 0;
}

/** Neuer Stapel; Werkzeuge und Waffen bekommen volle Haltbarkeit. */
export function makeStack(key: string, count = 1, durability?: number): ItemStack {
  const def = item(key);
  const s: ItemStack = { key, count };
  const wear = def.tool?.durability ?? def.weapon?.durability;
  if (wear !== undefined) s.durability = durability ?? wear;
  return s;
}
