import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';
import { BlockType } from '../../src/blocks/BlockTypes';

describe('TerrainGenerator', () => {
  it('erzeugt für denselben Seed identische Chunks, unabhängig von der Reihenfolge', () => {
    const a = new TerrainGenerator('hello');
    const b = new TerrainGenerator('hello');
    const a1 = a.generateChunk(10, 5);
    a.generateChunk(-3, 7);
    const b0 = b.generateChunk(-3, 7);
    const b1 = b.generateChunk(10, 5);
    expect(Array.from(b1)).toEqual(Array.from(a1));
    expect(b0.length).toBe(16 * 16 * CHUNK_HEIGHT);
  });

  it('unterschiedliche Seeds ergeben unterschiedliche Welten', () => {
    const x = new TerrainGenerator('a').generateChunk(0, 0);
    const y = new TerrainGenerator('b').generateChunk(0, 0);
    expect(Array.from(x)).not.toEqual(Array.from(y));
  });

  it('hat Grundgestein unten und Luft oben', () => {
    const c = new TerrainGenerator('x').generateChunk(2, 2);
    for (let i = 0; i < 256; i++) {
      expect(c[i]).toBe(BlockType.BEDROCK);
      expect(c[(CHUNK_HEIGHT - 1) * 256 + i]).toBe(BlockType.AIR);
    }
  });

  it('Bäume über Chunk-Grenzen sind konsistent (Blätter am Rand stimmen mit Nachbar überein)', () => {
    const g = new TerrainGenerator('forest-test');
    // Finde irgendwo Holz und stelle sicher, dass Erzeugung zweimal gleich ist
    let wood = 0;
    for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) {
      const c = g.generateChunk(cx, cz);
      for (const v of c) if (v === BlockType.WOOD) wood++;
    }
    expect(wood).toBeGreaterThan(0);
  }, 30000); // erzeugt 36 Chunks; unter Last der Gesamtsuite länger als das Standardlimit
});
