import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { analyzeStructure, isStructural } from '../../src/world/Stability';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

type Cell = [number, number, number];
const DIRS: Cell[] = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];

/** Boden bis y=4, darüber ein zufälliger Haufen im Fenster x,z 3..8 und y 5..9. */
function randomWorld(seed: number): World {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * 128);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  for (let y = 0; y <= 4; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  for (let y = 5; y < 10; y++) for (let z = 3; z < 9; z++) for (let x = 3; x < 9; x++) if (rnd() < 0.55) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  return w;
}

const window = (): Cell[] => {
  const out: Cell[] = [];
  for (let y = 5; y < 10; y++) for (let z = 3; z < 9; z++) for (let x = 3; x < 9; x++) out.push([x, y, z]);
  return out;
};
const structural = (w: World) => window().filter(([x, y, z]) => isStructural(w.getBlock(x, y, z)));
const removeCells = (w: World, cells: { x: number; y: number; z: number }[]) => {
  for (const b of cells) w.applyCommand({ kind: 'setBlock', x: b.x, y: b.y, z: b.z, id: BlockType.AIR });
};
const keys = (list: { x: number; y: number; z: number }[]) => list.map((b) => `${b.x},${b.y},${b.z}`).sort().join(' ');

describe('Statik ist unabhängig davon, von wo aus geprüft wird', () => {
  it('nach einem Abbau findet die Prüfung am Abbauort dieselben fallenden Blöcke wie eine Vollprüfung', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const w = randomWorld(seed);
      // Erst stabilisieren, damit nur der Abbau die Ursache ist
      for (let i = 0; i < 20; i++) {
        const f = analyzeStructure(w, structural(w));
        if (f.length === 0) break;
        removeCells(w, f);
      }
      const alive = structural(w);
      if (alive.length < 3) continue;
      const [bx, by, bz] = alive[seed % alive.length];
      w.applyCommand({ kind: 'setBlock', x: bx, y: by, z: bz, id: BlockType.AIR });
      const local = analyzeStructure(w, [[bx, by, bz], ...DIRS.map(([dx, dy, dz]) => [bx + dx, by + dy, bz + dz] as Cell)]);
      const full = analyzeStructure(w, structural(w));
      expect(keys(local), `Seed ${seed}`).toBe(keys(full));
    }
  });

  it('die Reihenfolge der Startpunkte ändert das Ergebnis nicht', () => {
    const w = randomWorld(42);
    const cells = structural(w);
    const a = analyzeStructure(w, cells);
    const b = analyzeStructure(w, [...cells].reverse());
    expect(keys(a)).toBe(keys(b));
  });
});
