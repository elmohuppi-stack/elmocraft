import { describe, expect, it } from 'vitest';
import { BLOCK_KEYS, blockKey } from '../../src/blocks/BlockRegistry';
import { BlockType } from '../../src/blocks/BlockTypes';

describe('Feste Block-Schlüssel (Spielstand)', () => {
  it('jeder Blocktyp hat einen Schlüssel', () => {
    for (const id of Object.values(BlockType).filter((v): v is number => typeof v === 'number')) {
      expect(BLOCK_KEYS[id], `Block ${id}`).toBeDefined();
    }
  });

  it('Schlüssel sind eindeutig', () => {
    const keys = Object.values(BLOCK_KEYS);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('bleiben wie bisher (voxel:<name>), damit alte Spielstände gültig bleiben', () => {
    expect(blockKey(BlockType.STONE)).toBe('voxel:stone');
    expect(blockKey(BlockType.GRASS)).toBe('voxel:grass');
  });
});
