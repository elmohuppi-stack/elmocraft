/**
 * Zentrale Zufallsquelle der Welt (Phase 1c, A3). Deterministisch: gleicher Zustand ergibt dieselbe Folge.
 * Der Zustand wird mit dem Spielstand gespeichert, damit die Folge nach dem Laden weiterläuft.
 * Kosmetische Effekte (Partikel, Geräusche, Musik) nutzen weiter Math.random.
 */
export class Rng {
  private s: number;

  constructor(state: number) {
    this.s = state >>> 0;
  }

  /** Aktueller Zustand (32 Bit), zum Speichern. */
  get state(): number {
    return this.s;
  }

  set state(v: number) {
    this.s = v >>> 0;
  }

  /** Zahl von 0 (eingeschlossen) bis 1 (ausgeschlossen). Algorithmus mulberry32, nur Ganzzahl-Arithmetik. */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Ganze Zahl von min bis max, beide eingeschlossen. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
}

/** Die Zufallsquelle der geladenen Welt. Beim Laden auf den gespeicherten Zustand setzen. */
export const worldRng = new Rng(0x2b992ddf);
