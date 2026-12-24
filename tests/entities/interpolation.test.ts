import { describe, expect, it } from 'vitest';
import { VoxelBody } from '../../src/engine/VoxelBody';
import { TickClock, TICK_S } from '../../src/core/Ticks';
import { WORLD_BLOCKS } from '../../src/world/Torus';

describe('Darstellung zwischen den Ticks (Phase 1c)', () => {
  it('liegt bei alpha 0 auf dem letzten Tick, bei 1 auf der aktuellen Position', () => {
    const b = new VoxelBody(0.5, 1);
    b.pos = [10, 80, 5];
    b.snap();
    b.pos = [11, 81, 5];
    expect(b.renderPos(0)).toEqual([10, 80, 5]);
    expect(b.renderPos(1)).toEqual([11, 81, 5]);
    expect(b.renderPos(0.5)).toEqual([10.5, 80.5, 5]);
  });

  it('geht an der Naht des Torus den kürzeren Weg', () => {
    const b = new VoxelBody(0.5, 1);
    b.pos = [WORLD_BLOCKS - 0.2, 80, 0];
    b.snap();
    b.pos = [0.3, 80, 0]; // nach dem Umbruch: 0,5 Blöcke weiter
    const [x] = b.renderPos(0.5);
    expect(x).toBeCloseTo(WORLD_BLOCKS + 0.05, 6);
  });

  it('snap setzt die Darstellung ohne Zwischenschritt', () => {
    const b = new VoxelBody(0.5, 1);
    b.pos = [3, 70, 3];
    b.snap();
    expect(b.renderPos(0)).toEqual([3, 70, 3]);
  });
});

describe('Alpha des Tick-Takts', () => {
  it('wächst zwischen den Ticks von 0 bis fast 1', () => {
    const c = new TickClock();
    c.advance(TICK_S / 2);
    expect(c.alpha).toBeCloseTo(0.5, 6);
    c.advance(TICK_S / 2 + 0.0001);
    expect(c.alpha).toBeCloseTo(0.002, 2);
  });
});
