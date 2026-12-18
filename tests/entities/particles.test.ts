import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { BreakParticles, PARTICLE_CAP, PARTICLE_LIFE } from '../../src/entities/Particles';
import { tileAverageColor } from '../../src/blocks/TextureAtlas';

describe('Bruchstücke', () => {
  it('ein Abbau lässt die angegebene Anzahl Stücke auffliegen', () => {
    const p = new BreakParticles(new Scene());
    p.burst(0, 0, 0, 0x808080, 10);
    expect(p.list.length).toBe(10);
  });

  it('nach der Lebensdauer sind die Stücke verschwunden', () => {
    const p = new BreakParticles(new Scene());
    p.burst(0, 0, 0, 0x808080, 5);
    p.update(PARTICLE_LIFE / 2);
    expect(p.list.length).toBe(5);
    p.update(PARTICLE_LIFE);
    expect(p.list.length).toBe(0);
  });

  it('es gibt eine Obergrenze gleichzeitiger Stücke', () => {
    const p = new BreakParticles(new Scene());
    for (let i = 0; i < 100; i++) p.burst(0, 0, 0, 0x808080, 10);
    expect(p.list.length).toBe(PARTICLE_CAP);
  });

  it('die mittlere Kachelfarbe ist eine gültige Farbe', () => {
    const c = tileAverageColor('stone');
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThanOrEqual(0xffffff);
  });
});
