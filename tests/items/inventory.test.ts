import { describe, expect, it } from 'vitest';
import { ItemContainer, clickSlot, type Cursor } from '../../src/inventory/ItemContainer';
import { ITEM_LIST, makeStack, item } from '../../src/items/Items';

const STONE = 'voxel:stone';
const PICK = 'voxel:wood_pickaxe';

describe('Item-Registry', () => {
  it('Schlüssel sind eindeutig und Blöcke sind als Items vorhanden', () => {
    const keys = ITEM_LIST.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(item(STONE).placesBlock).toBeDefined();
    expect(item('voxel:workbench').placesBlock).toBeDefined();
  });

  it('Werkzeuge haben volle Haltbarkeit und stapeln nicht', () => {
    const s = makeStack(PICK);
    expect(s.durability).toBe(item(PICK).tool!.durability);
    expect(item(PICK).maxStack).toBe(1);
  });
});

describe('ItemContainer', () => {
  it('stapelt bis zum Maximum und füllt dann den nächsten Platz', () => {
    const c = new ItemContainer(3);
    expect(c.add(makeStack(STONE, 70))).toBeNull();
    expect(c.get(0)!.count).toBe(64);
    expect(c.get(1)!.count).toBe(6);
    expect(c.countOf(STONE)).toBe(70);
  });

  it('gibt den Rest zurück, wenn nichts mehr passt', () => {
    const c = new ItemContainer(1);
    const rest = c.add(makeStack(STONE, 100));
    expect(rest).toEqual({ key: STONE, count: 36 });
    expect(c.countOf(STONE)).toBe(64);
  });

  it('canAddAll ändert nichts', () => {
    const c = new ItemContainer(1);
    c.add(makeStack(STONE, 60));
    expect(c.canAddAll([makeStack(STONE, 4)])).toBe(true);
    expect(c.canAddAll([makeStack(STONE, 5)])).toBe(false);
    expect(c.countOf(STONE)).toBe(60);
  });

  it('consume entfernt Stapel, die leer werden', () => {
    const c = new ItemContainer(1);
    c.add(makeStack(STONE, 2));
    expect(c.consume(0, 2)).toBe(true);
    expect(c.get(0)).toBeNull();
    expect(c.consume(0, 1)).toBe(false);
  });

  it('Werkzeuge werden nicht gestapelt', () => {
    const c = new ItemContainer(2);
    c.add(makeStack(PICK));
    c.add(makeStack(PICK));
    expect(c.get(0)!.count).toBe(1);
    expect(c.get(1)!.count).toBe(1);
  });
});

describe('clickSlot', () => {
  const empty = (): Cursor => ({ stack: null });

  it('links: aufnehmen, ablegen und stapeln', () => {
    const c = new ItemContainer(2);
    const cur = empty();
    c.set(0, makeStack(STONE, 10));
    clickSlot(c, 0, 0, cur);
    expect(cur.stack!.count).toBe(10);
    expect(c.get(0)).toBeNull();
    clickSlot(c, 1, 0, cur);
    expect(c.get(1)!.count).toBe(10);
    expect(cur.stack).toBeNull();
  });

  it('links auf einen anderen Stapel tauscht bei nicht stapelbaren Items', () => {
    const c = new ItemContainer(1);
    const cur: Cursor = { stack: makeStack(PICK) };
    c.set(0, makeStack('voxel:stone_pickaxe'));
    clickSlot(c, 0, 0, cur);
    expect(c.get(0)!.key).toBe(PICK);
    expect(cur.stack!.key).toBe('voxel:stone_pickaxe');
  });

  it('rechts: halbe Menge aufnehmen und einzeln ablegen', () => {
    const c = new ItemContainer(2);
    const cur = empty();
    c.set(0, makeStack(STONE, 5));
    clickSlot(c, 0, 2, cur);
    expect(cur.stack!.count).toBe(3);
    expect(c.get(0)!.count).toBe(2);
    clickSlot(c, 1, 2, cur);
    expect(c.get(1)!.count).toBe(1);
    expect(cur.stack!.count).toBe(2);
  });

  it('accept verhindert das Ablegen in Ausgabeplätzen', () => {
    const c = new ItemContainer(1);
    const cur: Cursor = { stack: makeStack(STONE, 3) };
    clickSlot(c, 0, 0, cur, () => false);
    expect(c.get(0)).toBeNull();
    expect(cur.stack!.count).toBe(3);
  });
});
