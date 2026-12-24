import { describe, expect, it } from 'vitest';
import { nextEntityId } from '../../src/entities/EntityIds';

describe('Stabile Entity-IDs (Phase 1c)', () => {
  it('vergeben jede ID nur einmal, streng steigend', () => {
    const ids = Array.from({ length: 100 }, () => nextEntityId());
    for (let i = 1; i < ids.length; i++) expect(ids[i]).toBeGreaterThan(ids[i - 1]);
  });
});
