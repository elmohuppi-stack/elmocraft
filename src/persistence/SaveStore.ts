import type { RngStates } from '../core/Random';
import type { ItemStack } from '../items/Items';
import { parseGameMode, type GameMode } from '../core/GameMode';
import type { SavedChunk } from './chunkCodec';

/** Zustand des Spielers, wie er beim Speichern festgehalten wird. */
export interface PlayerSave {
  /** Position in Blöcken. Ohne `y` oder wenn die Stelle belegt ist, landet der Spieler oben auf dem Boden. */
  x: number;
  /** Fußhöhe; fehlt bei älteren Speicherständen. */
  y?: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  hunger: number;
  inventory: (ItemStack | null)[];
  /** Bett als Respawnpunkt; fehlt bei älteren Speicherständen (dann der Spawnpunkt). */
  bed?: [number, number, number] | null;
  /** Rüstung in den Plätzen Kopf, Brust, Beine, Füße; fehlt bei älteren Speicherständen. */
  armor?: (ItemStack | null)[];
}

/** Ein Block im freien Fall. `block` ist der Schlüssel wie in der Chunk-Palette. */
export interface SavedFalling {
  block: string;
  x: number;
  y: number;
  z: number;
}

/** Ein Gegenstand, der in der Welt liegt. */
export interface SavedDrop {
  stack: ItemStack;
  x: number;
  y: number;
  z: number;
  /** Sekunden seit dem Fallenlassen (für das Verschwinden). */
  age: number;
}

/** Bewegliches in der Welt, das beim Neuladen nicht verschwinden darf (B10). */
export interface LooseState {
  falling: SavedFalling[];
  drops: SavedDrop[];
}

/** Metadaten einer Welt. Sie stehen zusammen mit den Chunks in einer Transaktion. */
export interface WorldMeta {
  /** Seed der Welt. Fehlt in älteren Spielständen: dann ist die Welt-ID der Seed (gleiches Gelände wie früher). */
  seed?: string;
  /** Anzeigename. Fehlt: dann gilt die Welt-ID. */
  name?: string;
  /** Version des Generators, mit der die Welt angelegt wurde (siehe GENERATOR_VERSION). */
  generatorVersion: number;
  savedAt: number;
  dayTime: number;
  player: PlayerSave | null;
  /** Nur in alten Ständen: die frühere gemeinsame Zufallsfolge. Dient als Grundwert für die getrennten. */
  rngState?: number;
  /** Zustand der Zufallsfolgen je System (K19). */
  rngStates?: RngStates;
  /** Fallende Blöcke und liegende Gegenstände; fehlt in älteren Ständen. */
  loose?: LooseState;
  /** Spielmodus der Welt; fehlt bei älteren Speicherständen (dann Überleben). */
  gameMode?: GameMode;
  /**
   * Umfang der Welt in Blöcken je Richtung (R6). Fehlt bei Welten vor Schritt 1b: dann gilt die
   * Standardwelt 2²², die damals die einzige war.
   */
  topology?: { sizeX: number; sizeZ: number };
  /** Würfelwelt: Version des Geländeerzeugers (cubes/save.ts); fehlt bei Ständen vom 26.12. und davor (dann 1). */
  cubeGenerator?: number;
  /** Würfelwelt: wann in einer Region (512 × 512 Blöcke) zuletzt etwas geändert wurde (E4). */
  regions?: Record<string, number>;
  /** Würfelwelt: Protokoll der Anomalien (R10, E4), noch leer. */
  anomalies?: unknown[];
}

/**
 * Generatorversion eines Chunks, sobald er zum ersten Mal erzeugt wurde (Welt-Index, D4). Er braucht
 * keine Blöcke: Der Chunk entsteht beim Wiederladen mit genau dieser Version neu.
 */
export interface GeneratedEntry {
  cx: number;
  cz: number;
  version: number;
}

export interface StoredChunk {
  cx: number;
  cz: number;
  data: SavedChunk;
}

/** Kurzinfo über eine gespeicherte Welt, für die Weltliste im Menü. */
export interface WorldSummary {
  id: string;
  /** Seed: die Eingabe, aus der das Gelände entsteht. */
  seed: string;
  /** Anzeigename. */
  name: string;
  savedAt: number;
  dayTime: number;
  generatorVersion: number;
  gameMode: GameMode;
}

/** Ablage für Welten. Die Browser-Variante nutzt IndexedDB, Tests nutzen den Speicher. */
export interface SaveStore {
  readMeta(worldId: string): Promise<WorldMeta | null>;
  readChunks(worldId: string): Promise<StoredChunk[]>;
  /** Nur die Positionen der gespeicherten Chunks, ohne ihre Daten (Speicher begrenzen, Phase 1c). */
  readChunkKeys(worldId: string): Promise<{ cx: number; cz: number }[]>;
  /** Die Daten eines einzelnen Chunks, null, wenn es ihn nicht gibt. */
  readChunk(worldId: string, cx: number, cz: number): Promise<StoredChunk | null>;
  /** Welt-Index: Generatorversion je erzeugtem Chunk. */
  readGenerated(worldId: string): Promise<GeneratedEntry[]>;
  /** Schreibt Metadaten und geänderte Chunks atomar. */
  write(worldId: string, meta: WorldMeta, chunks: StoredChunk[], generated?: GeneratedEntry[]): Promise<void>;
  /** Alle gespeicherten Welten, neueste zuerst. */
  listWorlds(): Promise<WorldSummary[]>;
  /** Entfernt eine Welt mit allen Chunks. */
  deleteWorld(worldId: string): Promise<void>;
}

export function summarize(id: string, meta: WorldMeta): WorldSummary {
  return {
    id,
    seed: meta.seed ?? id,
    name: meta.name ?? id,
    savedAt: meta.savedAt,
    dayTime: meta.dayTime,
    generatorVersion: meta.generatorVersion,
    gameMode: parseGameMode(meta.gameMode),
  };
}

/** Reine Speicher-Variante, für Tests und als Ersatz, wenn IndexedDB fehlt. Speichert nichts dauerhaft. */
export class MemorySaveStore implements SaveStore {
  private metas = new Map<string, WorldMeta>();
  private chunks = new Map<string, Map<string, StoredChunk>>();
  private generated = new Map<string, Map<string, GeneratedEntry>>();

  async readGenerated(worldId: string): Promise<GeneratedEntry[]> {
    const map = this.generated.get(worldId);
    return map ? structuredClone([...map.values()]) : [];
  }

  async readMeta(worldId: string): Promise<WorldMeta | null> {
    const m = this.metas.get(worldId);
    return m ? structuredClone(m) : null;
  }

  async readChunks(worldId: string): Promise<StoredChunk[]> {
    const map = this.chunks.get(worldId);
    return map ? structuredClone([...map.values()]) : [];
  }

  async readChunkKeys(worldId: string): Promise<{ cx: number; cz: number }[]> {
    const map = this.chunks.get(worldId);
    return map ? [...map.values()].map((c) => ({ cx: c.cx, cz: c.cz })) : [];
  }

  async readChunk(worldId: string, cx: number, cz: number): Promise<StoredChunk | null> {
    const c = this.chunks.get(worldId)?.get(`${cx},${cz}`);
    return c ? structuredClone(c) : null;
  }

  async write(worldId: string, meta: WorldMeta, chunks: StoredChunk[], generated: GeneratedEntry[] = []): Promise<void> {
    this.metas.set(worldId, structuredClone(meta));
    let gmap = this.generated.get(worldId);
    if (!gmap) {
      gmap = new Map();
      this.generated.set(worldId, gmap);
    }
    for (const g of structuredClone(generated)) gmap.set(`${g.cx},${g.cz}`, g);
    let map = this.chunks.get(worldId);
    if (!map) {
      map = new Map();
      this.chunks.set(worldId, map);
    }
    for (const c of structuredClone(chunks)) map.set(`${c.cx},${c.cz}`, c);
  }

  async listWorlds(): Promise<WorldSummary[]> {
    return [...this.metas.entries()]
      .map(([id, m]) => summarize(id, m))
      .sort((a, b) => b.savedAt - a.savedAt);
  }

  async deleteWorld(worldId: string): Promise<void> {
    this.metas.delete(worldId);
    this.chunks.delete(worldId);
    this.generated.delete(worldId);
  }
}
