/**
 * Speicher der Würfelwelten in IndexedDB: je Welt die Metadaten wie beim Spiel und die veränderten Würfel.
 * Eigene Datenbank, die Welten des Säulen-Spiels bleiben unberührt.
 */
import { seedStreams, streamStates } from '../core/Random';
import type { GameMode } from '../core/GameMode';
import { GENERATOR_VERSION } from '../core/Config';
import { clearPending, readPendingLoose, readPendingPlayer, writePendingLoose, writePendingPlayer } from '../persistence/PendingStore';
import type { SavedCube } from '../persistence/cubeStorage';
import { MemorySaveStore, summarize, type LooseState, type PlayerSave, type SaveStore, type WorldMeta, type WorldSummary } from '../persistence/SaveStore';
import { seedToNumber } from '../world/WorldSeed';
import type { CubeWorld } from './CubeWorld';
import { CUBE_GENERATOR } from './save';

const DB_NAME = 'voxel-cubes';
const CUBES = 'cubes';
const META = 'meta';
/** Kantenlänge einer Region in Würfeln: 16 × 16 Würfelsäulen, also 512 × 512 Blöcke (E4). */
const REGION = 16;

/** Ablage der Würfelwelten: wie die des Spiels, dazu die veränderten Würfel. */
export interface CubeSaves extends SaveStore {
  /** Alle gespeicherten Würfel der Welt nach Würfelschlüssel. */
  /** Schlüssel aller gespeicherten Würfel. */
  readCubeKeys(worldId: string): Promise<string[]>;
  /** Alle Würfel, oder die genannten, soweit es sie gibt. */
  readCubes(worldId: string, keys?: string[]): Promise<Map<string, SavedCube>>;
  /** Metadaten und Würfel zusammen, damit etwa Truhe und Inventar nie auseinanderlaufen. */
  writeWorld(worldId: string, meta: WorldMeta, cubes: [string, SavedCube][]): Promise<void>;
}

interface CubeRecord {
  id: string; // `${worldId}|${Würfelschlüssel}`
  worldId: string;
  generator: number;
  cube: SavedCube;
}

interface MetaRecord {
  id: string;
  meta: WorldMeta;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen'));
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Die Weltliste im Menü arbeitet damit wie mit dem Speicher des Spiels; Säulen gibt es hier keine. */
export class CubeStore extends MemorySaveStore implements CubeSaves {
  private constructor(private readonly db: IDBDatabase) {
    super();
  }

  static async open(): Promise<CubeStore> {
    const r = indexedDB.open(DB_NAME, 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(CUBES)) db.createObjectStore(CUBES, { keyPath: 'id' }).createIndex('byWorld', 'worldId');
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
    };
    return new CubeStore(await req(r));
  }

  override async readMeta(worldId: string): Promise<WorldMeta | null> {
    const rec = await req(this.db.transaction(META, 'readonly').objectStore(META).get(worldId) as IDBRequest<MetaRecord | undefined>);
    return rec?.meta ?? null;
  }

  async readCubeKeys(worldId: string): Promise<string[]> {
    const index = this.db.transaction(CUBES, 'readonly').objectStore(CUBES).index('byWorld');
    const ids = await req(index.getAllKeys(IDBKeyRange.only(worldId)));
    return ids.map((id) => String(id).slice(worldId.length + 1));
  }

  async readCubes(worldId: string, keys?: string[]): Promise<Map<string, SavedCube>> {
    const store = this.db.transaction(CUBES, 'readonly').objectStore(CUBES);
    const recs = keys
      ? await Promise.all(keys.map((k) => req(store.get(`${worldId}|${k}`) as IDBRequest<CubeRecord | undefined>)))
      : await req(store.index('byWorld').getAll(IDBKeyRange.only(worldId)) as IDBRequest<CubeRecord[]>);
    return new Map(recs.filter((c) => !!c).map((c) => [c.id.slice(worldId.length + 1), c.cube]));
  }

  writeWorld(worldId: string, meta: WorldMeta, cubes: [string, SavedCube][]): Promise<void> {
    const tx = this.db.transaction([META, CUBES], 'readwrite');
    const finished = done(tx);
    tx.objectStore(META).put({ id: worldId, meta } satisfies MetaRecord);
    for (const [key, cube] of cubes) {
      tx.objectStore(CUBES).put({ id: `${worldId}|${key}`, worldId, generator: CUBE_GENERATOR, cube } satisfies CubeRecord);
    }
    // Sofort abschließen: so übersteht der Auftrag auch ein Neuladen direkt danach
    tx.commit?.();
    return finished;
  }

  override async listWorlds(): Promise<WorldSummary[]> {
    const recs = await req(this.db.transaction(META, 'readonly').objectStore(META).getAll() as IDBRequest<MetaRecord[]>);
    return recs.map((r) => summarize(r.id, r.meta)).sort((a, b) => b.savedAt - a.savedAt);
  }

  override async deleteWorld(worldId: string): Promise<void> {
    const tx = this.db.transaction([META, CUBES], 'readwrite');
    tx.objectStore(META).delete(worldId);
    const cursor = tx.objectStore(CUBES).index('byWorld').openCursor(IDBKeyRange.only(worldId));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      cursor.result.delete();
      cursor.result.continue();
    };
    await done(tx);
  }
}

/** Ersatz, wenn der Browser keine IndexedDB anbietet: spielen geht, aber nichts bleibt. */
export class MemoryCubeStore extends MemorySaveStore implements CubeSaves {
  private readonly cubes = new Map<string, Map<string, SavedCube>>();

  async readCubeKeys(worldId: string): Promise<string[]> {
    return [...(this.cubes.get(worldId)?.keys() ?? [])];
  }

  async readCubes(worldId: string, keys?: string[]): Promise<Map<string, SavedCube>> {
    const all = this.cubes.get(worldId) ?? new Map<string, SavedCube>();
    return structuredClone(keys ? new Map(keys.flatMap((k) => (all.has(k) ? [[k, all.get(k)!] as const] : []))) : all);
  }

  async writeWorld(worldId: string, meta: WorldMeta, cubes: [string, SavedCube][]): Promise<void> {
    await this.write(worldId, meta, []);
    const map = this.cubes.get(worldId) ?? new Map<string, SavedCube>();
    for (const [key, cube] of structuredClone(cubes)) map.set(key, cube);
    this.cubes.set(worldId, map);
  }

  override async deleteWorld(worldId: string): Promise<void> {
    await super.deleteWorld(worldId);
    this.cubes.delete(worldId);
  }
}

export async function createCubeStore(): Promise<{ store: CubeSaves; persistent: boolean }> {
  try {
    return { store: await CubeStore.open(), persistent: true };
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar, Spielstand nur im Speicher', e);
    return { store: new MemoryCubeStore(), persistent: false };
  }
}

/** Die Spielerstelle aus der Zeit, als die Würfelwelt noch ihre eigene Oberfläche hatte (Augenhöhe, ohne Inventar). */
function earlierPlayer(worldId: string): PlayerSave | null {
  try {
    const p = JSON.parse(localStorage.getItem(`elmo.cubes.player.${worldId}`) ?? 'null');
    if (!p || ![p.x, p.y, p.z, p.yaw, p.pitch].every(Number.isFinite)) return null;
    return { x: p.x, y: p.y - 1.62, z: p.z, yaw: p.yaw, pitch: p.pitch, health: 20, hunger: 20, inventory: [] };
  } catch {
    return null;
  }
}

/** Verbindet eine Würfelwelt mit ihrem Speicher; Gegenstück zu persistence/WorldPersistence.ts. */
export class CubePersistence {
  looseProvider: (() => LooseState) | null = null;
  orphanedLoose: LooseState | null = null;
  private backups = 0;
  private regions: Record<string, number> = {};
  private anomalies: unknown[] = [];

  constructor(
    private readonly world: CubeWorld,
    private readonly store: CubeSaves,
    readonly worldId: string,
    private readonly identity: { seed: string; name: string },
  ) {}

  async load(): Promise<WorldMeta | null> {
    const [meta, keys] = await Promise.all([this.store.readMeta(this.worldId), this.store.readCubeKeys(this.worldId)]);
    // Gespeicherte Würfel passen nur in ihr Gelände: lieber nichts laden und nichts überschreiben
    const generator = meta?.cubeGenerator ?? CUBE_GENERATOR;
    if (generator !== CUBE_GENERATOR) {
      throw new Error(`Diese Welt stammt von Geländeversion ${generator}, das Spiel hat Version ${CUBE_GENERATOR}. Sie bleibt unverändert.`);
    }
    this.world.setSource(keys, (wanted) => this.store.readCubes(this.worldId, wanted));
    this.regions = { ...meta?.regions };
    this.anomalies = meta?.anomalies ?? [];
    seedStreams(meta?.rngState ?? seedToNumber(this.identity.seed), meta?.rngStates);
    const player = readPendingPlayer(this.worldId);
    const at = player ?? meta?.player;
    if (at) await this.world.fetchAround(at.x, at.z);
    const loose = readPendingLoose(this.worldId);
    if (meta) return { ...meta, ...(player && { player }), ...(loose && { loose }) };
    this.orphanedLoose = loose;
    const old = player ?? earlierPlayer(this.worldId);
    if (!old) return null;
    return { generatorVersion: GENERATOR_VERSION, savedAt: 0, dayTime: 0.3, player: old };
  }

  /** Was sich beim Verlassen der Seite sicher noch schreiben lässt. */
  backupSync(player: PlayerSave | null): void {
    this.backups++;
    if (player) writePendingPlayer(this.worldId, player);
    if (this.looseProvider) writePendingLoose(this.worldId, this.looseProvider());
  }

  async save(player: PlayerSave | null, dayTime: number, gameMode: GameMode = 'survival'): Promise<void> {
    const cubes = this.world.takeDirty();
    const loose = this.looseProvider?.();
    const backupsBefore = this.backups;
    const savedAt = Date.now();
    for (const [key] of cubes) {
      const [cx, , cz] = key.split(',').map(Number);
      this.regions[`${Math.floor(cx / REGION)},${Math.floor(cz / REGION)}`] = savedAt;
    }
    const meta: WorldMeta = {
      seed: this.identity.seed,
      name: this.identity.name,
      generatorVersion: GENERATOR_VERSION,
      savedAt,
      cubeGenerator: CUBE_GENERATOR,
      regions: this.regions,
      anomalies: this.anomalies,
      dayTime,
      player,
      gameMode,
      topology: { sizeX: this.world.shape.sizeX, sizeZ: this.world.shape.sizeZ },
      rngStates: streamStates(),
      ...(loose && { loose }),
    };
    try {
      await this.store.writeWorld(this.worldId, meta, cubes);
      this.world.confirmSaved(cubes);
      if (this.backups === backupsBefore) clearPending(this.worldId);
    } catch (e) {
      this.world.putBackDirty(cubes);
      throw e;
    }
  }
}
