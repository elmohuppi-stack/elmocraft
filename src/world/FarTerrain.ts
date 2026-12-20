import { BufferAttribute, BufferGeometry, Fog, Mesh, MeshLambertMaterial, Scene } from 'three';
import {
  CHUNK_SIZE, FAR2_BLOCK_CHUNKS, FAR2_BLOCKS, FAR2_CHUNKS, FAR2_STEP,
  FAR_BLOCK_CHUNKS, FAR_CHUNKS, FAR_STEP, SEA_LEVEL,
} from '../core/Config';
import { Biome, SNOW_LINE, TerrainGenerator } from './TerrainGenerator';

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
}

/** Eine Detailstufe: Stücke aus Höhenproben, die um den Spieler gehalten werden. */
class FarLayer {
  private blocks = new Map<string, Block>();
  private queue: { bx: number; bz: number }[] = [];
  private rangeKey = '';
  private coverKey = '';
  /** Wächst bei jeder Änderung der fertigen Stücke. */
  version = 0;
  private readonly blockWorld: number;
  private readonly n: number;
  private readonly v: number;

  constructor(
    private scene: Scene,
    private gen: TerrainGenerator,
    private material: MeshLambertMaterial,
    private step: number,
    private blockChunks: number,
    private rangeChunks: number,
    private sink: boolean,
  ) {
    this.blockWorld = blockChunks * CHUNK_SIZE;
    this.n = this.blockWorld / step;
    this.v = this.n + 1;
  }

  /** Ob ein Chunk in einem fertigen Stück dieser Stufe liegt. */
  has(cx: number, cz: number): boolean {
    return this.blocks.has(`${Math.floor(cx / this.blockChunks)},${Math.floor(cz / this.blockChunks)}`);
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
      for (const [key, block] of this.blocks) {
        const [bx, bz] = key.split(',').map(Number);
        if (bx < r.minBx || bx > r.maxBx || bz < r.minBz || bz > r.maxBz) {
          this.scene.remove(block.mesh);
          block.mesh.geometry.dispose();
          this.blocks.delete(key);
          this.version++;
        }
      }
      const cx = (r.minBx + r.maxBx) / 2, cz = (r.minBz + r.maxBz) / 2;
      const q: { bx: number; bz: number; d: number }[] = [];
      for (let bz = r.minBz; bz <= r.maxBz; bz++) for (let bx = r.minBx; bx <= r.maxBx; bx++) {
        if (!this.blocks.has(`${bx},${bz}`)) q.push({ bx, bz, d: (bx - cx) ** 2 + (bz - cz) ** 2 });
      }
      q.sort((a, b) => a.d - b.d);
      this.queue = q;
    }
    for (let i = 0; i < BUILD_PER_FRAME && this.queue.length > 0; i++) {
      const { bx, bz } = this.queue.shift()!;
      if (!this.blocks.has(`${bx},${bz}`)) this.build(bx, bz, cover);
    }
    // Fertige Stücke mit Ausschnitt neu indizieren, wenn die andere Stufe sich geändert hat.
    const cKey = cover ? `${cover.version}` : '-';
    if (cKey !== this.coverKey) {
      this.coverKey = cKey;
      for (const [key, block] of this.blocks) {
        const [bx, bz] = key.split(',').map(Number);
        block.mesh.geometry.setIndex(new BufferAttribute(this.indexFor(bx, bz, cover), 1));
      }
    }
  }

  get pending(): number { return this.queue.length; }
  get count(): number { return this.blocks.size; }

  /** Zwei Dreiecke je Rasterquadrat; Quadrate, die schon eine andere Stufe zeigt, entfallen. */
  private indexFor(bx: number, bz: number, cover: Cover | null): Uint32Array {
    const out: number[] = [];
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        if (cover) {
          const wx = bx * this.blockWorld + i * this.step, wz = bz * this.blockWorld + j * this.step;
          if (cover.has(Math.floor(wx / CHUNK_SIZE), Math.floor(wz / CHUNK_SIZE))) continue;
        }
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
    for (let j = 0; j < v; j++) {
      for (let i = 0; i < v; i++) {
        const wx = bx * this.blockWorld + i * step, wz = bz * this.blockWorld + j * step;
        const { y, color } = farColumn(this.gen.columnInfo(wx, wz));
        const p = (j * v + i) * 3;
        pos[p] = wx; pos[p + 1] = this.sink ? y : y + FAR_SINK; pos[p + 2] = wz;
        col[p] = color[0]; col[p + 1] = color[1]; col[p + 2] = color[2];
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3));
    geometry.setAttribute('color', new BufferAttribute(col, 3));
    geometry.setIndex(new BufferAttribute(this.indexFor(bx, bz, cover), 1));
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, this.material);
    this.scene.add(mesh);
    this.blocks.set(`${bx},${bz}`, { mesh, pos, col });
    this.version++;
  }
}

export class FarTerrain {
  readonly fog: Fog;
  private inner: FarLayer;
  private outer: FarLayer;

  constructor(scene: Scene, seed: string) {
    const gen = new TerrainGenerator(seed);
    const material = new MeshLambertMaterial({ vertexColors: true });
    this.fog = new Fog(0x9fc6e8, 50, FAR2_BLOCKS);
    scene.fog = this.fog;
    this.inner = new FarLayer(scene, gen, material, FAR_STEP, FAR_BLOCK_CHUNKS, FAR_CHUNKS, true);
    // Außen ohne Absenkung: die Stufe liegt ohnehin weit weg und die Kante wird vom Nebel verschluckt.
    this.outer = new FarLayer(scene, gen, material, FAR2_STEP, FAR2_BLOCK_CHUNKS, FAR2_CHUNKS, false);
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
