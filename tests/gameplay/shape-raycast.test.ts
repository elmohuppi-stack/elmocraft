import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { DOOR_BIT_OPEN, DOOR_BLOCK, STAIR_BLOCK } from '../../src/blocks/BlockRegistry';
import { hitsBlockShape } from '../../src/gameplay/Raycast';

/** Auswahl nach Form (D5): Ein Strahl trifft eine Tür oder Treppe nur dort, wo ihre Teilboxen liegen. */
describe('Auswahl nach Form', () => {
  it('ein Block ohne Teilboxen ist ein ganzer Würfel', () => {
    expect(hitsBlockShape(BlockType.STONE, 0, 5.1, 9, 5.9, 0, -1, 0, 5, 5, 5)).toBe(true);
  });

  it('die geschlossene Tür ist dünn: ein Strahl am Rand der Zelle geht vorbei', () => {
    // Tür entlang x: dünn in z (0.4375 bis 0.5625), Strahl von vorn in z bei x = 0.5
    expect(hitsBlockShape(DOOR_BLOCK, 0, 5.5, 5.5, 2, 0, 0, 1, 5, 5, 5)).toBe(true);
    expect(hitsBlockShape(DOOR_BLOCK, 0, 5.1, 5.5, 2, 0, 0, 1, 5, 5, 5)).toBe(true);
    // Strahl von oben auf die Tür, seitlich versetzt in z: trifft nichts
    expect(hitsBlockShape(DOOR_BLOCK, 0, 5.5, 9, 5.1, 0, -1, 0, 5, 5, 5)).toBe(false);
  });

  it('die offene Tür liegt an der Kante: ein Strahl durch die Mitte trifft sie nicht', () => {
    expect(hitsBlockShape(DOOR_BLOCK, DOOR_BIT_OPEN, 5.5, 5.5, 2, 0, 0, 1, 5, 5, 5)).toBe(false);
    expect(hitsBlockShape(DOOR_BLOCK, DOOR_BIT_OPEN, 5.05, 5.5, 2, 0, 0, 1, 5, 5, 5)).toBe(true);
  });

  it('die Treppe nach Norden trifft man von oben in der unteren Hälfte und der hohen Stufe', () => {
    // von oben bei z = 0.25 (hintere Hälfte): die obere Stufe liegt dort
    expect(hitsBlockShape(STAIR_BLOCK, 0, 5.5, 9, 5.25, 0, -1, 0, 5, 5, 5)).toBe(true);
    // von oben bei z = 0.75 (vordere Hälfte): nur die untere Platte, trifft aber trotzdem
    expect(hitsBlockShape(STAIR_BLOCK, 0, 5.5, 9, 5.75, 0, -1, 0, 5, 5, 5)).toBe(true);
    // seitlich durch die offene Luft über der Platte: Strahl auf Höhe 0.75 an der Vorderseite vorbei
    expect(hitsBlockShape(STAIR_BLOCK, 0, 4, 5.75, 5.75, 1, 0, 0, 5, 5, 5)).toBe(false);
  });
});
