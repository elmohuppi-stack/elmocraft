import { describe, expect, it } from 'vitest';
import { adjustFlySpeed } from '../../src/player/Player';

describe('Fluggeschwindigkeit per Mausrad', () => {
  it('ein Schritt nach oben macht schneller, nach unten langsamer', () => {
    expect(adjustFlySpeed(1, 1)).toBeCloseTo(1.25);
    expect(adjustFlySpeed(1, -1)).toBeCloseTo(0.8);
  });

  it('mehrere Schritte wirken zusammen', () => {
    expect(adjustFlySpeed(1, 2)).toBeCloseTo(1.5625);
  });

  it('bleibt zwischen 0,1 und 16', () => {
    expect(adjustFlySpeed(16, 5)).toBe(16);
    expect(adjustFlySpeed(0.1, -5)).toBe(0.1);
  });
});
