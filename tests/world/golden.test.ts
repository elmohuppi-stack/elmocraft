import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GENERATOR_VERSION } from '../../src/core/Config';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

/** FNV-1a über die Blockdaten eines Chunks. */
function hashChunk(data: Uint16Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i] & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= data[i] >>> 8;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const SAMPLE: [number, number][] = [[0, 0], [10, 5], [-7, 3], [40, -25], [-60, -60], [120, 90]];

/**
 * GOLDEN: Erwartete Hashes je Generatorversion. Ändert sich der Generator, schlägt dieser
 * Test fehl. Dann entweder die Änderung zurücknehmen oder GENERATOR_VERSION erhöhen, einen
 * neuen Eintrag ergänzen und (sobald es Speicherstände gibt) eine Migration bereitstellen.
 */
const GOLDEN: Record<number, Record<string, string>> = {
  1: {
    '0,0': '1b304b11',
    '10,5': '31884c9d',
    '-7,3': '3f1ab904',
    '40,-25': '8f50146d',
    '-60,-60': '0c3ca8d7',
    '120,90': 'af170b56',
  },
  // Version 2: Gold- und Kristallerz (Sprint 10). Chunks ohne tiefe Erze bleiben gleich.
  2: {
    '0,0': '1b304b11',
    '10,5': '31884c9d',
    '-7,3': '9d56f792',
    '40,-25': '1623431d',
    '-60,-60': '0c3ca8d7',
    '120,90': 'eb920f35',
  },
  // Version 3: Birken, Fichten, Palmen, Weiden und Riesenpilze je Biom. Chunks ohne Bäume bleiben gleich.
  3: {
    '0,0': '04c191fb',
    '10,5': 'f63a73ed',
    '-7,3': '9d56f792',
    '40,-25': '1623431d',
    '-60,-60': 'dbee32ae',
    '120,90': '5255308c',
  },
  // Version 4: Welt 256 hoch, Gebirgskämme 150 Blöcke über dem Vorland, Schnee ab 170.
  4: {
    '0,0': 'f0635f80',
    '10,5': '5d0e73ed',
    '-7,3': '44def792',
    '40,-25': '07b7431d',
    '-60,-60': '5bcae057',
    '120,90': 'c86c5e06',
  },
  // Version 5: Geländeformen (Hügel, Mittelgebirge, Hochgebirge, Plateau, einsame Gipfel), weiche Übergänge.
  5: {
    '0,0': 'a03f2165',
    '10,5': '45770d46',
    '-7,3': '400bb3fa',
    '40,-25': 'bf620b06',
    '-60,-60': '168cdd60',
    '120,90': 'a30a079d',
  },
};

describe('Generator-Stabilität', () => {
  const gen = new TerrainGenerator('golden-seed');
  const actual = Object.fromEntries(SAMPLE.map(([cx, cz]) => [`${cx},${cz}`, hashChunk(gen.generateChunk(cx, cz))]));

  it('Golden-Hashes passen zur GENERATOR_VERSION', () => {
    expect(GOLDEN[GENERATOR_VERSION], `Kein Golden-Eintrag für Version ${GENERATOR_VERSION}`).toBeDefined();
    expect(actual).toEqual(GOLDEN[GENERATOR_VERSION]);
  });

  it('Generator nutzt keine engine-abhängigen Math-Funktionen', () => {
    // Math.sin/exp/pow/... können zwischen Browser-Engines minimal abweichen und würden Welten verändern.
    const banned = /Math\.(sin|cos|tan|asin|acos|atan2?|exp|expm1|log\d*|log1p|pow|sinh|cosh|tanh|cbrt|hypot)\b|\*\*/;
    for (const f of ['TerrainGenerator.ts', 'Noise.ts', 'WorldSeed.ts']) {
      const src = readFileSync(new URL(`../../src/world/${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, `${f} enthält eine verbotene Math-Funktion`).not.toMatch(banned);
    }
  });
});
