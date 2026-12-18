import { BlockType } from '../blocks/BlockTypes';
import { START_TIME } from '../world/DayCycle';

/** Position eines Betts (Block-Koordinaten). */
export type BedPos = [number, number, number];

/** Unter diesem Tageslicht ist Nacht und man darf schlafen. */
export const SLEEP_DAYLIGHT = 0.5;
/** Kein Gegner in diesem Umkreis (in Blöcken), sonst ist das Schlafen gesperrt. */
export const SLEEP_SAFE_RADIUS = 24;

/** Grund, warum man jetzt nicht schlafen kann, oder null wenn es geht. */
export function sleepBlocker(daylight: number, hostileNearby: boolean): string | null {
  if (daylight >= SLEEP_DAYLIGHT) return 'Schlafen geht nur nachts';
  if (hostileNearby) return 'Zu gefährlich zum Schlafen – ein Gegner ist in der Nähe';
  return null;
}

/** Tageszeit nach dem Schlafen: der Morgen. */
export const MORNING_TIME = START_TIME;

/**
 * Stelle, an der man nach dem Tod erscheint: auf dem Bett. Gibt null zurück, wenn kein Bett gesetzt ist
 * oder dort kein Bett (mehr) steht. Ist der Chunk nicht geladen, liefert `blockAt` Luft, also null.
 */
export function bedSpawnPoint(bed: BedPos | null, blockAt: (x: number, y: number, z: number) => number): [number, number, number] | null {
  if (!bed) return null;
  const [x, y, z] = bed;
  if (blockAt(x, y, z) !== BlockType.BED) return null;
  return [x + 0.5, y + 1, z + 0.5];
}

/** Liest eine gespeicherte Bettposition; alles Ungültige ergibt null. */
export function parseBed(value: unknown): BedPos | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  if (!value.every((v) => typeof v === 'number' && Number.isInteger(v))) return null;
  return [value[0], value[1], value[2]];
}
