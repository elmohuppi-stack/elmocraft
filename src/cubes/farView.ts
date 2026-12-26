/**
 * Fernsicht der Würfelwelt: dieselben Höhenflächen wie im Säulen-Spiel (world/FarTerrain.ts), aus dem
 * Gelände des Kerns. Sie zeigt nur das Grundgelände, ohne Höhlen, Überhänge, Inseln und Gebautes, und
 * verschwindet überall, wo die Würfel mit der Oberfläche zu sehen sind, damit sie nie durch Gegrabenes scheint.
 */
import type { Scene } from 'three';
import { BlockType } from '../blocks/BlockTypes';
import { CUBE_SIZE, type CubeFactory } from '../kern/cube';
import { FarTerrain, type FarSource } from '../world/FarTerrain';
import type { CubeWorld } from './CubeWorld';
import { formNumber } from './form';

const S = CUBE_SIZE;
const SEA = 64;
/** So oft je Bild höchstens wird neu geprüft, welche Säulen die Würfel abdecken. */
const EVERY = 10;

type RGB = [number, number, number];
const COLORS: Record<number, RGB> = {
  [BlockType.GRASS]: [0.36, 0.6, 0.28],
  [BlockType.LEAVES]: [0.2, 0.45, 0.2],
  [BlockType.SAND]: [0.86, 0.8, 0.55],
  [BlockType.STONE]: [0.5, 0.5, 0.52],
  [BlockType.SNOW]: [0.95, 0.96, 1],
  [BlockType.GRAVEL]: [0.5, 0.48, 0.46],
  [BlockType.WATER]: [0.18, 0.38, 0.7],
};

function cubeSource(kern: CubeFactory, world: CubeWorld): FarSource {
  const s = world.shape, form = formNumber(s.form);
  return {
    column(x, z) {
      const [h, block] = kern.surface(s.seed, form, s.sizeX, s.sizeZ, x, z);
      return { y: h < SEA ? SEA + 0.6 : h - 1, color: COLORS[block] ?? COLORS[BlockType.GRASS] };
    },
    // Koordinaten werden hier nie umgebrochen
    pieceKey: (bx, bz) => `${bx},${bz}`,
    chunkKey: (cx, cz) => `${cx},${cz}`,
    level: true,
  };
}

export class CubeFarView {
  readonly far: FarTerrain;
  /** Säulen aus Würfeln, unter denen die Fernsicht ausgeschnitten ist. */
  private covered = new Set<string>();
  /** Würfelebenen, in denen die Oberfläche einer Säule liegt. */
  private readonly levels = new Map<string, [number, number]>();
  private seen = -1;
  private wait = 0;

  constructor(scene: Scene, kern: CubeFactory, private readonly world: CubeWorld) {
    this.far = new FarTerrain(scene, cubeSource(kern, world));
  }

  update(x: number, z: number): void {
    if (--this.wait <= 0 && this.seen !== this.world.coverVersion) {
      this.wait = EVERY;
      this.seen = this.world.coverVersion;
      this.cover(Math.floor(x / S), Math.floor(z / S));
    }
    this.far.update(Math.floor(x / 16), Math.floor(z / 16));
    this.far.place();
  }

  private cover(pcx: number, pcz: number): void {
    const R = this.world.radius, now = new Set<string>();
    for (let cz = pcz - R; cz <= pcz + R; cz++) for (let cx = pcx - R; cx <= pcx + R; cx++) {
      const [low, high] = this.levelsOf(cx, cz);
      let all = true;
      for (let cy = low; cy <= high && all; cy++) all = this.world.drawn(cx, cy, cz);
      if (all) now.add(`${cx},${cz}`);
    }
    const set = (key: string, on: boolean) => {
      const [cx, cz] = key.split(',').map(Number);
      // Ein Würfel ist zwei Chunks breit
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) this.far.setMeshed(cx * 2 + i, cz * 2 + j, on);
    };
    for (const key of this.covered) if (!now.has(key)) set(key, false);
    for (const key of now) if (!this.covered.has(key)) set(key, true);
    this.covered = now;
  }

  private levelsOf(cx: number, cz: number): [number, number] {
    const key = `${cx},${cz}`;
    let l = this.levels.get(key);
    if (!l) {
      const h = [[0, 0], [S, 0], [0, S], [S, S], [S / 2, S / 2]].map(([dx, dz]) => this.world.height(cx * S + dx, cz * S + dz));
      // Wasser steht auf Meereshöhe, auch wenn der Grund tiefer liegt
      const low = Math.min(...h), high = Math.max(...h, SEA);
      this.levels.set(key, (l = [Math.floor((low - 4) / S), Math.floor((high + 4) / S)]));
    }
    return l;
  }
}
