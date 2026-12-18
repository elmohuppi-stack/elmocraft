import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { blockKey, dropKeys, isPlaceable } from '../../src/blocks/BlockRegistry';
import { item, type ToolProps } from '../../src/items/Items';
import { breakTime, dropsFor } from '../../src/gameplay/Mining';

const wood: ToolProps = { kind: 'pickaxe', tier: 1, speed: 2, durability: 60 };
const stone: ToolProps = { kind: 'pickaxe', tier: 2, speed: 4, durability: 132 };
const woodShovel: ToolProps = { kind: 'shovel', tier: 1, speed: 2, durability: 60 };

describe('Abbauzeit', () => {
  it('mit bloßer Hand ist die Zeit gleich der Härte', () => {
    expect(breakTime(BlockType.STONE, null)).toBeCloseTo(1.5);
  });

  it('das passende Werkzeug teilt durch seine Geschwindigkeit', () => {
    expect(breakTime(BlockType.STONE, wood)).toBeCloseTo(0.75);
    expect(breakTime(BlockType.STONE, stone)).toBeCloseTo(0.375);
  });

  it('ein unpassendes Werkzeug bringt nichts', () => {
    expect(breakTime(BlockType.STONE, woodShovel)).toBeCloseTo(1.5);
  });

  it('Grundgestein ist nicht abbaubar', () => {
    expect(breakTime(BlockType.BEDROCK, stone)).toBe(Infinity);
  });
});

describe('Drops', () => {
  it('Stein fällt nur mit Spitzhacke', () => {
    expect(dropsFor(BlockType.STONE, null)).toEqual([]);
    expect(dropsFor(BlockType.STONE, wood).map((s) => s.key)).toEqual(['voxel:stone']);
  });

  it('Kohleerz gibt Kohle, Eisenerz braucht mindestens Steinstufe', () => {
    expect(dropsFor(BlockType.COAL_ORE, wood).map((s) => s.key)).toEqual(['voxel:coal']);
    expect(dropsFor(BlockType.IRON_ORE, wood)).toEqual([]);
    expect(dropsFor(BlockType.IRON_ORE, stone).map((s) => s.key)).toEqual(['voxel:iron_ore']);
  });

  it('Gras gibt Erde, Blätter und Glas geben nichts', () => {
    expect(dropsFor(BlockType.GRASS, null).map((s) => s.key)).toEqual(['voxel:dirt']);
    expect(dropsFor(BlockType.LEAVES, null, 0.99)).toEqual([]); // fester Wurf statt Zufall
    expect(dropsFor(BlockType.GLASS, null)).toEqual([]);
  });

  it('jeder Drop-Schlüssel gehört zu einem existierenden Item', () => {
    for (let id = 0; id <= BlockType.CHEST; id++) {
      for (const key of dropKeys(id)) expect(() => item(key)).not.toThrow();
    }
  });

  it('Blockschlüssel entsprechen dem Enum-Namen', () => {
    expect(blockKey(BlockType.IRON_ORE)).toBe('voxel:iron_ore');
    expect(isPlaceable(BlockType.WATER)).toBe(false);
    expect(isPlaceable(BlockType.FURNACE)).toBe(true);
  });
});

describe('Blätter und Äpfel', () => {
  it('Blätter liefern einen Apfel nur mit Glück', () => {
    expect(dropsFor(BlockType.LEAVES, null, 0.01).map((s) => s.key)).toEqual(['voxel:apple']);
    expect(dropsFor(BlockType.LEAVES, null, 0.5)).toEqual([]);
  });
});
