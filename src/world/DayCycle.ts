/**
 * Länge eines Tages in Sekunden (echte Zeit). 20 Minuten nach Vision (D3). Gespeichert wird nur der
 * Bruchteil des Tages, nicht die Sekunden. Eine Änderung hier verschiebt daher alte Welten, bricht sie aber nicht.
 */
export const DAY_LENGTH_S = 1200;
/** Startzeit: Morgen. */
export const START_TIME = 0.3;

const DAY_SKY: [number, number, number] = [0x9f / 255, 0xc8 / 255, 0xf0 / 255];
const NIGHT_SKY: [number, number, number] = [0x0a / 255, 0x10 / 255, 0x24 / 255];
const DUSK_SKY: [number, number, number] = [0xe0 / 255, 0x87 / 255, 0x5a / 255];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Tag-Nacht-Zyklus. `time` läuft von 0 bis 1: 0 Mitternacht, 0,25 Sonnenaufgang, 0,5 Mittag, 0,75 Sonnenuntergang.
 */
export class DayCycle {
  time = START_TIME;

  advance(dt: number): void {
    this.time = (this.time + dt / DAY_LENGTH_S) % 1;
  }

  /** Sonnenhöhe von -1 (Mitternacht) bis 1 (Mittag). */
  get sunHeight(): number {
    return Math.sin(2 * Math.PI * (this.time - 0.25));
  }

  /** Helligkeit des Tages von 0 (Nacht) bis 1 (Tag), mit weichem Übergang am Horizont. */
  get daylight(): number {
    return clamp01((this.sunHeight + 0.1) / 0.3);
  }

  /** Himmelsfarbe: Tag, Nacht, mit Abendrot nahe am Horizont. */
  get skyColor(): [number, number, number] {
    const dusk = Math.exp(-Math.pow(this.sunHeight / 0.18, 2));
    const base = mix(NIGHT_SKY, DAY_SKY, this.daylight);
    return mix(base, DUSK_SKY, dusk * 0.6);
  }

  /** Faktor auf das Himmelslicht der Blöcke. Nachts bleibt ein schwaches Mondlicht. */
  get skyLightFactor(): number {
    return 0.18 + 0.82 * this.daylight;
  }

  get label(): string {
    if (this.daylight < 0.05) return 'Nacht';
    if (this.daylight > 0.95) return 'Tag';
    return this.time < 0.5 ? 'Morgen' : 'Abend';
  }
}
