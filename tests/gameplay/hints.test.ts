import { describe, expect, it, vi } from 'vitest';
import { CONTROLS_TEXT, HINTS, Hints, type KeyValueStore } from '../../src/gameplay/Hints';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
}

describe('Onboarding-Hinweise', () => {
  it('zeigt jeden Hinweis nur einmal', () => {
    const notify = vi.fn();
    const h = new Hints(notify, memoryStore());
    expect(h.show('wood')).toBe(true);
    expect(h.show('wood')).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(HINTS.wood);
  });

  it('merkt sich gesehene Hinweise im Speicher', () => {
    const store = memoryStore();
    new Hints(vi.fn(), store).show('stone');
    const again = vi.fn();
    const h2 = new Hints(again, store);
    expect(h2.has('stone')).toBe(true);
    expect(h2.show('stone')).toBe(false);
    expect(again).not.toHaveBeenCalled();
  });

  it('verträgt kaputte gespeicherte Daten', () => {
    const notify = vi.fn();
    const h = new Hints(notify, memoryStore({ 'elmocraft.hints': '{kaputt' }));
    expect(h.show('night')).toBe(true);
  });

  it('ohne Speicher funktioniert es trotzdem für die laufende Sitzung', () => {
    const notify = vi.fn();
    const h = new Hints(notify, null);
    h.show('iron');
    expect(h.show('iron')).toBe(false);
  });

  it('help zeigt immer die Steuerung', () => {
    const notify = vi.fn();
    const h = new Hints(notify, memoryStore());
    h.help();
    h.help();
    expect(notify).toHaveBeenCalledWith(CONTROLS_TEXT);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
