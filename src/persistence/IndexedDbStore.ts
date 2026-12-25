import type { SavedChunk } from './chunkCodec';
import { MemorySaveStore, summarize, type GeneratedEntry, type SaveStore, type StoredChunk, type WorldMeta, type WorldSummary } from './SaveStore';

const DB_NAME = 'voxel-worlds';
const DB_VERSION = 2;
const META = 'worlds';
const CHUNKS = 'chunks';
/** Welt-Index: Generatorversion je erzeugtem Chunk (Version 2 der Datenbank, D4). */
const GENERATED = 'generated';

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

interface ChunkRecord {
  id: string; // `${worldId}|${cx},${cz}`
  worldId: string;
  cx: number;
  cz: number;
  data: SavedChunk;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Speicherung in IndexedDB: eine Datenbank, zwei Ablagen (Metadaten und Chunks). */
export class IndexedDbStore implements SaveStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const r = indexedDB.open(DB_NAME, DB_VERSION);
        r.onupgradeneeded = () => {
          // Läuft von jeder älteren Version aus: nur fehlende Ablagen anlegen, bestehende unangetastet lassen
          const db = r.result;
          if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(CHUNKS)) {
            const chunks = db.createObjectStore(CHUNKS, { keyPath: 'id' });
            chunks.createIndex('byWorld', 'worldId');
          }
          if (!db.objectStoreNames.contains(GENERATED)) {
            const gen = db.createObjectStore(GENERATED, { keyPath: 'id' });
            gen.createIndex('byWorld', 'worldId');
          }
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    return this.dbPromise;
  }

  async readMeta(worldId: string): Promise<WorldMeta | null> {
    const db = await this.open();
    const rec = await req(db.transaction(META, 'readonly').objectStore(META).get(worldId) as IDBRequest<MetaRecord | undefined>);
    return rec?.meta ?? null;
  }

  async readChunks(worldId: string): Promise<StoredChunk[]> {
    const db = await this.open();
    const store = db.transaction(CHUNKS, 'readonly').objectStore(CHUNKS);
    const recs = await req(store.index('byWorld').getAll(IDBKeyRange.only(worldId)) as IDBRequest<ChunkRecord[]>);
    return recs.map((r) => ({ cx: r.cx, cz: r.cz, data: r.data }));
  }

  async readGenerated(worldId: string): Promise<GeneratedEntry[]> {
    const db = await this.open();
    const store = db.transaction(GENERATED, 'readonly').objectStore(GENERATED);
    const recs = await req(store.index('byWorld').getAll(IDBKeyRange.only(worldId)) as IDBRequest<GeneratedRecord[]>);
    return recs.map((r) => ({ cx: r.cx, cz: r.cz, version: r.version }));
  }

  async readChunkKeys(worldId: string): Promise<{ cx: number; cz: number }[]> {
    const db = await this.open();
    const store = db.transaction(CHUNKS, 'readonly').objectStore(CHUNKS);
    const ids = await req(store.index('byWorld').getAllKeys(IDBKeyRange.only(worldId)) as IDBRequest<IDBValidKey[]>);
    // Schlüssel: `${worldId}|${cx},${cz}`; cx und cz enthalten kein „|“
    return ids.map((id) => {
      const [cx, cz] = String(id).slice(String(id).lastIndexOf('|') + 1).split(',').map(Number);
      return { cx, cz };
    });
  }

  async readChunk(worldId: string, cx: number, cz: number): Promise<StoredChunk | null> {
    const db = await this.open();
    const store = db.transaction(CHUNKS, 'readonly').objectStore(CHUNKS);
    const r = await req(store.get(`${worldId}|${cx},${cz}`) as IDBRequest<ChunkRecord | undefined>);
    return r ? { cx: r.cx, cz: r.cz, data: r.data } : null;
  }

  async write(worldId: string, meta: WorldMeta, chunks: StoredChunk[], generated: GeneratedEntry[] = []): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([META, CHUNKS, GENERATED], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen'));
      const metaRec: MetaRecord = { id: worldId, meta };
      tx.objectStore(META).put(metaRec);
      const store = tx.objectStore(CHUNKS);
      const gstore = tx.objectStore(GENERATED);
      for (const g of generated) {
        const rec: GeneratedRecord = { id: `${worldId}|${g.cx},${g.cz}`, worldId, cx: g.cx, cz: g.cz, version: g.version };
        gstore.put(rec);
      }
      for (const c of chunks) {
        const rec: ChunkRecord = { id: `${worldId}|${c.cx},${c.cz}`, worldId, cx: c.cx, cz: c.cz, data: c.data };
        store.put(rec);
      }
    });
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
      const tx = db.transaction([META, CHUNKS, GENERATED], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Löschen abgebrochen'));
      tx.objectStore(META).delete(worldId);
      for (const name of [CHUNKS, GENERATED]) {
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
    await store.readMeta('__probe__');
    return { store, persistent: true };
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar, Spielstand nur im Speicher', e);
    return { store: new MemorySaveStore(), persistent: false };
  }
}
