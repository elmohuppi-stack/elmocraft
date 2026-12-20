import { describe, expect, it } from 'vitest';
import { MemorySaveStore, type GeneratedEntry, type SaveStore } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { World } from '../../src/world/World';

describe('Welt-Index: Generatorversion je Chunk (D4)', () => {
  it('ein neu erzeugter Chunk wird mit seiner Version vorgemerkt', () => {
    const w = new World();
    expect(w.generatedVersion(2, 3)).toBeUndefined();
    w.markGenerated(2, 3, 5);
    expect(w.generatedVersion(2, 3)).toBe(5);
    expect(w.hasDirty()).toBe(true);
  });

  it('ein bekannter Chunk behält seine erste Version und wird nicht erneut vorgemerkt', () => {
    const w = new World();
    w.markGenerated(2, 3, 5);
    w.collectGenerated();
    w.markGenerated(2, 3, 6);
    expect(w.generatedVersion(2, 3)).toBe(5);
    expect(w.collectGenerated()).toEqual([]);
  });

  it('collectGenerated liefert die neuen Einträge genau einmal', () => {
    const w = new World();
    w.markGenerated(1, 1, 6);
    w.markGenerated(-4, 7, 6);
    expect(w.collectGenerated()).toHaveLength(2);
    expect(w.collectGenerated()).toEqual([]);
    expect(w.hasDirty()).toBe(false);
  });

  it('nach einem Fehler beim Schreiben kommen die Einträge zurück', () => {
    const w = new World();
    w.markGenerated(1, 1, 6);
    const failed = w.collectGenerated();
    w.markGeneratedUnsaved(failed);
    expect(w.hasDirty()).toBe(true);
    expect(w.collectGenerated()).toEqual(failed);
  });

  it('eine Welt ohne Index (älterer Spielstand) kennt keine Versionen', () => {
    const w = new World();
    w.loadGenerated([]);
    expect(w.generatedVersion(0, 0)).toBeUndefined();
  });

  it('der Index überlebt das Speichern und Laden, samt Version', async () => {
    const store: SaveStore = new MemorySaveStore();
    const w1 = new World();
    w1.markGenerated(3, 4, 5);
    w1.markGenerated(-2, 9, 6);
    await new WorldPersistence(w1, store, 'welt', 6).save(null, 0.5);

    const w2 = new World();
    await new WorldPersistence(w2, store, 'welt', 6).load();
    expect(w2.generatedVersion(3, 4)).toBe(5);
    expect(w2.generatedVersion(-2, 9)).toBe(6);
    expect(w2.generatedVersion(0, 0)).toBeUndefined();
  });

  it('wird eine Welt gelöscht, verschwindet auch ihr Index', async () => {
    const store = new MemorySaveStore();
    const w = new World();
    w.markGenerated(3, 4, 5);
    await new WorldPersistence(w, store, 'weg', 5).save(null, 0);
    await store.deleteWorld('weg');
    expect(await store.readGenerated('weg')).toEqual([]);
  });

  it('ein fehlgeschlagenes Schreiben wiederholt den Index beim nächsten Speichern', async () => {
    let fail = true;
    const inner = new MemorySaveStore();
    const store: SaveStore = Object.assign(Object.create(inner), {
      write: async (id: string, meta: unknown, chunks: unknown, generated: GeneratedEntry[] = []) => {
        if (fail) { fail = false; throw new Error('voll'); }
        return inner.write(id, meta as never, chunks as never, generated);
      },
    });
    const w = new World();
    w.markGenerated(7, 7, 6);
    const p = new WorldPersistence(w, store, 'retry', 6);
    await expect(p.save(null, 0)).rejects.toThrow('voll');
    await p.save(null, 0);
    expect(await inner.readGenerated('retry')).toEqual([{ cx: 7, cz: 7, version: 6 }]);
  });
});
