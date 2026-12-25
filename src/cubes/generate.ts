/**
 * Gelände der Würfelwelt (Stufe 1). Zwischen y = 0 und 255 ist es das Gelände des heutigen Generators.
 * Darunter Fels mit Höhlen, hoch darüber ein paar schwebende Inseln. Beides ist nur eine Probe, dass es
 * keine Höhengrenze mehr gibt; die richtigen Formen kommen mit Generator v7.
 */
import { BlockType } from '../blocks/BlockTypes';
import { CUBE_CELLS, CUBE_SIZE, cubeIndex } from '../kern/cube';
import { Noise } from '../world/Noise';
import { TerrainGenerator } from '../world/TerrainGenerator';
import { seedToNumber } from '../world/WorldSeed';
import { deltaX, deltaZ } from '../world/Torus';

/** Höhe des heutigen Generators in Würfeln. */
export const TERRAIN_CUBES = 8;
/** Höhenbereich der schwebenden Inseln. */
export const ISLAND_LOW = 288, ISLAND_HIGH = 384;

export class CubeGenerator {
  private readonly terrain: TerrainGenerator;
  private readonly noise: Noise;
  /** Zuletzt erzeugte Säulen: beim Steigen und Sinken werden dieselben gebraucht. */
  private readonly columns = new Map<string, Uint16Array>();

  constructor(seed: string) {
    this.terrain = new TerrainGenerator(seed);
    this.noise = new Noise(seedToNumber(seed) ^ 0x5eed);
  }

  private column(cx: number, cz: number): Uint16Array {
    const key = `${cx},${cz}`;
    let c = this.columns.get(key);
    if (!c) {
      c = this.terrain.generateChunk(cx, cz);
      this.columns.set(key, c);
      if (this.columns.size > 64) this.columns.delete(this.columns.keys().next().value!);
    }
    return c;
  }

  /** Alle Zellen des Würfels (cx, cy, cz) in Würfel-Koordinaten; Zellwert = Block-ID. */
  cube(cx: number, cy: number, cz: number): Uint32Array {
    const out = new Uint32Array(CUBE_CELLS);
    const low = cy * CUBE_SIZE, high = low + CUBE_SIZE;
    if (cy >= 0 && cy < TERRAIN_CUBES) this.fillTerrain(out, cx, cy, cz);
    else if (cy < 0) this.fillDeep(out, cx, low, cz);
    else if (high > ISLAND_LOW && low < ISLAND_HIGH) this.fillIslands(out, cx, low, cz);
    return out;
  }

  private fillTerrain(out: Uint32Array, cx: number, cy: number, cz: number): void {
    // Ein Würfel deckt 2 × 2 der heutigen 16er-Säulen ab
    for (let qz = 0; qz < 2; qz++) for (let qx = 0; qx < 2; qx++) {
      const column = this.column(cx * 2 + qx, cz * 2 + qz);
      for (let y = 0; y < CUBE_SIZE; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        const id = column[((cy * CUBE_SIZE + y) * 16 + z) * 16 + x];
        // Darunter geht es weiter: aus dem Boden der alten Welt wird gewöhnlicher Fels
        out[cubeIndex(qx * 16 + x, y, qz * 16 + z)] = id === BlockType.BEDROCK ? BlockType.STONE : id;
      }
    }
  }

  private fillDeep(out: Uint32Array, cx: number, low: number, cz: number): void {
    for (let z = 0; z < CUBE_SIZE; z++) for (let x = 0; x < CUBE_SIZE; x++) {
      const wx = deltaX(0, cx * CUBE_SIZE + x), wz = deltaZ(0, cz * CUBE_SIZE + z);
      for (let y = 0; y < CUBE_SIZE; y++) {
        const cave = this.noise.noise3(wx / 40, (low + y) / 24, wz / 40) > 0.32;
        out[cubeIndex(x, y, z)] = cave ? BlockType.AIR : BlockType.STONE;
      }
    }
  }

  private fillIslands(out: Uint32Array, cx: number, low: number, cz: number): void {
    for (let z = 0; z < CUBE_SIZE; z++) for (let x = 0; x < CUBE_SIZE; x++) {
      const wx = deltaX(0, cx * CUBE_SIZE + x), wz = deltaZ(0, cz * CUBE_SIZE + z);
      const mass = this.noise.noise2(wx / 90, wz / 90) - 0.38;
      if (mass <= 0) continue;
      const top = 336 + Math.floor(this.noise.noise2(wx / 33, wz / 33) * 8);
      const bottom = top - 2 - Math.floor(mass * 90 + this.noise.noise2(wx / 11, wz / 11) * 4);
      for (let y = 0; y < CUBE_SIZE; y++) {
        const wy = low + y;
        if (wy > top || wy < bottom) continue;
        out[cubeIndex(x, y, z)] = wy === top ? BlockType.GRASS : wy > top - 4 ? BlockType.DIRT : BlockType.STONE;
      }
    }
  }
}
