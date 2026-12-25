import { BlockType } from '../blocks/BlockTypes';
import { ItemContainer } from '../inventory/ItemContainer';
import { fuelTime, item } from '../items/Items';
import { findSmelting } from '../crafting/Recipes';
import type { World } from './World';
import { CHUNK_SIZE } from '../core/Config';

/** Block mit Inhalt. Zustand liegt pro Zelle im Chunk und wird mit dem Chunk gespeichert. */
export type EntityKind = 'chest' | 'furnace';
export type StationKind = 'workbench' | EntityKind;

export interface BlockEntity {
  kind: EntityKind;
  inv: ItemContainer;
  burnLeft: number; // verbleibende Brennzeit (Sekunden)
  burnTotal: number; // Brennzeit des aktuellen Brennstoffs (für die Anzeige)
  cook: number; // Fortschritt des aktuellen Schmelzvorgangs (Sekunden)
}

export const CHEST_SLOTS = 27;
export const FURNACE_IN = 0;
export const FURNACE_FUEL = 1;
export const FURNACE_OUT = 2;

export function entityKindFor(id: number): EntityKind | null {
  if (id === BlockType.CHEST) return 'chest';
  if (id === BlockType.FURNACE) return 'furnace';
  return null;
}

/** Welcher Bildschirm sich beim Rechtsklick auf einen Block öffnet. */
export function stationFor(id: number): StationKind | null {
  if (id === BlockType.WORKBENCH) return 'workbench';
  return entityKindFor(id);
}

export function createEntity(kind: EntityKind): BlockEntity {
  return {
    kind,
    inv: new ItemContainer(kind === 'chest' ? CHEST_SLOTS : 3),
    burnLeft: 0,
    burnTotal: 0,
    cook: 0,
  };
}

/**
 * Ein Simulationsschritt des Ofens. Brennstoff wird nur nachgelegt, wenn etwas zu schmelzen ist
 * und die Ausgabe Platz hat. Ohne Schmelzvorgang kühlt der Fortschritt langsam ab.
 */
export function stepFurnace(e: BlockEntity, dt: number): void {
  const inv = e.inv;
  const input = inv.get(FURNACE_IN);
  const recipe = input ? findSmelting(input.key) : undefined;
  const out = inv.get(FURNACE_OUT);
  const canSmelt = !!recipe && (!out || (out.key === recipe.result && out.count < item(out.key).maxStack));

  if (e.burnLeft > 0) e.burnLeft = Math.max(0, e.burnLeft - dt);
  if (!recipe || !canSmelt) {
    e.cook = Math.max(0, e.cook - dt * 2);
    return;
  }
  if (e.burnLeft <= 0) {
    const fuel = inv.get(FURNACE_FUEL);
    const t = fuel ? fuelTime(fuel.key) : 0;
    if (!fuel || t <= 0) {
      e.cook = Math.max(0, e.cook - dt * 2);
      return;
    }
    inv.consume(FURNACE_FUEL, 1);
    e.burnTotal = t;
    e.burnLeft = t;
  }
  e.cook += dt;
  if (e.cook >= recipe.time) {
    e.cook = 0;
    inv.consume(FURNACE_IN, 1);
    inv.set(FURNACE_OUT, { key: recipe.result, count: (out?.count ?? 0) + 1 });
  }
}

/**
 * Läuft nur über geladene Chunks. Jeder Ofen bekommt einen Tick als Command (`tickFurnace`), damit
 * jede Änderung der Block-Entities über die Command-Schicht läuft.
 */
export function tickBlockEntities(world: World, dt: number): void {
  for (const c of world.chunks.values()) {
    if (c.state !== 'ready' || c.entities.size === 0) continue;
    for (const [index, e] of [...c.entities]) {
      if (e.kind !== 'furnace') continue;
      // Zellenindex in Koordinaten zurückrechnen (gleiche Indizierung wie World.locate)
      const y = Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE));
      const rem = index % (CHUNK_SIZE * CHUNK_SIZE);
      const lz = Math.floor(rem / CHUNK_SIZE), lx = rem % CHUNK_SIZE;
      world.applyCommand({
        kind: 'tickFurnace',
        x: c.cx * CHUNK_SIZE + lx,
        y,
        z: c.cz * CHUNK_SIZE + lz,
        dt,
      });
    }
  }
}
