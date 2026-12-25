import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GENERATOR_VERSION } from '../../src/core/Config';
import { RELIEF_BY_VERSION } from '../../src/world/GeneratorVersions';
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
  // Version 6: einsame Gipfel streuen wirklich (B1), Gratform und Gipfelabfall ohne Math.pow/hypot (B2).
  6: {
    '0,0': 'a03f2165',
    '10,5': '7b299b51',
    '-7,3': '55831c8f',
    '40,-25': 'bf620b06',
    '-60,-60': '55abdfc4',
    '120,90': 'a30a079d',
  },
};

/** Alle Quelldateien, aus denen der Generator Werte bezieht: der Importgraph ohne reine Typ-Importe. */
function generatorSources(): string[] {
  const root = resolve(__dirname, '../../src');
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/^(?:import|export)\s+(?!type\b)[^'";]*?from\s+'(\.[^']+)'/gm)) {
      const next = resolve(dirname(file), `${m[1]}.ts`);
      if (existsSync(next)) visit(next);
    }
  };
  for (const entry of ['world/TerrainGenerator.ts', 'world/GeneratorVersions.ts']) visit(resolve(root, entry));
  return [...seen].map((f) => relative(root, f));
}

describe('Generator-Stabilität', () => {
  // Jede eingefrorene Version muss ihre Golden-Hashes weiter erzeugen (D4: alte Welten bleiben gleich)
  for (const v of Object.keys(RELIEF_BY_VERSION).map(Number)) {
    it(`Version ${v}: Golden-Hashes stimmen`, () => {
      expect(GOLDEN[v], `Kein Golden-Eintrag für Version ${v}`).toBeDefined();
      const gen = new TerrainGenerator('golden-seed', v);
      const actual = Object.fromEntries(SAMPLE.map(([cx, cz]) => [`${cx},${cz}`, hashChunk(gen.generateChunk(cx, cz))]));
      expect(actual).toEqual(GOLDEN[v]);
    });
  }

  it('die aktuelle Generatorversion ist eine bekannte', () => {
    expect(RELIEF_BY_VERSION[GENERATOR_VERSION]).toBeDefined();
  });

  it('Generator nutzt keine engine-abhängigen Math-Funktionen', () => {
    // Math.sin/exp/pow/... können zwischen Browser-Engines minimal abweichen und würden Welten verändern.
    // Die eingefrorenen Fassungen (legacy/) sind ausgenommen: sie müssen genau so bleiben.
    const banned = /Math\.(sin|cos|tan|asin|acos|atan2?|exp|expm1|log\d*|log1p|pow|sinh|cosh|tanh|cbrt|hypot)\b|\*\*/;
    const files = generatorSources().filter((f) => !f.includes('legacy/'));
    for (const f of ['world/Noise.ts', 'world/Relief.ts', 'world/WorldSeed.ts', 'world/Torus.ts']) expect(files).toContain(f);
    for (const f of files) {
      const src = readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, `${f} enthält eine verbotene Math-Funktion`).not.toMatch(banned);
    }
  });
});
