import { describe, expect, it } from 'vitest';
import { makeWorldId } from '../../src/persistence/WorldIdentity';
import { summarize } from '../../src/persistence/SaveStore';

describe('Welt-ID', () => {
  it('bildet die ID aus Namen und Zufallsteil', () => {
    expect(makeWorldId('Meine Welt', () => 0.123456789)).toMatch(/^meine-welt-[a-z0-9]{6}$/);
  });

  it('zwei Welten mit gleichem Namen bekommen verschiedene IDs', () => {
    expect(makeWorldId('Test', () => 0.2)).not.toBe(makeWorldId('Test', () => 0.7));
  });

  it('macht aus leeren oder reinen Sonderzeichen-Namen eine gültige ID', () => {
    expect(makeWorldId('!!!', () => 0.5)).toMatch(/^welt-[a-z0-9]{6}$/);
  });

  it('Umlaute werden zu Buchstaben', () => {
    expect(makeWorldId('Grüße', () => 0.5)).toMatch(/^grusse-/);
  });
});

describe('Zusammenfassung alter Welten', () => {
  const old = { generatorVersion: 6, savedAt: 1, dayTime: 0.3, player: null, gameMode: 'survival' as const };

  it('alte Welten: Seed und Name sind die Welt-ID', () => {
    const s = summarize('e2e-liste', old);
    expect(s.seed).toBe('e2e-liste');
    expect(s.name).toBe('e2e-liste');
  });

  it('neue Welten: Seed und Name aus den Metadaten', () => {
    const s = summarize('meine-welt-ab12cd', { ...old, seed: 'theta', name: 'Meine Welt' });
    expect(s.seed).toBe('theta');
    expect(s.name).toBe('Meine Welt');
  });
});
