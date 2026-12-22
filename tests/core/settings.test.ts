import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, SETTINGS_LIMITS } from '../../src/core/Settings';

describe('Einstellungen lesen', () => {
  it('ohne gespeicherten Text gelten die Standardwerte', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('ungültiges JSON ergibt die Standardwerte', () => {
    expect(parseSettings('{kaputt')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS);
  });

  it('gültige Werte bleiben erhalten', () => {
    const s = parseSettings(JSON.stringify({ viewDistance: 9, mouseSensitivity: 1.7, sound: false }));
    expect(s).toEqual({ viewDistance: 9, mouseSensitivity: 1.7, sound: false, debug: false, peaceful: false });
  });

  it('Werte außerhalb der Grenzen werden begrenzt', () => {
    const s = parseSettings(JSON.stringify({ viewDistance: 99, mouseSensitivity: 0 }));
    expect(s.viewDistance).toBe(SETTINGS_LIMITS.viewDistance.max);
    expect(s.mouseSensitivity).toBe(SETTINGS_LIMITS.mouseSensitivity.min);
  });

  it('falsche Typen fallen einzeln auf den Standard zurück', () => {
    const s = parseSettings(JSON.stringify({ viewDistance: '8', sound: 'ja', mouseSensitivity: 2 }));
    expect(s.viewDistance).toBe(DEFAULT_SETTINGS.viewDistance);
    expect(s.sound).toBe(DEFAULT_SETTINGS.sound);
    expect(s.mouseSensitivity).toBe(2);
  });

  it('die Sichtweite wird auf ganze Chunks gerundet', () => {
    expect(parseSettings(JSON.stringify({ viewDistance: 7.6 })).viewDistance).toBe(8);
  });
});

describe('Friedlich-Schalter', () => {
  it('ist standardmäßig aus und bleibt gespeichert', () => {
    expect(parseSettings(null).peaceful).toBe(false);
    expect(parseSettings(JSON.stringify({ peaceful: true })).peaceful).toBe(true);
    expect(parseSettings(JSON.stringify({ peaceful: 'ja' })).peaceful).toBe(false);
  });
});
