/**
 * Form und Größe einer Würfelwelt. Die Darstellung läuft über jeden Rand einfach weiter; dahinter liegt
 * wieder die Welt, je nach Form gespiegelt (siehe kern/src/world.rs, dort steht dieselbe Regel).
 */
import { BlockType } from '../blocks/BlockTypes';
import { CUBE_SIZE, cubeIndex } from '../kern/cube';

export const FORMS = [
  { id: 'torus', label: 'Torus' },
  { id: 'klein', label: 'Kleinsche Flasche' },
  { id: 'projective', label: 'Projektive Ebene' },
] as const;
export type FormId = (typeof FORMS)[number]['id'];

export const SIZES = [8192, 65536, 524288, 4194304];
/** Größe neuer Welten (E15): einmal herum etwa 4 Stunden zu Fuß. */
export const DEFAULT_SIZE = 65536;
/** So groß waren neue Welten bis zum 26.12.; gespeicherte Welten ohne Größe in der Adresse sind so groß. */
export const FORMER_DEFAULT_SIZE = 4194304;

export interface WorldShape {
  seed: bigint;
  form: FormId;
  /** Umfang in Blöcken, Vielfaches von 4096. */
  sizeX: number;
  sizeZ: number;
  /** Versuch „hohe Berge“ (`?berge=1`): Berge bis etwa 3000 m, sehr weite Sicht, nichts wird gespeichert. */
  tall?: boolean;
}

/** Form, wie der Kern sie erwartet: ab 8 mit hohen Bergen. */
export const kernForm = (s: WorldShape): number => formNumber(s.form) + (s.tall ? 8 : 0);
/** Ab dieser Höhe erzeugt der Generator nur noch Luft (SKY_TOP in kern/src/terrain.rs). */
export const skyTop = (s: WorldShape): number => (s.tall ? 3840 : 416);

export const formNumber = (f: FormId): number => FORMS.findIndex((x) => x.id === f);

export const validSize = (n: number): boolean => Number.isInteger(n) && n >= 4096 && n <= 4194304 && n % 4096 === 0;

/** Liest `?form=` und `?size=` (eine Zahl oder „8192x65536“). Unbrauchbares wird zum Standard. */
export function parseShape(form: string | null, size: string | null): { form: FormId; sizeX: number; sizeZ: number } {
  const [x, z = x] = (size ?? '').split('x').map(Number);
  return {
    form: FORMS.find((f) => f.id === form)?.id ?? 'torus',
    ...(validSize(x) && validSize(z) ? { sizeX: x, sizeZ: z } : { sizeX: DEFAULT_SIZE, sizeZ: DEFAULT_SIZE }),
  };
}

export interface Canonical {
  x: number;
  z: number;
  mirrorX: boolean;
  mirrorZ: boolean;
}

/** Stelle im Grundrechteck zu (x, z); `nx`, `nz` ist der Umfang in derselben Einheit (Blöcke oder Würfel). */
export function canonical(form: FormId, x: number, z: number, nx: number, nz: number): Canonical {
  const kx = Math.floor(x / nx), kz = Math.floor(z / nz);
  const mirrorX = form !== 'torus' && (kz & 1) !== 0;
  const mirrorZ = form === 'projective' && (kx & 1) !== 0;
  const rx = x - kx * nx, rz = z - kz * nz;
  return { x: mirrorX ? nx - 1 - rx : rx, z: mirrorZ ? nz - 1 - rz : rz, mirrorX, mirrorZ };
}

/**
 * Ein Zellwert, gespiegelt: Treppen (0 Norden, 1 Osten, 2 Süden, 3 Westen im Zustandsbyte) drehen sich mit.
 * Offene Türen bleiben, wie sie sind: eine gespiegelte Angel gibt es nicht.
 */
export function mirrorValue(value: number, mirrorX: boolean, mirrorZ: boolean): number {
  if ((value & 0xffff) !== BlockType.STAIRS_N) return value;
  const eastWest = (value >>> 16) & 1;
  return (eastWest ? mirrorX : mirrorZ) ? (value ^ (2 << 16)) >>> 0 : value;
}

/** Die Zellen eines Würfels gespiegelt; zweimal angewandt ergibt wieder das Original. */
export function mirrorCells(cells: Uint32Array, mirrorX: boolean, mirrorZ: boolean): Uint32Array {
  if (!mirrorX && !mirrorZ) return cells;
  const out = new Uint32Array(cells.length), last = CUBE_SIZE - 1;
  for (let y = 0; y < CUBE_SIZE; y++) for (let z = 0; z < CUBE_SIZE; z++) for (let x = 0; x < CUBE_SIZE; x++) {
    out[cubeIndex(x, y, z)] = mirrorValue(cells[cubeIndex(mirrorX ? last - x : x, y, mirrorZ ? last - z : z)], mirrorX, mirrorZ);
  }
  return out;
}

/**
 * Liegt der Würfel `x, z` des Grundrechtecks höchstens `r` Würfel von der Stelle `px, pz`, gleich in welchem Abbild?
 * Großzügig: In den Formen mit Spiegelung zählt auch die gespiegelte Lage.
 */
export function cubeNear(form: WorldShape['form'], x: number, z: number, px: number, pz: number, nx: number, nz: number, r: number): boolean {
  const gap = (a: number, b: number, n: number) => {
    const d = (((a - b) % n) + n) % n;
    return Math.min(d, n - d);
  };
  const mirrored = form !== 'torus';
  const dx = Math.min(gap(x, px, nx), mirrored ? gap(nx - 1 - x, px, nx) : Infinity);
  const dz = Math.min(gap(z, pz, nz), mirrored ? gap(nz - 1 - z, pz, nz) : Infinity);
  return Math.max(dx, dz) <= r;
}
