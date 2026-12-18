import { describe, expect, it } from 'vitest';
import { MAX_HEALTH, MAX_HUNGER, Survival } from '../../src/gameplay/Survival';

describe('Survival', () => {
  it('startet voll', () => {
    const s = new Survival();
    expect(s.health).toBe(MAX_HEALTH);
    expect(s.hunger).toBe(MAX_HUNGER);
  });

  it('Hunger sinkt beim Rennen schneller als im Stehen', () => {
    const idle = new Survival();
    const sprint = new Survival();
    idle.tick(60, false, false);
    sprint.tick(60, true, true);
    expect(sprint.hunger).toBeLessThan(idle.hunger);
  });

  it('Schaden kostet Gesundheit, mehrere Treffer in der Schutzzeit zählen nur einmal', () => {
    const s = new Survival();
    expect(s.damage(3)).toBe(true);
    expect(s.health).toBe(MAX_HEALTH - 3);
    expect(s.damage(3)).toBe(false);
    expect(s.health).toBe(MAX_HEALTH - 3);
  });

  it('Essen stillt den Hunger, bei vollem Magen wird es abgelehnt', () => {
    const s = new Survival();
    s.hunger = 10;
    expect(s.eat(4)).toBe(true);
    expect(s.hunger).toBe(14);
    s.hunger = MAX_HUNGER;
    expect(s.eat(4)).toBe(false);
  });

  it('Bei Hunger 0 verhungert man, bei vollem Magen heilt man', () => {
    const starving = new Survival();
    starving.hunger = 0;
    starving.health = 10;
    starving.tick(4, false, false);
    expect(starving.health).toBeCloseTo(9, 5);

    const fed = new Survival();
    fed.health = 10;
    fed.tick(4, false, false);
    expect(fed.health).toBeCloseTo(11, 1);
  });

  it('stirbt bei null Gesundheit und setzt sich zurück', () => {
    const s = new Survival();
    s.damage(MAX_HEALTH);
    expect(s.dead).toBe(true);
    s.reset();
    expect(s.dead).toBe(false);
    expect(s.health).toBe(MAX_HEALTH);
  });
});
