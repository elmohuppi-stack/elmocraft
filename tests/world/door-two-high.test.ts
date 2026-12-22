import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import {
  DOOR_BIT_ALONG_Z, DOOR_BIT_OPEN, DOOR_BIT_TOP, DOOR_BLOCK, doorBits, doorPartnerDy, doorState, DOOR_IDS,
  legacyDoorBits, toggledDoorBits,
} from '../../src/blocks/BlockRegistry';
import { ITEM_LIST } from '../../src/items/Items';

describe('Tür über zwei Blöcke (D5: Zustandsbyte)', () => {
  it('alle Stellungen sind eine Block-ID mit Zustandsbyte; die Bits passen zurück', () => {
    expect([...DOOR_IDS]).toEqual([DOOR_BLOCK]);
    for (let bits = 0; bits < 8; bits++) {
      const s = doorState(bits);
      expect(doorBits(s)).toBe(bits);
      expect(doorPartnerDy(DOOR_BLOCK, bits)).toBe(s.top ? -1 : 1);
    }
    expect(doorState(0).top).toBe(false);
    expect(doorState(DOOR_BIT_TOP).top).toBe(true);
    expect(doorState(DOOR_BIT_ALONG_Z).along).toBe('z');
  });

  it('Umschalten wechselt Stellung und behält Ausrichtung und Hälfte bei', () => {
    expect(toggledDoorBits(DOOR_BIT_TOP)).toBe(DOOR_BIT_TOP | DOOR_BIT_OPEN);
    expect(toggledDoorBits(DOOR_BIT_TOP | DOOR_BIT_OPEN)).toBe(DOOR_BIT_TOP);
    expect(doorState(toggledDoorBits(DOOR_BIT_ALONG_Z)).along).toBe('z');
    expect(doorState(toggledDoorBits(0)).open).toBe(true);
  });

  it('Altbestand: alte Stellungs-IDs werden auf Tür plus Zustand abgebildet', () => {
    expect(legacyDoorBits(BlockType.DOOR_X_OPEN)).toBe(DOOR_BIT_OPEN);
    expect(legacyDoorBits(BlockType.DOOR_Z)).toBe(DOOR_BIT_ALONG_Z);
    expect(legacyDoorBits(BlockType.DOOR_Z_TOP_OPEN)).toBe(DOOR_BIT_TOP | DOOR_BIT_ALONG_Z | DOOR_BIT_OPEN);
    expect(legacyDoorBits(BlockType.STONE)).toBeNull();
  });

  it('die Tür selbst ist ein Item, obere Hälften sind keine eigenen Items', () => {
    const keys = ITEM_LIST.map((d) => d.key);
    expect(keys.filter((k) => k === 'voxel:door')).toHaveLength(1);
    expect(keys).not.toContain('voxel:door_x_top');
  });
});
