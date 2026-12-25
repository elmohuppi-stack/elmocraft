import { instantiateCubes, type CubeFactory } from '../kern/cube';
import { CUBES_PER_COLUMN, cubeColumnOf, readColumn, writeColumns, type SavedCube } from './cubeStorage';
import { MemorySaveStore, summarize, type GeneratedEntry, type SaveStore, type StoredChunk, type WorldMeta, type WorldSummary } from './SaveStore';

/**
 * Eigene Datenbank für das Würfel-Format (R4: neu anfangen). Die frühere Datenbank `voxel-worlds` wird
 * nicht mehr gelesen und nicht angefasst.
 */
const DB_NAME = 'voxel-worlds-2';
const DB_VERSION = 1;
const META = 'worlds';
/** Würfel 32³, Schlüssel `${worldId}|${x},${z}|${y}` in Würfel-Koordinaten. */
const CUBES = 'cubes';
/** Welche Säulen gespeichert sind. */
const COLUMNS = 'columns';
/** Welt-Index: Generatorversion je erzeugtem Chunk (D4). */
const GENERATED = 'generated';
/** Zeitstempel je Region (E4): 16 × 16 Würfelsäulen, also 512 × 512 Blöcke. */
const REGIONS = 'regions';
/** Reserviert für das Protokoll der Anomalien (R10, E4); noch leer. */
const ANOMALIES = 'anomalies';
const BY_WORLD = [CUBES, COLUMNS, GENERATED, REGIONS, ANOMALIES];
const REGION_CUBES = 16;

interface MetaRecord {
  id: string;
  meta: WorldMeta;
}

interface GeneratedRecord {
  id: string; // `${worldId}|${cx},${cz}`
  worldId: string;
  cx: number;
  cz: number;
  version: number;
}

interface ColumnRecord {
  id: string; // `${worldId}|${cx},${cz}`
  worldId: string;
  cx: number;
  cz: number;
}

interface CubeRecord {
  id: string;
  worldId: string;
  cube: SavedCube;
}

const cubeId = (worldId: string, x: number, z: number, y: number) => `${worldId}|${x},${z}|${y}`;

async function loadCubes(): Promise<CubeFactory> {
  const url = new URL('kern/elmo_kern.wasm', document.baseURI);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weltkern nicht geladen: ${url.href} (${res.status})`);
  return instantiateCubes(await res.arrayBuffer());
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Speicherung in IndexedDB; die Chunks liegen in Würfeln (siehe cubeStorage.ts). */
export class IndexedDbStore implements SaveStore {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private cubePromise: Promise<CubeFactory> | null = null;

  private cubes(): Promise<CubeFactory> {
    this.cubePromise ??= loadCubes().catch((e) => {
      this.cubePromise = null; // beim nächsten Mal erneut versuchen
      throw e;
    });
    return this.cubePromise;
  }

  /** Öffnet die Datenbank und lädt den Kern: ohne beides geht kein Speichern. */
  async ready(): Promise<void> {
    await Promise.all([this.open(), this.cubes()]);
  }

  private open(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const r = indexedDB.open(DB_NAME, DB_VERSION);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
          for (const name of BY_WORLD) {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' }).createIndex('byWorld', 'worldId');
          }
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    return this.dbPromise;
  }

  private async byWorld<T>(name: string, worldId: string): Promise<T[]> {
    const db = await this.open();
    const store = db.transaction(name, 'readonly').objectStore(name);
    return req(store.index('byWorld').getAll(IDBKeyRange.only(worldId)) as IDBRequest<T[]>);
  }

  async readMeta(worldId: string): Promise<WorldMeta | null> {
    const db = await this.open();
    const rec = await req(db.transaction(META, 'readonly').objectStore(META).get(worldId) as IDBRequest<MetaRecord | undefined>);
    return rec?.meta ?? null;
  }

  async readChunks(worldId: string): Promise<StoredChunk[]> {
    const out: StoredChunk[] = [];
    for (const { cx, cz } of await this.readChunkKeys(worldId)) {
      const c = await this.readChunk(worldId, cx, cz);
      if (c) out.push(c);
    }
    return out;
  }

  async readGenerated(worldId: string): Promise<GeneratedEntry[]> {
    const recs = await this.byWorld<GeneratedRecord>(GENERATED, worldId);
    return recs.map((r) => ({ cx: r.cx, cz: r.cz, version: r.version }));
  }

  async readChunkKeys(worldId: string): Promise<{ cx: number; cz: number }[]> {
    const recs = await this.byWorld<ColumnRecord>(COLUMNS, worldId);
    return recs.map((r) => ({ cx: r.cx, cz: r.cz }));
  }

  async readChunk(worldId: string, cx: number, cz: number): Promise<StoredChunk | null> {
    const [db, cubes] = await Promise.all([this.open(), this.cubes()]);
    const tx = db.transaction([COLUMNS, CUBES], 'readonly');
    const column = req(tx.objectStore(COLUMNS).get(`${worldId}|${cx},${cz}`) as IDBRequest<ColumnRecord | undefined>);
    const { x, z } = cubeColumnOf(cx, cz);
    const store = tx.objectStore(CUBES);
    const records = Array.from({ length: CUBES_PER_COLUMN }, (_, y) =>
      req(store.get(cubeId(worldId, x, z, y)) as IDBRequest<CubeRecord | undefined>));
    const [known, ...recs] = await Promise.all([column, ...records]);
    if (!known) return null;
    return { cx, cz, data: readColumn(cubes, recs.map((r) => r?.cube), cx, cz) };
  }

  async write(worldId: string, meta: WorldMeta, chunks: StoredChunk[], generated: GeneratedEntry[] = []): Promise<void> {
    // Vor der Transaktion laden: Während sie läuft, darf auf nichts anderes gewartet werden
    const [db, cubes] = await Promise.all([this.open(), this.cubes()]);
    const tx = db.transaction([META, CUBES, COLUMNS, GENERATED, REGIONS], 'readwrite');
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen'));
    });
    done.catch(() => {}); // wird unten abgewartet
    try {
      const metaRec: MetaRecord = { id: worldId, meta };
      tx.objectStore(META).put(metaRec);
      for (const g of generated) {
        const rec: GeneratedRecord = { id: `${worldId}|${g.cx},${g.cz}`, worldId, cx: g.cx, cz: g.cz, version: g.version };
        tx.objectStore(GENERATED).put(rec);
      }
      // Bis zu vier Säulen teilen sich eine Würfelsäule: gemeinsam eintragen
      const groups = new Map<string, StoredChunk[]>();
      for (const c of chunks) {
        const { x, z } = cubeColumnOf(c.cx, c.cz);
        const key = `${x},${z}`;
        groups.set(key, [...(groups.get(key) ?? []), c]);
      }
      const store = tx.objectStore(CUBES);
      for (const group of groups.values()) {
        const { x, z } = cubeColumnOf(group[0].cx, group[0].cz);
        const old = await Promise.all(Array.from({ length: CUBES_PER_COLUMN }, (_, y) =>
          req(store.get(cubeId(worldId, x, z, y)) as IDBRequest<CubeRecord | undefined>)));
        writeColumns(cubes, old.map((r) => r?.cube), group).forEach((cube, y) => {
          const rec: CubeRecord = { id: cubeId(worldId, x, z, y), worldId, cube };
          store.put(rec);
        });
        for (const c of group) {
          const rec: ColumnRecord = { id: `${worldId}|${c.cx},${c.cz}`, worldId, cx: c.cx, cz: c.cz };
          tx.objectStore(COLUMNS).put(rec);
        }
        const rx = Math.floor(x / REGION_CUBES), rz = Math.floor(z / REGION_CUBES);
        tx.objectStore(REGIONS).put({ id: `${worldId}|${rx},${rz}`, worldId, rx, rz, savedAt: meta.savedAt });
      }
    } catch (e) {
      // Nichts halb speichern
      try { tx.abort(); } catch { /* schon beendet */ }
      throw e;
    }
    await done;
  }

  async listWorlds(): Promise<WorldSummary[]> {
    const db = await this.open();
    const recs = await req(db.transaction(META, 'readonly').objectStore(META).getAll() as IDBRequest<MetaRecord[]>);
    return recs
      .map((r) => summarize(r.id, r.meta))
      .sort((a, b) => b.savedAt - a.savedAt);
  }

  async deleteWorld(worldId: string): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([META, ...BY_WORLD], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Löschen abgebrochen'));
      tx.objectStore(META).delete(worldId);
      for (const name of BY_WORLD) {
        const cursorReq = tx.objectStore(name).index('byWorld').openCursor(IDBKeyRange.only(worldId));
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      }
    });
  }
}

/** IndexedDB, wenn der Browser sie anbietet und sie sich öffnen lässt; sonst nur im Speicher. */
export async function createSaveStore(): Promise<{ store: SaveStore; persistent: boolean }> {
  if (typeof indexedDB === 'undefined') return { store: new MemorySaveStore(), persistent: false };
  const store = new IndexedDbStore();
  try {
    await store.ready();
    return { store, persistent: true };
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar, Spielstand nur im Speicher', e);
    return { store: new MemorySaveStore(), persistent: false };
  }
}
