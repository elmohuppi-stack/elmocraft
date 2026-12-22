import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { boxesFor, BOXES } from '../../src/blocks/BlockRegistry';
import { meshChunk, PADDED_SIZE, paddedIndex } from '../../src/meshing/GreedyMesher';

/** Stufe A (Zustandsbyte durchreichen): der Zustand wird bis zum Mesher übergeben, die Form ändert sich noch nicht. */
describe('Zustandsbyte bis zum Mesher (Stufe A)', () => {
  it('boxesFor liefert die Formen des Blocks, unabhängig vom Zustand', () => {
    expect(boxesFor(BlockType.STAIRS_N, 0)).toBe(BOXES[BlockType.STAIRS_N]);
    expect(boxesFor(BlockType.STAIRS_N, 7)).toBe(BOXES[BlockType.STAIRS_N]);
  });

  it('ein Zustand ungleich 0 ändert das Mesh noch nicht', () => {
    const blocks = new Uint16Array(PADDED_SIZE);
    blocks[paddedIndex(4, 10, 4)] = BlockType.STAIRS_N;
    const zero = meshChunk(blocks, undefined, new Uint8Array(PADDED_SIZE));
    const states = new Uint8Array(PADDED_SIZE);
    states[paddedIndex(4, 10, 4)] = 5;
    const other = meshChunk(blocks, undefined, states);
    expect(other.opaque?.position.length ?? 0).toBe(zero.opaque?.position.length ?? 0);
    expect(other.transparent?.position.length ?? 0).toBe(zero.transparent?.position.length ?? 0);
  });
});
