import { CHUNK_SIZE } from '../core/Config';

/**
 * Topologieschicht der Welt (siehe docs/RICHTUNG.md, „Form der Welt“). Alle Abfragen, die am
 * Weltrand umbrechen, laufen über diese Klasse: Umbruch, kürzester Weg, Chunk-Schlüssel.
 *
 * Form: heute nur der Torus. X und Z wiederholen sich, jede Richtung mit eigenem Umfang (R6).
 * Ein Block ist 1 m (R7). Die Transformation für Kleinsche Flasche und projektive Ebene (Schritt 8)
 * kommt später dazu; die Aufrufer rechnen bis dahin nie selbst mit dem Weltrand.
 */
export class Torus {
  readonly kind = 'torus' as const;
  readonly chunksX: number;
  readonly chunksZ: number;

  /** `sizeX` und `sizeZ` in Blöcken. Beide müssen sich in ganze Chunks teilen lassen. */
  constructor(readonly sizeX: number, readonly sizeZ: number) {
    if (!(sizeX > 0) || !(sizeZ > 0)) throw new Error(`Weltumfang muss positiv sein: ${sizeX} × ${sizeZ}`);
    if (sizeX % CHUNK_SIZE !== 0 || sizeZ % CHUNK_SIZE !== 0) {
      throw new Error(`Weltumfang ${sizeX} × ${sizeZ} teilt sich nicht in Chunks der Größe ${CHUNK_SIZE}`);
    }
    this.chunksX = sizeX / CHUNK_SIZE;
    this.chunksZ = sizeZ / CHUNK_SIZE;
  }

  wrapX(v: number): number { return wrapIn(v, this.sizeX); }
  wrapZ(v: number): number { return wrapIn(v, this.sizeZ); }

  /** Kürzester Weg auf X mit Vorzeichen, Ergebnis in (−size/2, size/2]. */
  deltaX(from: number, to: number): number { return shortestTo(from, to, this.sizeX); }
  deltaZ(from: number, to: number): number { return shortestTo(from, to, this.sizeZ); }

  /** Dasselbe in der Nähe von `ref`: `x` so verschoben, dass man direkt damit rechnen kann. */
  nearX(ref: number, x: number): number { return ref + this.deltaX(ref, x); }
  nearZ(ref: number, z: number): number { return ref + this.deltaZ(ref, z); }

  wrapChunkX(cx: number): number { return wrapIn(cx, this.chunksX); }
  wrapChunkZ(cz: number): number { return wrapIn(cz, this.chunksZ); }

  /** Kürzester Weg zwischen zwei Chunk-Koordinaten. */
  chunkDeltaX(from: number, to: number): number { return shortestTo(from, to, this.chunksX); }
  chunkDeltaZ(from: number, to: number): number { return shortestTo(from, to, this.chunksZ); }

  /**
   * Eindeutiger Schlüssel eines Chunks: Chunks, die um eine Welt-Länge verschoben sind, bekommen
   * denselben Schlüssel. Bei 2²² Blöcken je Richtung bleibt der Schlüssel unter 2³⁶.
   */
  chunkKey(cx: number, cz: number): number {
    return this.wrapChunkX(cx) * this.chunksZ + this.wrapChunkZ(cz);
  }
}

export function wrapIn(v: number, size: number): number {
  const r = v % size;
  return r < 0 ? r + size : r;
}

function shortestTo(from: number, to: number, size: number): number {
  let d = wrapIn(to - from, size);
  if (d > size / 2) d -= size;
  return d;
}

/** Umfang der Standardwelt in Blöcken je Richtung: 2²² (R6). */
export const WORLD_BLOCKS = 1 << 22;

/**
 * Ohne Umbruch: die Würfelwelt rechnet mit Koordinaten, die einfach weiterlaufen, und sagt selbst, was hinter
 * einem Rand liegt (cubes/form.ts). Chunk-Schlüssel braucht sie nicht.
 */
export class Unbounded extends Torus {
  constructor() {
    super(WORLD_BLOCKS, WORLD_BLOCKS);
  }
  override wrapX(v: number): number { return v; }
  override wrapZ(v: number): number { return v; }
  override deltaX(from: number, to: number): number { return to - from; }
  override deltaZ(from: number, to: number): number { return to - from; }
}


/**
 * Die Welt, die gerade gespielt wird. Eine Seite lädt genau eine Welt, deshalb genügt eine
 * aktive Topologie. Sie wird vor dem Erzeugen der Welt gesetzt (`configureWorld`).
 */
let active = new Torus(WORLD_BLOCKS, WORLD_BLOCKS);

export function configureWorld(t: Torus): void {
  active = t;
}

export function world(): Torus {
  return active;
}

export const wrapX = (v: number) => active.wrapX(v);
export const wrapZ = (v: number) => active.wrapZ(v);
export const deltaX = (from: number, to: number) => active.deltaX(from, to);
export const deltaZ = (from: number, to: number) => active.deltaZ(from, to);
export const nearX = (ref: number, x: number) => active.nearX(ref, x);
export const nearZ = (ref: number, z: number) => active.nearZ(ref, z);
export const wrapChunkX = (cx: number) => active.wrapChunkX(cx);
export const wrapChunkZ = (cz: number) => active.wrapChunkZ(cz);
export const chunkDeltaX = (a: number, b: number) => active.chunkDeltaX(a, b);
export const chunkDeltaZ = (a: number, b: number) => active.chunkDeltaZ(a, b);
export const chunkKey = (cx: number, cz: number) => active.chunkKey(cx, cz);
