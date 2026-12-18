import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { BlockType } from '../blocks/BlockTypes';
import { createEntity, type BlockEntity, type EntityKind } from './BlockEntities';
import { Chunk } from './Chunk';

export const chunkKey = (cx: number, cz: number) => (cx + 0x8000) * 0x10000 + (cz + 0x8000);

/** Reine Blockdaten-Sicht auf die geladenen Chunks. */
export class World {
  readonly chunks = new Map<number, Chunk>();
  /** Blockdaten entladener, veränderter Chunks (später die Quelle für die Persistenz). */
  private saved = new Map<number, Uint16Array>();
  private savedEntities = new Map<number, Map<number, BlockEntity>>();

  /** Liefert (und entnimmt) gespeicherte Blockdaten eines früher veränderten Chunks. */
  takeSaved(cx: number, cz: number): Uint16Array | undefined {
    const key = chunkKey(cx, cz);
    const data = this.saved.get(key);
    if (data) this.saved.delete(key);
    return data;
  }

  /** Liefert (und entnimmt) die Block-Entities eines früher veränderten Chunks. */
  takeSavedEntities(cx: number, cz: number): Map<number, BlockEntity> | undefined {
    const key = chunkKey(cx, cz);
    const data = this.savedEntities.get(key);
    if (data) this.savedEntities.delete(key);
    return data;
  }

  /** Entfernt einen Chunk; veränderte Chunks bleiben mit Blöcken und Block-Entities erhalten. */
  removeChunk(c: Chunk): void {
    const key = chunkKey(c.cx, c.cz);
    if (c.modified && c.blocks) {
      this.saved.set(key, c.blocks);
      this.savedEntities.set(key, c.entities);
    }
    if (this.chunks.get(key) === c) this.chunks.delete(key);
  }

  get savedCount(): number {
    return this.saved.size;
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  isLoadedAt(wx: number, wz: number): boolean {
    const c = this.getChunk(Math.floor(wx / CHUNK_SIZE), Math.floor(wz / CHUNK_SIZE));
    return !!c && c.state === 'ready';
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockType.AIR;
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = this.chunks.get(chunkKey(cx, cz));
    if (!c || !c.blocks) return BlockType.AIR;
    return c.blocks[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)];
  }

  /** Block-Entity an einer Position, falls vorhanden. */
  entityAt(x: number, y: number, z: number): BlockEntity | undefined {
    const loc = this.locate(x, y, z);
    return loc ? loc.chunk.entities.get(loc.index) : undefined;
  }

  /** Vorhandene Block-Entity zurückgeben oder eine neue derselben Art anlegen. */
  ensureEntity(x: number, y: number, z: number, kind: EntityKind): BlockEntity | undefined {
    const loc = this.locate(x, y, z);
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

  /** Setzt einen Block und markiert betroffene Chunks (inkl. Nachbarn an der Grenze) zum Neu-Meshen. */
  setBlock(x: number, y: number, z: number, id: number): boolean {
    const loc = this.locate(x, y, z);
    if (!loc) return false;
    const { chunk: c, index: i, lx, lz, cx, cz } = loc;
    // Ändert sich der Block, verschwindet eine Block-Entity an dieser Stelle
    if (c.blocks![i] !== id) c.entities.delete(i);
    c.blocks![i] = id;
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
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = this.getChunk(cx, cz);
    if (!c || !c.blocks) return null;
    const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
    return { chunk: c, index: (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx, lx, lz, cx, cz };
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
