import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { Scene } from 'three';
import { BlockType } from '../../src/blocks/BlockTypes';
import { FallingBlocks, FALL_STEP } from '../../src/entities/FallingBlocks';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

function makeWorld() {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  // Boden bis y=4, Oberfläche bei y=5
  for (let y = 0; y <= 4; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  return w;
}

/** Simuliert in kleinen Schritten, bis die Entity gelandet ist. */
function run(f: FallingBlocks, seconds: number) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) f.update(dt);
}

describe('Fallende Blöcke', () => {
  it('fällt durch Luft und landet auf dem Boden als Block', () => {
    const w = makeWorld();
    const f = new FallingBlocks(new Scene(), w);
    f.spawn(BlockType.SAND, 8, 20, 8);
    expect(f.count).toBe(1);
    run(f, 20 * FALL_STEP + 0.5);
    expect(f.count).toBe(0);
    expect(w.getBlock(8, 5, 8)).toBe(BlockType.SAND);
    expect(w.getBlock(8, 6, 8)).toBe(BlockType.AIR);
  });

  it('landet über einem bereits belegten Feld eine Zelle höher', () => {
    const w = makeWorld();
    const f = new FallingBlocks(null, w);
    w.setBlock(4, 5, 4, BlockType.STONE);
    f.spawn(BlockType.DIRT, 4, 9, 4);
    run(f, 10 * FALL_STEP + 0.5);
    expect(f.count).toBe(0);
    expect(w.getBlock(4, 5, 4)).toBe(BlockType.STONE);
    expect(w.getBlock(4, 6, 4)).toBe(BlockType.DIRT);
  });

  it('Luft und Wasser sind kein Halt', () => {
    const w = makeWorld();
    const f = new FallingBlocks(null, w);
    w.setBlock(8, 5, 8, BlockType.WATER);
    f.spawn(BlockType.SAND, 8, 9, 8);
    run(f, 10 * FALL_STEP + 0.5);
    expect(w.getBlock(8, 5, 8)).toBe(BlockType.SAND);
  });
});

describe('Fallende Blöcke: Phase 0, B4', () => {
  it('geht nicht verloren, solange der Chunk unter ihm noch im Aufbau ist', () => {
    const w = makeWorld();
    const f = new FallingBlocks(null, w);
    // Chunk daneben im Aufbau: blocks = null, state = generating
    const c2 = new Chunk(1, 0);
    w.chunks.set(chunkKey(1, 0), c2);
    f.spawn(BlockType.SAND, 16, 20, 8); // Startpunkt im noch nicht fertigen Chunk
    run(f, 25 * FALL_STEP);
    expect(f.count).toBe(1); // wartet, statt zu verschwinden
    // Chunk fertig: der Block fällt weiter und landet als Block
    c2.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
    c2.state = 'ready';
    for (let y = 0; y <= 4; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) c2.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
    run(f, 25 * FALL_STEP + 0.5);
    expect(f.count).toBe(0);
    expect(w.getBlock(16, 5, 8)).toBe(BlockType.SAND);
  });

  it('eine Fackel an der Landestelle fällt als Item, statt verschwunden zu sein', () => {
    const w = makeWorld();
    const displaced: number[] = [];
    const f = new FallingBlocks(null, w, undefined, (id) => displaced.push(id));
    w.setBlock(6, 5, 6, BlockType.TORCH);
    f.spawn(BlockType.SAND, 6, 9, 6);
    run(f, 10 * FALL_STEP + 0.5);
    expect(f.count).toBe(0);
    expect(w.getBlock(6, 5, 6)).toBe(BlockType.SAND);
    expect(displaced).toEqual([BlockType.TORCH]);
  });
});
