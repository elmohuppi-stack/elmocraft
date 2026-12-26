import { BufferAttribute, BufferGeometry, Fog, Mesh, MeshLambertMaterial, Scene } from 'three';
import {
  CHUNK_SIZE, FAR2_BLOCK_CHUNKS, FAR2_BLOCKS, FAR2_CHUNKS, FAR2_STEP,
  FAR_BLOCK_CHUNKS, FAR_CHUNKS, FAR_STEP, SEA_LEVEL,
} from '../core/Config';
import { Biome, SNOW_LINE, TerrainGenerator } from './TerrainGenerator';
import { chunkKey, wrapIn, wrapX, wrapZ, world } from './Torus';
import { localX, localZ } from '../core/RenderOrigin';

/**
 * Fernsicht als Detailstufen: Gelände ohne Blöcke, nur als Höhenfläche aus der Höhenformel des Generators.
 * Stufe 1 (nah): Raster von FAR_STEP Blöcken bis FAR_CHUNKS Chunks.
 * Stufe 2 (fern): Raster von FAR2_STEP Blöcken bis FAR2_CHUNKS Chunks, ohne die Fläche, die Stufe 1 schon abdeckt.
 */

/** Um wie viele Blöcke die Fläche unter dem Gelände liegt, damit sie in geladenen Chunks verdeckt wird. */
const FAR_SINK = 2;
/** Stücke pro Bild, die die Höhen berechnen (läuft auf dem Hauptthread, je Stufe). */
const BUILD_PER_FRAME = 2;

type RGB = [number, number, number];
const GRASS: RGB = [0.36, 0.6, 0.28];
const FOREST: RGB = [0.2, 0.45, 0.2];
const SWAMP: RGB = [0.3, 0.4, 0.25];
const SAND: RGB = [0.86, 0.8, 0.55];
const STONE: RGB = [0.5, 0.5, 0.52];
const SNOW: RGB = [0.95, 0.96, 1];
const WATER: RGB = [0.18, 0.38, 0.7];

type Info = ReturnType<TerrainGenerator['columnInfo']>;

/** Farbe und Höhe einer Spalte, so wie der Generator sie auch für den nahen Bereich wählt. */
export function farColumn(info: Info): { y: number; color: RGB } {
  const h = info.height;
  if (h < SEA_LEVEL) return { y: SEA_LEVEL + 0.6, color: WATER };
  const y = h + 1 - FAR_SINK;
  if (info.biome === Biome.MOUNTAINS) return { y, color: h > SNOW_LINE ? SNOW : h > 64 ? STONE : GRASS };
  if (info.biome === Biome.DESERT) return { y, color: SAND };
  if (h <= SEA_LEVEL + 1 && info.biome !== Biome.SWAMP) return { y, color: SAND };
  if (info.biome === Biome.SWAMP) return { y, color: SWAMP };
  if (info.biome === Biome.FOREST) return { y, color: FOREST };
  return { y, color: GRASS };
}

/** Woher die Fernsicht ihr Gelände nimmt und wann zwei Stellen dieselbe sind. */
export interface FarSource {
  column(x: number, z: number): { y: number; color: RGB };
  /** Schlüssel eines Stücks aus `blockChunks` × `blockChunks` Chunks. */
  pieceKey(bx: number, bz: number, blockChunks: number): string;
  chunkKey(cx: number, cz: number): number | string;
  /** Auch die ferne Stufe absenken, damit an der Grenze zwischen beiden keine Fuge klafft. */
  level?: boolean;
}

/** Säulenwelt: Stücke, die um eine Welt-Länge verschoben sind, sind dasselbe. */
export function torusSource(seed: string): FarSource {
  const gen = new TerrainGenerator(seed);
  return {
    column: (x, z) => farColumn(gen.columnInfo(wrapX(x), wrapZ(z))),
    pieceKey: (bx, bz, bc) => `${wrapIn(bx, world().chunksX / bc)},${wrapIn(bz, world().chunksZ / bc)}`,
    chunkKey,
  };
}

/** Prüft, ob ein Chunk schon von einer anderen Stufe abgedeckt ist. */
export interface Cover {
  has(cx: number, cz: number): boolean;
  /** Ändert sich bei jeder Änderung der Abdeckung. */
  version: number;
}

interface Block {
  mesh: Mesh;
  pos: Float32Array;
  col: Float32Array;
  /** Ursprung des Stücks in Welt-Blöcken (nicht verpackt, darf über den Rand zeigen). */
  ox: number;
  oz: number;
}

/** Eine Detailstufe: Stücke aus Höhenproben, die um den Spieler gehalten werden. */
class FarLayer {
  private blocks = new Map<string, Block>();
  private queue: { bx: number; bz: number }[] = [];
  private rangeKey = '';
  private coverKey = '';
  /** Wächst bei jeder Änderung der fertigen Stücke. */
  version = 0;
  /** Stücke, deren Ausschnitt sich geändert hat und die neu indiziert werden müssen. */
  private stale = new Set<string>();
  private readonly blockWorld: number;
  private readonly n: number;
  private readonly v: number;

  constructor(
    private scene: Scene,
    private source: FarSource,
    private material: MeshLambertMaterial,
    private step: number,
    private blockChunks: number,
    private rangeChunks: number,
    private sink: boolean,
    /** Chunks, über denen diese Stufe nichts zeichnet. */
    private hidden: (cx: number, cz: number) => boolean = () => false,
  ) {
    this.blockWorld = blockChunks * CHUNK_SIZE;
    this.n = this.blockWorld / step;
    this.v = this.n + 1;
  }

  /** Ob ein Chunk in einem fertigen Stück dieser Stufe liegt. */
  has(cx: number, cz: number): boolean {
    return this.blocks.has(this.keyFor(Math.floor(cx / this.blockChunks), Math.floor(cz / this.blockChunks)));
  }

  private keyFor(bx: number, bz: number): string {
    return this.source.pieceKey(bx, bz, this.blockChunks);
  }

  /** Der Ausschnitt über diesem Chunk hat sich geändert. */
  invalidate(cx: number, cz: number): void {
    this.stale.add(this.keyFor(Math.floor(cx / this.blockChunks), Math.floor(cz / this.blockChunks)));
  }

  private reindex(block: Block, cover: Cover | null): void {
    const idx = this.indexFor(block.ox / this.blockWorld, block.oz / this.blockWorld, cover);
    block.mesh.geometry.setIndex(new BufferAttribute(idx, 1));
  }

  /** Stellt alle Stücke relativ zum Bezugspunkt auf (siehe RenderOrigin). */
  place(): void {
    for (const b of this.blocks.values()) b.mesh.position.set(localX(b.ox), 0, localZ(b.oz));
  }

  update(pcx: number, pcz: number, cover: Cover | null): void {
    const bc = this.blockChunks, rc = this.rangeChunks;
    const r = {
      minBx: Math.floor((pcx - rc) / bc), maxBx: Math.floor((pcx + rc) / bc),
      minBz: Math.floor((pcz - rc) / bc), maxBz: Math.floor((pcz + rc) / bc),
    };
    const rKey = `${r.minBx},${r.maxBx},${r.minBz},${r.maxBz}`;
    if (rKey !== this.rangeKey) {
      this.rangeKey = rKey;
      // Stücke im Bereich, verpackt auf dem Torus: am Rand der Welt stimmen so die Schlüssel überein
      const want = new Set<string>();
      for (let bz = r.minBz; bz <= r.maxBz; bz++) {
        for (let bx = r.minBx; bx <= r.maxBx; bx++) want.add(this.keyFor(bx, bz));
      }
      for (const [key, block] of this.blocks) {
        if (want.has(key)) continue;
        this.scene.remove(block.mesh);
        block.mesh.geometry.dispose();
        this.blocks.delete(key);
        this.version++;
      }
      const cx = (r.minBx + r.maxBx) / 2, cz = (r.minBz + r.maxBz) / 2;
      const q: { bx: number; bz: number; d: number }[] = [];
      for (let bz = r.minBz; bz <= r.maxBz; bz++) for (let bx = r.minBx; bx <= r.maxBx; bx++) {
        if (!this.blocks.has(this.keyFor(bx, bz))) q.push({ bx, bz, d: (bx - cx) ** 2 + (bz - cz) ** 2 });
      }
      q.sort((a, b) => a.d - b.d);
      this.queue = q;
    }
    for (let i = 0; i < BUILD_PER_FRAME && this.queue.length > 0; i++) {
      const { bx, bz } = this.queue.shift()!;
      if (!this.blocks.has(this.keyFor(bx, bz))) this.build(bx, bz, cover);
    }
    // Fertige Stücke mit Ausschnitt neu indizieren, wenn die andere Stufe sich geändert hat.
    const cKey = cover ? `${cover.version}` : '-';
    if (cKey !== this.coverKey) {
      this.coverKey = cKey;
      for (const block of this.blocks.values()) this.reindex(block, cover);
    } else {
      for (const key of this.stale) {
        const block = this.blocks.get(key);
        if (block) this.reindex(block, cover);
      }
    }
    this.stale.clear();
  }

  get pending(): number { return this.queue.length; }
  get count(): number { return this.blocks.size; }

  /** Zwei Dreiecke je Rasterquadrat; Quadrate, die schon eine andere Stufe zeigt, entfallen. */
  private indexFor(bx: number, bz: number, cover: Cover | null): Uint32Array {
    const out: number[] = [];
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        const cx = Math.floor((bx * this.blockWorld + i * this.step) / CHUNK_SIZE);
        const cz = Math.floor((bz * this.blockWorld + j * this.step) / CHUNK_SIZE);
        if (cover?.has(cx, cz) || this.hidden(cx, cz)) continue;
        const a = j * this.v + i, b = a + 1, c = a + this.v, d = c + 1;
        out.push(a, c, b, b, c, d);
      }
    }
    return Uint32Array.from(out);
  }

  private build(bx: number, bz: number, cover: Cover | null): void {
    const { v, step } = this;
    const pos = new Float32Array(v * v * 3);
    const col = new Float32Array(v * v * 3);
    const ox = bx * this.blockWorld, oz = bz * this.blockWorld;
    for (let j = 0; j < v; j++) {
      for (let i = 0; i < v; i++) {
        // Die Eckpunkte liegen lokal zum Stück
        const { y, color } = this.source.column(ox + i * step, oz + j * step);
        const p = (j * v + i) * 3;
        pos[p] = i * step; pos[p + 1] = this.sink ? y : y + FAR_SINK; pos[p + 2] = j * step;
        col[p] = color[0]; col[p + 1] = color[1]; col[p + 2] = color[2];
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3));
    geometry.setAttribute('color', new BufferAttribute(col, 3));
    geometry.setIndex(new BufferAttribute(this.indexFor(bx, bz, cover), 1));
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, this.material);
    mesh.position.set(localX(ox), 0, localZ(oz));
    this.scene.add(mesh);
    this.blocks.set(this.keyFor(bx, bz), { mesh, pos, col, ox, oz });
    this.version++;
  }
}

export class FarTerrain {
  readonly fog: Fog;
  private inner: FarLayer;
  private outer: FarLayer;
  /** Chunks, die als Blöcke sichtbar sind (haben ein Mesh). */
  private meshed = new Set<number | string>();

  constructor(scene: Scene, private readonly source: FarSource) {
    const material = new MeshLambertMaterial({ vertexColors: true });
    this.fog = new Fog(0x9fc6e8, 50, FAR2_BLOCKS);
    scene.fog = this.fog;
    this.inner = new FarLayer(scene, source, material, FAR_STEP, FAR_BLOCK_CHUNKS, FAR_CHUNKS, true,
      (cx, cz) => this.hides(cx, cz));
    // Außen ohne Absenkung: die Stufe liegt ohnehin weit weg und die Kante wird vom Nebel verschluckt.
    this.outer = new FarLayer(scene, source, material, FAR2_STEP, FAR2_BLOCK_CHUNKS, FAR2_CHUNKS, !!source.level);
  }

  /**
   * Meldet, ob ein Chunk als Blöcke sichtbar ist. Unter sichtbaren Chunks wird die nahe Stufe
   * ausgeschnitten, sonst steht sie in jeder Grube, die tiefer als FAR_SINK reicht.
   */
  setMeshed(cx: number, cz: number, on: boolean): void {
    const key = this.source.chunkKey(cx, cz);
    if (this.meshed.has(key) === on) return;
    if (on) this.meshed.add(key);
    else this.meshed.delete(key);
    for (const [dx, dz] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) this.inner.invalidate(cx + dx, cz + dz);
  }

  /**
   * Ausgeschnitten wird nur, wenn auch alle vier Nachbarn sichtbar sind: am Rand des geladenen
   * Bereichs bleibt die Fläche liegen und schließt den Spalt zwischen Chunkkante und Fernsicht.
   */
  hides(cx: number, cz: number): boolean {
    return [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dz]) => this.meshed.has(this.source.chunkKey(cx + dx, cz + dz)));
  }

  /** Stellt die Fernsicht relativ zum Bezugspunkt auf. */
  place(): void {
    this.inner.place();
    this.outer.place();
  }

  setFog(color: [number, number, number], near: number, far: number): void {
    this.fog.color.setRGB(color[0], color[1], color[2]);
    this.fog.near = near;
    this.fog.far = far;
  }

  update(pcx: number, pcz: number): void {
    this.inner.update(pcx, pcz, null);
    const cover: Cover = { has: (cx, cz) => this.inner.has(cx, cz), version: this.inner.version };
    this.outer.update(pcx, pcz, cover);
  }

  get pending(): number { return this.inner.pending + this.outer.pending; }
  get count(): number { return this.inner.count + this.outer.count; }
}
