import { describe, expect, it } from 'vitest';
import { meshChunk, PADDED_SIZE, paddedIndex } from '../../src/meshing/GreedyMesher';
import { BlockType } from '../../src/blocks/BlockTypes';
import { raycast } from '../../src/gameplay/Raycast';

const empty = () => new Uint16Array(PADDED_SIZE);

describe('GreedyMesher', () => {
  it('ein einzelner Block erzeugt 6 Flächen', () => {
    const p = empty();
    p[paddedIndex(5, 10, 5)] = BlockType.STONE;
    const m = meshChunk(p);
    expect(m.opaque!.index.length).toBe(6 * 6);
    expect(m.transparent).toBeNull();
  });

  it('eine ebene Platte wird zu wenigen Flächen zusammengefasst', () => {
    const p = empty();
    for (let x = -1; x <= 16; x++) for (let z = -1; z <= 16; z++) p[paddedIndex(x, 0, z)] = BlockType.STONE;
    const m = meshChunk(p);
    // Nur die Oberseite: Randflächen sind durch die (feste) Polsterung verdeckt, Unterseite liegt am Weltboden
    expect(m.opaque!.index.length / 6).toBe(1);
  });

  it('Innenflächen zwischen zwei Blöcken werden nicht erzeugt', () => {
    const p = empty();
    p[paddedIndex(3, 3, 3)] = BlockType.STONE;
    p[paddedIndex(4, 3, 3)] = BlockType.STONE;
    expect(meshChunk(p).opaque!.index.length / 6).toBe(6);
  });

  it('Wasser landet im transparenten Mesh, Stein bleibt unter Wasser sichtbar', () => {
    const p = empty();
    p[paddedIndex(3, 3, 3)] = BlockType.STONE;
    p[paddedIndex(3, 4, 3)] = BlockType.WATER;
    const m = meshChunk(p);
    expect(m.transparent!.index.length / 6).toBe(5);
    expect(m.opaque!.index.length / 6).toBe(6);
  });

  it('Chunk-Grenzen: Nachbarblock am Rand verdeckt die Fläche', () => {
    const p = empty();
    p[paddedIndex(15, 3, 3)] = BlockType.STONE;
    p[paddedIndex(16, 3, 3)] = BlockType.STONE; // Block im Nachbar-Chunk
    expect(meshChunk(p).opaque!.index.length / 6).toBe(5);
  });

  it('Flächen mit unterschiedlichem Licht werden nicht zusammengefasst', () => {
    // Eine Reihe Steine am Boden: Oberseite plus vier Seiten = 5 Flächen bei gleichmäßigem Licht
    const p = empty();
    for (let x = 0; x < 16; x++) p[paddedIndex(x, 0, 0)] = BlockType.STONE;
    expect(meshChunk(p).opaque!.index.length / 6).toBe(5);
    // Über der rechten Hälfte ist es dunkel: die Oberseite zerfällt in zwei Flächen -> 6
    const light = new Uint8Array(PADDED_SIZE).fill(0xf0);
    for (let x = 8; x < 16; x++) light[paddedIndex(x, 1, 0)] = 0x00;
    const m = meshChunk(p, light).opaque!;
    expect(m.index.length / 6).toBe(6);
    // Jede Fläche trägt das Licht ihrer Luftzelle
    expect(new Set(Array.from(m.light))).toEqual(new Set([0xf0, 0x00]));
  });

  it('Fackel: gekreuzte Flächen im transparenten Mesh, ohne Würfelflächen', () => {
    const p = empty();
    p[paddedIndex(5, 10, 5)] = BlockType.TORCH;
    const m = meshChunk(p);
    expect(m.opaque).toBeNull();
    expect(m.transparent!.index.length / 6).toBe(2); // zwei Flächen, je 6 Indizes
    // Die Fackel trägt ihr eigenes Licht (Blocklicht 14 steht hier nicht, Pad ist voller Himmel)
    expect(new Set(Array.from(m.transparent!.light))).toEqual(new Set([0xf0]));
  });

  it('Fackel neben Stein: Stein zeigt seine Fläche zur Fackel', () => {
    const p = empty();
    p[paddedIndex(5, 10, 5)] = BlockType.STONE;
    p[paddedIndex(6, 10, 5)] = BlockType.TORCH;
    const m = meshChunk(p);
    expect(m.opaque!.index.length / 6).toBe(6); // Würfel mit allen sechs Seiten, da die Fackel nicht verdeckt
  });
});

describe('raycast (DDA)', () => {
  const solidAt = (bx: number, by: number, bz: number) => (x: number, y: number, z: number) => x === bx && y === by && z === bz;
  it('trifft Block und liefert Normale', () => {
    const hit = raycast(solidAt(5, 0, 0), 0.5, 0.5, 0.5, 1, 0, 0, 10)!;
    expect(hit).toMatchObject({ x: 5, y: 0, z: 0, nx: -1, ny: 0, nz: 0 });
  });
  it('trifft diagonal und negativ', () => {
    const hit = raycast(solidAt(-3, -3, 0), 0.5, 0.5, 0.5, -Math.SQRT1_2, -Math.SQRT1_2, 0, 20)!;
    expect(hit.x).toBe(-3);
    expect(hit.y).toBe(-3);
  });
  it('respektiert die maximale Reichweite', () => {
    expect(raycast(solidAt(9, 0, 0), 0.5, 0.5, 0.5, 1, 0, 0, 5)).toBeNull();
  });
});
