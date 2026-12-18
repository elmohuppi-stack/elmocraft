import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { bedSpawnPoint, MORNING_TIME, parseBed, sleepBlocker } from '../../src/gameplay/Bed';
import { START_TIME } from '../../src/world/DayCycle';

describe('Bett: Schlafen', () => {
  it('tagsüber darf man nicht schlafen', () => {
    expect(sleepBlocker(1, false)).toMatch(/nur nachts/);
  });

  it('nachts mit einem Gegner in der Nähe nicht', () => {
    expect(sleepBlocker(0, true)).toMatch(/Gegner/);
  });

  it('nachts ohne Gegner geht es', () => {
    expect(sleepBlocker(0, false)).toBeNull();
  });

  it('der Morgen ist die Startzeit des Tages', () => {
    expect(MORNING_TIME).toBe(START_TIME);
  });
});

describe('Bett: Respawnpunkt', () => {
  const beds = (blocks: Record<string, number>) => (x: number, y: number, z: number) =>
    blocks[`${x},${y},${z}`] ?? BlockType.AIR;

  it('liegt auf dem Bett, wenn es dort noch steht', () => {
    expect(bedSpawnPoint([4, 70, -2], beds({ '4,70,-2': BlockType.BED }))).toEqual([4.5, 71, -1.5]);
  });

  it('fällt auf null zurück, wenn das Bett fehlt oder nie gesetzt war', () => {
    expect(bedSpawnPoint([4, 70, -2], beds({}))).toBeNull();
    expect(bedSpawnPoint(null, beds({ '4,70,-2': BlockType.BED }))).toBeNull();
  });

  it('liest nur gültige gespeicherte Positionen', () => {
    expect(parseBed([1, 2, 3])).toEqual([1, 2, 3]);
    expect(parseBed(undefined)).toBeNull();
    expect(parseBed([1, 2])).toBeNull();
    expect(parseBed([1, 2.5, 3])).toBeNull();
    expect(parseBed(['a', 2, 3])).toBeNull();
  });
});
