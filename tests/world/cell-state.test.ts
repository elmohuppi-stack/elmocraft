import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';
import { decodeChunk, encodeChunk } from '../../src/persistence/chunkCodec';

const CELLS = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;

function worldWithChunk(): World {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(CELLS);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  return w;
}

describe('Zustandsbyte je Zelle (D5)', () => {
  it('ist standardmäßig 0 und lässt sich setzen und lesen', () => {
    const w = worldWithChunk();
    expect(w.getCellState(3, 5, 4)).toBe(0);
    expect(w.setCellState(3, 5, 4, 2)).toBe(true);
    expect(w.getCellState(3, 5, 4)).toBe(2);
    expect(w.getCellState(3, 5, 5)).toBe(0); // Nachbarzelle unberührt
  });

  it('nur die untersten 8 Bit werden gespeichert', () => {
    const w = worldWithChunk();
    w.setCellState(1, 1, 1, 0x1ff);
    expect(w.getCellState(1, 1, 1)).toBe(0xff);
  });

  it('ein neuer Block an der Stelle löscht den alten Zustand', () => {
    const w = worldWithChunk();
    w.setCellState(2, 2, 2, 3);
    w.setBlock(2, 2, 2, BlockType.STONE);
    expect(w.getCellState(2, 2, 2)).toBe(0);
  });

  it('Zustand auf nicht geladenen Stellen: false und 0', () => {
    const w = new World();
    expect(w.setCellState(0, 0, 0, 1)).toBe(false);
    expect(w.getCellState(0, 0, 0)).toBe(0);
  });

  it('Setzen ändert den Chunk und markiert ihn zum Speichern', () => {
    const w = worldWithChunk();
    const c = w.chunks.get(chunkKey(0, 0))!;
    c.saveDirty = false;
    w.setCellState(4, 4, 4, 1);
    expect(c.saveDirty).toBe(true);
  });

  it('wird mit dem Chunk gespeichert und wieder gelesen', () => {
    const blocks = new Uint16Array(CELLS);
    blocks[10] = BlockType.STONE;
    const states = new Uint8Array(CELLS);
    states[10] = 7;
    states[500] = 1;
    const saved = encodeChunk(blocks, new Map(), new Set(), states);
    expect(saved.stateCells).toEqual([10, 7, 500, 1]);
    const back = decodeChunk(saved)!;
    expect(back.states![10]).toBe(7);
    expect(back.states![500]).toBe(1);
    expect(back.states![11]).toBe(0);
  });

  it('alte Spielstände ohne Zustandsfeld: keine Zustände', () => {
    const blocks = new Uint16Array(CELLS);
    const old = encodeChunk(blocks, new Map());
    delete old.stateCells;
    expect(decodeChunk(old)!.states).toBeNull();
  });

  it('Chunk ohne Zustand speichert eine leere Liste', () => {
    const saved = encodeChunk(new Uint16Array(CELLS), new Map(), new Set(), null);
    expect(saved.stateCells).toEqual([]);
    expect(decodeChunk(saved)!.states).toBeNull();
  });
});
