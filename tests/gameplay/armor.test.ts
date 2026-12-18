import { describe, expect, it } from 'vitest';
import { armorSlotOf, damageAfterArmor, MAX_REDUCTION, protectionOf } from '../../src/gameplay/Armor';
import { makeStack } from '../../src/items/Items';

describe('Rüstung', () => {
  it('jedes Teil gehört zu seinem Platz', () => {
    expect(armorSlotOf('voxel:iron_helmet')).toBe(0);
    expect(armorSlotOf('voxel:crystal_chestplate')).toBe(1);
    expect(armorSlotOf('voxel:iron_leggings')).toBe(2);
    expect(armorSlotOf('voxel:crystal_boots')).toBe(3);
  });

  it('Werkzeuge und Blöcke sind keine Rüstung', () => {
    expect(armorSlotOf('voxel:iron_pickaxe')).toBeNull();
    expect(armorSlotOf('voxel:stone')).toBeNull();
    expect(armorSlotOf('voxel:unbekannt')).toBeNull();
  });

  it('die volle Eisenrüstung gibt 15 Punkte, die volle Kristallrüstung 20', () => {
    const iron = ['iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_boots'].map((k) => makeStack(`voxel:${k}`));
    const crystal = ['crystal_helmet', 'crystal_chestplate', 'crystal_leggings', 'crystal_boots'].map((k) => makeStack(`voxel:${k}`));
    expect(protectionOf(iron)).toBe(15);
    expect(protectionOf(crystal)).toBe(20);
    expect(protectionOf([null, null, null, null])).toBe(0);
  });

  it('Schutzpunkte mindern den Schaden um 4 Prozent je Punkt, höchstens um 80 Prozent', () => {
    expect(damageAfterArmor(10, 0)).toBe(10);
    expect(damageAfterArmor(10, 15)).toBeCloseTo(4, 5);
    expect(damageAfterArmor(10, 40)).toBeCloseTo(10 * (1 - MAX_REDUCTION), 5);
  });
});
