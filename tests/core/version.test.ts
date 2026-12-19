import { describe, expect, it } from 'vitest';
import { versionLabel } from '../../src/core/Version';

const base = { version: '0.1.0', build: '61', builtAt: '2026-12-20T13:03:00', sha: 'a1b2c3d', dev: false };

describe('Versionsanzeige', () => {
  it('zeigt Version, Build-Nummer, Build-Zeitpunkt und Commit', () => {
    expect(versionLabel(base)).toBe('v0.1.0 (Build 61) · 20.12. 13:03 · a1b2c3d');
  });

  it('ändert sich mit jedem Build, auch ohne Git (Docker)', () => {
    const a = versionLabel({ ...base, build: '', sha: '', builtAt: '2026-12-20T13:03:00' });
    const b = versionLabel({ ...base, build: '', sha: '', builtAt: '2026-12-20T13:41:00' });
    expect(a).toBe('v0.1.0 · 20.12. 13:03');
    expect(a).not.toBe(b);
  });

  it('im Entwicklungsserver steht „dev“ statt Zeitpunkt', () => {
    expect(versionLabel({ ...base, dev: true })).toBe('v0.1.0 (Build 61) · dev · a1b2c3d');
  });
});
