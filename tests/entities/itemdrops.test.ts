import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { DROP_LIFETIME, ItemDrops } from '../../src/entities/ItemDrops';
import { ItemContainer } from '../../src/inventory/ItemContainer';
import { makeStack } from '../../src/items/Items';
import { World } from '../../src/world/World';

const make = () => new ItemDrops(new Scene(), new World());

describe('Gegenstände in der Welt', () => {
  it('ein Gegenstand in Reichweite wird aufgesammelt', () => {
    const d = make();
    const inv = new ItemContainer(4);
    d.spawn(makeStack('voxel:stone', 3), 0.5, 5, 0.5, [0, 0, 0], 0);
    d.update(0.1, 0.5, 5, 0.5, inv);
    expect(d.list.length).toBe(0);
    expect(inv.get(0)?.count).toBe(3);
  });

  it('solange die Wartezeit läuft, bleibt der Gegenstand liegen', () => {
    const d = make();
    const inv = new ItemContainer(4);
    d.spawn(makeStack('voxel:stone'), 0.5, 5, 0.5, [0, 0, 0], 1);
    d.update(0.1, 0.5, 5, 0.5, inv);
    expect(d.list.length).toBe(1);
    expect(inv.get(0)).toBeNull();
  });

  it('weit entfernt bleibt der Gegenstand liegen', () => {
    const d = make();
    const inv = new ItemContainer(4);
    d.spawn(makeStack('voxel:stone'), 10.5, 5, 10.5, [0, 0, 0], 0);
    d.update(0.1, 0.5, 5, 0.5, inv);
    expect(d.list.length).toBe(1);
  });

  it('passt nur ein Teil ins Inventar, bleibt der Rest liegen', () => {
    const d = make();
    const inv = new ItemContainer(1);
    inv.set(0, makeStack('voxel:stone', 64));
    d.spawn(makeStack('voxel:stone', 10), 0.5, 5, 0.5, [0, 0, 0], 0);
    d.update(0.1, 0.5, 5, 0.5, inv);
    expect(d.list.length).toBe(1);
    expect(d.list[0].stack.count).toBe(10);
  });

  it('nach Ablauf der Lebensdauer verschwindet der Gegenstand', () => {
    const d = make();
    const inv = new ItemContainer(4);
    d.spawn(makeStack('voxel:stone'), 10.5, 5, 10.5, [0, 0, 0], 0);
    d.update(DROP_LIFETIME + 1, 0.5, 5, 0.5, inv);
    expect(d.list.length).toBe(0);
  });
});
