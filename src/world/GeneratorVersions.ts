import type { Noise } from './Noise';
import { reliefAt, type Relief } from './Relief';
import { reliefAtV5 } from './legacy/ReliefV5';

/** Geländefunktion einer Generatorversion. */
export type ReliefFn = (n: Noise, seed: number, wx: number, wz: number, base: number) => Relief;

/**
 * Geländefunktion je Generatorversion (siehe docs/ROADMAP.md, D4). Veröffentlichte Versionen bleiben
 * hier eingefroren, damit Chunks, die mit einer älteren Version erzeugt wurden, unverändert wieder
 * entstehen. Eine neue Version bekommt einen neuen Eintrag; GENERATOR_VERSION zeigt auf die aktuelle.
 */
export const RELIEF_BY_VERSION: Record<number, ReliefFn> = {
  5: reliefAtV5,
  // Version 6: Gipfel streuen wirklich (B1), Potenzen ohne Math.pow/hypot (B2)
  6: reliefAt,
};

/** Geländefunktion einer Version. Unbekannte Versionen sind ein Fehler, sie würden die Welt verändern. */
export function reliefFor(version: number): ReliefFn {
  const f = RELIEF_BY_VERSION[version];
  if (!f) throw new Error(`Unbekannte Generatorversion ${version}`);
  return f;
}
