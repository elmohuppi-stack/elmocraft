import { describe, expect, it } from 'vitest';
import { CHUNK_HEIGHT } from '../../src/core/Config';
import { makeStack } from '../../src/items/Items';
import { FURNACE_FUEL, FURNACE_IN, FURNACE_OUT, tickBlockEntities } from '../../src/world/BlockEntities';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';
import type { WorldCommand } from '../../src/world/Commands';

function makeWorld() {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  return { w, c };
}

describe('Command-Schicht für Block-Entities (Truhe, Ofen)', () => {
  it('ensureEntity legt an und lässt eine bestehende Entität unverändert', () => {
    const { w } = makeWorld();
    expect(w.applyCommand({ kind: 'ensureEntity', x: 1, y: 5, z: 2, entity: 'furnace' })).toBe(true);
    const first = w.entityAt(1, 5, 2);
    expect(first?.kind).toBe('furnace');
    w.applyCommand({ kind: 'ensureEntity', x: 1, y: 5, z: 2, entity: 'furnace' });
    expect(w.entityAt(1, 5, 2)).toBe(first);
  });

  it('setSlot schreibt einen Platz und kopiert den Stapel', () => {
    const { w } = makeWorld();
    w.applyCommand({ kind: 'ensureEntity', x: 3, y: 5, z: 3, entity: 'chest' });
    const stack = makeStack('voxel:stone', 4);
    expect(w.applyCommand({ kind: 'setSlot', x: 3, y: 5, z: 3, slot: 7, stack })).toBe(true);
    stack.count = 99; // das Command gehört nicht mehr dem Aufrufer
    expect(w.entityAt(3, 5, 3)!.inv.get(7)).toEqual({ key: 'voxel:stone', count: 4 });
  });

  it('setSlot ohne Block-Entity wird abgelehnt', () => {
    const { w } = makeWorld();
    expect(w.applyCommand({ kind: 'setSlot', x: 0, y: 5, z: 0, slot: 0, stack: null })).toBe(false);
  });

  it('tickFurnace kocht Erz zu Barren, nur bei einem Ofen', () => {
    const { w } = makeWorld();
    w.applyCommand({ kind: 'ensureEntity', x: 1, y: 5, z: 2, entity: 'furnace' });
    w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: FURNACE_IN, stack: makeStack('voxel:iron_ore', 1) });
    w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: FURNACE_FUEL, stack: makeStack('voxel:coal', 1) });
    for (let i = 0; i < 120; i++) w.applyCommand({ kind: 'tickFurnace', x: 1, y: 5, z: 2, dt: 0.1 });
    expect(w.entityAt(1, 5, 2)!.inv.get(FURNACE_OUT)).toEqual({ key: 'voxel:iron_ingot', count: 1 });

    w.applyCommand({ kind: 'ensureEntity', x: 4, y: 5, z: 4, entity: 'chest' });
    expect(w.applyCommand({ kind: 'tickFurnace', x: 4, y: 5, z: 4, dt: 0.1 })).toBe(false);
  });

  it('jede Änderung meldet sich bei den Commands an', () => {
    const { w } = makeWorld();
    const seen: WorldCommand['kind'][] = [];
    w.onCommand((cmd) => seen.push(cmd.kind));
    w.applyCommand({ kind: 'ensureEntity', x: 1, y: 5, z: 2, entity: 'chest' });
    w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: 0, stack: makeStack('voxel:stone', 1) });
    expect(seen).toEqual(['ensureEntity', 'setSlot']);
  });

  it('tickBlockEntities läuft über Commands und findet die richtigen Koordinaten', () => {
    const { w } = makeWorld();
    const kinds: WorldCommand['kind'][] = [];
    w.onCommand((cmd) => kinds.push(cmd.kind));
    w.applyCommand({ kind: 'ensureEntity', x: 1, y: 5, z: 2, entity: 'furnace' });
    w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: FURNACE_IN, stack: makeStack('voxel:iron_ore', 1) });
    w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: FURNACE_FUEL, stack: makeStack('voxel:coal', 1) });
    kinds.length = 0;
    for (let i = 0; i < 120; i++) tickBlockEntities(w, 0.1);
    expect(w.entityAt(1, 5, 2)!.inv.get(FURNACE_OUT)).toEqual({ key: 'voxel:iron_ingot', count: 1 });
    expect(new Set(kinds)).toEqual(new Set(['tickFurnace']));
  });
});
