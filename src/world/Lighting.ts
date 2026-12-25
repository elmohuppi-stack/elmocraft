import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { IS_OPAQUE, LIGHT_EMIT } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';

/**
 * Voxel-Licht Stufe 1 (siehe docs/DECISIONS.md, L1).
 *
 * Pro Block zwei Werte von 0 bis 15: Himmelslicht und Blocklicht. Gespeichert wird beides in einem Byte:
 * oberes Nibble Himmel, unteres Nibble Block. Das Licht wird nach dem Laden aus den Blockdaten berechnet
 * und nicht persistiert.
 *
 * Eine Berechnung braucht nur die Blöcke des eigenen Chunks und das Licht der vier Nachbarn an der Grenze.
 * Licht, das über die Grenze kommt, wird als Startwert übernommen; Änderungen an der Grenze lösen
 * die Neuberechnung der Nachbarn aus (siehe ChunkManager).
 *
 * Gerechnet wird nur bis `litHeight`: darüber steht überall voller Himmel und kein Blocklicht.
 */

export const LIGHT_MAX = 15;
export const LIGHT_CELLS = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;
/** Licht über der Welt: voller Himmel, kein Blocklicht. */
export const SKY_OPEN = LIGHT_MAX << 4;

export const packLight = (sky: number, block: number): number => (sky << 4) | block;
export const skyOf = (v: number): number => v >> 4;
export const blockLightOf = (v: number): number => v & 15;

/** Lichtbelegung an den Rändern des Chunks, je Seite. */
export interface NeighborLight {
  west: Uint8Array | null;
  east: Uint8Array | null;
  north: Uint8Array | null;
  south: Uint8Array | null;
}

const S = CHUNK_SIZE;
const H = CHUNK_HEIGHT;
/** Index eines Blocks im Chunk: gleiche Reihenfolge wie `World.locate`. */
export const cellIndex = (x: number, y: number, z: number): number => (y * S + z) * S + x;

/** Höchste Schicht, die nicht nur aus Luft besteht; -1 bei leerem Chunk. */
function topLayer(blocks: Uint16Array): number {
  let i = blocks.length - 1;
  while (i >= 0 && blocks[i] === BlockType.AIR) i--;
  return i < 0 ? -1 : (i / (S * S)) | 0;
}

/** Höchste Schicht oberhalb von `above`, in der ein Nachbar Blocklicht an die Grenze bringt; sonst `above`. */
function neighborBlockTop(nb: NeighborLight, above: number): number {
  for (let y = H - 1; y > above; y--) {
    for (let t = 0; t < S; t++) {
      if ((nb.west && blockLightOf(nb.west[cellIndex(S - 1, y, t)]) >= 2)
        || (nb.east && blockLightOf(nb.east[cellIndex(0, y, t)]) >= 2)
        || (nb.north && blockLightOf(nb.north[cellIndex(t, y, S - 1)]) >= 2)
        || (nb.south && blockLightOf(nb.south[cellIndex(t, y, 0)]) >= 2)) return y;
    }
  }
  return above;
}

/** Berechnet das gepackte Licht eines Chunks. Reine Funktion, ohne DOM und ohne Three.js. */
export function computeLight(blocks: Uint16Array, nb: NeighborLight): Uint8Array {
  // Über `top` ist nur Luft, also voller Himmel. Blocklicht reicht von der höchsten Quelle (eigener Block
  // oder Nachbarkante) höchstens LIGHT_MAX - 1 Schichten weiter nach oben.
  const top = topLayer(blocks);
  const litHeight = Math.min(H, neighborBlockTop(nb, top) + LIGHT_MAX);
  const n = litHeight * S * S;
  const skyCells = (top + 1) * S * S;
  const sky = new Uint8Array(n);
  const blk = new Uint8Array(n);

  // 1. Himmelslicht: je Säule von oben. Luft lässt volles Licht durch, andere Transparente schwächen es.
  for (let z = 0; z < S; z++) {
    for (let x = 0; x < S; x++) {
      let level = LIGHT_MAX;
      for (let y = litHeight - 1; y >= 0; y--) {
        const i = cellIndex(x, y, z);
        const id = blocks[i];
        if (IS_OPAQUE[id]) {
          level = 0;
        } else {
          if (id !== BlockType.AIR) level = Math.max(0, level - 1);
          sky[i] = level;
        }
      }
    }
  }

  // 2. Quellen: Blocklicht-Blöcke und Himmelslicht-Zellen mit Stufe ≥ 2 (sie können Nachbarn erhellen).
  const queueSky: number[] = [];
  const queueBlk: number[] = [];
  for (let i = 0; i < n; i++) {
    const id = blocks[i];
    if (LIGHT_EMIT[id] > 0 && !IS_OPAQUE[id]) {
      blk[i] = LIGHT_EMIT[id];
      queueBlk.push(i);
    }
    // Luft über `top` ist schon voll hell, ebenso alles daneben: von dort breitet sich nichts aus.
    if (i < skyCells && sky[i] >= 2) queueSky.push(i);
  }

  // 3. Startwerte von den Nachbarn an der Grenze (jeweils um eine Stufe abgeschwächt).
  const seed = (i: number, fromSky: number, fromBlk: number) => {
    if (IS_OPAQUE[blocks[i]]) return;
    const s = fromSky - 1, b = fromBlk - 1;
    if (s > sky[i]) { sky[i] = s; if (s >= 2) queueSky.push(i); }
    if (b > blk[i]) { blk[i] = b; if (b >= 2) queueBlk.push(i); }
  };
  if (nb.west) for (let y = 0; y < litHeight; y++) for (let z = 0; z < S; z++) {
    const v = nb.west[cellIndex(S - 1, y, z)]; seed(cellIndex(0, y, z), skyOf(v), blockLightOf(v));
  }
  if (nb.east) for (let y = 0; y < litHeight; y++) for (let z = 0; z < S; z++) {
    const v = nb.east[cellIndex(0, y, z)]; seed(cellIndex(S - 1, y, z), skyOf(v), blockLightOf(v));
  }
  if (nb.north) for (let y = 0; y < litHeight; y++) for (let x = 0; x < S; x++) {
    const v = nb.north[cellIndex(x, y, S - 1)]; seed(cellIndex(x, y, 0), skyOf(v), blockLightOf(v));
  }
  if (nb.south) for (let y = 0; y < litHeight; y++) for (let x = 0; x < S; x++) {
    const v = nb.south[cellIndex(x, y, 0)]; seed(cellIndex(x, y, S - 1), skyOf(v), blockLightOf(v));
  }

  // 4. Ausbreitung (Breitensuche). Jeder Schritt schwächt um eine Stufe, nur in nicht-opake Zellen.
  flood(blocks, sky, queueSky);
  flood(blocks, blk, queueBlk);

  const out = new Uint8Array(LIGHT_CELLS);
  out.fill(SKY_OPEN, n);
  for (let i = 0; i < n; i++) out[i] = packLight(sky[i], blk[i]);
  return out;
}

function flood(blocks: Uint16Array, level: Uint8Array, queue: number[]): void {
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const l = level[i];
    if (l < 2) continue;
    const x = i % S;
    const z = ((i / S) | 0) % S;
    const y = (i / (S * S)) | 0;
    const next = l - 1;
    const visit = (j: number) => {
      if (IS_OPAQUE[blocks[j]]) return;
      if (level[j] < next) {
        level[j] = next;
        if (next >= 2) queue.push(j);
      }
    };
    if (x > 0) visit(i - 1);
    if (x < S - 1) visit(i + 1);
    if (z > 0) visit(i - S);
    if (z < S - 1) visit(i + S);
    if (y > 0) visit(i - S * S);
    if (i + S * S < level.length) visit(i + S * S);
  }
}

/**
 * Hat sich das Licht an einer Chunk-Grenze verändert? Nur dann müssen Nachbarn neu berechnet werden.
 * `prev` null = noch nie berechnet.
 */
export function edgeChanged(prev: Uint8Array | null, next: Uint8Array): boolean {
  if (!prev) return true;
  for (let y = 0; y < H; y++) {
    for (let t = 0; t < S; t++) {
      if (prev[cellIndex(0, y, t)] !== next[cellIndex(0, y, t)]) return true;
      if (prev[cellIndex(S - 1, y, t)] !== next[cellIndex(S - 1, y, t)]) return true;
      if (prev[cellIndex(t, y, 0)] !== next[cellIndex(t, y, 0)]) return true;
      if (prev[cellIndex(t, y, S - 1)] !== next[cellIndex(t, y, S - 1)]) return true;
    }
  }
  return false;
}
