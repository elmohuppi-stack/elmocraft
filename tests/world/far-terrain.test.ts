import { Mesh, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, FAR2_BLOCKS, FAR2_CHUNKS, FAR_CHUNKS, FAR_STEP, SEA_LEVEL } from '../../src/core/Config';
import { FarTerrain, farColumn, torusSource } from '../../src/world/FarTerrain';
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
    const far = new FarTerrain(scene, torusSource('far-test'));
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

  it('zeichnet nah nichts unter sichtbaren Chunks, am Rand des Bereichs schon', () => {
    const scene = new Scene();
    const far = new FarTerrain(scene, torusSource('far-test'));
    const triangles = () => scene.children.reduce((n, m) => n + (m as Mesh).geometry.index!.count / 3, 0);
    let guard = 0;
    far.update(0, 0);
    while (far.pending > 0 && guard++ < 500) far.update(0, 0);
    const before = triangles();

    for (let cz = -2; cz <= 2; cz++) for (let cx = -2; cx <= 2; cx++) far.setMeshed(cx, cz, true);
    far.update(0, 0);
    expect(far.hides(0, 0)).toBe(true);
    expect(far.hides(-1, 1)).toBe(true);
    expect(far.hides(2, 0)).toBe(false); // Randchunk: Nachbar fehlt
    const quadsPerChunk = (CHUNK_SIZE / FAR_STEP) ** 2;
    expect(before - triangles()).toBe(9 * quadsPerChunk * 2);

    far.setMeshed(0, 0, false);
    far.update(0, 0);
    expect(far.hides(0, 0)).toBe(false);
    expect(before - triangles()).toBe(4 * quadsPerChunk * 2);
  }, 60000);
});
