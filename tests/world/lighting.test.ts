import { describe, expect, it } from 'vitest';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { BlockType } from '../../src/blocks/BlockTypes';
import { IS_OPAQUE, LIGHT_EMIT } from '../../src/blocks/BlockRegistry';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';
import { LIGHT_CELLS, SKY_OPEN, blockLightOf, cellIndex, computeLight, edgeChanged, packLight, skyOf,
  type NeighborLight } from '../../src/world/Lighting';

const NONE = { west: null, east: null, north: null, south: null };
const S = CHUNK_SIZE, H = CHUNK_HEIGHT;
const empty = () => new Uint16Array(LIGHT_CELLS);
const sky = (l: Uint8Array, x: number, y: number, z: number) => skyOf(l[cellIndex(x, y, z)]);
const blk = (l: Uint8Array, x: number, y: number, z: number) => blockLightOf(l[cellIndex(x, y, z)]);

/** Boden aus Stein bis y = 60, darüber Luft. */
function ground(b: Uint16Array, top = 60) {
  for (let y = 0; y <= top; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    b[cellIndex(x, y, z)] = BlockType.STONE;
  }
}

describe('Himmelslicht', () => {
  it('offene Luft ist voll beleuchtet, Stein darunter ist dunkel', () => {
    const b = empty();
    ground(b);
    const l = computeLight(b, NONE);
    expect(sky(l, 3, H - 1, 3)).toBe(15);
    expect(sky(l, 3, 61, 3)).toBe(15);
    expect(sky(l, 3, 60, 3)).toBe(0); // Stein
    expect(sky(l, 3, 30, 3)).toBe(0);
  });

  it('ein Dach verdunkelt die Luft darunter, Licht kommt nur von der Seite', () => {
    const b = empty();
    ground(b, 40);
    // Dach über dem Chunk-Inneren, Luft bleibt am Rand offen
    for (let z = 4; z < 12; z++) for (let x = 4; x < 12; x++) b[cellIndex(x, 50, z)] = BlockType.STONE;
    const l = computeLight(b, NONE);
    expect(sky(l, 2, 49, 8)).toBe(15);
    // Unter dem Dachrand: eine Stufe weniger je Block ins Innere
    expect(sky(l, 4, 49, 8)).toBe(14);
    expect(sky(l, 5, 49, 8)).toBe(13);
    // Mitte: von der nächsten offenen Seite (x = 12) aus gerechnet
    expect(sky(l, 8, 49, 8)).toBe(11);
  });

  it('Wasser schwächt das Himmelslicht schrittweise', () => {
    const b = empty();
    ground(b, 40);
    b[cellIndex(5, 50, 5)] = BlockType.WATER;
    const l = computeLight(b, NONE);
    expect(sky(l, 5, 50, 5)).toBe(14);
    expect(sky(l, 5, 49, 5)).toBe(14);
  });

  it('Licht von einem Nachbarchunk kommt über die Grenze herein', () => {
    const b = empty();
    ground(b, 40);
    // Westlicher Nachbar: offene Luft, also volles Licht an seiner Ostkante
    const west = new Uint8Array(LIGHT_CELLS);
    for (let y = 0; y < H; y++) for (let z = 0; z < S; z++) west[cellIndex(S - 1, y, z)] = SKY_OPEN;
    // Unter einem Dach im eigenen Chunk, an der Westkante offen: Licht muss vom Rand nach innen laufen
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) b[cellIndex(x, 50, z)] = BlockType.STONE;
    const l = computeLight(b, { ...NONE, west });
    expect(sky(l, 0, 49, 8)).toBe(14);
    expect(sky(l, 1, 49, 8)).toBe(13);
    expect(sky(l, 8, 49, 8)).toBe(6); // 14 an der Kante, minus 8 Schritte
  });
});

describe('Blocklicht', () => {
  it('Fackel leuchtet mit Stufe 14 und nimmt pro Block um eins ab', () => {
    const b = empty();
    ground(b, 40);
    b[cellIndex(8, 45, 8)] = BlockType.TORCH;
    const l = computeLight(b, NONE);
    expect(blk(l, 8, 45, 8)).toBe(14);
    expect(blk(l, 9, 45, 8)).toBe(13);
    expect(blk(l, 10, 45, 8)).toBe(12);
    expect(blk(l, 8, 45, 14)).toBe(8);
  });

  it('Stein blockiert Blocklicht vollständig', () => {
    const b = empty();
    ground(b, 40);
    b[cellIndex(8, 45, 8)] = BlockType.TORCH;
    b[cellIndex(9, 45, 8)] = BlockType.STONE; // Wand direkt neben der Fackel
    const l = computeLight(b, NONE);
    expect(blk(l, 9, 45, 8)).toBe(0);
    // Außen herum sind es vier Schritte: 14 - 4 = 10
    expect(blk(l, 10, 45, 8)).toBe(10);
  });
});

describe('Lichtkante', () => {
  it('erkennt Änderungen nur an den Rändern', () => {
    const a = new Uint8Array(LIGHT_CELLS);
    const b = new Uint8Array(LIGHT_CELLS);
    expect(edgeChanged(null, a)).toBe(true);
    expect(edgeChanged(a, b)).toBe(false);
    b[cellIndex(8, 10, 8)] = 0xf0; // Innenzelle
    expect(edgeChanged(a, b)).toBe(false);
    b[cellIndex(0, 10, 3)] = 0xf0; // Randzelle
    expect(edgeChanged(a, b)).toBe(true);
  });
});

/** Vergleichsrechnung ohne Abkürzungen: alle Zellen über die volle Höhe so lange angleichen, bis nichts mehr wächst. */
function reference(b: Uint16Array, nb: NeighborLight): Uint8Array {
  const skyL = new Uint8Array(LIGHT_CELLS), blkL = new Uint8Array(LIGHT_CELLS);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    let level = 15;
    for (let y = H - 1; y >= 0; y--) {
      const i = cellIndex(x, y, z);
      if (IS_OPAQUE[b[i]]) level = 0;
      else {
        if (b[i] !== BlockType.AIR) level = Math.max(0, level - 1);
        skyL[i] = level;
      }
      if (!IS_OPAQUE[b[i]]) blkL[i] = LIGHT_EMIT[b[i]];
    }
  }
  const at = (l: Uint8Array, x: number, y: number, z: number): number => {
    if (y < 0 || y >= H) return 0;
    const own = l === skyL ? skyOf : blockLightOf;
    if (x < 0) return nb.west ? own(nb.west[cellIndex(S - 1, y, z)]) : 0;
    if (x >= S) return nb.east ? own(nb.east[cellIndex(0, y, z)]) : 0;
    if (z < 0) return nb.north ? own(nb.north[cellIndex(x, y, S - 1)]) : 0;
    if (z >= S) return nb.south ? own(nb.south[cellIndex(x, y, 0)]) : 0;
    return l[cellIndex(x, y, z)];
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const l of [skyL, blkL]) {
      for (let y = 0; y < H; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
        const i = cellIndex(x, y, z);
        if (IS_OPAQUE[b[i]] || l[i] >= 14) continue;
        const v = Math.max(at(l, x - 1, y, z), at(l, x + 1, y, z), at(l, x, y - 1, z),
          at(l, x, y + 1, z), at(l, x, y, z - 1), at(l, x, y, z + 1)) - 1;
        if (v > l[i]) { l[i] = v; changed = true; }
      }
    }
  }
  return skyL.map((v, i) => packLight(v, blkL[i]));
}

describe('Abkürzung über leerem Himmel', () => {
  const same = (b: Uint16Array, nb: NeighborLight) =>
    expect(Buffer.from(computeLight(b, nb)).equals(Buffer.from(reference(b, nb)))).toBe(true);

  it('erzeugtes Gelände mit Nachbarn ergibt dasselbe Licht', () => {
    const gen = new TerrainGenerator('licht');
    for (const [cx, cz] of [[0, 0], [7, -3], [-20, 11]]) {
      const west = computeLight(gen.generateChunk(cx - 1, cz), NONE);
      const north = computeLight(gen.generateChunk(cx, cz - 1), NONE);
      same(gen.generateChunk(cx, cz), { ...NONE, west, north });
    }
  });

  it('Fackel auf dem höchsten Block leuchtet in die Luft darüber', () => {
    const b = empty();
    ground(b, 40);
    b[cellIndex(8, 41, 8)] = BlockType.TORCH;
    same(b, NONE);
    expect(blk(computeLight(b, NONE), 8, 54, 8)).toBe(1);
  });

  it('Blocklicht eines Nachbarn hoch über dem eigenen Gelände kommt an', () => {
    const b = empty();
    ground(b, 40);
    for (const y of [120, H - 1]) {
      const east = new Uint8Array(LIGHT_CELLS).fill(SKY_OPEN);
      east[cellIndex(0, y, 5)] = packLight(15, 14);
      same(b, { ...NONE, east });
      expect(blk(computeLight(b, { ...NONE, east }), S - 1, y, 5)).toBe(13);
    }
  });

  it('leerer Chunk und bis oben gefüllter Chunk', () => {
    same(empty(), NONE);
    const b = empty();
    ground(b, H - 1);
    same(b, NONE);
  });
});
