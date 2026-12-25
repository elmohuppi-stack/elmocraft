import type { SaveRecord } from '../world/World';
import type { LooseState, PlayerSave } from './SaveStore';
import { decodeChunk, encodeChunk, type SavedChunk } from './chunkCodec';

/**
 * Notfall-Zwischenspeicher für veränderte Chunks beim Verlassen der Seite (Phase 0, B5).
 *
 * IndexedDB-Schreibvorgänge werden beim Entladen der Seite abgebrochen. `localStorage` dagegen
 * lässt sich synchron schreiben. Deshalb legen wir die veränderten Chunks dort ab, solange der
 * Speicher noch nicht bestätigt ist. Beim nächsten Laden werden sie als neuer Stand eingespielt
 * und danach über den normalen Speicherweg gesichert.
 */

// „elmo2“: Zwischenstände aus der Zeit vor dem Würfel-Format gehören nicht in die neuen Welten
const PREFIX = 'elmo2.pending.';
const PLAYER_PREFIX = 'elmo2.pendingPlayer.';
const LOOSE_PREFIX = 'elmo2.pendingLoose.';
/** Unlesbare Zwischenstände werden hierher gerettet, statt beim nächsten Speichern zu verschwinden. */
const BROKEN_PREFIX = 'elmo.broken.';

interface PendingChunk {
  cx: number;
  cz: number;
  format: number;
  palette: string[];
  cells: string; // Base64 der Uint16-Zellen (little endian)
  entities: SavedChunk['entities'];
  placed: number[];
  stateCells: number[];
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Schreibt die Chunks synchron in den Zwischenspeicher. Gibt false zurück, wenn der Speicher voll
 * ist oder nicht zur Verfügung steht. Dann bleibt nur der normale Speicherweg.
 */
export function writePending(worldId: string, records: SaveRecord[]): boolean {
  const ls = storage();
  if (!ls) return false;
  const key = PREFIX + worldId;
  if (records.length === 0) {
    ls.removeItem(key);
    return true;
  }
  const chunks: PendingChunk[] = records.map((r) => {
    const enc = encodeChunk(r.blocks, r.entities, r.placed, r.states);
    return {
      cx: r.cx,
      cz: r.cz,
      format: enc.format,
      palette: enc.palette,
      cells: toBase64(new Uint8Array(enc.cells.buffer, enc.cells.byteOffset, enc.cells.byteLength)),
      entities: enc.entities,
      placed: enc.placed ?? [],
      stateCells: enc.stateCells ?? [],
    };
  });
  try {
    ls.setItem(key, JSON.stringify(chunks));
    return true;
  } catch (e) {
    console.warn('Zwischenspeicher voll oder nicht schreibbar', e);
    return false;
  }
}

/** Liest die Chunks aus dem Zwischenspeicher. Ungültige Einträge werden übersprungen. */
export function readPending(worldId: string): { cx: number; cz: number; blocks: Uint16Array; entities: SaveRecord['entities']; placed: Set<number>; states: Uint8Array | null }[] {
  const ls = storage();
  const raw = ls?.getItem(PREFIX + worldId);
  if (!raw) return [];
  let list: PendingChunk[];
  try {
    list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('keine Liste');
  } catch (e) {
    keepBroken(ls!, worldId, raw, e);
    return [];
  }
  const out: ReturnType<typeof readPending> = [];
  let damaged = false;
  for (const p of list) {
    try {
      const bytes = fromBase64(p.cells);
    const cells = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2).slice();
      const d = decodeChunk({ format: p.format, palette: p.palette, cells, entities: p.entities, placed: p.placed, stateCells: p.stateCells });
      // Unvollständig lesbar: nicht einspielen, sonst überschriebe der Rest den gespeicherten Chunk
      if (d && d.dropped === 0) out.push({ cx: p.cx, cz: p.cz, blocks: d.blocks, entities: d.entities, placed: d.placed, states: d.states });
      else damaged = true;
    } catch {
      damaged = true;
    }
  }
  if (damaged) keepBroken(ls!, worldId, raw, 'Eintrag nicht lesbar');
  return out;
}

function keepBroken(ls: Storage, worldId: string, raw: string, reason: unknown): void {
  console.warn('Zwischenstand nicht vollständig lesbar, wird aufbewahrt', reason);
  try {
    ls.setItem(`${BROKEN_PREFIX}${worldId}.${Date.now()}`, raw);
  } catch (e) {
    console.warn('Aufbewahren fehlgeschlagen', e);
  }
}

/** Fallende Blöcke und Gegenstände synchron sichern. */
export function writePendingLoose(worldId: string, loose: LooseState): void {
  try {
    storage()?.setItem(LOOSE_PREFIX + worldId, JSON.stringify(loose));
  } catch (e) {
    console.warn('Gegenstände konnten nicht zwischengespeichert werden', e);
  }
}

export function readPendingLoose(worldId: string): LooseState | null {
  const raw = storage()?.getItem(LOOSE_PREFIX + worldId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LooseState;
  } catch {
    return null;
  }
}

/** Spielerstand synchron sichern (Position, Leben, Inventar). */
export function writePendingPlayer(worldId: string, player: PlayerSave): boolean {
  const ls = storage();
  if (!ls) return false;
  try {
    ls.setItem(PLAYER_PREFIX + worldId, JSON.stringify(player));
    return true;
  } catch (e) {
    console.warn('Spielerstand konnte nicht zwischengespeichert werden', e);
    return false;
  }
}

/** Zwischengespeicherter Spielerstand; null, wenn keiner vorliegt oder er unlesbar ist. */
export function readPendingPlayer(worldId: string): PlayerSave | null {
  const raw = storage()?.getItem(PLAYER_PREFIX + worldId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PlayerSave;
  } catch {
    return null;
  }
}

/** Entfernt den Zwischenspeicher, sobald der Speicherweg den Stand bestätigt hat. */
export function clearPending(worldId: string): void {
  storage()?.removeItem(PREFIX + worldId);
  storage()?.removeItem(PLAYER_PREFIX + worldId);
  storage()?.removeItem(LOOSE_PREFIX + worldId);
}
