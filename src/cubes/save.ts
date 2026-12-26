/**
 * Speichern der Würfelwelt: nur veränderte Würfel, im Format 2 (persistence/cubeStorage.ts), in einer eigenen
 * Datenbank, damit die Welten des normalen Spiels unberührt bleiben. Die Spielerstelle liegt in localStorage,
 * weil sich nur das beim Verlassen der Seite sicher noch schreiben lässt.
 */
import { blockKey } from '../blocks/BlockRegistry';
import { CUBE_CELLS, type CubeFactory } from '../kern/cube';
import { blockIdForKey } from '../persistence/chunkCodec';
import { CUBE_FORMAT, type SavedCube } from '../persistence/cubeStorage';
import type { FallingBlock } from './falling';
import type { WorldShape } from './form';

/** Ein veränderter Würfel im Grundrechteck. `placed` sind gebaute Zellen, für die spätere Statik. */
export interface EditedCube {
  cells: Uint32Array;
  placed: Set<number>;
}

export function toSaved(kern: CubeFactory, cube: EditedCube): SavedCube {
  const palette: string[] = [];
  const index = new Map<number, number>();
  const cells = new Uint32Array(CUBE_CELLS);
  for (let i = 0; i < CUBE_CELLS; i++) {
    const id = cube.cells[i] & 0xffff;
    let p = index.get(id);
    if (p === undefined) index.set(id, (p = palette.push(blockKey(id)) - 1));
    cells[i] = ((cube.cells[i] & 0xffff0000) | p) >>> 0;
  }
  const packed = kern.fromCells(cells);
  const data = packed.encode();
  packed.free();
  return { format: CUBE_FORMAT, palette, data, entities: [], placed: [...cube.placed].sort((a, b) => a - b) };
}

/** Wirft, wenn der Würfel nicht vollständig lesbar ist: dann darf er nicht überschrieben werden (B9). */
export function fromSaved(kern: CubeFactory, saved: SavedCube): EditedCube {
  if (saved.format !== CUBE_FORMAT) throw new Error(`Unbekanntes Würfel-Format ${saved.format}`);
  const ids = saved.palette.map((key) => {
    const id = blockIdForKey(key);
    if (id === undefined) throw new Error(`Unbekannter Block ${key}`);
    return id;
  });
  const cube = kern.decode(saved.data);
  if (!cube) throw new Error('Würfel nicht lesbar');
  const cells = cube.cells();
  cube.free();
  for (let i = 0; i < CUBE_CELLS; i++) {
    const id = ids[cells[i] & 0xffff];
    if (id === undefined) throw new Error('Zelle außerhalb der Palette');
    cells[i] = ((cells[i] & 0xffff0000) | id) >>> 0;
  }
  return { cells, placed: new Set(saved.placed) };
}

export const worldId = (s: WorldShape): string => `${s.seed}|${s.form}|${s.sizeX}x${s.sizeZ}`;

export interface SavedPlayer {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Fliegen statt laufen; fehlt in älteren Ständen. */
  flying?: boolean;
}

/** Stand des Geländeerzeugers beim Speichern, damit man spätere Änderungen an ihm erkennen kann. */
const GENERATOR = 1;
const DB_NAME = 'voxel-cubes';
const CUBES = 'cubes';

interface CubeRecord {
  id: string; // `${worldId}|${Würfelschlüssel}`
  worldId: string;
  generator: number;
  cube: SavedCube;
}

export interface CubeDb {
  /** Alle gespeicherten Würfel der Welt nach Würfelschlüssel. */
  load(world: string): Promise<Map<string, SavedCube>>;
  write(world: string, cubes: [string, SavedCube][]): Promise<void>;
}

export async function openCubeDb(): Promise<CubeDb> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(CUBES, { keyPath: 'id' }).createIndex('byWorld', 'worldId');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return {
    load: (world) => new Promise((resolve, reject) => {
      const r = db.transaction(CUBES, 'readonly').objectStore(CUBES).index('byWorld').getAll(IDBKeyRange.only(world));
      r.onsuccess = () => resolve(new Map((r.result as CubeRecord[]).map((c) => [c.id.slice(world.length + 1), c.cube])));
      r.onerror = () => reject(r.error);
    }),
    write: (world, cubes) => new Promise((resolve, reject) => {
      const tx = db.transaction(CUBES, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen'));
      for (const [key, cube] of cubes) {
        tx.objectStore(CUBES).put({ id: `${world}|${key}`, worldId: world, generator: GENERATOR, cube } satisfies CubeRecord);
      }
      // Sofort abschließen: so übersteht der Auftrag auch ein Neuladen direkt danach
      tx.commit?.();
    }),
  };
}

// localStorage kann fehlen oder gesperrt sein; dann merkt sich die Welt nur die Stelle nicht
const PLAYER = 'elmo.cubes.player.';
const LAST = 'elmo.cubes.last';

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function put(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('Nicht gemerkt', key, e);
  }
}

export function readPlayer(world: string): SavedPlayer | null {
  const p = read<SavedPlayer>(PLAYER + world);
  return p && [p.x, p.y, p.z, p.yaw, p.pitch].every(Number.isFinite) ? p : null;
}
export const writePlayer = (world: string, p: SavedPlayer): void => put(PLAYER + world, p);

// Gerade fallende Blöcke sind nicht im Gitter; ohne das hier wären sie nach einem Neuladen weg (B10)
const FALLING = 'elmo.cubes.falling.';
export const readFalling = (world: string): FallingBlock[] => {
  const list = read<FallingBlock[]>(FALLING + world);
  return Array.isArray(list) ? list.filter((f) => [f.id, f.x, f.y, f.z].every(Number.isInteger)) : [];
};
export const writeFalling = (world: string, list: FallingBlock[]): void => put(FALLING + world, list);

/** Die zuletzt geöffnete Welt, als Werte wie in der Adresse. */
export type LastWorld = { seed: string; form: string; size: string };
export const readLast = (): LastWorld | null => read<LastWorld>(LAST);
export const writeLast = (w: LastWorld): void => put(LAST, w);
