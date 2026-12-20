import { describe, expect, it } from 'vitest';
import { GENERATOR_VERSION } from '../../src/core/Config';
import { RELIEF_BY_VERSION, reliefFor } from '../../src/world/GeneratorVersions';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

describe('Generatorversionen (D4)', () => {
  it('die aktuelle Version ist eingetragen', () => {
    expect(RELIEF_BY_VERSION[GENERATOR_VERSION]).toBeDefined();
  });

  it('eine unbekannte Version wirft, statt still eine andere Welt zu erzeugen', () => {
    expect(() => reliefFor(999)).toThrow(/Unbekannte Generatorversion 999/);
    expect(() => new TerrainGenerator('x', 999)).toThrow();
  });

  it('dieselbe Version erzeugt immer dieselben Blöcke', () => {
    const a = new TerrainGenerator('d4-seed', GENERATOR_VERSION).generateChunk(3, -2);
    const b = new TerrainGenerator('d4-seed', GENERATOR_VERSION).generateChunk(3, -2);
    expect(a).toEqual(b);
  });
});
