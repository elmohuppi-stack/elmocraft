import type { EntityKind } from './BlockEntities';
import type { ItemStack } from '../items/Items';

/**
 * Alle Änderungen an der Welt durch Gameplay laufen als Command (siehe docs/FEATURE-IDEEN.md, A1).
 * Neue Befehle werden hier ergänzt und in World.applyCommand verarbeitet.
 */
export type WorldCommand =
  | SetBlockCommand
  | SetSlotCommand
  | EnsureEntityCommand
  | TickFurnaceCommand;

export interface SetBlockCommand {
  kind: 'setBlock';
  x: number;
  y: number;
  z: number;
  id: number;
  /** Zustandsbyte der Zelle (D5); fehlt es, gilt 0. */
  state?: number;
  /** Block-Entity, die nach dem Setzen angelegt wird (z. B. Ofen oder Truhe). */
  entity?: EntityKind | null;
}

/** Schreibt einen Platz einer Block-Entity (Truhe, Ofen). Idempotent: der neue Inhalt steht im Command. */
export interface SetSlotCommand {
  kind: 'setSlot';
  x: number;
  y: number;
  z: number;
  slot: number;
  stack: ItemStack | null;
}

/** Legt eine Block-Entity an, falls keine da ist. Bestehende bleiben unverändert. */
export interface EnsureEntityCommand {
  kind: 'ensureEntity';
  x: number;
  y: number;
  z: number;
  entity: EntityKind;
}

/** Ein Simulationsschritt eines Ofens. `dt` in Sekunden, meist ein Tick. */
export interface TickFurnaceCommand {
  kind: 'tickFurnace';
  x: number;
  y: number;
  z: number;
  dt: number;
}

/** Wird nach jedem Command aufgerufen, auch wenn er nicht angewendet werden konnte (`applied` = false). */
export type CommandListener = (cmd: WorldCommand, applied: boolean) => void;
