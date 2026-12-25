import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CubeGenerator } from '../../src/cubes/generate';
import { meshCube, NEIGHBORS, padCube } from '../../src/cubes/mesher';
import { CUBE_CELLS, cubeIndex } from '../../src/kern/cube';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

const gen = new CubeGenerator('test');
const filled = (id: number) => new Uint32Array(CUBE_CELLS).fill(id);
/** Summe der Flächeninhalte aller Vierecke. */
function area(position: Float32Array): number {
  let sum = 0;
  for (let q = 0; q < position.length; q += 12) {
    const side = (a: number, b: number) => Math.hypot(position[b] - position[a], position[b + 1] - position[a + 1], position[b + 2] - position[a + 2]);
    sum += side(q, q + 3) * side(q + 3, q + 6);
  }
  return sum;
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

  it('ein einzelner voller Würfel in Luft hat sechs große Flächen', () => {
    const { opaque } = meshCube(padCube(filled(BlockType.STONE), NEIGHBORS.map(() => filled(0))));
    expect(opaque!.index.length).toBe(6 * 6);
    expect(area(opaque!.position)).toBe(6 * 32 * 32);
  });

  it('erzeugt an einer Würfelgrenze jede Fläche nur einmal', () => {
    // Der Nachbar ist voll, der eigene Würfel leer: dessen Flächen gehören dem Nachbarn
    const around = NEIGHBORS.map(() => filled(BlockType.STONE));
    expect(meshCube(padCube(filled(0), around)).opaque).toBeNull();
    expect(meshCube(padCube(filled(BlockType.STONE), around)).opaque).toBeNull();
  });
});
