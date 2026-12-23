import { BlockType } from '../blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE, GENERATOR_VERSION, SEA_LEVEL } from '../core/Config';
import { Noise } from './Noise';
import type { ReliefKind } from './Relief';
import { reliefFor, type ReliefFn } from './GeneratorVersions';
import { hash2, seedToNumber } from './WorldSeed';
import { world, type Torus } from './Torus';

export enum Biome {
  GRASSLAND,
  FOREST,
  MOUNTAINS,
  DESERT,
  SWAMP,
}

export interface ColumnInfo {
  height: number;
  biome: Biome;
  /** Geländeform (Hügel, Mittelgebirge, ...). */
  relief: ReliefKind;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const SX = CHUNK_SIZE;
const LAYER = SX * SX;

/**
 * Deterministischer Terrain-Generator: Ein Chunk hängt ausschließlich von
 * (Seed, cx, cz) ab – nie von Ladereihenfolge oder Zustand.
 */
/** Ab dieser Höhe liegt Schnee auf den Gipfeln. */
export const SNOW_LINE = 170;

export class TerrainGenerator {
  private n: Noise;
  private seedNum: number;
  private relief: ReliefFn;

  /**
   * `version`: Generatorversion, mit der das Gelände entsteht (Standard: die aktuelle).
   * `topology`: Weltgröße. Ohne Angabe gilt die beim Aufruf aktive Welt; der Worker muss sie angeben.
   */
  constructor(seed: string, version: number = GENERATOR_VERSION, private topology?: Torus) {
    this.seedNum = seedToNumber(seed);
    this.n = new Noise(this.seedNum);
    this.relief = reliefFor(version);
  }

  /**
   * Koordinaten, mit denen Rauschen und Hash rechnen: von −Umfang/2 bis +Umfang/2 um den Ursprung.
   * Das Rauschen ist noch nicht periodisch, die Naht liegt so gegenüber dem Start statt bei x=0 und z=0.
   */
  private genX(wx: number): number { return (this.topology ?? world()).deltaX(0, wx); }
  private genZ(wz: number): number { return (this.topology ?? world()).deltaZ(0, wz); }

  columnInfo(x: number, z: number): ColumnInfo {
    const wx = this.genX(x), wz = this.genZ(z);
    const n = this.n;
    const cont = n.fbm2(wx * 0.0025, wz * 0.0025, 3);
    const temp = Math.max(-1, Math.min(1, n.fbm2(wx * 0.0018 + 1000, wz * 0.0018 + 1000, 2) * 1.8));
    const moist = Math.max(-1, Math.min(1, n.fbm2(wx * 0.0018 - 1000, wz * 0.0018 - 1000, 2) * 1.8));

    const base = 46 + cont * 24 + n.fbm2(wx * 0.012, wz * 0.012, 3) * 7 + n.noise2(wx * 0.05, wz * 0.05) * 1.5;
    const rel = this.relief(n, this.seedNum, wx, wz, base);
    let h = rel.height;
    const mt = rel.mountainness;

    const desert = smoothstep(0.2, 0.4, temp) * smoothstep(0.1, -0.1, moist) * (1 - mt);
    const swamp = smoothstep(0.25, 0.5, moist) * smoothstep(-0.1, 0.1, temp) * (1 - mt) * (1 - desert);
    h = h + (SEA_LEVEL + 0.8 + cont * 2 - h) * swamp * 0.85;

    let biome: Biome;
    if (mt > 0.5) biome = Biome.MOUNTAINS;
    else if (desert > 0.5) biome = Biome.DESERT;
    else if (swamp > 0.5) biome = Biome.SWAMP;
    else if (moist > 0.05) biome = Biome.FOREST;
    else biome = Biome.GRASSLAND;

    return { height: Math.max(3, Math.min(CHUNK_HEIGHT - 12, Math.floor(h))), biome, relief: rel.kind };
  }

  private isCave(wx: number, y: number, wz: number): boolean {
    const n = this.n;
    const a = n.noise3(wx * 0.035, y * 0.05, wz * 0.035);
    if (Math.abs(a) < 0.07) {
      const b = n.noise3(wx * 0.035 + 100, y * 0.05 + 50, wz * 0.035 + 100);
      if (Math.abs(b) < 0.07) return true;
    }
    return n.noise3(wx * 0.02 + 300, y * 0.032, wz * 0.02 - 300) > 0.6;
  }

  generateChunk(cx: number, cz: number): Uint16Array {
    const blocks = new Uint16Array(SX * SX * CHUNK_HEIGHT);
    const x0 = cx * SX, z0 = cz * SX;
    const n = this.n;

    // Spalteninfos inkl. 2 Blöcken Rand (für Baumblätter von Nachbar-Chunks)
    const M = 2, W = SX + M * 2;
    const infos: ColumnInfo[] = new Array(W * W);
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) infos[z * W + x] = this.columnInfo(x0 + x - M, z0 + z - M);

    for (let lz = 0; lz < SX; lz++) {
      for (let lx = 0; lx < SX; lx++) {
        const wx = this.genX(x0 + lx), wz = this.genZ(z0 + lz);
        const { height: h, biome } = infos[(lz + M) * W + lx + M];
        const beach = biome !== Biome.MOUNTAINS && (biome === Biome.SWAMP ? false : h <= SEA_LEVEL + 1);
        let top: BlockType, under: BlockType;
        if (biome === Biome.DESERT || beach) { top = BlockType.SAND; under = BlockType.SAND; }
        else if (biome === Biome.MOUNTAINS) {
          top = h > SNOW_LINE ? BlockType.SNOW : h > 64 ? BlockType.STONE : BlockType.GRASS;
          under = h > 64 ? BlockType.STONE : BlockType.DIRT;
        } else if (h < SEA_LEVEL) { top = BlockType.DIRT; under = BlockType.DIRT; }
        else { top = BlockType.GRASS; under = BlockType.DIRT; }

        const cave = Math.max(0, h - 4);
        for (let y = 0; y <= h; y++) {
          let b: BlockType;
          if (y === 0) b = BlockType.BEDROCK;
          else if (y === h) b = top;
          else if (y >= h - 3) b = under;
          else {
            b = BlockType.STONE;
            if (y < cave && y > 2 && this.isCave(wx, y, wz)) continue;
            if (y < 80 && n.noise3(wx * 0.12, y * 0.12, wz * 0.12 + 500) > 0.62) b = BlockType.COAL_ORE;
            else if (y < 60 && n.noise3(wx * 0.14, y * 0.14, wz * 0.14 + 700) > 0.68) b = BlockType.IRON_ORE;
            else if (y < 30 && n.noise3(wx * 0.13, y * 0.13, wz * 0.13 + 1100) > 0.72) b = BlockType.GOLD_ORE;
            else if (y < 22 && n.noise3(wx * 0.13, y * 0.13, wz * 0.13 + 1300) > 0.73) b = BlockType.CRYSTAL_ORE;
            else if (y < 14 && n.noise3(wx * 0.1, y * 0.1, wz * 0.1 + 900) > 0.55) b = BlockType.GRAVEL;
          }
          blocks[y * LAYER + lz * SX + lx] = b;
        }
        for (let y = h + 1; y <= SEA_LEVEL; y++) blocks[y * LAYER + lz * SX + lx] = BlockType.WATER;
      }
    }

    this.placeVegetation(blocks, cx, cz, infos, M, W);
    return blocks;
  }

  private placeVegetation(blocks: Uint16Array, cx: number, cz: number, infos: ColumnInfo[], M: number, W: number): void {
    const x0 = cx * SX, z0 = cz * SX;
    const set = (wx: number, y: number, wz: number, b: BlockType, onlyAir: boolean) => {
      const lx = wx - x0, lz = wz - z0;
      if (lx < 0 || lx >= SX || lz < 0 || lz >= SX || y < 0 || y >= CHUNK_HEIGHT) return;
      const i = y * LAYER + lz * SX + lx;
      if (onlyAir && blocks[i] !== BlockType.AIR) return;
      blocks[i] = b;
    };
    const trees: Tree[] = [];

    for (let z = 0; z < W; z++) {
      for (let x = 0; x < W; x++) {
        const { height: h, biome } = infos[z * W + x];
        const wx = x0 + x - M, wz = z0 + z - M;
        if (h <= SEA_LEVEL) continue;
        const hx = this.genX(wx), hz = this.genZ(wz);
        const r = hash2(this.seedNum, hx, hz);
        const inside = x >= M && x < M + SX && z >= M && z < M + SX;
        const r2 = hash2(this.seedNum + 3, hx, hz);
        if (biome === Biome.DESERT) {
          if (inside && r < 0.006 && h > SEA_LEVEL + 1) {
            const ch = 1 + Math.floor(hash2(this.seedNum + 1, hx, hz) * 3);
            for (let i = 1; i <= ch; i++) set(wx, h + i, wz, BlockType.CACTUS, false);
          } else if (r >= 0.006 && r < 0.0095 && h > SEA_LEVEL + 1) {
            trees.push(makeTree('palm', wx, wz, h, 5 + Math.floor(r2 * 3)));
          }
          continue;
        }
        if (biome === Biome.FOREST) {
          if (r < 0.03) {
            if (r2 < 0.5) trees.push(makeTree('oak', wx, wz, h, 4 + Math.floor(r2 * 6)));
            else if (r2 < 0.8) trees.push(makeTree('birch', wx, wz, h, 5 + Math.floor(r2 * 6)));
            else trees.push(makeTree('spruce', wx, wz, h, 6 + Math.floor(r2 * 4)));
          }
        } else if (biome === Biome.GRASSLAND) {
          if (r < 0.004) trees.push(makeTree('oak', wx, wz, h, 4 + Math.floor(r2 * 3)));
          else if (r < 0.006) trees.push(makeTree('birch', wx, wz, h, 5 + Math.floor(r2 * 3)));
        } else if (biome === Biome.MOUNTAINS) {
          if (r < 0.02 && h > 50) trees.push(makeTree('spruce', wx, wz, h, 6 + Math.floor(r2 * 4)));
        } else if (biome === Biome.SWAMP) {
          if (r < 0.012) trees.push(makeTree('willow', wx, wz, h, 3 + Math.floor(r2 * 2)));
          else if (r < 0.0135) trees.push(makeTree('mushroom', wx, wz, h, 2 + Math.floor(r2 * 2)));
        }
      }
    }
    for (const t of trees) for (let i = 1; i <= t.trunk; i++) set(t.wx, t.h + i, t.wz, trunkBlock(t.kind), false);
    for (const t of trees) this.placeCrown(t, set);
  }

  /** Blätter bzw. Krone eines Baumes; Radius höchstens 2, damit Nachbar-Chunks mit ihrem Rand auskommen. */
  private placeCrown(t: Tree, set: (wx: number, y: number, wz: number, b: BlockType, onlyAir: boolean) => void): void {
    const top = t.h + t.trunk;
    const leaf = leafBlock(t.kind);
    const ring = (dy: number, rad: number, cornersOut: boolean) => {
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (cornersOut && Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
          set(t.wx + dx, top + dy, t.wz + dz, leaf, true);
        }
      }
    };
    switch (t.kind) {
      case 'oak':
      case 'birch':
        for (let dy = -2; dy <= 1; dy++) ring(dy, dy >= 1 ? 1 : 2, dy < 1);
        break;
      case 'willow':
        for (let dy = -2; dy <= 1; dy++) ring(dy, dy >= 1 ? 1 : 2, true);
        // hängende Zweige an den Rändern, deterministisch je Position
        for (let dy = -4; dy <= -3; dy++) {
          for (let d = -2; d <= 2; d++) {
            for (const [dx, dz] of [[-2, d], [2, d], [d, -2], [d, 2]] as const) {
              if (hash2(this.seedNum + 5, this.genX(t.wx + dx), this.genZ(t.wz + dz) + dy * 7) < 0.55) set(t.wx + dx, top + dy, t.wz + dz, leaf, true);
            }
          }
        }
        break;
      case 'spruce':
        ring(-4, 2, false);
        ring(-3, 2, false);
        ring(-2, 1, false);
        ring(-1, 1, false);
        ring(0, 1, false);
        set(t.wx, top + 1, t.wz, leaf, true);
        break;
      case 'palm':
        set(t.wx, top + 1, t.wz, leaf, true);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          set(t.wx + dx, top + 1, t.wz + dz, leaf, true);
          set(t.wx + dx * 2, top, t.wz + dz * 2, leaf, true);
          set(t.wx + dx * 2, top + 1, t.wz + dz * 2, leaf, true);
          set(t.wx + dx * 2 + dz, top, t.wz + dz * 2 + dx, leaf, true);
        }
        break;
      case 'mushroom':
        ring(1, 2, true);
        ring(2, 1, false);
        break;
    }
  }
}

type TreeKind = 'oak' | 'birch' | 'spruce' | 'palm' | 'willow' | 'mushroom';
interface Tree { wx: number; wz: number; h: number; trunk: number; kind: TreeKind }

const makeTree = (kind: TreeKind, wx: number, wz: number, h: number, trunk: number): Tree => ({ kind, wx, wz, h, trunk });

function trunkBlock(kind: TreeKind): BlockType {
  switch (kind) {
    case 'birch': return BlockType.BIRCH_LOG;
    case 'spruce': return BlockType.SPRUCE_LOG;
    case 'palm': return BlockType.PALM_LOG;
    case 'mushroom': return BlockType.MUSHROOM_STEM;
    default: return BlockType.WOOD;
  }
}

function leafBlock(kind: TreeKind): BlockType {
  switch (kind) {
    case 'birch': return BlockType.BIRCH_LEAVES;
    case 'spruce': return BlockType.SPRUCE_LEAVES;
    case 'palm': return BlockType.PALM_LEAVES;
    case 'willow': return BlockType.WILLOW_LEAVES;
    case 'mushroom': return BlockType.MUSHROOM_CAP;
    default: return BlockType.LEAVES;
  }
}
