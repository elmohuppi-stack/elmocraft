/**
 * Würfel-Chunks aus dem Rust-Kern (kern/src/cube.rs). Die Daten liegen in der WebAssembly-Instanz (E9).
 * Noch nicht im Spiel verdrahtet (ROADMAP, Schritt 2a).
 */
export const CUBE_SIZE = 32;
export const CUBE_CELLS = CUBE_SIZE * CUBE_SIZE * CUBE_SIZE;

/** Zellwert: Block-ID (16 Bit), Zustandsbyte (D5), Füllstand (reserviert, 0 = voll). */
export const cellValue = (block: number, state = 0, fill = 0): number =>
  ((block & 0xffff) | ((state & 0xff) << 16) | ((fill & 0xff) << 24)) >>> 0;

/** Zellenindex wie in den bisherigen Chunks: erst x, dann z, dann y. */
export const cubeIndex = (x: number, y: number, z: number): number => (y * CUBE_SIZE + z) * CUBE_SIZE + x;

interface CubeExports {
  memory: WebAssembly.Memory;
  kern_alloc(len: number): number;
  kern_free(ptr: number, len: number): void;
  kern_cube_new(value: number): number;
  kern_cube_from_cells(ptr: number): number;
  kern_cube_free(cube: number): void;
  kern_cube_get(cube: number, i: number): number;
  kern_cube_set(cube: number, i: number, value: number): void;
  kern_cube_cells(cube: number, out: number): void;
  kern_cube_encode(cube: number): number;
  kern_cube_decode(ptr: number, len: number): number;
  kern_cube_generate(seed: bigint, form: number, sizeX: number, sizeZ: number, cx: number, cy: number, cz: number): number;
  kern_height(seed: bigint, form: number, sizeX: number, sizeZ: number, x: number, z: number): number;
  kern_surface(seed: bigint, form: number, sizeX: number, sizeZ: number, x: number, z: number): number;
}

/** Ein Würfel im Kern. Nach `free()` nicht mehr benutzen; JavaScript räumt ihn nicht von selbst weg. */
export class Cube {
  constructor(private readonly k: CubeExports, private ptr: number) {}

  private live(i = 0): number {
    if (!this.ptr) throw new Error('Würfel ist freigegeben');
    if (!Number.isInteger(i) || i < 0 || i >= CUBE_CELLS) throw new RangeError(`Zelle ${i} außerhalb des Würfels`);
    return this.ptr;
  }

  get(i: number): number {
    return this.k.kern_cube_get(this.live(i), i) >>> 0;
  }

  set(i: number, value: number): void {
    this.k.kern_cube_set(this.live(i), i, value);
  }

  /** Alle Zellwerte als eigene Kopie (für die Worker). */
  cells(): Uint32Array {
    const cube = this.live();
    const out = this.k.kern_alloc(CUBE_CELLS * 4);
    this.k.kern_cube_cells(cube, out);
    // Erst jetzt den Speicher ansehen: kern_alloc kann ihn vergrößert haben
    const copy = new Uint32Array(this.k.memory.buffer.slice(out, out + CUBE_CELLS * 4));
    this.k.kern_free(out, CUBE_CELLS * 4);
    return copy;
  }

  encode(): Uint8Array {
    const ptr = this.k.kern_cube_encode(this.live());
    const len = new DataView(this.k.memory.buffer).getUint32(ptr, true);
    const copy = new Uint8Array(this.k.memory.buffer.slice(ptr + 4, ptr + 4 + len));
    this.k.kern_free(ptr, len + 4);
    return copy;
  }

  free(): void {
    if (this.ptr) this.k.kern_cube_free(this.ptr);
    this.ptr = 0;
  }
}

export interface CubeFactory {
  create(value?: number): Cube;
  fromCells(cells: Uint32Array): Cube;
  /** null, wenn die Daten beschädigt oder von einer neueren Version sind. */
  decode(data: Uint8Array): Cube | null;
  /** Würfel (cx, cy, cz) einer erzeugten Welt (kern/src/terrain.rs). `form` wie in cubes/form.ts. */
  generate(seed: bigint, form: number, sizeX: number, sizeZ: number, cx: number, cy: number, cz: number): Cube;
  /** Geländehöhe an einer Spalte. */
  height(seed: bigint, form: number, sizeX: number, sizeZ: number, x: number, z: number): number;
  /** Geländehöhe und oberster Block an einer Spalte. */
  surface(seed: bigint, form: number, sizeX: number, sizeZ: number, x: number, z: number): [height: number, block: number];
}

export async function instantiateCubes(bytes: BufferSource): Promise<CubeFactory> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const k = instance.exports as unknown as CubeExports;
  return {
    create: (value = 0) => new Cube(k, k.kern_cube_new(value)),
    fromCells: (cells) => {
      if (cells.length !== CUBE_CELLS) throw new RangeError('Ein Würfel hat 32³ Zellen');
      const ptr = k.kern_alloc(CUBE_CELLS * 4);
      // WebAssembly ist little-endian, die unterstützten Browser-Plattformen ebenfalls
      new Uint8Array(k.memory.buffer).set(new Uint8Array(cells.buffer, cells.byteOffset, cells.byteLength), ptr);
      const cube = k.kern_cube_from_cells(ptr);
      k.kern_free(ptr, CUBE_CELLS * 4);
      return new Cube(k, cube);
    },
    decode: (data) => {
      const ptr = k.kern_alloc(data.length);
      new Uint8Array(k.memory.buffer).set(data, ptr);
      const cube = k.kern_cube_decode(ptr, data.length);
      k.kern_free(ptr, data.length);
      return cube ? new Cube(k, cube) : null;
    },
    generate: (seed, form, sizeX, sizeZ, cx, cy, cz) => new Cube(k, k.kern_cube_generate(seed, form, sizeX, sizeZ, cx, cy, cz)),
    height: (seed, form, sizeX, sizeZ, x, z) => k.kern_height(seed, form, sizeX, sizeZ, x, z),
    surface: (seed, form, sizeX, sizeZ, x, z) => {
      const v = k.kern_surface(seed, form, sizeX, sizeZ, x, z) >>> 0;
      return [(v >>> 8) - 1024, v & 0xff];
    },
  };
}
