import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { doorId, doorPartnerDy, doorState, toggledDoor, DOOR_IDS } from '../../src/blocks/BlockRegistry';
import { ITEM_LIST } from '../../src/items/Items';

describe('Tür über zwei Blöcke', () => {
  it('jede Stellung hat eine untere und eine obere Hälfte, die zueinander passen', () => {
    for (const id of DOOR_IDS) {
      const s = doorState(id)!;
      expect(doorId(s)).toBe(id);
      expect(doorPartnerDy(id)).toBe(s.top ? -1 : 1);
    }
    expect(doorState(BlockType.DOOR_X)!.top).toBe(false);
    expect(doorState(BlockType.DOOR_X_TOP)!.top).toBe(true);
  });

  it('Umschalten wechselt Stellung und behält die Hälfte bei', () => {
    expect(toggledDoor(BlockType.DOOR_X_TOP)).toBe(BlockType.DOOR_X_TOP_OPEN);
    expect(toggledDoor(BlockType.DOOR_X_TOP_OPEN)).toBe(BlockType.DOOR_X_TOP);
    expect(doorState(toggledDoor(BlockType.DOOR_Z))!.top).toBe(false);
  });

  it('die Tür selbst ist ein Item, obere Hälften sind keine eigenen Items', () => {
    const keys = ITEM_LIST.map((d) => d.key);
    expect(keys.filter((k) => k === 'voxel:door')).toHaveLength(1);
    expect(keys).not.toContain('voxel:door_x_top');
  });
});
