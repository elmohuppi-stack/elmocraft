import { describe, expect, it } from 'vitest';
import { MAX_TICKS_PER_FRAME, TICK_S, TickClock, TICKS_PER_SECOND } from '../../src/core/Ticks';

describe('Feste Ticks (Phase 1c)', () => {
  it('laufen mit 20 Ticks pro Sekunde', () => {
    expect(TICKS_PER_SECOND).toBe(20);
    expect(TICK_S).toBeCloseTo(0.05);
  });

  it('ergeben bei 60 Bildern pro Sekunde über eine Sekunde 20 Ticks', () => {
    const c = new TickClock();
    let total = 0;
    for (let i = 0; i < 60; i++) total += c.advance(1 / 60);
    expect(total).toBe(20);
  });

  it('ergeben bei 144 Bildern pro Sekunde ebenfalls 20 Ticks', () => {
    const c = new TickClock();
    let total = 0;
    for (let i = 0; i < 144; i++) total += c.advance(1 / 144);
    expect(total).toBe(20);
  });

  it('holen bei einem langen Bild höchstens MAX_TICKS_PER_FRAME nach und verwerfen den Rest', () => {
    const c = new TickClock();
    expect(c.advance(2)).toBe(MAX_TICKS_PER_FRAME);
    // der Rückstand ist verworfen: das nächste kurze Bild bringt keinen Stoß
    expect(c.advance(0.001)).toBe(0);
  });

  it('reset verwirft angesammelte Zeit', () => {
    const c = new TickClock();
    c.advance(0.04);
    c.reset();
    expect(c.advance(0.02)).toBe(0);
  });
});
