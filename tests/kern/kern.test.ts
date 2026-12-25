import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { instantiateKern } from '../../src/kern/kern';

/**
 * Prüft den WebAssembly-Kern gegen dieselben Referenzwerte wie der native Rust-Test
 * (`kern/golden.txt`). Stimmt eine Zeile nicht, ist die Wasm-Datei nicht die aus `kern/` oder der Code
 * rechnet anders als nativ.
 */
const wasm = readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url));
const golden = readFileSync(new URL('../../kern/golden.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.startsWith('hash ') || l.startsWith('noise ')); // Würfel prüft cube.test.ts

describe('Weltkern (WebAssembly)', async () => {
  const kern = await instantiateKern(wasm);

  it.each(golden)('liefert denselben Wert wie nativ: %s', (line) => {
    const f = line.split(' ');
    if (f[0] === 'hash') {
      const [, seed, x, z, expected] = f;
      expect(kern.hash(BigInt(seed), BigInt(x), BigInt(z)).toString()).toBe(expected);
    } else {
      const [, seed, x, z, cell, world, expected] = f;
      const got = kern.noise(BigInt(seed), BigInt(x), BigInt(z), BigInt(cell), BigInt(world));
      expect(String(got)).toBe(expected);
    }
  });

  it('wiederholt sich nach dem Torus-Umfang', () => {
    const world = 1n << 22n;
    for (const x of [0n, 5n, -1000n]) {
      expect(kern.noise(7n, x + world, 3n, 32n, world)).toBe(kern.noise(7n, x, 3n, 32n, world));
    }
  });
});
