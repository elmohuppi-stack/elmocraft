import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUBE_GENERATOR } from '../../src/cubes/save';
import { instantiateCubes } from '../../src/kern/cube';

/**
 * Das Gelände der Würfelwelt ist festgehalten (K27): Gespeicherte Würfel passen nur in das Gelände, mit dem sie
 * entstanden sind. Schlägt das hier fehl, ändert sich die Welt. War das Absicht, die Version erhöhen
 * (`VERSION` in kern/src/terrain.rs und `CUBE_GENERATOR`) und `npm run kern:build` ausführen.
 */
const wasm = readFileSync(new URL('../../public/kern/elmo_kern.wasm', import.meta.url));
const golden = readFileSync(new URL('../../kern/golden.txt', import.meta.url), 'utf8').split('\n').map((l) => l.split(' '));

/** Prüfsumme wie `checksum` in kern/src/cube.rs. */
const checksum = (bytes: Uint8Array): bigint =>
  bytes.reduce((h, b) => BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n), 0xcbf29ce484222325n);

describe('Gelände der Würfelwelt', async () => {
  const cubes = await instantiateCubes(wasm);
  const lines = golden.filter((f) => f[0] === 'terrain');

  it('hat die Version, die im Spielstand steht', () => {
    expect(golden.find((f) => f[0] === 'generator')?.[1]).toBe(String(CUBE_GENERATOR));
  });

  it.each(lines)('%s %s %s %s,%s,%s ist wie nativ und unverändert', (_, form, size, cx, cy, cz, expected) => {
    const cube = cubes.generate(77n, Number(form), Number(size), Number(size), Number(cx), Number(cy), Number(cz));
    expect(checksum(cube.encode()).toString()).toBe(expected);
    cube.free();
  });

  it('prüft Würfel, in denen wirklich etwas liegt', () => {
    const busy = lines.filter(([, form, size, cx, cy, cz]) =>
      new Set(cubes.generate(77n, Number(form), Number(size), Number(size), Number(cx), Number(cy), Number(cz)).cells()).size > 1);
    expect(lines.length).toBeGreaterThanOrEqual(12);
    expect(busy.length).toBeGreaterThanOrEqual(10);
  });
});
