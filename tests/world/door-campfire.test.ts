import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { BOXES, DOOR_IDS, doorIdFor, IS_SOLID, LIGHT_EMIT, toggledDoor } from '../../src/blocks/BlockRegistry';
import { meshChunk, paddedIndex, PADDED_SIZE } from '../../src/meshing/GreedyMesher';
import { VoxelBody } from '../../src/engine/VoxelBody';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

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

describe('Tür', () => {
  it('ist ein Block mit zwei Stellungen, die sich umschalten lassen', () => {
    expect(toggledDoor(BlockType.DOOR_X)).toBe(BlockType.DOOR_X_OPEN);
    expect(toggledDoor(BlockType.DOOR_X_OPEN)).toBe(BlockType.DOOR_X);
    expect(toggledDoor(BlockType.DOOR_Z)).toBe(BlockType.DOOR_Z_OPEN);
    expect(DOOR_IDS.has(BlockType.DOOR_Z_OPEN)).toBe(true);
  });

  it('steht quer zur Blickrichtung', () => {
    expect(doorIdFor(0)).toBe(BlockType.DOOR_X); // blickt nach -z
    expect(doorIdFor(-Math.PI / 2)).toBe(BlockType.DOOR_Z); // blickt nach +x
  });

  it('die geschlossene Tür blockiert, die offene nicht', () => {
    const closed = groundWorld();
    closed.setBlock(5, 5, 5, BlockType.DOOR_X);
    const b1 = new VoxelBody(0.6, 1.8);
    b1.pos = [5.5, 5, 3.5];
    b1.vel = [0, 0, 5];
    for (let i = 0; i < 40; i++) b1.sweep(1 / 60, closed);
    expect(b1.pos[2]).toBeLessThan(5.5);

    const open = groundWorld();
    open.setBlock(5, 5, 5, BlockType.DOOR_X_OPEN);
    const b2 = new VoxelBody(0.6, 1.8);
    b2.pos = [5.5, 5, 3.5];
    b2.vel = [0, 0, 5];
    for (let i = 0; i < 40; i++) b2.sweep(1 / 60, open);
    expect(b2.pos[2]).toBeGreaterThan(6);
  });
});

describe('Lagerfeuer', () => {
  it('strahlt Licht ab und hat niedrige Scheite als Kollision', () => {
    expect(LIGHT_EMIT[BlockType.CAMPFIRE]).toBeGreaterThan(0);
    expect(IS_SOLID[BlockType.CAMPFIRE]).toBe(1);
    for (const b of BOXES[BlockType.CAMPFIRE] ?? []) expect(b[4]).toBeLessThanOrEqual(0.3);
  });

  it('wird als Scheite plus Flamme gezeichnet', () => {
    const padded = new Uint16Array(PADDED_SIZE);
    padded[paddedIndex(4, 10, 4)] = BlockType.CAMPFIRE;
    const m = meshChunk(padded);
    // zwei Scheite zu je 6 Flächen (24 Ecken) und die Flamme mit zwei Ebenen zu je 4 Ecken
    expect(m.opaque!.position.length / 3).toBe(48);
    expect(m.transparent!.position.length / 3).toBe(8);
  });
});
