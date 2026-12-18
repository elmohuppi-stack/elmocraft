import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { BlockType } from '../blocks/BlockTypes';
import { Chunk } from './Chunk';

export const chunkKey = (cx: number, cz: number) => (cx + 0x8000) * 0x10000 + (cz + 0x8000);

/** Reine Blockdaten-Sicht auf die geladenen Chunks. */
export class World {
  readonly chunks = new Map<number, Chunk>();
  /** Blockdaten entladener, veränderter Chunks (später die Quelle für die Persistenz). */
  private saved = new Map<number, Uint16Array>();

  /** Liefert (und entnimmt) gespeicherte Blockdaten eines früher veränderten Chunks. */
  takeSaved(cx: number, cz: number): Uint16Array | undefined {
    const key = chunkKey(cx, cz);
    const data = this.saved.get(key);
    if (data) this.saved.delete(key);
    return data;
  }

  /** Entfernt einen Chunk; veränderte Chunks bleiben als Blockdaten erhalten. */
  removeChunk(c: Chunk): void {
    const key = chunkKey(c.cx, c.cz);
    if (c.modified && c.blocks) this.saved.set(key, c.blocks);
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

  /** Setzt einen Block und markiert betroffene Chunks (inkl. Nachbarn an der Grenze) zum Neu-Meshen. */
  setBlock(x: number, y: number, z: number, id: number): boolean {
    if (y < 0 || y >= CHUNK_HEIGHT) return false;
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = this.getChunk(cx, cz);
    if (!c || !c.blocks) return false;
    const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
    c.blocks[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] = id;
    c.modified = true;
    this.markDirty(c);
    if (lx === 0) this.markNeighbor(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markNeighbor(cx + 1, cz);
    if (lz === 0) this.markNeighbor(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markNeighbor(cx, cz + 1);
    return true;
  }

  private markNeighbor(cx: number, cz: number) {
    const n = this.getChunk(cx, cz);
    if (n && n.state === 'ready') this.markDirty(n);
  }
  private markDirty(c: Chunk) {
    c.dirty = true;
    c.urgent = true;
  }
}
