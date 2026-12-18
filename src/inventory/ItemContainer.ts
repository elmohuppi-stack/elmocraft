import { item, type ItemStack } from '../items/Items';

/** Gemeinsamer Container für Inventar, Truhe, Ofen und Crafting-Raster. */
export class ItemContainer {
  readonly slots: (ItemStack | null)[];

  constructor(size: number) {
    this.slots = Array.from({ length: size }, () => null);
  }

  get size(): number {
    return this.slots.length;
  }

  get(i: number): ItemStack | null {
    return this.slots[i] ?? null;
  }

  set(i: number, s: ItemStack | null): void {
    this.slots[i] = s && s.count > 0 ? s : null;
  }

  /**
   * Legt einen Stapel ab: zuerst auf vorhandene Stapel, dann auf leere Plätze.
   * Gibt den Rest zurück, der nicht mehr passte (null, wenn alles Platz fand).
   */
  add(stack: ItemStack): ItemStack | null {
    const max = item(stack.key).maxStack;
    let left = stack.count;
    if (max > 1 && stack.durability === undefined) {
      for (const s of this.slots) {
        if (!s || s.key !== stack.key || s.durability !== undefined) continue;
        const room = max - s.count;
        const move = Math.min(room, left);
        s.count += move;
        left -= move;
        if (left === 0) return null;
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (this.slots[i]) continue;
      const n = Math.min(max, left);
      const s: ItemStack = { key: stack.key, count: n };
      if (stack.durability !== undefined) s.durability = stack.durability;
      this.slots[i] = s;
      left -= n;
    }
    return left > 0 ? { ...stack, count: left } : null;
  }

  /** Prüft ohne Änderung, ob alle Stapel zusammen hineinpassen. */
  canAddAll(stacks: ItemStack[]): boolean {
    const sim = new ItemContainer(this.size);
    this.slots.forEach((s, i) => {
      sim.slots[i] = s ? { ...s } : null;
    });
    return stacks.every((s) => sim.add({ ...s }) === null);
  }

  countOf(key: string): number {
    let n = 0;
    for (const s of this.slots) if (s && s.key === key) n += s.count;
    return n;
  }

  /** Entfernt `n` Einheiten von einem Platz. Gibt false zurück, wenn dort nicht genug liegt. */
  consume(i: number, n = 1): boolean {
    const s = this.slots[i];
    if (!s || s.count < n) return false;
    s.count -= n;
    if (s.count === 0) this.slots[i] = null;
    return true;
  }

  /** Kopien aller belegten Stapel. */
  contents(): ItemStack[] {
    return this.slots.filter((s): s is ItemStack => s !== null).map((s) => ({ ...s }));
  }
}

/** Was der Mauszeiger gerade trägt. */
export interface Cursor {
  stack: ItemStack | null;
}

/** Entscheidet, ob ein Item in einen Platz darf (z. B. nur Brennbares in den Brennstoff-Platz). */
export type Accept = (key: string) => boolean;

const anything: Accept = () => true;

function mergeable(a: ItemStack, b: ItemStack): boolean {
  return a.key === b.key && a.durability === undefined && b.durability === undefined && item(a.key).maxStack > 1;
}

/**
 * Minecraft-artige Slot-Bedienung.
 * Links: aufnehmen, ablegen, stapeln oder tauschen. Rechts: halbe Menge aufnehmen bzw. eins ablegen.
 */
export function clickSlot(c: ItemContainer, i: number, button: number, cursor: Cursor, accept: Accept = anything): void {
  const slot = c.get(i);
  const held = cursor.stack;

  if (button === 0) {
    if (!held) {
      if (slot) {
        cursor.stack = slot;
        c.set(i, null);
      }
      return;
    }
    if (!accept(held.key)) return;
    if (!slot) {
      c.set(i, held);
      cursor.stack = null;
      return;
    }
    if (mergeable(slot, held)) {
      const move = Math.min(item(held.key).maxStack - slot.count, held.count);
      slot.count += move;
      held.count -= move;
      if (held.count <= 0) cursor.stack = null;
      return;
    }
    c.set(i, held);
    cursor.stack = slot;
    return;
  }

  if (button === 2) {
    if (!held) {
      if (slot) {
        const take = Math.ceil(slot.count / 2);
        cursor.stack = { ...slot, count: take };
        c.consume(i, take);
      }
      return;
    }
    if (!accept(held.key)) return;
    if (!slot) {
      c.set(i, { ...held, count: 1 });
      held.count -= 1;
      if (held.count <= 0) cursor.stack = null;
      return;
    }
    if (mergeable(slot, held) && slot.count < item(slot.key).maxStack) {
      slot.count += 1;
      held.count -= 1;
      if (held.count <= 0) cursor.stack = null;
    }
  }
}
