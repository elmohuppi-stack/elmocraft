import { describe, expect, it } from 'vitest';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../../src/core/Config';
import { BlockType } from '../../src/blocks/BlockTypes';
import { LIGHT_CELLS, SKY_OPEN, blockLightOf, cellIndex, computeLight, edgeChanged, skyOf } from '../../src/world/Lighting';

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
