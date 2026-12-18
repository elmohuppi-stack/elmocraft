import { describe, expect, it } from 'vitest';
import { MemorySaveStore, type WorldMeta } from '../../src/persistence/SaveStore';

const meta = (savedAt: number): WorldMeta => ({ generatorVersion: 1, savedAt, dayTime: 0.5, player: null });

describe('Weltliste und Löschen', () => {
  it('listet Welten, neueste zuerst', async () => {
    const s = new MemorySaveStore();
    await s.write('alt', meta(100), []);
    await s.write('neu', meta(300), []);
    await s.write('mitte', meta(200), []);
    expect((await s.listWorlds()).map((w) => w.id)).toEqual(['neu', 'mitte', 'alt']);
  });

  it('deleteWorld entfernt Metadaten und Chunks, andere Welten bleiben', async () => {
    const s = new MemorySaveStore();
    const chunk = { cx: 0, cz: 0, data: { format: 1, palette: [], cells: new Uint16Array(0), entities: [] } };
    await s.write('a', meta(1), [chunk]);
    await s.write('b', meta(2), [chunk]);
    await s.deleteWorld('a');
    expect(await s.readMeta('a')).toBeNull();
    expect(await s.readChunks('a')).toEqual([]);
    expect((await s.listWorlds()).map((w) => w.id)).toEqual(['b']);
    expect(await s.readChunks('b')).toHaveLength(1);
  });
});
