import { CHUNK_SIZE } from '../core/Config';

/**
 * Torus-Geometrie der Welt (siehe docs/RICHTUNG.md, R2, R6, R7). X und Z wiederholen sich nach
 * `WORLD_BLOCKS` Blöcken. Die Funktionen nehmen die Größe als Parameter, damit Tests kleine Welten
 * nutzen können. Alles hier ist reine Rechnung, ohne Zustand.
 */

/** Umfang der Welt in Blöcken je Richtung: 2²², bei 1 m je Block etwa 4 194 km (R6, R7). */
export const WORLD_BLOCKS = 2 ** 22;

/** Ergebnis in [0, size): Umbruch am Rand der Welt, auch für negative Werte. */
export function wrap(v: number, size: number = WORLD_BLOCKS): number {
  const r = v % size;
  return r < 0 ? r + size : r;
}

/**
 * Kürzester Weg von `from` nach `to` auf dem Torus, mit Vorzeichen. Ergebnis in (−size/2, size/2].
 * Für Abstände, Blickrichtung und die Lage von Objekten, die über den Rand reichen.
 */
export function shortestDelta(from: number, to: number, size: number = WORLD_BLOCKS): number {
  let d = wrap(to - from, size);
  if (d > size / 2) d -= size;
  return d;
}

/** Anzahl der Chunks je Richtung. Die Welt muss sich in ganze Chunks teilen lassen. */
export function chunksPerSide(size: number = WORLD_BLOCKS): number {
  if (size % CHUNK_SIZE !== 0) throw new Error(`Weltumfang ${size} teilt sich nicht in Chunks der Größe ${CHUNK_SIZE}`);
  return size / CHUNK_SIZE;
}

/** Chunk-Koordinate auf dem Torus, in [0, chunksPerSide). */
export function wrapChunk(cx: number, size: number = WORLD_BLOCKS): number {
  return wrap(cx, chunksPerSide(size));
}

/**
 * Eindeutiger Schlüssel eines Chunks. Chunks, die sich um eine Welt-Länge unterscheiden, bekommen
 * denselben Schlüssel, denn sie sind dieselbe Stelle. Bei 2²² Blöcken ergibt das Schlüssel bis 2³⁶,
 * also sicher innerhalb einer ganzen Zahl in JavaScript.
 */
export function torusChunkKey(cx: number, cz: number, size: number = WORLD_BLOCKS): number {
  const n = chunksPerSide(size);
  return wrap(cx, n) * n + wrap(cz, n);
}

/**
 * `x` so verschoben, dass es direkt mit `ref` gerechnet werden kann, ohne den Umbruch zu beachten.
 * Derselbe Punkt auf dem Torus, aber in der Nähe von `ref` (kann außerhalb von [0, size) liegen).
 */
export function nearTo(ref: number, x: number, size: number = WORLD_BLOCKS): number {
  return ref + shortestDelta(ref, x, size);
}
