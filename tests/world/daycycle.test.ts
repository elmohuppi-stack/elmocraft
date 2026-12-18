import { describe, expect, it } from 'vitest';
import { DayCycle, DAY_LENGTH_S } from '../../src/world/DayCycle';

describe('Tag-Nacht-Zyklus', () => {
  it('Mittag ist voll Tag, Mitternacht ist Nacht', () => {
    const d = new DayCycle();
    d.time = 0.5;
    expect(d.sunHeight).toBeCloseTo(1, 5);
    expect(d.daylight).toBe(1);
    expect(d.label).toBe('Tag');
    d.time = 0;
    expect(d.sunHeight).toBeCloseTo(-1, 5);
    expect(d.daylight).toBe(0);
    expect(d.label).toBe('Nacht');
  });

  it('Nachts bleibt ein schwaches Mondlicht auf dem Himmelslicht', () => {
    const d = new DayCycle();
    d.time = 0;
    expect(d.skyLightFactor).toBeCloseTo(0.18, 5);
    d.time = 0.5;
    expect(d.skyLightFactor).toBeCloseTo(1, 5);
  });

  it('die Zeit läuft über und beginnt bei null neu', () => {
    const d = new DayCycle();
    d.time = 0.9;
    d.advance(DAY_LENGTH_S * 0.2);
    expect(d.time).toBeCloseTo(0.1, 5);
  });

  it('Himmelsfarbe am Mittag ist heller als um Mitternacht', () => {
    const d = new DayCycle();
    d.time = 0.5;
    const noon = d.skyColor;
    d.time = 0;
    const midnight = d.skyColor;
    expect(noon[2]).toBeGreaterThan(midnight[2]);
  });
});
