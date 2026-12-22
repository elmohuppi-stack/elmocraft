import type { EntityKind } from './BlockEntities';

/**
 * Alle Änderungen an der Welt durch Gameplay laufen als Command (siehe docs/FEATURE-IDEEN.md, A1).
 * Neue Befehle werden hier ergänzt und in World.applyCommand verarbeitet.
 */
export type WorldCommand = {
  kind: 'setBlock';
  x: number;
  y: number;
  z: number;
  id: number;
  /** Zustandsbyte der Zelle (D5); fehlt es, gilt 0. */
  state?: number;
  /** Block-Entity, die nach dem Setzen angelegt wird (z. B. Ofen oder Truhe). */
  entity?: EntityKind | null;
};

/** Wird nach jedem Command aufgerufen, auch wenn er nicht angewendet werden konnte (`applied` = false). */
export type CommandListener = (cmd: WorldCommand, applied: boolean) => void;
