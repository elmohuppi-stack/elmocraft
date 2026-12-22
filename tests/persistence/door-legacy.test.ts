import { describe, expect, it } from 'vitest';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { BlockType } from '../../src/blocks/BlockTypes';
import { DOOR_BIT_ALONG_Z, DOOR_BIT_OPEN, DOOR_BIT_TOP, DOOR_BLOCK, STAIR_BLOCK } from '../../src/blocks/BlockRegistry';
import { decodeChunk, encodeChunk } from '../../src/persistence/chunkCodec';

describe('Altbestand der Türen (D5)', () => {
  it('alte Stellungs-IDs werden beim Laden zu Tür plus Zustandsbyte', () => {
    const blocks = new Uint16Array(CHUNK_CELLS);
    blocks[10] = BlockType.DOOR_X_TOP_OPEN;
    blocks[11] = BlockType.DOOR_Z;
    blocks[12] = BlockType.DOOR_X;
    const saved = encodeChunk(blocks, new Map(), new Set(), null);
    const d = decodeChunk(saved)!;
    expect(d.blocks[10]).toBe(DOOR_BLOCK);
    expect(d.states![10]).toBe(DOOR_BIT_TOP | DOOR_BIT_OPEN);
    expect(d.blocks[11]).toBe(DOOR_BLOCK);
    expect(d.states![11]).toBe(DOOR_BIT_ALONG_Z);
    // die geschlossene Tür entlang x ist schon die neue ID mit Zustand 0
    expect(d.blocks[12]).toBe(DOOR_BLOCK);
    expect(d.states![12]).toBe(0);
  });

  it('alte Treppen-IDs werden zu Treppe plus Richtung; Norden bleibt die ID', () => {
    const blocks = new Uint16Array(CHUNK_CELLS);
    blocks[30] = BlockType.STAIRS_S;
    blocks[31] = BlockType.STAIRS_W;
    blocks[32] = BlockType.STAIRS_N;
    const d = decodeChunk(encodeChunk(blocks, new Map(), new Set(), null))!;
    expect(d.blocks[30]).toBe(STAIR_BLOCK);
    expect(d.states![30]).toBe(2);
    expect(d.states![31]).toBe(3);
    expect(d.blocks[32]).toBe(STAIR_BLOCK);
    expect(d.states![32]).toBe(0);
  });

  it('neue Türen überleben Speichern und Laden mit ihrem Zustand', () => {
    const blocks = new Uint16Array(CHUNK_CELLS);
    blocks[20] = DOOR_BLOCK;
    const states = new Uint8Array(CHUNK_CELLS);
    states[20] = DOOR_BIT_ALONG_Z | DOOR_BIT_OPEN;
    const d = decodeChunk(encodeChunk(blocks, new Map(), new Set(), states))!;
    expect(d.blocks[20]).toBe(DOOR_BLOCK);
    expect(d.states![20]).toBe(DOOR_BIT_ALONG_Z | DOOR_BIT_OPEN);
  });
});
