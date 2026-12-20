import { describe, expect, it } from 'vitest';
import { localX, localZ, setRenderOrigin } from '../../src/core/RenderOrigin';
import { WORLD_BLOCKS, nearTo } from '../../src/world/Torus';

describe('Bezugspunkt für die Darstellung', () => {
  it('liegt die Welt nahe am Spieler, ist die Lage klein', () => {
    setRenderOrigin(100, 200);
    expect(localX(103)).toBe(3);
    expect(localZ(190)).toBe(-10);
  });

  it('bleibt klein über die Naht des Torus', () => {
    setRenderOrigin(WORLD_BLOCKS - 1, 0);
    expect(localX(1)).toBe(2);       // ein Block auf der anderen Seite der Naht
    expect(localX(WORLD_BLOCKS - 3)).toBe(-2);
  });

  it('nearTo bringt einen Punkt in die Nähe des Bezugs', () => {
    expect(nearTo(WORLD_BLOCKS - 1, 1)).toBe(WORLD_BLOCKS + 1);
    expect(nearTo(5, 10)).toBe(10);
  });
});
