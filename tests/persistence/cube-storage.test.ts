import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { instantiateCubes } from '../../src/kern/cube';
import { CHUNK_CELLS, decodeChunk, encodeChunk, type SavedChunk } from '../../src/persistence/chunkCodec';
import { CUBES_PER_COLUMN, readColumn, writeColumns, type SavedCube } from '../../src/persistence/cubeStorage';
import { createEntity } from '../../src/world/BlockEntities';

const cubes = await instantiateCubes(readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url)));

/** Eine Säule mit Blöcken, Zuständen, gebauten Zellen und einer Truhe, abhängig vom `seed`. */
function column(seed: number): SavedChunk {
  const blocks = new Uint16Array(CHUNK_CELLS), states = new Uint8Array(CHUNK_CELLS), placed = new Set<number>();
  const ids = [BlockType.STONE, BlockType.DIRT, BlockType.GRASS, BlockType.WATER, BlockType.PLANKS];
  let r = seed;
  for (let i = 0; i < 6000; i++) {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    const cell = (r >>> 7) % CHUNK_CELLS;
    blocks[cell] = ids[r % ids.length];
    if (r % 7 === 0) states[cell] = 1 + (r % 3);
    if (r % 11 === 0) placed.add(cell);
  }
  // Erste und letzte Zelle: Ränder der Umrechnung
  blocks[0] = BlockType.STONE;
  blocks[CHUNK_CELLS - 1] = BlockType.PLANKS;
  states[CHUNK_CELLS - 1] = 2;
  const chest = createEntity('chest');
  chest.inv.set(0, { key: 'voxel:stick', count: seed % 9 + 1 });
  const at = (100 * 16 + 3) * 16 + seed % 16;
  blocks[at] = BlockType.CHEST;
  return encodeChunk(blocks, new Map([[at, chest]]), placed, states);
}

const meaning = (c: SavedChunk) => {
  const d = decodeChunk(c)!;
  return { blocks: d.blocks, states: d.states, placed: [...d.placed].sort((a, b) => a - b), entities: [...d.entities], dropped: d.dropped };
};

const COLUMNS = [{ cx: 6, cz: 8 }, { cx: 7, cz: 8 }, { cx: 6, cz: 9 }, { cx: 7, cz: 9 }];

describe('Speicherformat in Würfeln', () => {
  it('jede der vier Säulen kommt unverändert zurück, auch nacheinander gespeichert', () => {
    let stored: (SavedCube | undefined)[] = [];
    const saved = COLUMNS.map((p, i) => ({ ...p, data: column(i + 1) }));
    for (const c of saved) stored = writeColumns(cubes, stored, [c]);
    expect(stored).toHaveLength(CUBES_PER_COLUMN);
    for (const c of saved) expect(meaning(readColumn(cubes, stored, c.cx, c.cz))).toEqual(meaning(c.data));
  });

  it('eine Säule neu zu speichern, lässt die Nachbarn unberührt', () => {
    const saved = COLUMNS.map((p, i) => ({ ...p, data: column(i + 1) }));
    let stored: (SavedCube | undefined)[] = writeColumns(cubes, [], saved);
    const empty = encodeChunk(new Uint16Array(CHUNK_CELLS), new Map());
    stored = writeColumns(cubes, stored, [{ ...COLUMNS[0], data: empty }]);
    expect(meaning(readColumn(cubes, stored, 6, 8))).toEqual(meaning(empty));
    for (const c of saved.slice(1)) expect(meaning(readColumn(cubes, stored, c.cx, c.cz))).toEqual(meaning(c.data));
  });

  it('unbekannte Blöcke bleiben erhalten (B9)', () => {
    const data = column(3);
    data.palette = data.palette.map((k) => (k === 'voxel:dirt' ? 'mod:kristall' : k));
    const back = readColumn(cubes, writeColumns(cubes, [], [{ cx: 0, cz: 0, data }]), 0, 0);
    expect(back.palette).toContain('mod:kristall');
    expect(decodeChunk(back)!.dropped).toBeGreaterThan(0);
  });

  it('beschädigte oder fehlende Würfel werden weder gelesen noch überschrieben', () => {
    const c = { cx: 0, cz: 0, data: column(4) };
    const stored = writeColumns(cubes, [], [c]);
    const broken = stored.map((s, i) => (i === 2 ? { ...s, data: s.data.slice(0, -1) } : s));
    expect(() => readColumn(cubes, broken, 0, 0)).toThrow('nicht lesbar');
    expect(() => writeColumns(cubes, broken, [c])).toThrow('nicht lesbar');
    expect(() => readColumn(cubes, stored.slice(1), 0, 0)).toThrow();
  });
});
