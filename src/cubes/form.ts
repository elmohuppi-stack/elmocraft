/**
 * Form und Größe einer Würfelwelt. Die Darstellung läuft über jeden Rand einfach weiter; dahinter liegt
 * wieder die Welt, je nach Form gespiegelt (siehe kern/src/world.rs, dort steht dieselbe Regel).
 */
import { CUBE_SIZE, cubeIndex } from '../kern/cube';

export const FORMS = [
  { id: 'torus', label: 'Torus' },
  { id: 'klein', label: 'Kleinsche Flasche' },
  { id: 'projective', label: 'Projektive Ebene' },
] as const;
export type FormId = (typeof FORMS)[number]['id'];

export const SIZES = [8192, 65536, 524288, 4194304];

export interface WorldShape {
  seed: bigint;
  form: FormId;
  /** Umfang in Blöcken, Vielfaches von 4096. */
  sizeX: number;
  sizeZ: number;
}

export const formNumber = (f: FormId): number => FORMS.findIndex((x) => x.id === f);

/** Liest `?form=` und `?size=` (eine Zahl oder „8192x65536“). Unbrauchbares wird zum Standard. */
export function parseShape(form: string | null, size: string | null): { form: FormId; sizeX: number; sizeZ: number } {
  const [x, z = x] = (size ?? '').split('x').map(Number);
  const ok = (n: number) => Number.isInteger(n) && n >= 4096 && n <= 4194304 && n % 4096 === 0;
  return {
    form: FORMS.find((f) => f.id === form)?.id ?? 'torus',
    ...(ok(x) && ok(z) ? { sizeX: x, sizeZ: z } : { sizeX: 4194304, sizeZ: 4194304 }),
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

/** Die Zellen eines Würfels gespiegelt; zweimal angewandt ergibt wieder das Original. */
export function mirrorCells(cells: Uint32Array, mirrorX: boolean, mirrorZ: boolean): Uint32Array {
  if (!mirrorX && !mirrorZ) return cells;
  const out = new Uint32Array(cells.length), last = CUBE_SIZE - 1;
  for (let y = 0; y < CUBE_SIZE; y++) for (let z = 0; z < CUBE_SIZE; z++) for (let x = 0; x < CUBE_SIZE; x++) {
    out[cubeIndex(x, y, z)] = cells[cubeIndex(mirrorX ? last - x : x, y, mirrorZ ? last - z : z)];
  }
  return out;
}
