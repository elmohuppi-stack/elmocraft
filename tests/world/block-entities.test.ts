import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { makeStack } from '../../src/items/Items';
import { createEntity, stepFurnace, FURNACE_FUEL, FURNACE_IN, FURNACE_OUT } from '../../src/world/BlockEntities';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

function makeWorld(cx = 0, cz = 0) {
  const w = new World();
  const c = new Chunk(cx, cz);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(cx, cz), c);
  return { w, c };
}

describe('Ofen', () => {
  it('ohne Brennstoff passiert nichts', () => {
    const e = createEntity('furnace');
    e.inv.set(FURNACE_IN, makeStack('voxel:iron_ore', 1));
    for (let i = 0; i < 100; i++) stepFurnace(e, 0.2);
    expect(e.inv.get(FURNACE_OUT)).toBeNull();
    expect(e.inv.get(FURNACE_IN)!.count).toBe(1);
  });

  it('Eisenerz mit Kohle ergibt einen Barren nach der Kochzeit', () => {
    const e = createEntity('furnace');
    e.inv.set(FURNACE_IN, makeStack('voxel:iron_ore', 2));
    e.inv.set(FURNACE_FUEL, makeStack('voxel:coal', 1));
    for (let t = 0; t < 9; t += 0.1) stepFurnace(e, 0.1);
    expect(e.inv.get(FURNACE_OUT)).toBeNull();
    for (let t = 0; t < 2; t += 0.1) stepFurnace(e, 0.1);
    expect(e.inv.get(FURNACE_OUT)).toEqual({ key: 'voxel:iron_ingot', count: 1 });
    expect(e.inv.get(FURNACE_IN)!.count).toBe(1);
  });

  it('Stock brennt zu kurz für ein Glas', () => {
    const e = createEntity('furnace');
    e.inv.set(FURNACE_IN, makeStack('voxel:sand', 64));
    e.inv.set(FURNACE_FUEL, makeStack('voxel:stick', 1));
    for (let t = 0; t < 30; t += 0.1) stepFurnace(e, 0.1);
    // Stock brennt 5 Sekunden, Sandschmelzen dauert 8 Sekunden je Glas
    expect(e.inv.get(FURNACE_OUT)).toBeNull();
    expect(e.inv.get(FURNACE_FUEL)).toBeNull();
  });

  it('die Ausgabe stoppt bei voller Stapelgröße', () => {
    const e = createEntity('furnace');
    e.inv.set(FURNACE_IN, makeStack('voxel:sand', 2));
    e.inv.set(FURNACE_OUT, makeStack('voxel:glass', 64));
    e.inv.set(FURNACE_FUEL, makeStack('voxel:coal', 1));
    for (let t = 0; t < 30; t += 0.1) stepFurnace(e, 0.1);
    expect(e.inv.get(FURNACE_OUT)!.count).toBe(64);
    expect(e.inv.get(FURNACE_IN)!.count).toBe(2);
  });
});

describe('Block-Entities bleiben mit dem Chunk erhalten', () => {
  it('ein Ofen in einem veränderten Chunk überlebt das Entladen', () => {
    const { w, c } = makeWorld(0, 0);
    w.setBlock(3, 10, 4, BlockType.FURNACE);
    const e = w.ensureEntity(3, 10, 4, 'furnace')!;
    e.inv.set(FURNACE_IN, makeStack('voxel:iron_ore', 1));
    w.removeChunk(c);
    expect(w.getChunk(0, 0)).toBeUndefined();

    const restored = w.takeSavedEntities(0, 0)!;
    expect(restored.get((10 * 16 + 4) * 16 + 3)!.inv.get(FURNACE_IN)!.count).toBe(1);
  });

  it('das Ersetzen eines Blocks entfernt seine Block-Entity', () => {
    const { w } = makeWorld();
    w.setBlock(5, 20, 5, BlockType.CHEST);
    w.ensureEntity(5, 20, 5, 'chest');
    expect(w.entityAt(5, 20, 5)).toBeDefined();
    w.setBlock(5, 20, 5, BlockType.AIR);
    expect(w.entityAt(5, 20, 5)).toBeUndefined();
  });

  it('ensureEntity liefert dieselbe Instanz', () => {
    const { w } = makeWorld();
    w.setBlock(1, 1, 1, BlockType.CHEST);
    const a = w.ensureEntity(1, 1, 1, 'chest');
    expect(w.ensureEntity(1, 1, 1, 'chest')).toBe(a);
  });
});
