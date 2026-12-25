import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { affectedBy } from '../../src/cubes/edit';
import { CubeGenerator } from '../../src/cubes/generate';
import { cubeIndex, instantiateCubes, CUBE_CELLS } from '../../src/kern/cube';
import { cubeSlot, floorOf, instantiateView, type Surroundings } from '../../src/kern/view';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

const gen = new CubeGenerator('test');
const wasm = readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url));
const cubes = await instantiateCubes(wasm);
const view = await instantiateView(wasm);

/** Umgebung, in der nur der mittlere Würfel die Zellen `own` hat, alles andere ist Luft. */
function alone(own: Uint32Array): Surroundings {
  const encode = (cells: Uint32Array) => cubes.fromCells(cells).encode();
  const air = encode(new Uint32Array(CUBE_CELLS));
  const around = { cubes: Array.from({ length: 27 }, () => air), floors: Array.from({ length: 18 }, () => new Uint8Array(1024).fill(255)) };
  around.cubes[cubeSlot(0, 0, 0)] = encode(own);
  return around;
}

describe('Würfelwelt', () => {
  it('zeigt zwischen 0 und 255 das Gelände des heutigen Generators', () => {
    const column = new TerrainGenerator('test').generateChunk(1, 0);
    const cube = gen.cube(0, 2, 0);
    for (const [x, y, z] of [[0, 0, 0], [5, 7, 9], [15, 31, 15]]) {
      expect(cube[cubeIndex(16 + x, y, z)]).toBe(column[((64 + y) * 16 + z) * 16 + x]);
    }
  });

  it('geht in der Tiefe weiter und hat oben keine Grenze', () => {
    const deep = gen.cube(0, -40, 0);
    expect(deep.includes(BlockType.STONE)).toBe(true);
    expect(deep.includes(BlockType.AIR)).toBe(true); // Höhlen
    expect(gen.cube(0, 1000, 0).every((v) => v === BlockType.AIR)).toBe(true);
    expect(gen.cube(0, 0, 0).includes(BlockType.BEDROCK)).toBe(false);
  });

  it('merkt sich je Säule die unterste undurchsichtige Schicht', () => {
    const cells = new Uint32Array(CUBE_CELLS);
    cells[cubeIndex(3, 9, 4)] = cells[cubeIndex(3, 20, 4)] = BlockType.STONE;
    const floor = floorOf(cells);
    expect(floor[4 * 32 + 3]).toBe(9);
    expect(floor[0]).toBe(255);
  });

  it('der Kern liefert Flächen mit Licht: oben hell, unten dunkler', () => {
    const cells = new Uint32Array(CUBE_CELLS);
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) cells[cubeIndex(x, 16, z)] = BlockType.STONE;
    const { opaque, transparent } = view(alone(cells));
    expect(transparent).toBeNull();
    const skyAt = (y: number) => {
      const found: number[] = [];
      for (let i = 0; i < opaque!.light.length; i++) if (opaque!.position[i * 3 + 1] === y) found.push(opaque!.light[i] >> 4);
      return Math.max(...found);
    };
    expect(skyAt(17)).toBe(15); // Oberseite der Platte
    expect(opaque!.index.length % 6).toBe(0);
    // Unter der Mitte kommt nur Licht vom Rand an
    expect(Math.min(...opaque!.light)).toBeLessThan(15 << 4);
  });
});

describe('Nach einer Änderung neu berechnen', () => {
  const has = (list: number[][], x: number, y: number, z: number) => list.some((c) => c[0] === x && c[1] === y && c[2] === z);

  it('nimmt die Nachbarn, deren Rand den Block enthält', () => {
    const low = affectedBy(3, 5, 30, false);
    expect(has(low, 0, 0, 0)).toBe(true);
    expect(has(low, -1, -1, 1)).toBe(true);
    expect(has(low, 1, 0, 0)).toBe(false);
    expect(has(low, 0, 1, 0)).toBe(false); // der Würfel darüber sieht so tief nicht
    expect(has(affectedBy(3, 20, 3, false), 0, 1, 0)).toBe(true);
  });

  it('nimmt für Schatten auch die Würfel weiter unten, wenn sich der Boden ändert', () => {
    expect(has(affectedBy(3, 5, 3, false), 0, -3, 0)).toBe(false);
    expect(has(affectedBy(3, 5, 3, true), 0, -3, 0)).toBe(true);
  });
});
