import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { BlockType } from '../blocks/BlockTypes';
import { createEntity, stepFurnace, type BlockEntity, type EntityKind } from './BlockEntities';
import type { CommandListener, WorldCommand } from './Commands';
import { Chunk } from './Chunk';
import { chunkKey, wrapX, wrapZ } from './Torus';

export { chunkKey };
import type { GeneratedEntry } from '../persistence/SaveStore';

/** Veränderter Chunk, der nicht geladen ist. `dirty`: noch nicht im Speicher abgelegt. */
interface SavedEntry {
  cx: number;
  cz: number;
  blocks: Uint16Array;
  entities: Map<number, BlockEntity>;
  placed: Set<number>;
  states: Uint8Array | null;
  dirty: boolean;
}

/** Ein Chunk, der zum Speichern ansteht. Die Arrays gehören noch dem Chunk und müssen sofort kodiert werden. */
export interface SaveRecord {
  cx: number;
  cz: number;
  blocks: Uint16Array;
  entities: Map<number, BlockEntity>;
  placed: Set<number>;
  states: Uint8Array | null;
}

/** Daten eines Chunks aus dem Datenträger (dekodiert). */
export interface DiskChunk {
  blocks: Uint16Array;
  entities: Map<number, BlockEntity>;
  placed: Set<number>;
  states: Uint8Array | null;
  /** Unbekannte Blöcke oder Items im Stand: erneutes Speichern würde sie verlieren. */
  incomplete?: boolean;
}

/** So oft wird ein gespeicherter Chunk gelesen, bevor er gesperrt wird. */
const READ_ATTEMPTS = 3;

/** Reine Blockdaten-Sicht auf die geladenen Chunks. */
export class World {
  /** Höhe der Welt: Blöcke liegen in [minY, maxY). Die Würfelwelt hat keine Grenzen. */
  readonly minY: number = 0;
  readonly maxY: number = CHUNK_HEIGHT;
  readonly chunks = new Map<number, Chunk>();
  /**
   * Veränderte Chunks, die noch nicht auf dem Datenträger stehen (Speicher begrenzen, Phase 1c). Nach dem
   * Schreiben werden sie aus dem Speicher entfernt. Ein Chunk, der nur dort liegt, ist nicht geladen.
   */
  private saved = new Map<number, SavedEntry>();
  /** Chunks, deren Stand auf dem Datenträger liegt. Sie werden bei Bedarf von dort gelesen. */
  private onDisk = new Set<number>();
  /** Schlüssel der Chunks, die gerade geschrieben werden. Verlässt einer die Welt, bleibt er bis zum Ende im Speicher. */
  private inFlight = new Set<number>();
  private diskLoader: ((cx: number, cz: number) => Promise<DiskChunk | null>) | null = null;
  private commandListeners = new Set<CommandListener>();
  /** Wird aufgerufen, wenn ein Chunk gesperrt wird, weil sein Stand nicht lesbar ist. */
  onLocked: ((cx: number, cz: number) => void) | null = null;
  /** Welt-Index: Generatorversion je Chunk, sobald er zum ersten Mal erzeugt wurde (D4). */
  private generated = new Map<number, number>();
  /** Neue Einträge des Index, die noch nicht gespeichert sind. */
  private generatedPending = new Map<number, GeneratedEntry>();

  /** Übernimmt den gespeicherten Welt-Index beim Laden. */
  loadGenerated(entries: GeneratedEntry[]): void {
    for (const e of entries) this.generated.set(chunkKey(e.cx, e.cz), e.version);
  }

  /** Generatorversion, mit der dieser Chunk schon einmal erzeugt wurde; undefined = noch nie. */
  generatedVersion(cx: number, cz: number): number | undefined {
    return this.generated.get(chunkKey(cx, cz));
  }

  /** Hält fest, mit welcher Version ein Chunk zum ersten Mal erzeugt wurde. Schon bekannte bleiben. */
  markGenerated(cx: number, cz: number, version: number): void {
    const key = chunkKey(cx, cz);
    if (this.generated.has(key)) return;
    this.generated.set(key, version);
    this.generatedPending.set(key, { cx, cz, version });
  }

  /** Liefert (und entnimmt) die neuen Einträge des Index zum Speichern. */
  collectGenerated(): GeneratedEntry[] {
    const out = [...this.generatedPending.values()];
    this.generatedPending.clear();
    return out;
  }

  /** Macht `collectGenerated` rückgängig, wenn das Schreiben fehlschlägt. */
  markGeneratedUnsaved(entries: GeneratedEntry[]): void {
    for (const e of entries) this.generatedPending.set(chunkKey(e.cx, e.cz), e);
  }

  /** Liest den Chunk-Stand vom Datenträger. Ohne Loader gibt es keinen Datenträger. */
  setDiskLoader(loader: (cx: number, cz: number) => Promise<DiskChunk | null>): void {
    this.diskLoader = loader;
  }

  /** Markiert Chunks, deren Stand auf dem Datenträger liegt. Die Daten bleiben dort, bis sie gebraucht werden. */
  markOnDisk(keys: { cx: number; cz: number }[]): void {
    for (const k of keys) this.onDisk.add(chunkKey(k.cx, k.cz));
  }

  /** Gibt es einen gespeicherten Stand für diesen Chunk, im Speicher oder auf dem Datenträger? */
  hasStored(cx: number, cz: number): boolean {
    const key = chunkKey(cx, cz);
    return this.saved.has(key) || (this.onDisk.has(key) && this.diskLoader !== null);
  }

  /**
   * Stellt einen früher veränderten Chunk wieder her: zuerst aus dem Speicher, sonst vom Datenträger.
   * false, wenn es nichts wiederherzustellen gibt; dann erzeugt der Aufrufer das Gelände neu.
   * Lässt sich ein vorhandener Stand nicht lesen, wird der Chunk zusätzlich gesperrt (B9): das neu
   * erzeugte Gelände darf den Stand nie überschreiben. Beim nächsten Laden wird erneut gelesen.
   */
  async restoreStored(c: Chunk): Promise<boolean> {
    if (this.takeSavedInto(c)) return true;
    const key = chunkKey(c.cx, c.cz);
    if (!this.onDisk.has(key) || !this.diskLoader) return false;
    for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
      try {
        const d = await this.diskLoader(c.cx, c.cz);
        if (!d) return false;
        c.blocks = d.blocks;
        c.entities = d.entities;
        c.placed = d.placed;
        c.cellStates = d.states;
        c.state = 'ready';
        c.modified = true;
        c.saveDirty = false; // der Stand auf dem Datenträger ist aktuell
        if (d.incomplete) this.lock(c);
        return true;
      } catch (e) {
        if (attempt === READ_ATTEMPTS) console.error(`Chunk ${c.cx},${c.cz} nicht lesbar`, e);
      }
    }
    this.lock(c);
    return false;
  }

  private lock(c: Chunk): void {
    c.locked = true;
    this.onLocked?.(c.cx, c.cz);
  }

  /** Liegt die Stelle in einem gesperrten Chunk? */
  isLocked(x: number, z: number): boolean {
    return !!this.getChunk(Math.floor(wrapX(x) / CHUNK_SIZE), Math.floor(wrapZ(z) / CHUNK_SIZE))?.locked;
  }

  /** Nach erfolgreichem Schreiben: die Chunks liegen auf dem Datenträger und verlassen den Speicher. */
  releaseWritten(records: SaveRecord[]): void {
    for (const r of records) {
      const key = chunkKey(r.cx, r.cz);
      this.inFlight.delete(key);
      this.onDisk.add(key);
      const e = this.saved.get(key);
      if (e && !e.dirty && e.blocks === r.blocks) this.saved.delete(key);
    }
  }

  /** Legt die Daten eines Chunks aus dem Speicher ab, ohne ihn zu laden. */
  putSaved(
    cx: number, cz: number, blocks: Uint16Array, entities: Map<number, BlockEntity>, dirty = false,
    placed: Set<number> = new Set(), states: Uint8Array | null = null,
  ): void {
    this.saved.set(chunkKey(cx, cz), { cx, cz, blocks, entities, placed, states, dirty });
  }

  /**
   * Stellt einen früher veränderten Chunk wieder her, statt ihn neu zu erzeugen. Der Chunk übernimmt
   * auch, ob seine Daten noch nicht gespeichert sind. false, wenn es keine gespeicherten Daten gibt.
   */
  takeSavedInto(c: Chunk): boolean {
    const key = chunkKey(c.cx, c.cz);
    const e = this.saved.get(key);
    if (!e) return false;
    this.saved.delete(key);
    c.blocks = e.blocks;
    c.entities = e.entities;
    c.placed = e.placed;
    c.cellStates = e.states;
    c.state = 'ready';
    c.modified = true; // setzt auch saveDirty ...
    c.saveDirty = e.dirty; // ... was hier auf den gemerkten Stand gebracht wird
    return true;
  }

  /** Liefert (und entnimmt) gespeicherte Blockdaten eines früher veränderten Chunks. */
  takeSaved(cx: number, cz: number): Uint16Array | undefined {
    const key = chunkKey(cx, cz);
    const e = this.saved.get(key);
    if (!e) return undefined;
    this.saved.delete(key);
    return e.blocks;
  }

  /** Liefert (und entnimmt) die Block-Entities eines früher veränderten Chunks. */
  takeSavedEntities(cx: number, cz: number): Map<number, BlockEntity> | undefined {
    const key = chunkKey(cx, cz);
    const e = this.saved.get(key);
    if (!e) return undefined;
    this.saved.delete(key);
    return e.entities;
  }

  /** Entfernt einen Chunk; veränderte Chunks bleiben mit Blöcken und Block-Entities erhalten. */
  removeChunk(c: Chunk): void {
    const key = chunkKey(c.cx, c.cz);
    // Nur was noch nicht auf dem Datenträger steht, wandert in den Speicher; der Rest liegt schon dort
    if (c.modified && !c.locked && c.blocks && (c.saveDirty || this.inFlight.has(key))) {
      this.saved.set(key, { cx: c.cx, cz: c.cz, blocks: c.blocks, entities: c.entities, placed: c.placed, states: c.cellStates, dirty: c.saveDirty });
    }
    if (this.chunks.get(key) === c) this.chunks.delete(key);
  }

  /**
   * Sammelt alle Chunks, die seit dem letzten Speichern verändert wurden, und markiert sie als gespeichert.
   * Fehlschlägt das Schreiben, muss der Aufrufer `markUnsaved` mit denselben Einträgen aufrufen.
   */
  collectDirty(): SaveRecord[] {
    const out: SaveRecord[] = [];
    for (const c of this.chunks.values()) {
      if (c.locked || !c.modified || !c.saveDirty || !c.blocks || c.state !== 'ready') continue;
      out.push({ cx: c.cx, cz: c.cz, blocks: c.blocks, entities: c.entities, placed: c.placed, states: c.cellStates });
      c.saveDirty = false;
      this.inFlight.add(chunkKey(c.cx, c.cz));
    }
    for (const [key, e] of this.saved) {
      if (!e.dirty) continue;
      out.push({ cx: e.cx, cz: e.cz, blocks: e.blocks, entities: e.entities, placed: e.placed, states: e.states });
      e.dirty = false;
      this.inFlight.add(key);
    }
    return out;
  }

  /** Macht `collectDirty` rückgängig, wenn das Schreiben fehlschlägt, damit beim nächsten Mal erneut gespeichert wird. */
  markUnsaved(records: SaveRecord[]): void {
    for (const r of records) {
      const key = chunkKey(r.cx, r.cz);
      this.inFlight.delete(key);
      const c = this.chunks.get(key);
      if (c && c.blocks === r.blocks) {
        c.saveDirty = true;
        continue;
      }
      const e = this.saved.get(key);
      if (e && e.blocks === r.blocks) e.dirty = true;
    }
  }

  /** Gibt es seit dem letzten Speichern Änderungen? Anders als `collectDirty` verändert das nichts. */
  hasDirty(): boolean {
    if (this.generatedPending.size > 0) return true;
    for (const c of this.chunks.values()) if (!c.locked && c.modified && c.saveDirty && c.blocks && c.state === 'ready') return true;
    for (const e of this.saved.values()) if (e.dirty) return true;
    return false;
  }

  get savedCount(): number {
    return this.saved.size;
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  /** Ist dort, wo ein Körper steht, schon Welt? `y` braucht nur die Würfelwelt. */
  isLoadedAt(wx: number, wz: number, _y?: number): boolean {
    const c = this.getChunk(Math.floor(wx / CHUNK_SIZE), Math.floor(wz / CHUNK_SIZE));
    return !!c && c.state === 'ready';
  }

  /** Bekannt und veränderbar. Außerhalb der Welthöhe liegt Luft, die man kennt. */
  isKnown(x: number, y: number, z: number): boolean {
    if (y < this.minY || y >= this.maxY) return true;
    const c = this.getChunk(Math.floor(wrapX(x) / CHUNK_SIZE), Math.floor(wrapZ(z) / CHUNK_SIZE));
    return !!c && c.state === 'ready' && !!c.blocks && !c.locked;
  }

  /** Höhen, in denen man in dieser Spalte nach einer Standfläche sucht (einschließlich). `y`: wo der Spieler ist. */
  scanRange(_x: number, _z: number, _y?: number): [number, number] {
    return [0, CHUNK_HEIGHT - 1];
  }

  /** Alle Block-Entities der geladenen Chunks. */
  forEachEntity(visit: (x: number, y: number, z: number, e: BlockEntity) => void): void {
    for (const c of this.chunks.values()) {
      if (c.state !== 'ready' || c.entities.size === 0) continue;
      for (const [index, e] of [...c.entities]) {
        // Zellenindex in Koordinaten zurückrechnen (gleiche Indizierung wie `locate`)
        const rem = index % (CHUNK_SIZE * CHUNK_SIZE);
        visit(c.cx * CHUNK_SIZE + (rem % CHUNK_SIZE), Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE)), c.cz * CHUNK_SIZE + Math.floor(rem / CHUNK_SIZE), e);
      }
    }
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockType.AIR;
    x = wrapX(x); z = wrapZ(z);
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = this.chunks.get(chunkKey(cx, cz));
    if (!c || !c.blocks) return BlockType.AIR;
    return c.blocks[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)];
  }

  /** Gepacktes Licht (Himmel und Block, siehe Lighting.ts) an dieser Stelle; null, wenn unbekannt. */
  lightAt(x: number, y: number, z: number): number | null {
    const loc = this.locate(x, y, z);
    if (!loc || !loc.chunk.light) return null;
    return loc.chunk.light[loc.index];
  }

  /** Hat der Spieler (oder ein Einsturz) diesen Block gesetzt? Natürliches Gelände liefert false. */
  isPlaced(x: number, y: number, z: number): boolean {
    const loc = this.locate(x, y, z);
    return !!loc && loc.chunk.placed.has(loc.index);
  }

  /** Setzt oder löscht die Markierung „gesetzt“. Gameplay läuft über applyCommand, das macht es selbst. */
  markPlaced(x: number, y: number, z: number, on: boolean): void {
    const loc = this.locateWritable(x, y, z);
    if (!loc) return;
    if (on) loc.chunk.placed.add(loc.index);
    else loc.chunk.placed.delete(loc.index);
  }

  /** Block-Entity an einer Position, falls vorhanden. */
  entityAt(x: number, y: number, z: number): BlockEntity | undefined {
    const loc = this.locate(x, y, z);
    return loc ? loc.chunk.entities.get(loc.index) : undefined;
  }

  /** Vorhandene Block-Entity zurückgeben oder eine neue derselben Art anlegen. */
  ensureEntity(x: number, y: number, z: number, kind: EntityKind): BlockEntity | undefined {
    const loc = this.locateWritable(x, y, z);
    if (!loc) return undefined;
    let e = loc.chunk.entities.get(loc.index);
    if (!e) {
      e = createEntity(kind);
      loc.chunk.entities.set(loc.index, e);
    }
    loc.chunk.modified = true;
    return e;
  }

  /** Markiert den Chunk einer Block-Entity als verändert, z. B. nach Änderungen im Inventar. */
  markEntityChanged(x: number, y: number, z: number): void {
    const loc = this.locate(x, y, z);
    if (loc) loc.chunk.modified = true;
  }

  /** Meldet sich für alle Commands an. Liefert eine Funktion zum Abmelden. */
  onCommand(listener: CommandListener): () => void {
    this.commandListeners.add(listener);
    return () => this.commandListeners.delete(listener);
  }

  /** Einziger Eingang für Gameplay-Änderungen an der Welt. */
  applyCommand(cmd: WorldCommand): boolean {
    let ok: boolean;
    switch (cmd.kind) {
      case 'setBlock':
        ok = this.setBlock(cmd.x, cmd.y, cmd.z, cmd.id, cmd.state ?? 0);
        // Was über Commands entsteht, ist gebaut (Spieler, Einsturz) und unterliegt der Statik
        if (ok) this.markPlaced(cmd.x, cmd.y, cmd.z, cmd.id !== BlockType.AIR);
        if (ok && cmd.entity) this.ensureEntity(cmd.x, cmd.y, cmd.z, cmd.entity);
        break;
      case 'setSlot': {
        const e = this.isLocked(cmd.x, cmd.z) ? undefined : this.entityAt(cmd.x, cmd.y, cmd.z);
        ok = !!e;
        if (e) {
          e.inv.set(cmd.slot, cmd.stack ? { ...cmd.stack } : null);
          this.markEntityChanged(cmd.x, cmd.y, cmd.z);
        }
        break;
      }
      case 'ensureEntity':
        ok = !!this.ensureEntity(cmd.x, cmd.y, cmd.z, cmd.entity);
        break;
      case 'tickFurnace': {
        const e = this.isLocked(cmd.x, cmd.z) ? undefined : this.entityAt(cmd.x, cmd.y, cmd.z);
        ok = !!e && e.kind === 'furnace';
        if (e && ok) {
          stepFurnace(e, cmd.dt);
          if (e.burnLeft > 0 || e.cook > 0) this.markEntityChanged(cmd.x, cmd.y, cmd.z);
        }
        break;
      }
      default: {
        const unreachable: never = cmd;
        throw new Error(`Unbekannter Command: ${unreachable}`);
      }
    }
    for (const l of this.commandListeners) l(cmd, ok);
    return ok;
  }

  /**
   * Setzt einen Block direkt und markiert betroffene Chunks (inkl. Nachbarn an der Grenze) zum Neu-Meshen.
   * Gameplay nutzt applyCommand. Diese Methode ist für Weltgenerierung und Persistenz gedacht.
   */
  /** Zustandsbyte einer Zelle (D5). 0 für Zellen ohne Zustand und für nicht geladene Stellen. */
  getCellState(x: number, y: number, z: number): number {
    const loc = this.locate(x, y, z);
    return loc?.chunk.cellStates?.[loc.index] ?? 0;
  }

  /** Setzt das Zustandsbyte einer Zelle. false, wenn die Stelle nicht geladen ist. */
  setCellState(x: number, y: number, z: number, value: number): boolean {
    const loc = this.locateWritable(x, y, z);
    if (!loc) return false;
    const c = loc.chunk;
    const v = value & 0xff;
    if (!c.cellStates) {
      if (v === 0) return true;
      c.cellStates = new Uint8Array(c.blocks!.length);
    }
    if (c.cellStates[loc.index] === v) return true;
    c.cellStates[loc.index] = v;
    c.modified = true;
    this.markDirty(c);
    return true;
  }

  setBlock(x: number, y: number, z: number, id: number, state = 0): boolean {
    const loc = this.locateWritable(x, y, z);
    if (!loc) return false;
    const { chunk: c, index: i, lx, lz, cx, cz } = loc;
    // Ändert sich der Block, verschwindet eine Block-Entity an dieser Stelle
    if (c.blocks![i] !== id) {
      c.entities.delete(i);
      if (c.cellStates) c.cellStates[i] = 0; // ein neuer Block hat keinen alten Zustand
    }
    if (id === BlockType.AIR) c.placed.delete(i);
    c.blocks![i] = id;
    // Das Zustandsbyte gehört zur Zelle, auch wenn die ID gleich bleibt (z. B. Tür öffnen)
    const v = state & 0xff;
    if (v !== 0 || c.cellStates) {
      if (!c.cellStates) c.cellStates = new Uint8Array(c.blocks!.length);
      c.cellStates[i] = v;
    }
    c.modified = true;
    this.markDirty(c);
    if (lx === 0) this.markNeighbor(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markNeighbor(cx + 1, cz);
    if (lz === 0) this.markNeighbor(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markNeighbor(cx, cz + 1);
    return true;
  }

  /** Chunk, lokale Zellennummer und Koordinaten; null bei fehlendem oder nicht bereitem Chunk. */
  private locate(x: number, y: number, z: number) {
    if (y < 0 || y >= CHUNK_HEIGHT) return null;
    x = wrapX(x); z = wrapZ(z);
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = this.getChunk(cx, cz);
    if (!c || !c.blocks) return null;
    const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
    return { chunk: c, index: (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx, lx, lz, cx, cz };
  }

  /** Wie `locate`, aber null für gesperrte Chunks. */
  private locateWritable(x: number, y: number, z: number) {
    const loc = this.locate(x, y, z);
    return loc?.chunk.locked ? null : loc;
  }

  /** Nachbar an der Grenze: nur neu meshen. Sein Licht ändert sich erst, wenn die Grenze sich ändert. */
  private markNeighbor(cx: number, cz: number) {
    const n = this.getChunk(cx, cz);
    if (n && n.state === 'ready') {
      n.dirty = true;
      n.urgent = true;
    }
  }
  /** Eigener Chunk verändert: neu meshen und Licht berechnen. */
  private markDirty(c: Chunk) {
    c.dirty = true;
    c.urgent = true;
    c.lightDirty = true;
  }
}
