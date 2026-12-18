/**
 * Spielmodus einer Welt. Überleben: Ressourcen werden verbraucht, Schaden und Hunger wirken.
 * Kreativ: Ressourcen sind unendlich, Gesundheit und Hunger bleiben voll.
 */
export type GameMode = 'survival' | 'creative';

/** Liest einen Modus aus einem Wert (z. B. aus dem Speicherstand); unbekannte Werte ergeben Überleben. */
export function parseGameMode(value: unknown): GameMode {
  return value === 'creative' ? 'creative' : 'survival';
}
