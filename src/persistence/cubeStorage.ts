/**
 * Speicherformat 2: Die Welt liegt in Würfeln zu 32³ (Schritt 2a). Das Spiel arbeitet bis 2a Portion 4 noch
 * mit Säulen von 16 × 16 × 256; hier wird zwischen beidem umgerechnet. Ein Würfel enthält vier Säulenstücke.
 */
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { CUBE_CELLS, CUBE_SIZE, cubeIndex, type CubeFactory } from '../kern/cube';
import type { SavedChunk, SavedEntity } from './chunkCodec';
import { CHUNK_CELLS, CHUNK_FORMAT } from './chunkCodec';

export const CUBE_FORMAT = 2;
/** Würfel übereinander bei der heutigen Welthöhe. */
export const CUBES_PER_COLUMN = CHUNK_HEIGHT / CUBE_SIZE;

/** Ein gespeicherter Würfel. Im Zellwert steht statt der Block-ID der Index in `palette`. */
export interface SavedCube {
  format: number;
  palette: string[];
  /** Kodierung des Kerns (kern/src/cube.rs). */
  data: Uint8Array;
  /** `cell` ist der Zellenindex im Würfel. */
  entities: SavedEntity[];
  placed: number[];
}

const AIR = 'voxel:air';

/** Lage der Säule (cx, cz) in ihrer Würfelsäule. */
export const cubeColumnOf = (cx: number, cz: number) => ({
  x: Math.floor(cx / 2), z: Math.floor(cz / 2), qx: cx & 1, qz: cz & 1,
});

/** Säulenzelle zu Würfelzelle, für das Viertel (qx, qz) und den Würfel in Höhe `cy`. */
function eachCell(qx: number, qz: number, cy: number, visit: (column: number, cube: number) => void): void {
  for (let y = 0; y < CUBE_SIZE; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      const column = ((cy * CUBE_SIZE + y) * CHUNK_SIZE + z) * CHUNK_SIZE;
      const cube = cubeIndex(qx * CHUNK_SIZE, y, qz * CHUNK_SIZE + z);
      for (let x = 0; x < CHUNK_SIZE; x++) visit(column + x, cube + x);
    }
  }
}

/** Ein Würfel, aufgeklappt zum Ändern. */
interface OpenCube {
  keys: string[];
  cells: Uint32Array;
  entities: SavedEntity[];
  placed: Set<number>;
}

function open(cubes: CubeFactory, saved: SavedCube | undefined): OpenCube {
  if (!saved) return { keys: [AIR], cells: new Uint32Array(CUBE_CELLS), entities: [], placed: new Set() };
  // Unlesbares wird nie überschrieben (B9)
  if (saved.format !== CUBE_FORMAT) throw new Error(`Unbekanntes Würfel-Format ${saved.format}`);
  const cube = cubes.decode(saved.data);
  if (!cube) throw new Error('Würfel nicht lesbar');
  const cells = cube.cells();
  cube.free();
  return { keys: [...saved.palette], cells, entities: [...saved.entities], placed: new Set(saved.placed) };
}

/** Schreibt die Säule in ihr Viertel des Würfels in Höhe `cy`. */
function patch(cube: OpenCube, column: SavedChunk, qx: number, qz: number, cy: number): void {
  const index = new Map(cube.keys.map((k, i) => [k, i]));
  const indexOf = (key: string): number => {
    let i = index.get(key);
    if (i === undefined) {
      i = cube.keys.push(key) - 1;
      index.set(key, i);
    }
    return i;
  };
  // Zellen ohne gültigen Paletteneintrag (auch oberhalb alter, niedrigerer Säulen) sind Luft
  const air = indexOf(AIR);
  const map = column.palette.map(indexOf);
  eachCell(qx, qz, cy, (from, to) => {
    const p = from < column.cells.length ? column.cells[from] : column.palette.length;
    cube.cells[to] = p < map.length ? map[p] : air;
  });

  const low = cy * CUBE_SIZE * CHUNK_SIZE * CHUNK_SIZE;
  const high = low + CUBE_SIZE * CHUNK_SIZE * CHUNK_SIZE;
  /** Würfelzelle zu einer Säulenzelle dieses Höhenbereichs, sonst -1. */
  const toCube = (i: number): number => {
    if (i < low || i >= high) return -1;
    const x = i % CHUNK_SIZE, z = Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE;
    return cubeIndex(qx * CHUNK_SIZE + x, Math.floor((i - low) / (CHUNK_SIZE * CHUNK_SIZE)), qz * CHUNK_SIZE + z);
  };
  const inQuadrant = (i: number) =>
    Math.floor((i % CUBE_SIZE) / CHUNK_SIZE) === qx && Math.floor((Math.floor(i / CUBE_SIZE) % CUBE_SIZE) / CHUNK_SIZE) === qz;

  const states = column.stateCells ?? [];
  for (let k = 0; k + 1 < states.length; k += 2) {
    const i = toCube(states[k]);
    if (i >= 0) cube.cells[i] = (cube.cells[i] | ((states[k + 1] & 0xff) << 16)) >>> 0;
  }
  for (const i of [...cube.placed]) if (inQuadrant(i)) cube.placed.delete(i);
  for (const c of column.placed ?? []) {
    const i = toCube(c);
    if (i >= 0) cube.placed.add(i);
  }
  cube.entities = cube.entities.filter((e) => !inQuadrant(e.cell));
  for (const e of column.entities) {
    const i = toCube(e.cell);
    if (i >= 0) cube.entities.push({ ...e, cell: i });
  }
}

/** Packt den Würfel wieder, mit einer Palette nur der vorkommenden Blöcke. */
function close(cubes: CubeFactory, cube: OpenCube): SavedCube {
  const palette: string[] = [];
  const renumber = new Array<number>(cube.keys.length).fill(-1);
  const cells = cube.cells;
  for (let i = 0; i < CUBE_CELLS; i++) {
    const old = cells[i] & 0xffff;
    let k = renumber[old];
    if (k < 0) {
      k = renumber[old] = palette.push(cube.keys[old]) - 1;
    }
    cells[i] = ((cells[i] & 0xffff0000) | k) >>> 0;
  }
  const packed = cubes.fromCells(cells);
  const data = packed.encode();
  packed.free();
  return { format: CUBE_FORMAT, palette, data, entities: cube.entities, placed: [...cube.placed].sort((a, b) => a - b) };
}

/**
 * Trägt Säulen derselben Würfelsäule ein. `old` sind die bisherigen Würfel von unten nach oben (fehlende:
 * undefined). Die Viertel der anderen Säulen bleiben, wie sie sind.
 */
export function writeColumns(
  cubes: CubeFactory, old: (SavedCube | undefined)[], columns: { cx: number; cz: number; data: SavedChunk }[],
): SavedCube[] {
  for (const c of columns) {
    if (c.data.format !== CHUNK_FORMAT) throw new Error(`Unbekanntes Chunk-Format ${c.data.format}`);
  }
  return Array.from({ length: CUBES_PER_COLUMN }, (_, cy) => {
    const cube = open(cubes, old[cy]);
    for (const c of columns) {
      const { qx, qz } = cubeColumnOf(c.cx, c.cz);
      patch(cube, c.data, qx, qz, cy);
    }
    return close(cubes, cube);
  });
}

/** Setzt eine Säule wieder aus ihren Würfeln zusammen. Wirft, wenn ein Würfel fehlt oder unlesbar ist. */
export function readColumn(cubes: CubeFactory, stored: (SavedCube | undefined)[], cx: number, cz: number): SavedChunk {
  const { qx, qz } = cubeColumnOf(cx, cz);
  const palette: string[] = [];
  const index = new Map<string, number>();
  const cells = new Uint16Array(CHUNK_CELLS);
  const entities: SavedEntity[] = [];
  const placed: number[] = [];
  const stateCells: number[] = [];
  for (let cy = 0; cy < CUBES_PER_COLUMN; cy++) {
    if (!stored[cy]) throw new Error(`Würfel ${cy} der Säule ${cx},${cz} fehlt`);
    const cube = open(cubes, stored[cy]);
    const map = cube.keys.map((key) => {
      let i = index.get(key);
      if (i === undefined) {
        i = palette.push(key) - 1;
        index.set(key, i);
      }
      return i;
    });
    const toColumn = new Map<number, number>();
    const special = new Set<number>([...cube.placed, ...cube.entities.map((e) => e.cell)]);
    eachCell(qx, qz, cy, (column, at) => {
      const value = cube.cells[at];
      cells[column] = map[value & 0xffff];
      const state = (value >>> 16) & 0xff;
      if (state !== 0) stateCells.push(column, state);
      if (special.has(at)) toColumn.set(at, column);
    });
    for (const i of cube.placed) {
      const c = toColumn.get(i);
      if (c !== undefined) placed.push(c);
    }
    for (const e of cube.entities) {
      const c = toColumn.get(e.cell);
      if (c !== undefined) entities.push({ ...e, cell: c });
    }
  }
  placed.sort((a, b) => a - b);
  return { format: CHUNK_FORMAT, palette, cells, entities, placed, stateCells };
}
