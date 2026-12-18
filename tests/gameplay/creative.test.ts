import { describe, expect, it } from 'vitest';
import { parseGameMode } from '../../src/core/GameMode';
import { MAX_HEALTH, MAX_HUNGER, Survival } from '../../src/gameplay/Survival';
import { MemorySaveStore, type WorldMeta } from '../../src/persistence/SaveStore';

const meta = (gameMode?: WorldMeta['gameMode']): WorldMeta => ({
  generatorVersion: 1,
  savedAt: 1,
  dayTime: 0.5,
  player: null,
  gameMode,
});

describe('Spielmodus', () => {
  it('erkennt nur "creative" als Kreativmodus, alles andere ist Überleben', () => {
    expect(parseGameMode('creative')).toBe('creative');
    expect(parseGameMode('survival')).toBe('survival');
    expect(parseGameMode(null)).toBe('survival');
    expect(parseGameMode('Creative')).toBe('survival');
  });

  it('Welten ohne Modus im Speicher gelten als Überleben', async () => {
    const s = new MemorySaveStore();
    await s.write('alt', meta(undefined), []);
    await s.write('kreativ', meta('creative'), []);
    const list = await s.listWorlds();
    expect(list.find((w) => w.id === 'alt')!.gameMode).toBe('survival');
    expect(list.find((w) => w.id === 'kreativ')!.gameMode).toBe('creative');
  });
});

describe('Survival im Kreativmodus', () => {
  it('Hunger und Gesundheit bleiben voll, auch nach Schaden und langer Zeit', () => {
    const s = new Survival();
    s.creative = true;
    s.health = 3;
    s.hunger = 2;
    s.tick(600, true, true);
    expect(s.health).toBe(MAX_HEALTH);
    expect(s.hunger).toBe(MAX_HUNGER);
  });

  it('Schaden verpufft', () => {
    const s = new Survival();
    s.creative = true;
    expect(s.damage(5)).toBe(false);
    expect(s.health).toBe(MAX_HEALTH);
  });

  it('Im Überlebensmodus wirkt Schaden und Hunger weiter', () => {
    const s = new Survival();
    expect(s.damage(5)).toBe(true);
    expect(s.health).toBe(MAX_HEALTH - 5);
    s.tick(60, true, true);
    expect(s.hunger).toBeLessThan(MAX_HUNGER);
  });
});
