import { hasItem, item, type ItemStack } from '../items/Items';

/** Namen der Rüstungsplätze, in der Reihenfolge der Slot-Nummern. */
export const ARMOR_SLOT_NAMES = ['Kopf', 'Brust', 'Beine', 'Füße'] as const;
/** Je Schutzpunkt wird so viel Schaden abgehalten. */
export const REDUCTION_PER_POINT = 0.04;
/** Höchstwert der Schadensminderung. */
export const MAX_REDUCTION = 0.8;

/** Rüstungsplatz eines Items, null wenn es keine Rüstung ist. */
export function armorSlotOf(key: string): number | null {
  if (!hasItem(key)) return null;
  return item(key).armor?.slot ?? null;
}

/** Summe der Schutzpunkte aller angelegten Rüstungsteile. */
export function protectionOf(slots: readonly (ItemStack | null)[]): number {
  let sum = 0;
  for (const s of slots) if (s) sum += item(s.key).armor?.protection ?? 0;
  return sum;
}

/** Schaden nach Abzug der Rüstung. */
export function damageAfterArmor(amount: number, points: number): number {
  const reduction = Math.min(MAX_REDUCTION, points * REDUCTION_PER_POINT);
  return amount * (1 - reduction);
}
