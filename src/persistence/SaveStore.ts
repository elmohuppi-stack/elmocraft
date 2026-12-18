import type { ItemStack } from '../items/Items';
import type { SavedChunk } from './chunkCodec';

/** Zustand des Spielers, wie er beim Speichern festgehalten wird. */
export interface PlayerSave {
  /** Position in Blöcken; beim Laden wird der Spieler auf dem Boden an dieser Stelle abgesetzt. */
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  hunger: number;
  inventory: (ItemStack | null)[];
}

/** Metadaten einer Welt. Sie stehen zusammen mit den Chunks in einer Transaktion. */
export interface WorldMeta {
  /** Version des Generators, mit der die Welt angelegt wurde (siehe GENERATOR_VERSION). */
  generatorVersion: number;
  savedAt: number;
  dayTime: number;
  player: PlayerSave | null;
}

export interface StoredChunk {
  cx: number;
  cz: number;
  data: SavedChunk;
}

/** Ablage für Welten. Die Browser-Variante nutzt IndexedDB, Tests nutzen den Speicher. */
export interface SaveStore {
  readMeta(worldId: string): Promise<WorldMeta | null>;
  readChunks(worldId: string): Promise<StoredChunk[]>;
  /** Schreibt Metadaten und geänderte Chunks atomar. */
  write(worldId: string, meta: WorldMeta, chunks: StoredChunk[]): Promise<void>;
}

/** Reine Speicher-Variante, für Tests und als Ersatz, wenn IndexedDB fehlt. Speichert nichts dauerhaft. */
export class MemorySaveStore implements SaveStore {
  private metas = new Map<string, WorldMeta>();
  private chunks = new Map<string, Map<string, StoredChunk>>();

  async readMeta(worldId: string): Promise<WorldMeta | null> {
    const m = this.metas.get(worldId);
    return m ? structuredClone(m) : null;
  }

  async readChunks(worldId: string): Promise<StoredChunk[]> {
    const map = this.chunks.get(worldId);
    return map ? structuredClone([...map.values()]) : [];
  }

  async write(worldId: string, meta: WorldMeta, chunks: StoredChunk[]): Promise<void> {
    this.metas.set(worldId, structuredClone(meta));
    let map = this.chunks.get(worldId);
    if (!map) {
      map = new Map();
      this.chunks.set(worldId, map);
    }
    for (const c of structuredClone(chunks)) map.set(`${c.cx},${c.cz}`, c);
  }
}
