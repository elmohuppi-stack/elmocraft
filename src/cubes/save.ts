/**
 * Speicherform der Würfelwelt: nur veränderte Würfel, im Format 2 (persistence/cubeStorage.ts).
 */
import { blockKey } from '../blocks/BlockRegistry';
import { CUBE_CELLS, type CubeFactory } from '../kern/cube';
import { hasItem } from '../items/Items';
import { blockIdForKey, type SavedEntity } from '../persistence/chunkCodec';
import { createEntity, type BlockEntity } from '../world/BlockEntities';
import { CUBE_FORMAT, type SavedCube } from '../persistence/cubeStorage';
import type { WorldShape } from './form';

/**
 * Version des Geländeerzeugers (kern/src/terrain.rs, `VERSION`). Gespeicherte Würfel passen nur in das Gelände,
 * mit dem sie entstanden sind: Jede Änderung, die andere Blöcke erzeugt, braucht eine neue Nummer. Die
 * Prüfsummen in kern/golden.txt schlagen sonst fehl.
 */
export const CUBE_GENERATOR = 1;

/** Ein veränderter Würfel im Grundrechteck. `placed` sind gebaute Zellen, für die spätere Statik. */
export interface EditedCube {
  cells: Uint32Array;
  placed: Set<number>;
  /** Truhen und Öfen nach Zellenindex. */
  entities: Map<number, BlockEntity>;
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
  const entities: SavedEntity[] = [...cube.entities].map(([cell, e]) => ({
    cell, kind: e.kind, slots: e.inv.slots.map((s) => (s ? { ...s } : null)),
    burnLeft: e.burnLeft, burnTotal: e.burnTotal, cook: e.cook,
  }));
  return { format: CUBE_FORMAT, palette, data, entities, placed: [...cube.placed].sort((a, b) => a - b) };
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
  const entities = new Map<number, BlockEntity>();
  for (const se of saved.entities) {
    if (se.kind !== 'chest' && se.kind !== 'furnace') throw new Error(`Unbekannter Inhalt ${se.kind}`);
    const e = createEntity(se.kind);
    se.slots.forEach((s, i) => {
      if (s && !hasItem(s.key)) throw new Error(`Unbekannter Gegenstand ${s.key}`);
      if (s) e.inv.set(i, { ...s });
    });
    e.burnLeft = se.burnLeft;
    e.burnTotal = se.burnTotal;
    e.cook = se.cook;
    entities.set(se.cell, e);
  }
  return { cells, placed: new Set(saved.placed), entities };
}

/**
 * Welt-ID: Seed (als Zahl), Form, Größe und für Welten aus dem Menü eine eigene Kennung (D7). Ohne Kennung ist
 * es die eine Welt, die ein Link wie `?seed=abc` meint.
 */
export const worldId = (s: WorldShape, tag?: string): string => `${s.seed}|${s.form}|${s.sizeX}x${s.sizeZ}${tag ? `|${tag}` : ''}`;

/** Seed, Form und Größe aus der Welt-ID; null, wenn sie keine Würfelwelt bezeichnet. */
export function shapeOfId(id: string): { seed: bigint; form: string; size: string } | null {
  const m = /^(\d+)\|([a-z]+)\|(\d+x\d+)(?:\|.+)?$/.exec(id);
  return m ? { seed: BigInt(m[1]), form: m[2], size: m[3] } : null;
}

/** Die zuletzt geöffnete Welt, als Werte wie in der Adresse. */
export type LastWorld = { seed: string; form: string; size: string; id?: string };
const LAST = 'elmo.cubes.last';

export function readLast(): LastWorld | null {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? 'null') as LastWorld | null;
  } catch {
    return null;
  }
}

export function writeLast(w: LastWorld): void {
  try {
    localStorage.setItem(LAST, JSON.stringify(w));
  } catch (e) {
    console.warn('Letzte Welt nicht gemerkt', e);
  }
}
