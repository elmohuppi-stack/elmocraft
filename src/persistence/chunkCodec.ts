import { BlockRegistry, blockKey, legacyStateOf } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE, LEGACY_CHUNK_HEIGHT } from '../core/Config';
import { hasItem, type ItemStack } from '../items/Items';
import { createEntity, type BlockEntity, type EntityKind } from '../world/BlockEntities';

/** Version des Chunk-Formats. Änderungen am Aufbau erhöhen sie; ältere Formate werden nicht gelesen. */
export const CHUNK_FORMAT = 1;

/** Block-Entity im gespeicherten Chunk; `cell` ist der Zellenindex wie in `Chunk.blocks`. */
export interface SavedEntity {
  cell: number;
  kind: EntityKind;
  slots: (ItemStack | null)[];
  burnLeft: number;
  burnTotal: number;
  cook: number;
}

/**
 * Gespeicherter Chunk. `cells` verweist auf `palette`, nicht auf die Enum-Zahlen der Blöcke:
 * die Palette enthält Schlüssel wie `voxel:stone`. So bleiben Spielstände gültig, wenn sich
 * die Reihenfolge im Code ändert oder neue Blöcke hinzukommen.
 */
export interface SavedChunk {
  format: number;
  palette: string[];
  cells: Uint16Array;
  entities: SavedEntity[];
  /**
   * Zellen mit gebauten Blöcken (für die Statik). Fehlt in älteren Spielständen; dann gilt alles als
   * natürlich und damit verankert.
   */
  placed?: number[];
  /**
   * Zustandsbyte je Zelle (D5), nur für Zellen ungleich 0 als Paare [Zellenindex, Wert, ...]. Fehlt in älteren
   * Spielständen; dann ist jede Zelle 0.
   */
  stateCells?: number[];
}

export const CHUNK_CELLS = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;
const LEGACY_CELLS = CHUNK_SIZE * CHUNK_SIZE * LEGACY_CHUNK_HEIGHT;
/** Zellwert, der auf keine Palette zeigt: wird beim Lesen zu Luft. */
const NO_CELL = 0xffff;

let idByKey: Map<string, number> | null = null;

/** Block-ID zu einem Schlüssel; undefined, wenn der Block in dieser Version unbekannt ist. */
export function blockIdForKey(key: string): number | undefined {
  if (!idByKey) {
    idByKey = new Map();
    for (const b of BlockRegistry.all()) idByKey.set(blockKey(b.id), b.id);
  }
  return idByKey.get(key);
}

/** Wandelt Blockdaten und Block-Entities in das Speicherformat um. Das Ergebnis hängt nicht mehr an den Eingabe-Arrays. */
export function encodeChunk(
  blocks: Uint16Array, entities: Map<number, BlockEntity>, placed: Set<number> = new Set(), states: Uint8Array | null = null,
): SavedChunk {
  const palette: string[] = [];
  const paletteIndex = new Map<number, number>();
  const cells = new Uint16Array(blocks.length);
  for (let i = 0; i < blocks.length; i++) {
    const id = blocks[i];
    let p = paletteIndex.get(id);
    if (p === undefined) {
      p = palette.length;
      palette.push(blockKey(id));
      paletteIndex.set(id, p);
    }
    cells[i] = p;
  }
  const saved: SavedEntity[] = [];
  for (const [cell, e] of entities) {
    saved.push({
      cell,
      kind: e.kind,
      slots: e.inv.slots.map((s) => (s ? { ...s } : null)),
      burnLeft: e.burnLeft,
      burnTotal: e.burnTotal,
      cook: e.cook,
    });
  }
  const placedCells = [...placed].filter((i) => blocks[i] !== BlockType.AIR).sort((a, b) => a - b);
  const stateCells: number[] = [];
  if (states) {
    for (let i = 0; i < states.length; i++) if (states[i] !== 0) stateCells.push(i, states[i]);
  }
  return { format: CHUNK_FORMAT, palette, cells, entities: saved, placed: placedCells, stateCells };
}

export interface DecodedChunk {
  blocks: Uint16Array;
  entities: Map<number, BlockEntity>;
  placed: Set<number>;
  /** Zustandsbyte je Zelle; null, wenn alle Zellen 0 sind. */
  states: Uint8Array | null;
  /** Anzahl der Blöcke oder Items, die es in dieser Version nicht mehr gibt (werden zu Luft bzw. entfallen). */
  dropped: number;
}

/** Liest einen gespeicherten Chunk. null, wenn das Format oder die Größe nicht passt. */
export function decodeChunk(saved: SavedChunk): DecodedChunk | null {
  if (saved.format !== CHUNK_FORMAT) return null;
  let cells = saved.cells;
  if (cells.length === LEGACY_CELLS) {
    // Älterer Spielstand (128 Blöcke hoch): die Zellen liegen Schicht für Schicht von unten, also
    // bleiben alle Indizes gleich. Darüber ist Luft.
    cells = new Uint16Array(CHUNK_CELLS).fill(NO_CELL);
    cells.set(saved.cells);
  } else if (cells.length !== CHUNK_CELLS) {
    return null;
  }
  let dropped = 0;
  const ids = saved.palette.map((key) => {
    const id = blockIdForKey(key);
    if (id === undefined) {
      dropped++;
      return BlockType.AIR;
    }
    return id;
  });
  const blocks = new Uint16Array(CHUNK_CELLS);
  for (let i = 0; i < CHUNK_CELLS; i++) {
    const p = cells[i];
    blocks[i] = p < ids.length ? ids[p] : BlockType.AIR;
  }

  const entities = new Map<number, BlockEntity>();
  for (const se of saved.entities) {
    if (se.kind !== 'chest' && se.kind !== 'furnace') continue;
    const e = createEntity(se.kind);
    se.slots.forEach((s, i) => {
      if (!s || !hasItem(s.key)) {
        if (s) dropped++;
        return;
      }
      e.inv.set(i, { ...s });
    });
    e.burnLeft = se.burnLeft;
    e.burnTotal = se.burnTotal;
    e.cook = se.cook;
    entities.set(se.cell, e);
  }
  const placed = new Set<number>();
  for (const i of saved.placed ?? []) if (i >= 0 && i < CHUNK_CELLS && blocks[i] !== BlockType.AIR) placed.add(i);
  let states: Uint8Array | null = null;
  if (saved.stateCells && saved.stateCells.length > 0) {
    states = new Uint8Array(CHUNK_CELLS);
    for (let k = 0; k + 1 < saved.stateCells.length; k += 2) {
      const i = saved.stateCells[k];
      if (i >= 0 && i < CHUNK_CELLS) states[i] = saved.stateCells[k + 1] & 0xff;
    }
  }
  // Altbestand: Türen und Treppen hatten je Stellung eine eigene ID. Jetzt sind es ID plus Zustandsbyte.
  for (let i = 0; i < CHUNK_CELLS; i++) {
    const legacy = legacyStateOf(blocks[i]);
    if (legacy === null) continue;
    blocks[i] = legacy.id;
    if (!states) states = new Uint8Array(CHUNK_CELLS);
    states[i] = legacy.state;
  }
  return { blocks, entities, placed, states, dropped };
}
