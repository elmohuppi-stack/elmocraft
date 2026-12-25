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

/**
 * Eine eigene Folge je System (K19): zieht ein System öfter oder seltener, etwa weil mehr Chunks geladen
 * sind, verschieben sich die Würfe der anderen nicht. Neue Namen dürfen dazukommen, vorhandene bleiben.
 */
export const RNG_STREAMS = ['animals', 'hostiles', 'mining', 'loot'] as const;
export type RngStream = (typeof RNG_STREAMS)[number];
export type RngStates = Partial<Record<RngStream, number>>;

/** Die Zufallsquellen der geladenen Welt. Beim Laden mit `seedStreams` setzen. */
export const worldRandom: Record<RngStream, Rng> = { animals: new Rng(0), hostiles: new Rng(0), mining: new Rng(0), loot: new Rng(0) };

/** Startwert einer Folge aus dem Grundwert der Welt und ihrem Namen (FNV-1a, nur Ganzzahlen). */
function streamSeed(base: number, name: string): number {
  let h = (0x811c9dc5 ^ base) >>> 0;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** Setzt alle Folgen: auf den gespeicherten Zustand, sonst aus dem Grundwert neu. */
export function seedStreams(base: number, saved: RngStates = {}): void {
  for (const name of RNG_STREAMS) worldRandom[name].state = saved[name] ?? streamSeed(base, name);
}

/** Zustände aller Folgen, zum Speichern. */
export function streamStates(): RngStates {
  return Object.fromEntries(RNG_STREAMS.map((name) => [name, worldRandom[name].state]));
}

seedStreams(0x2b992ddf);
