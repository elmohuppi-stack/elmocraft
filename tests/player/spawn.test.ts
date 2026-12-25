import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_SIZE } from '../../src/core/Config';
import { Player } from '../../src/player/Player';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

const GROUND_Y = 40;

/** Ein geladener Chunk (0,0) mit einer Bodenschicht bei GROUND_Y. */
function groundWorld(): World {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
  c.state = 'ready';
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      c.blocks[(GROUND_Y * CHUNK_SIZE + z) * CHUNK_SIZE + x] = BlockType.GRASS;
    }
  }
  w.chunks.set(chunkKey(0, 0), c);
  return w;
}

function put(w: World, x: number, y: number, z: number, id: BlockType): void {
  w.chunks.get(chunkKey(0, 0))!.blocks![(y * CHUNK_SIZE + z) * CHUNK_SIZE + x] = id;
}

describe('Spawn-Stelle', () => {
  it('auf offenem Boden steht der Spieler direkt über dem Untergrund', () => {
    const w = groundWorld();
    const p = new Player();
    expect(p.spawnAt(w, 8, 8)).toBe(true);
    expect(p.pos[1]).toBeCloseTo(GROUND_Y + 1, 2);
  });

  it('Laub oder Holz als Untergrund wird abgelehnt', () => {
    const w = groundWorld();
    put(w, 8, GROUND_Y + 1, 8, BlockType.LEAVES);
    expect(new Player().spawnAt(w, 8, 8, false)).toBe(false);
    put(w, 8, GROUND_Y + 1, 8, BlockType.WOOD);
    expect(new Player().spawnAt(w, 8, 8, false)).toBe(false);
  });

  it('Wasser vor dem Boden wird abgelehnt', () => {
    const w = groundWorld();
    put(w, 8, GROUND_Y + 2, 8, BlockType.WATER);
    expect(new Player().spawnAt(w, 8, 8, false)).toBe(false);
  });

  it('im strengen Modus stört ein fester Block im Umkreis von zwei Blöcken', () => {
    const w = groundWorld();
    put(w, 9, GROUND_Y + 1, 8, BlockType.LEAVES); // Blatt direkt neben dem Körper
    expect(new Player().spawnAt(w, 8, 8, true)).toBe(false);
    expect(new Player().spawnAt(w, 8, 8, false)).toBe(true);

    const w2 = groundWorld();
    put(w2, 10, GROUND_Y + 2, 8, BlockType.LEAVES); // zwei Blöcke weg, auf Kopfhöhe
    expect(new Player().spawnAt(w2, 8, 8, true)).toBe(false);
    const w3 = groundWorld();
    put(w3, 11, GROUND_Y + 1, 8, BlockType.LEAVES); // drei Blöcke weg: noch frei
    expect(new Player().spawnAt(w3, 8, 8, true)).toBe(true);
  });

  it('eine Spalte, die nicht geladen ist, liefert keine Stelle', () => {
    const w = new World();
    expect(new Player().spawnAt(w, 8, 8)).toBe(false);
  });
});

describe('Fortsetzen an der gespeicherten Stelle', () => {
  it('bleibt unter einem Dach, statt obenauf zu landen', () => {
    const w = groundWorld();
    put(w, 8, GROUND_Y + 5, 8, BlockType.STONE);
    const p = new Player();
    expect(p.resumeAt(w, 8.5, GROUND_Y + 1.001, 8.5)).toBe(true);
    expect(p.pos).toEqual([8.5, GROUND_Y + 1.001, 8.5]);
  });

  it('lehnt eine Stelle ab, an der jetzt ein Block steht', () => {
    const w = groundWorld();
    put(w, 8, GROUND_Y + 1, 8, BlockType.STONE);
    expect(new Player().resumeAt(w, 8.5, GROUND_Y + 1.001, 8.5)).toBe(false);
  });
});
