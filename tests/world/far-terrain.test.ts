import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { FAR2_BLOCKS, FAR2_CHUNKS, FAR_CHUNKS, SEA_LEVEL } from '../../src/core/Config';
import { FarTerrain, farColumn } from '../../src/world/FarTerrain';
import { Biome, SNOW_LINE } from '../../src/world/TerrainGenerator';

describe('Fernsicht', () => {
  it('Ozean ist Wasser, Gipfel über der Schneegrenze sind Schnee', () => {
    const ocean = farColumn({ height: SEA_LEVEL - 5, biome: Biome.GRASSLAND, relief: 'flach' });
    expect(ocean.color[2]).toBeGreaterThan(ocean.color[0]); // blau
    expect(ocean.y).toBeCloseTo(SEA_LEVEL + 0.6);
    const peak = farColumn({ height: SNOW_LINE + 5, biome: Biome.MOUNTAINS, relief: 'hochgebirge' });
    expect(peak.color).toEqual([0.95, 0.96, 1]);
  });

  it('baut Stücke im ganzen Fernbereich, ohne Blöcke zu erzeugen', () => {
    const scene = new Scene();
    const far = new FarTerrain(scene, 'far-test');
    let guard = 0;
    far.update(0, 0);
    while (far.pending > 0 && guard++ < 500) far.update(0, 0);
    // Stufe 1: Stücke zu 8 Chunks bis 48 Chunks; Stufe 2: Stücke zu 32 Chunks bis 160 Chunks
    const inner = (Math.floor(FAR_CHUNKS / 8) * 2 + 1) ** 2;
    const outer = (Math.floor(FAR2_CHUNKS / 32) * 2 + 1) ** 2;
    expect(far.count).toBe(inner + outer);
    expect(scene.children.length).toBe(inner + outer);
    expect(FAR2_BLOCKS).toBe(FAR2_CHUNKS * 16);
  }, 60000);
});
