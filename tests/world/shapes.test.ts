import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { stairIdFor, BOXES, IS_BOXED } from '../../src/blocks/BlockRegistry';
import { meshChunk, paddedIndex, PADDED_SIZE } from '../../src/meshing/GreedyMesher';
import { VoxelBody } from '../../src/engine/VoxelBody';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

/** Boden bis y=4 aus Stein, Oberfläche bei y=5. */
function groundWorld() {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  for (let y = 0; y <= 4; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  return w;
}

describe('Teilformen: Stufe und Treppe', () => {
  it('Stufe und Treppen sind als Teilboxen markiert', () => {
    expect(IS_BOXED[BlockType.PLANK_SLAB]).toBe(1);
    expect(BOXES[BlockType.PLANK_SLAB]).toEqual([[0, 0, 0, 1, 0.5, 1]]);
    for (const id of [BlockType.STAIRS_N, BlockType.STAIRS_E, BlockType.STAIRS_S, BlockType.STAIRS_W]) {
      expect(BOXES[id]?.length).toBe(2);
    }
  });

  it('die Treppe richtet sich nach der Blickrichtung des Spielers', () => {
    expect(stairIdFor(0)).toBe(BlockType.STAIRS_N); // schaut nach -z
    expect(stairIdFor(Math.PI)).toBe(BlockType.STAIRS_S);
    expect(stairIdFor(-Math.PI / 2)).toBe(BlockType.STAIRS_E); // schaut nach +x
    expect(stairIdFor(Math.PI / 2)).toBe(BlockType.STAIRS_W);
  });

  it('eine Stufe erzeugt sechs Flächen, ein Würfel wäre ebenso sechs', () => {
    const padded = new Uint16Array(PADDED_SIZE);
    padded[paddedIndex(4, 10, 4)] = BlockType.PLANK_SLAB;
    const mesh = meshChunk(padded).opaque!;
    expect(mesh.position.length / 3).toBe(24);
    expect(mesh.index.length).toBe(36);
  });

  it('ein Körper steht auf einer Stufe auf halber Höhe', () => {
    const w = groundWorld();
    w.setBlock(8, 5, 8, BlockType.PLANK_SLAB);
    const body = new VoxelBody(0.6, 1.8);
    body.pos = [8.5, 9, 8.5];
    body.vel = [0, -20, 0];
    for (let i = 0; i < 60; i++) body.sweep(1 / 60, w);
    expect(body.pos[1]).toBeCloseTo(5.5, 3);
  });

  it('eine Stufe blockiert seitlich einen Körper, der auf Höhe der unteren Hälfte läuft', () => {
    const w = groundWorld();
    w.setBlock(9, 5, 8, BlockType.PLANK_SLAB);
    const body = new VoxelBody(0.6, 1.8);
    body.pos = [7.5, 5.0, 8.5];
    body.vel = [10, 0, 0];
    for (let i = 0; i < 30; i++) body.sweep(1 / 60, w);
    expect(body.pos[0]).toBeLessThan(9 - 0.3 + 0.01);
    expect(body.pos[0]).toBeGreaterThan(8);
  });
});
