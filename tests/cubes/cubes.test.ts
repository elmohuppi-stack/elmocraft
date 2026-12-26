import { readFileSync } from 'node:fs';
import { analyze } from '../../src/world/Stability';
import { fromSaved, toSaved, worldId } from '../../src/cubes/save';
import { describe, expect, it } from 'vitest';
import { makeStack } from '../../src/items/Items';
import { createEntity } from '../../src/world/BlockEntities';
import { BlockType } from '../../src/blocks/BlockTypes';
import { mirrorValue } from '../../src/cubes/form';
import { affectedBy } from '../../src/cubes/edit';
import { canonical, formNumber, FORMS, mirrorCells, parseShape } from '../../src/cubes/form';
import { cubeIndex, instantiateCubes, CUBE_CELLS } from '../../src/kern/cube';
import { cubeSlot, floorOf, instantiateView, type Surroundings } from '../../src/kern/view';

const wasm = readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url));
const cubes = await instantiateCubes(wasm);
const view = await instantiateView(wasm);

/** Umgebung, in der nur der mittlere Würfel die Zellen `own` hat, alles andere ist Luft. */
function alone(own: Uint32Array): Surroundings {
  const encode = (cells: Uint32Array) => cubes.fromCells(cells).encode();
  const air = encode(new Uint32Array(CUBE_CELLS));
  const around = { cubes: Array.from({ length: 27 }, () => air), floors: Array.from({ length: 18 }, () => new Uint8Array(1024).fill(255)) };
  around.cubes[cubeSlot(0, 0, 0)] = encode(own);
  return around;
}

const SEED = 77n;
const generated = (form: number, size: number, cx: number, cy: number, cz: number) => cubes.generate(SEED, form, size, size, cx, cy, cz).cells();

describe('Formen der Welt', () => {
  it('rechnet Stellen jenseits der Ränder wie der Kern ins Grundrechteck zurück', () => {
    expect(canonical('torus', 105, -1, 100, 100)).toEqual({ x: 5, z: 99, mirrorX: false, mirrorZ: false });
    expect(canonical('klein', 5, -1, 100, 100)).toEqual({ x: 94, z: 99, mirrorX: true, mirrorZ: false });
    expect(canonical('projective', 105, 7, 100, 100)).toEqual({ x: 5, z: 92, mirrorX: false, mirrorZ: true });
  });

  it('erzeugt jenseits eines Randes denselben Würfel, gespiegelt', () => {
    const size = 8192, n = size / 32;
    for (const form of FORMS) {
      for (const [cx, cz] of [[n + 2, 3], [2, -4], [n + 1, n + 5]]) {
        const c = canonical(form.id, cx, cz, n, n);
        const here = generated(formNumber(form.id), size, cx, 2, cz);
        expect(here).toEqual(mirrorCells(generated(formNumber(form.id), size, c.x, 2, c.z), c.mirrorX, c.mirrorZ));
      }
    }
  });

  it('liest Form und Größe aus der Adresse', () => {
    expect(parseShape('klein', '8192x65536')).toEqual({ form: 'klein', sizeX: 8192, sizeZ: 65536 });
    expect(parseShape('kugel', '1000')).toEqual({ form: 'torus', sizeX: 65536, sizeZ: 65536 });
  });
});

describe('Würfelwelt', () => {
  it('benutzt die Block-IDs des Spiels', () => {
    const cells = generated(0, 8192, 0, 1, 0);
    const found = new Set(cells);
    expect(found.has(BlockType.STONE)).toBe(true);
    for (const id of found) expect(BlockType[id]).toBeDefined();
  });

  it('merkt sich je Säule die unterste undurchsichtige Schicht', () => {
    const cells = new Uint32Array(CUBE_CELLS);
    cells[cubeIndex(3, 9, 4)] = cells[cubeIndex(3, 20, 4)] = BlockType.STONE;
    const floor = floorOf(cells);
    expect(floor[4 * 32 + 3]).toBe(9);
    expect(floor[0]).toBe(255);
  });

  it('der Kern liefert Flächen mit Licht: oben hell, unten dunkler', () => {
    const cells = new Uint32Array(CUBE_CELLS);
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) cells[cubeIndex(x, 16, z)] = BlockType.STONE;
    const { opaque, transparent } = view(alone(cells));
    expect(transparent).toBeNull();
    const skyAt = (y: number) => {
      const found: number[] = [];
      for (let i = 0; i < opaque!.light.length; i++) if (opaque!.position[i * 3 + 1] === y) found.push(opaque!.light[i] >> 4);
      return Math.max(...found);
    };
    expect(skyAt(17)).toBe(15); // Oberseite der Platte
    expect(opaque!.index.length % 6).toBe(0);
    // Unter der Mitte kommt nur Licht vom Rand an
    expect(Math.min(...opaque!.light)).toBeLessThan(15 << 4);
  });
});

describe('Nach einer Änderung neu berechnen', () => {
  const has = (list: number[][], x: number, y: number, z: number) => list.some((c) => c[0] === x && c[1] === y && c[2] === z);

  it('nimmt die Nachbarn, deren Rand den Block enthält', () => {
    const low = affectedBy(3, 5, 30, false);
    expect(has(low, 0, 0, 0)).toBe(true);
    expect(has(low, -1, -1, 1)).toBe(true);
    expect(has(low, 1, 0, 0)).toBe(false);
    expect(has(low, 0, 1, 0)).toBe(false); // der Würfel darüber sieht so tief nicht
    expect(has(affectedBy(3, 20, 3, false), 0, 1, 0)).toBe(true);
  });

  it('nimmt für Schatten auch die Würfel weiter unten, wenn sich der Boden ändert', () => {
    expect(has(affectedBy(3, 5, 3, false), 0, -3, 0)).toBe(false);
    expect(has(affectedBy(3, 5, 3, true), 0, -3, 0)).toBe(true);
  });
});

describe('Speichern', () => {
  const sample = () => {
    const cells = new Uint32Array(CUBE_CELLS);
    cells[cubeIndex(1, 2, 3)] = BlockType.STONE;
    cells[cubeIndex(31, 31, 31)] = BlockType.TORCH;
    const chest = createEntity('chest');
    chest.inv.set(3, makeStack('voxel:wool', 5));
    return { cells, placed: new Set([cubeIndex(31, 31, 31)]), entities: new Map([[cubeIndex(4, 4, 4), chest]]) };
  };

  it('liest wieder, was es geschrieben hat', () => {
    const saved = toSaved(cubes, sample());
    expect(saved.palette).toContain('voxel:stone');
    expect(fromSaved(cubes, saved)).toEqual(sample());
  });

  it('wirft bei Unlesbarem, statt etwas zu erfinden', () => {
    const saved = toSaved(cubes, sample());
    expect(() => fromSaved(cubes, { ...saved, format: 99 })).toThrow();
    const chest = { ...saved.entities[0], slots: [{ key: 'voxel:gibt_es_nicht', count: 1 }] };
    expect(() => fromSaved(cubes, { ...saved, entities: [chest] })).toThrow();
    expect(() => fromSaved(cubes, { ...saved, palette: ['voxel:gibt_es_nicht'] })).toThrow();
    expect(() => fromSaved(cubes, { ...saved, data: saved.data.slice(0, 4) })).toThrow();
    expect(() => fromSaved(cubes, { ...saved, palette: saved.palette.slice(0, 1) })).toThrow();
  });

  it('trennt Welten nach Seed, Form und Größe', () => {
    const base = { seed: 1n, form: 'torus' as const, sizeX: 8192, sizeZ: 8192 };
    const ids = [base, { ...base, seed: 2n }, { ...base, form: 'klein' as const }, { ...base, sizeZ: 4096 }].map((s) => worldId(s));
    expect(new Set(ids).size).toBe(4);
  });
});

/** Kleine Testwelt: Boden bei y = 0 (natürlich), alles andere gebaut. */
function patchWorld(built: Map<string, number>) {
  const getBlock = (x: number, y: number, z: number): number => (y <= 0 ? BlockType.STONE : built.get(`${x},${y},${z}`) ?? BlockType.AIR);
  return { isKnown: () => true, getBlock, isPlaced: (x: number, y: number, z: number) => y > 0 && built.has(`${x},${y},${z}`) };
}

describe('Statik in der Würfelwelt', () => {
  it('lässt einen zu weit ragenden Arm fallen, auch unter null gebaute Koordinaten', () => {
    const built = new Map<string, number>();
    built.set('-40,1,-40', BlockType.STONE);
    built.set('-40,2,-40', BlockType.STONE);
    for (let i = 1; i <= 8; i++) built.set(`${-40 + i},2,-40`, BlockType.STONE);
    const fallen = analyze(patchWorld(built), [[-32, 2, -40]]).map((b) => b.x).sort((a, b) => a - b);
    expect(fallen).toEqual([-33, -32]);
  });

});

describe('Spiegeln', () => {
  it('dreht Treppen quer zur Spiegelachse um und lässt alles andere', () => {
    const stairs = (state: number) => BlockType.STAIRS_N | (state << 16);
    expect(mirrorValue(stairs(1), true, false)).toBe(stairs(3));
    expect(mirrorValue(stairs(1), false, true)).toBe(stairs(1));
    expect(mirrorValue(stairs(0), false, true)).toBe(stairs(2));
    expect(mirrorValue(BlockType.STONE | (1 << 16), true, true)).toBe(BlockType.STONE | (1 << 16));
  });
});
