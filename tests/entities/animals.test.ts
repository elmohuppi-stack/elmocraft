import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { Animals } from '../../src/entities/Animals';
import { World } from '../../src/world/World';

describe('Tiere: Treffer-Raycast', () => {
  const make = () => new Animals(new Scene(), new World(), () => {});

  it('trifft ein Tier, das vor dem Blick steht, mit der Entfernung zur Vorderkante', () => {
    const a = make();
    a.add('pig', 3, 0, 0);
    const hit = a.raycast(0, 0.3, 0, 1, 0, 0, 6);
    expect(hit).not.toBeNull();
    // Breite 0,8, Mitte bei x = 3: Vorderkante bei x = 2,6
    expect(hit!.dist).toBeCloseTo(2.6, 5);
  });

  it('verfehlt Tiere oberhalb ihrer Höhe und außerhalb der Reichweite', () => {
    const a = make();
    a.add('sheep', 3, 0, 0);
    expect(a.raycast(0, 1.2, 0, 1, 0, 0, 6)).toBeNull();
    expect(a.raycast(0, 0.3, 0, 1, 0, 0, 2)).toBeNull();
  });

  it('Schlag mit tödlichem Schaden entfernt das Tier und meldet den Drop', () => {
    const killed: number[] = [];
    const a = new Animals(new Scene(), new World(), (_k, x) => killed.push(x));
    const pig = a.add('pig', 3, 0, 0);
    expect(a.attack(pig, 4, 0, 0)).toBe(false);
    expect(a.list).toContain(pig);
    expect(a.attack(pig, 4, 0, 0)).toBe(true);
    expect(a.list).not.toContain(pig);
    expect(killed).toEqual([3]);
  });
});
