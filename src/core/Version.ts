/** Angaben zum Build, eingesetzt von vite.config.ts. */
export interface BuildInfo {
  /** Version aus package.json, z. B. "0.1.0". */
  version: string;
  /** Fortlaufende Build-Nummer (Anzahl Commits oder aus der Deploy-Pipeline), leer wenn unbekannt. */
  build: string;
  /** Zeitpunkt des Builds als ISO-String. */
  builtAt: string;
  /** Kurzer Git-Hash, leer wenn unbekannt. */
  sha: string;
  /** Läuft der Entwicklungsserver? Dann ist der Zeitpunkt der Serverstart und wird nicht gezeigt. */
  dev: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Anzeige wie „v0.1.0 (Build 61) · 20.12. 14:03 · a1b2c3d“. Der Zeitstempel ändert sich mit jedem
 * Build, also mit jedem Update; er steht in der Ortszeit des Spielers. Fehlende Teile entfallen.
 */
export function versionLabel(info: BuildInfo): string {
  const parts = [info.build ? `v${info.version} (Build ${info.build})` : `v${info.version}`];
  if (info.dev) {
    parts.push('dev');
  } else {
    const t = new Date(info.builtAt);
    if (!Number.isNaN(t.getTime())) parts.push(`${pad(t.getDate())}.${pad(t.getMonth() + 1)}. ${pad(t.getHours())}:${pad(t.getMinutes())}`);
  }
  if (info.sha) parts.push(info.sha);
  return parts.join(' · ');
}
