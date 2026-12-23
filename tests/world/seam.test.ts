import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../../src/core/Config';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';
import { Torus, WORLD_BLOCKS } from '../../src/world/Torus';

/** Größter Höhensprung zwischen zwei Nachbarspalten entlang einer Linie. */
function maxStep(height: (side: number, along: number) => number): number {
  let max = 0;
  for (let t = -600; t < 600; t++) max = Math.max(max, Math.abs(height(-1, t) - height(0, t)));
  return max;
}

describe('Gelände am Ursprung der Welt', () => {
  for (const size of [WORLD_BLOCKS, 8192, 2048]) {
    it(`hat bei Umfang ${size} keine Kante an x=0 und z=0`, () => {
      const t = new Torus(size, size);
      const g = new TerrainGenerator('welt-gmp9s7', undefined, t);
      // wie im Spiel: die linke Seite wird mit umgebrochenen Koordinaten abgefragt
      expect(maxStep((s, z) => g.columnInfo(t.wrapX(s), t.wrapZ(z)).height)).toBeLessThan(4);
      expect(maxStep((s, x) => g.columnInfo(t.wrapX(x), t.wrapZ(s)).height)).toBeLessThan(4);
    });
  }

  it('erzeugt einen umgebrochenen Chunk wie den mit negativen Koordinaten', () => {
    const g = new TerrainGenerator('welt-gmp9s7', undefined, new Torus(WORLD_BLOCKS, WORLD_BLOCKS));
    const last = WORLD_BLOCKS / CHUNK_SIZE - 1;
    expect(g.generateChunk(last, last)).toEqual(g.generateChunk(-1, -1));
  });
});
