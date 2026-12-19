/**
 * Onboarding-Hinweise (F16): Kontextuelle Tipps erscheinen einmal, wenn der Spieler etwas Neues tut.
 * Gesehene Hinweise werden gespeichert, damit sie nicht wiederkommen. H zeigt die Steuerung erneut.
 */

export type HintId = 'wood' | 'workbench' | 'stone' | 'iron' | 'night' | 'hunger';

export const HINTS: Record<HintId, string> = {
  wood: 'Holz gesammelt. Mit E öffnest du das Inventar. Dort stellst du Bretter her.',
  workbench: 'Werkbank gesetzt. Rechtsklick auf sie öffnet das Rezeptfenster für Werkzeuge.',
  stone: 'Stein braucht eine Spitzhacke. Höhlen unter der Oberfläche haben Erze.',
  iron: 'Eisenerz braucht eine Steinspitzhacke. Im Ofen wird daraus ein Barren.',
  night: 'Es wird dunkel. Fackeln halten die Dunkelheit zurück und machen Monster seltener.',
  hunger: 'Du wirst hungrig. Schweine und Schafe liefern Nahrung. Essen in der Hand, dann Rechtsklick.',
};

export const CONTROLS_TEXT =
  'E Inventar · 1–9 Hotbar · Linksklick abbauen · Rechtsklick setzen · G fliegen · Space springen · H Hilfe';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class Hints {
  private seen: Set<string>;

  constructor(
    private notify: (text: string) => void,
    private store: KeyValueStore | null = null,
    private storeKey = 'elmocraft.hints',
  ) {
    let saved: string[] = [];
    try {
      saved = JSON.parse(store?.getItem(storeKey) ?? '[]') as string[];
    } catch {
      saved = [];
    }
    this.seen = new Set(saved);
  }

  /** Zeigt den Hinweis, wenn er noch nicht gesehen wurde. Liefert true, wenn er erschienen ist. */
  show(id: HintId): boolean {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    this.store?.setItem(this.storeKey, JSON.stringify([...this.seen]));
    this.notify(HINTS[id]);
    return true;
  }

  has(id: HintId): boolean {
    return this.seen.has(id);
  }

  /** Zeigt die Steuerung, unabhängig davon, was schon gesehen wurde. */
  help(): void {
    this.notify(CONTROLS_TEXT);
  }
}
