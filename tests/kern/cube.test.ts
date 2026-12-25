import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cellValue, CUBE_CELLS, cubeIndex, instantiateCubes } from '../../src/kern/cube';

const wasm = readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url));
const golden = readFileSync(new URL('../../kern/golden.txt', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.startsWith('cube ')).map((l) => l.split(' '));

/** Prüfsumme wie `checksum` in kern/src/cube.rs. */
function checksum(bytes: Uint8Array): bigint {
  return bytes.reduce((h, b) => BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n), 0xcbf29ce484222325n);
}

describe('Würfel-Chunks (WebAssembly)', async () => {
  const cubes = await instantiateCubes(wasm);

  it('kodiert den Referenzwürfel wie nativ', async () => {
    // Der Referenzwürfel aus kern/src/cube.rs, hier über die Schnittstelle nachgebaut
    const { instantiateKern } = await import('../../src/kern/kern');
    const kern = await instantiateKern(wasm);
    expect(golden.length).toBeGreaterThan(0);
    for (const [, seed, expected] of golden) {
      const c = cubes.create();
      for (let i = 0n; i < 4000n; i++) {
        const h = kern.hash(BigInt(seed), 0n, i);
        const value = cellValue(Number((h >> 40n) & 0xffffn) % 700, Number(h >> 56n) & 3);
        c.set(Number(h % BigInt(CUBE_CELLS)), value);
      }
      expect(checksum(c.encode()).toString()).toBe(expected);
      c.free();
    }
  });

  it('gibt Zellen mit Block, Zustand und Füllstand unverändert zurück, auch nach dem Kodieren', () => {
    const c = cubes.create(cellValue(1));
    c.set(cubeIndex(31, 31, 31), cellValue(65535, 255, 255));
    const copy = cubes.decode(c.encode())!;
    expect(copy.get(cubeIndex(31, 31, 31))).toBe(0xffffffff);
    expect(copy.get(0)).toBe(1);
    const cells = copy.cells();
    expect(cells.length).toBe(CUBE_CELLS);
    expect(cells[CUBE_CELLS - 1]).toBe(0xffffffff);
    c.free();
    copy.free();
  });

  it('lehnt beschädigte Daten und Zugriffe nach dem Freigeben ab', () => {
    const c = cubes.create();
    expect(cubes.decode(c.encode().slice(0, -1))).toBeNull();
    expect(() => c.get(CUBE_CELLS)).toThrow(RangeError);
    c.free();
    expect(() => c.get(0)).toThrow('freigegeben');
  });

  it('braucht für einen gleichförmigen Würfel nur wenige Bytes', () => {
    expect(cubes.create(cellValue(3)).encode().length).toBe(11);
  });
});
