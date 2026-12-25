import type { Mesh } from 'three';
import type { BlockEntity } from './BlockEntities';

export class Chunk {
  blocks: Uint16Array | null = null;
  /** Zustandsbyte je Zelle (D5), gleiche Indizierung wie `blocks`. null = alle Zellen 0. */
  cellStates: Uint8Array | null = null;
  /** Block-Entities (Truhe, Ofen) je Zellenindex, gleiche Indizierung wie `blocks`. */
  entities = new Map<number, BlockEntity>();
  /**
   * Zellen, deren Block der Spieler (oder ein Einsturz) gesetzt hat. Nur diese Blöcke unterliegen der
   * Statik, natürliches Gelände gilt als verankert. Gleiche Indizierung wie `blocks`.
   */
  placed = new Set<number>();
  state: 'generating' | 'ready' = 'generating';
  /** Generatorversion, mit der dieser Chunk erzeugt wird (siehe D4). */
  genVersion = 0;
  /** Fehlgeschlagene Erzeugungsversuche (Worker-Fehler, Phase 0 B6). */
  genAttempts = 0;
  /** Fehlgeschlagene Meshing-Versuche. */
  meshAttempts = 0;
  /** Mesh ist veraltet / fehlt. */
  dirty = true;
  /** Meshing-Job läuft gerade. */
  busy = false;
  /**
   * Gespeicherter Stand nicht oder nur teilweise lesbar (B9). Der Chunk wird angezeigt, aber nie
   * verändert oder gespeichert, damit der Stand auf dem Datenträger erhalten bleibt.
   */
  locked = false;
  /** Vom Spieler verändert -> bevorzugt neu meshen. */
  urgent = false;
  private _modified = false;
  /** Seit dem letzten Speichern verändert, muss also in den Speicher geschrieben werden. */
  saveDirty = false;
  /** Gegenüber dem generierten Zustand verändert -> darf nicht verworfen werden. Setzen markiert auch `saveDirty`. */
  get modified(): boolean {
    return this._modified;
  }
  set modified(v: boolean) {
    this._modified = v;
    if (v) this.saveDirty = true;
  }
  /** Gepacktes Licht (Himmel oben, Block unten), siehe world/Lighting.ts. null = noch nicht berechnet. */
  light: Uint8Array | null = null;
  /** Licht muss (neu) berechnet werden. */
  lightDirty = true;
  opaque: Mesh | null = null;
  transparent: Mesh | null = null;
  constructor(readonly cx: number, readonly cz: number) {}
}
