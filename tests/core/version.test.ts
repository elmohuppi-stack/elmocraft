import { describe, expect, it } from 'vitest';
import { versionLabel } from '../../src/core/Version';

const base = { version: '0.1.2012201403', build: '2012201403', builtAt: '2026-12-20T13:03:00', sha: 'a1b2c3d', dev: false };

describe('Versionsanzeige', () => {
  it('zeigt Version, Build-Nummer, Build-Zeitpunkt und Commit', () => {
    expect(versionLabel(base)).toBe('v0.1.2012201403 · 20.12. 13:03 · a1b2c3d');
  });

  it('ändert sich mit jedem Build, auch ohne Git (Docker)', () => {
    const a = versionLabel({ ...base, version: '0.1.2012201303', build: '', sha: '', builtAt: '2026-12-20T13:03:00' });
    const b = versionLabel({ ...base, version: '0.1.2012201341', build: '', sha: '', builtAt: '2026-12-20T13:41:00' });
    expect(a).toBe('v0.1.2012201303 · 20.12. 13:03');
    expect(a).not.toBe(b);
  });

  it('im Entwicklungsserver steht „dev“ statt Zeitpunkt', () => {
    expect(versionLabel({ ...base, dev: true })).toBe('v0.1.2012201403 · dev · a1b2c3d');
  });
});
