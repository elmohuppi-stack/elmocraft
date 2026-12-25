import { configureWorld, Torus, WORLD_BLOCKS, world } from '../world/Torus';
import type { GameMode } from '../core/GameMode';
import type { SaveRecord, World } from '../world/World';
import { seedStreams, streamStates } from '../core/Random';
import { seedToNumber } from '../world/WorldSeed';
import { decodeChunk, encodeChunk } from './chunkCodec';
import { clearPending, readPending, readPendingLoose, readPendingPlayer, writePending, writePendingLoose, writePendingPlayer } from './PendingStore';
import type { LooseState, PlayerSave, SaveStore, StoredChunk, WorldMeta } from './SaveStore';

/**
 * Verbindet eine Welt mit dem Speicher. Geladen werden alle veränderten Chunks (sie landen als
 * gespeicherte Daten in der Welt und werden beim Betreten der Chunks wiederhergestellt).
 * Gespeichert werden nur veränderte Chunks, die seit dem letzten Speichern dazukamen.
 */
export class WorldPersistence {
  /** Schreibvorgänge laufen nacheinander, damit sich Speicherstände nicht überholen. */
  private queue: Promise<void> = Promise.resolve();
  /** Liefert fallende Blöcke und Gegenstände. Wird im selben Moment gelesen wie die Chunks, damit beides zusammenpasst. */
  looseProvider: (() => LooseState) | null = null;
  /** Zwischengespeichertes Bewegliches einer Welt, die noch keine Metadaten hat (sofort wieder verlassen). */
  orphanedLoose: LooseState | null = null;
  /** Chunks, die gerade geschrieben werden. Der Zwischenspeicher muss sie enthalten, falls das Schreiben abbricht. */
  private writing: SaveRecord[] = [];
  /** Zählt die Zwischenspeicherungen: ein älterer Schreibvorgang darf einen neueren Zwischenstand nicht löschen. */
  private backups = 0;

  constructor(
    private readonly world: World,
    private readonly store: SaveStore,
    readonly worldId: string,
    private readonly generatorVersion: number,
    private readonly identity: { seed: string; name: string } = { seed: worldId, name: worldId },
  ) {
    // Chunks, die nur auf dem Datenträger liegen, werden beim Betreten einzeln gelesen
    this.world.setDiskLoader(async (cx, cz) => {
      const stored = await this.store.readChunk(this.worldId, cx, cz);
      if (!stored) return null;
      const decoded = decodeChunk(stored.data);
      if (!decoded) throw new Error(`Unbekanntes Chunk-Format ${stored.data.format} oder falsche Größe`);
      return { ...decoded, incomplete: decoded.dropped > 0 };
    });
  }

  /**
   * Lädt Metadaten und die Liste der veränderten Chunks. null, wenn die Welt noch nicht gespeichert wurde.
   * Die Daten der Chunks bleiben auf dem Datenträger und werden erst beim Betreten gelesen (Speicher begrenzen).
   * Der Weltumfang wird vor den Chunks gesetzt, weil die Schlüssel der Chunks davon abhängen.
   */
  async load(): Promise<WorldMeta | null> {
    const [meta, keys, generated] = await Promise.all([
      this.store.readMeta(this.worldId), this.store.readChunkKeys(this.worldId), this.store.readGenerated(this.worldId),
    ]);
    // Gespeicherte Welt: ihr Umfang. Neue Welt: die Größe, die beim Start gewählt wurde (Standard: 2²²)
    if (meta) configureWorld(meta.topology ? new Torus(meta.topology.sizeX, meta.topology.sizeZ) : new Torus(WORLD_BLOCKS, WORLD_BLOCKS));
    // Zufallsfolgen der Welt: gespeicherter Zustand, sonst aus dem Seed (Phase 1c, K19)
    seedStreams(meta?.rngState ?? seedToNumber(this.identity.seed), meta?.rngStates);
    this.world.loadGenerated(generated);
    this.world.markOnDisk(keys);
    // Zwischenspeicher vom Verlassen der Seite ist neuer als die Datenbank: einspielen und erneut sichern
    for (const p of readPending(this.worldId)) this.world.putSaved(p.cx, p.cz, p.blocks, p.entities, true, p.placed, p.states);
    // Spielerstand vom Verlassen der Seite ist neuer als der gespeicherte
    const pendingPlayer = readPendingPlayer(this.worldId);
    const pendingLoose = readPendingLoose(this.worldId);
    // Ohne gespeicherte Metadaten bleibt die Welt neu, damit der gewählte Modus gilt.
    if (!meta) {
      this.orphanedLoose = pendingLoose;
      return null;
    }
    return { ...meta, ...(pendingPlayer && { player: pendingPlayer }), ...(pendingLoose && { loose: pendingLoose }) };
  }

  /**
   * Sichert die veränderten Chunks synchron im Zwischenspeicher, bevor die Seite verschwindet.
   * Die Chunks bleiben als ungespeichert markiert, damit der normale Speicherweg sie ebenfalls schreibt.
   */
  backupSync(player: PlayerSave | null): void {
    this.backups++;
    if (player) writePendingPlayer(this.worldId, player);
    if (this.looseProvider) writePendingLoose(this.worldId, this.looseProvider());
    const fresh = this.world.collectDirty();
    // Laufende Schreibvorgänge brechen beim Entladen ab: ihre Chunks gehören mit in den Zwischenspeicher
    const byKey = new Map(this.writing.map((r) => [`${r.cx},${r.cz}`, r]));
    for (const r of fresh) byKey.set(`${r.cx},${r.cz}`, r);
    if (byKey.size === 0) return;
    writePending(this.worldId, [...byKey.values()]);
    this.world.markUnsaved(fresh);
  }

  /** Speichert alle seit dem letzten Mal veränderten Chunks und den Spielerstand. */
  save(player: PlayerSave | null, dayTime: number, gameMode: GameMode = 'survival'): Promise<void> {
    const job = this.queue.then(() => this.write(player, dayTime, gameMode));
    this.queue = job.catch(() => {});
    return job;
  }

  private async write(player: PlayerSave | null, dayTime: number, gameMode: GameMode): Promise<void> {
    const records = this.world.collectDirty();
    const generated = this.world.collectGenerated();
    const loose = this.looseProvider?.();
    const backupsBefore = this.backups;
    this.writing = records;
    // Kodieren, bevor der nächste Frame die Arrays ändern kann
    const chunks: StoredChunk[] = records.map((r) => ({ cx: r.cx, cz: r.cz, data: encodeChunk(r.blocks, r.entities, r.placed, r.states) }));
    const meta: WorldMeta = {
      seed: this.identity.seed,
      name: this.identity.name,
      generatorVersion: this.generatorVersion,
      savedAt: Date.now(),
      dayTime,
      player,
      gameMode,
      topology: { sizeX: world().sizeX, sizeZ: world().sizeZ },
      rngStates: streamStates(),
      ...(loose && { loose }),
    };
    try {
      await this.store.write(this.worldId, meta, chunks, generated);
      this.world.releaseWritten(records);
      if (this.backups === backupsBefore) clearPending(this.worldId);
    } catch (e) {
      this.world.markUnsaved(records);
      this.world.markGeneratedUnsaved(generated);
      throw e;
    } finally {
      this.writing = [];
    }
  }
}
