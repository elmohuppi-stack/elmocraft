import { describe, expect, it } from 'vitest';
import { parseWorldSize, WORLD_SIZE_PRESETS } from '../../src/world/WorldSize';
import { WORLD_BLOCKS } from '../../src/world/Torus';

describe('Weltgröße aus der URL', () => {
  it('liest Umfang X und Z', () => {
    expect(parseWorldSize('8192x1024')).toEqual({ sizeX: 8192, sizeZ: 1024 });
  });

  it('lehnt fehlende, kaputte und unpassende Angaben ab', () => {
    expect(parseWorldSize(null)).toBeNull();
    expect(parseWorldSize('')).toBeNull();
    expect(parseWorldSize('abc')).toBeNull();
    expect(parseWorldSize('2048')).toBeNull();
    expect(parseWorldSize('2050x2048')).toBeNull(); // kein Vielfaches von 16
    expect(parseWorldSize('0x2048')).toBeNull();
    expect(parseWorldSize(`${WORLD_BLOCKS * 2}x16`)).toBeNull(); // über der Obergrenze
  });

  it('alle Voreinstellungen sind gültig', () => {
    for (const p of WORLD_SIZE_PRESETS) {
      expect(parseWorldSize(p.id)).toEqual({ sizeX: p.sizeX, sizeZ: p.sizeZ });
    }
  });
});
