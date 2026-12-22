import { DEFAULT_VIEW_DISTANCE } from './Config';

/** Vom Spieler im Menü einstellbare Werte. */
export interface Settings {
  /** Sichtweite in Chunks. */
  viewDistance: number;
  /** Faktor auf die Mausbewegung. */
  mouseSensitivity: number;
  /** Soundeffekte an oder aus (die Musik hat ihren eigenen Schalter). */
  sound: boolean;
  /** Debug-Anzeige (FPS, Chunks, …) im Spiel; F3 schaltet sie um. */
  debug: boolean;
  /** Friedlich: keine Gegner, auch im Überlebensmodus (F1). */
  peaceful: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  viewDistance: DEFAULT_VIEW_DISTANCE,
  mouseSensitivity: 1,
  sound: true,
  debug: false,
  peaceful: false,
};

/** Erlaubte Bereiche; Werte außerhalb werden begrenzt. */
export const SETTINGS_LIMITS = {
  viewDistance: { min: 4, max: 12 },
  mouseSensitivity: { min: 0.4, max: 2.5 },
} as const;

const STORAGE_KEY = 'voxel-worlds:settings';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Liest Einstellungen aus einem gespeicherten Text. Fehlende oder ungültige Felder fallen auf den
 * Standard zurück, ungültiges JSON ergibt die Standardwerte.
 */
export function parseSettings(raw: string | null): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null) return out;
  const d = data as Record<string, unknown>;
  if (typeof d.viewDistance === 'number' && Number.isFinite(d.viewDistance)) {
    const { min, max } = SETTINGS_LIMITS.viewDistance;
    out.viewDistance = clamp(Math.round(d.viewDistance), min, max);
  }
  if (typeof d.mouseSensitivity === 'number' && Number.isFinite(d.mouseSensitivity)) {
    const { min, max } = SETTINGS_LIMITS.mouseSensitivity;
    out.mouseSensitivity = clamp(d.mouseSensitivity, min, max);
  }
  if (typeof d.sound === 'boolean') out.sound = d.sound;
  if (typeof d.debug === 'boolean') out.debug = d.debug;
  if (typeof d.peaceful === 'boolean') out.peaceful = d.peaceful;
  return out;
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS }; // Speicher gesperrt (z. B. Privatmodus)
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Ohne Speicher gelten die Einstellungen nur für diese Sitzung
  }
}
