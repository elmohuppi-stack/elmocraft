import { describe, expect, it } from 'vitest';
import { ITEM_LIST } from '../../src/items/Items';
import { iconKind } from '../../src/ui/ItemIcons';

describe('Item-Icons', () => {
  it('jedes Item hat eine eigene Zeichnung, keines fällt auf ein Kürzel zurück', () => {
    const missing = ITEM_LIST.filter((d) => iconKind(d) === null).map((d) => d.key);
    expect(missing).toEqual([]);
  });

  it('Werkzeuge und Rüstung unterscheiden sich durch Form und Farbe', () => {
    const seen = new Map<string, string>();
    for (const d of ITEM_LIST) {
      const k = iconKind(d);
      if (!k || k === 'block') continue;
      const id = `${k}|${d.color}`;
      expect(seen.has(id), `${d.key} und ${seen.get(id)} sehen gleich aus`).toBe(false);
      seen.set(id, d.key);
    }
  });

  it('Türen, Treppen, Holzstufen und Lagerfeuer bekommen eigene Zeichnungen, keine Blocktextur', () => {
    const byKey = Object.fromEntries(ITEM_LIST.map((d) => [d.key, iconKind(d)]));
    expect(byKey['voxel:door']).toBe('door');
    expect(byKey['voxel:stairs']).toBe('stairs');
    expect(byKey['voxel:plank_slab']).toBe('slab');
    expect(byKey['voxel:campfire']).toBe('campfire');
  });

  it('gewöhnliche Blöcke zeigen ihre Textur', () => {
    expect(iconKind(ITEM_LIST.find((d) => d.key === 'voxel:stone')!)).toBe('block');
  });
});
