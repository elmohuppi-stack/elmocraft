import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { toolHint } from '../../src/gameplay/Mining';
import { item } from '../../src/items/Items';

const tool = (key: string) => item(key).tool!;

describe('Hinweis bei zu schwachem Werkzeug (F17)', () => {
  it('Eisenerz mit Holzspitzhacke nennt die benötigte Stufe', () => {
    expect(toolHint(BlockType.IRON_ORE, tool('voxel:wood_pickaxe'))).toBe('Eisenerz braucht eine Stein-Spitzhacke');
  });

  it('Eisenerz mit Steinspitzhacke ist in Ordnung', () => {
    expect(toolHint(BlockType.IRON_ORE, tool('voxel:stone_pickaxe'))).toBeNull();
  });

  it('Gold braucht Eisen, Kristall ebenso', () => {
    expect(toolHint(BlockType.GOLD_ORE, tool('voxel:stone_pickaxe'))).toBe('Golderz braucht eine Eisen-Spitzhacke');
    expect(toolHint(BlockType.CRYSTAL_ORE, tool('voxel:stone_pickaxe'))).toBe('Kristallerz braucht eine Eisen-Spitzhacke');
  });

  it('falsche Werkzeugart oder bloße Hand: Hinweis mit dem richtigen Werkzeug', () => {
    expect(toolHint(BlockType.IRON_ORE, null)).toBe('Eisenerz braucht eine Stein-Spitzhacke');
    expect(toolHint(BlockType.IRON_ORE, tool('voxel:iron_axe'))).toBe('Eisenerz braucht eine Stein-Spitzhacke');
  });

  it('Blöcke ohne Stufe bekommen keinen Hinweis', () => {
    expect(toolHint(BlockType.DIRT, null)).toBeNull();
    expect(toolHint(BlockType.STONE, null)).toBe('Stein braucht eine Holz-Spitzhacke');
  });
});
