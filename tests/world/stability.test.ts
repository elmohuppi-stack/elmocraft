import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it, vi } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { Chunk } from '../../src/world/Chunk';
import { analyzeStructure, attachStability, reachOf, STABILITY_LIMIT } from '../../src/world/Stability';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';
import { chunkKey, World } from '../../src/world/World';

/** Flache Welt: natürlicher Stein bis y=4 im Chunk (0,0), Nachbarn ungeladen. */
function flatWorld(): World {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  for (let y = 0; y <= 4; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  return w;
}

/** Wie der Spieler bauen, aber ohne dass die Statik dabei schon prüft. */
function build(w: World, x: number, y: number, z: number, id: number = BlockType.PLANKS): void {
  w.setBlock(x, y, z, id);
  w.markPlaced(x, y, z, true);
}
const place = (w: World, x: number, y: number, z: number, id: number = BlockType.PLANKS) =>
  w.applyCommand({ kind: 'setBlock', x, y, z, id });
const mine = (w: World, x: number, y: number, z: number) =>
  w.applyCommand({ kind: 'setBlock', x, y, z, id: BlockType.AIR });

describe('Statik: Türme', () => {
  it('ein gebauter Turm auf natürlichem Boden bleibt stehen, egal wie hoch', () => {
    const w = flatWorld();
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    for (let y = 5; y < 100; y++) place(w, 5, y, 5);
    expect(onCollapse).not.toHaveBeenCalled();
    expect(w.getBlock(5, 99, 5)).toBe(BlockType.PLANKS);
  });

  it('baut man den untersten Block eines hohen Turms ab, fällt der ganze Rest', () => {
    const w = flatWorld();
    for (let y = 5; y < 100; y++) build(w, 5, y, 5);
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    mine(w, 5, 5, 5);
    expect(onCollapse).toHaveBeenCalledTimes(1);
    expect(onCollapse.mock.calls[0][0]).toHaveLength(94);
    expect(w.getBlock(5, 99, 5)).toBe(BlockType.AIR);
  });

  it('baut man die Mitte ab, fällt nur der obere Teil', () => {
    const w = flatWorld();
    for (let y = 5; y < 20; y++) build(w, 5, y, 5);
    attachStability(w, () => {});
    mine(w, 5, 10, 5);
    expect(w.getBlock(5, 9, 5)).toBe(BlockType.PLANKS);
    expect(w.getBlock(5, 11, 5)).toBe(BlockType.AIR);
  });

  it('baut man das Gelände unter einem Turm weg, fällt er', () => {
    const w = flatWorld();
    for (let y = 5; y < 12; y++) build(w, 5, y, 5);
    attachStability(w, () => {});
    mine(w, 5, 4, 5);
    expect(w.getBlock(5, 8, 5)).toBe(BlockType.AIR);
  });

  it('natürliches Gelände fällt nie, auch wenn es frei schwebt', () => {
    const w = flatWorld();
    w.setBlock(5, 5, 5, BlockType.STONE);
    w.setBlock(5, 6, 5, BlockType.STONE);
    w.setBlock(6, 6, 5, BlockType.SAND); // natürlicher Überhang
    attachStability(w, () => {});
    mine(w, 5, 5, 5);
    expect(w.getBlock(5, 6, 5)).toBe(BlockType.STONE);
    expect(w.getBlock(6, 6, 5)).toBe(BlockType.SAND);
  });
});

describe('Statik: Überhänge nach Material', () => {
  /** Holzturm bis y=10, dann ein Arm nach +x auf y=10. Gibt zurück, wie viele Armblöcke stehen bleiben. */
  function armLength(id: number, tries: number): number {
    const w = flatWorld();
    for (let y = 5; y <= 10; y++) build(w, 2, y, 5, BlockType.STONE);
    attachStability(w, () => {});
    let kept = 0;
    for (let i = 1; i <= tries; i++) {
      place(w, 2 + i, 10, 5, id);
      if (w.getBlock(2 + i, 10, 5) !== id) break;
      kept++;
    }
    return kept;
  }

  it('Sand hält einen Block weit, Erde zwei, Holz vier, Stein sechs', () => {
    expect(armLength(BlockType.SAND, 8)).toBe(reachOf(BlockType.SAND));
    expect(reachOf(BlockType.SAND)).toBe(1);
    expect(armLength(BlockType.DIRT, 8)).toBe(2);
    expect(armLength(BlockType.PLANKS, 8)).toBe(4);
    expect(armLength(BlockType.STONE, 10)).toBe(6);
  });

  it('ein langer Sandarm fällt beim Bauen, Block für Block', () => {
    const w = flatWorld();
    for (let y = 5; y <= 10; y++) build(w, 2, y, 5);
    const fallen: number[] = [];
    attachStability(w, (b) => fallen.push(b.length));
    for (let i = 1; i <= 6; i++) place(w, 2 + i, 10, 5, BlockType.SAND);
    expect(w.getBlock(3, 10, 5)).toBe(BlockType.SAND);
    expect(w.getBlock(4, 10, 5)).toBe(BlockType.AIR);
    expect(fallen.length).toBeGreaterThan(0);
  });

  it('Erde-Überhang: trennt man die Verbindung, fällt der Rest', () => {
    const w = flatWorld();
    for (let y = 5; y <= 10; y++) build(w, 2, y, 5);
    build(w, 3, 10, 5, BlockType.DIRT);
    build(w, 4, 10, 5, BlockType.DIRT);
    build(w, 4, 9, 5, BlockType.DIRT); // hängt am Überhang, steht auf nichts
    attachStability(w, () => {});
    mine(w, 3, 10, 5);
    expect(w.getBlock(4, 10, 5)).toBe(BlockType.AIR);
    expect(w.getBlock(4, 9, 5)).toBe(BlockType.AIR);
  });

  it('auf einem Armende kann man nicht weiter ausbauen als dessen Rest-Reichweite', () => {
    const w = flatWorld();
    for (let y = 5; y <= 10; y++) build(w, 2, y, 5);
    attachStability(w, () => {});
    place(w, 3, 10, 5, BlockType.SAND); // Wert 0
    place(w, 3, 11, 5, BlockType.STONE); // steht darauf, Wert min(6, 0) = 0
    place(w, 4, 11, 5, BlockType.STONE); // ragt von dort hinaus: fällt
    expect(w.getBlock(3, 11, 5)).toBe(BlockType.STONE);
    expect(w.getBlock(4, 11, 5)).toBe(BlockType.AIR);
  });

  it('ein Brückenbogen hält, wenn beide Seiten tragen, und bricht, wenn eine fehlt', () => {
    const w = flatWorld();
    for (let y = 5; y <= 8; y++) { build(w, 2, y, 5); build(w, 11, y, 5); }
    for (let x = 3; x <= 10; x++) build(w, x, 8, 5); // 8 Planken: Holz trägt 4 von jeder Seite
    expect(analyzeStructure(w, [[7, 8, 5]])).toHaveLength(0);
    attachStability(w, () => {});
    mine(w, 11, 5, 5); // rechter Pfeiler weg: Brücke ragt 8 weit, Holz hält 4
    expect(w.getBlock(6, 8, 5)).toBe(BlockType.PLANKS);
    expect(w.getBlock(7, 8, 5)).toBe(BlockType.AIR);
  });
});

describe('Statik: Sonderfälle', () => {
  it('Laub trägt nicht und fällt nicht', () => {
    const w = flatWorld();
    build(w, 5, 10, 5, BlockType.LEAVES);
    attachStability(w, () => {});
    place(w, 5, 11, 5);
    expect(w.getBlock(5, 10, 5)).toBe(BlockType.LEAVES);
    expect(w.getBlock(5, 11, 5)).toBe(BlockType.AIR);
  });

  it('ein ungeladener Nachbar-Chunk gilt als Anker', () => {
    const w = flatWorld();
    attachStability(w, () => {});
    place(w, 15, 20, 5); // Osten (x=16) ist ungeladen
    expect(w.getBlock(15, 20, 5)).toBe(BlockType.PLANKS);
  });

  it('Gruppen über der Grenze bleiben ungeprüft stehen', () => {
    const w = flatWorld();
    const layers = Math.ceil(STABILITY_LIMIT / 196) + 1;
    for (let y = 20; y < 20 + layers; y++) for (let z = 1; z < 15; z++) for (let x = 1; x < 15; x++) build(w, x, y, z);
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    place(w, 7, 20 + layers, 7);
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it('nach dem Abmelden wird nicht mehr geprüft', () => {
    const w = flatWorld();
    const off = attachStability(w, () => {});
    off();
    place(w, 5, 30, 5);
    expect(w.getBlock(5, 30, 5)).toBe(BlockType.PLANKS);
  });

  it('ein Abbau in einem Bauwerk mit rund 3000 Blöcken bleibt schnell', () => {
    const w = flatWorld();
    build(w, 1, 5, 1);
    for (let y = 6; y <= 20; y++) for (let x = 1; x <= 14; x++) for (let z = 1; z <= 14; z++) build(w, x, y, z);
    attachStability(w, () => {});
    const t0 = performance.now();
    mine(w, 1, 5, 1);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('Statik in echtem Gelände', () => {
  it('ein Turm über einer Höhle fällt, wenn man unten einen Block abbaut', () => {
    const g = new TerrainGenerator('probe');
    const w = new World();
    for (let cx = -2; cx <= 2; cx++) for (let cz = -2; cz <= 2; cz++) {
      const c = new Chunk(cx, cz);
      c.blocks = g.generateChunk(cx, cz);
      c.state = 'ready';
      w.chunks.set(chunkKey(cx, cz), c);
    }
    // Eine Stelle suchen, unter der irgendwo Luft ist (Höhle): früher galt sie nicht als Fundament
    let spot: [number, number, number] | null = null;
    for (let x = -10; x < 10 && !spot; x++) for (let z = -10; z < 10 && !spot; z++) {
      let y = CHUNK_HEIGHT - 1;
      while (y > 0 && w.getBlock(x, y, z) === BlockType.AIR) y--;
      if (w.getBlock(x, y, z) === BlockType.WATER) continue;
      // Nur fester Boden als Untergrund: Laub trägt nicht
      const ground = w.getBlock(x, y, z);
      if (ground !== BlockType.STONE && ground !== BlockType.DIRT && ground !== BlockType.GRASS) continue;
      let cave = false;
      for (let yy = y - 1; yy > 0; yy--) if (w.getBlock(x, yy, z) === BlockType.AIR) cave = true;
      if (cave) spot = [x, y + 1, z];
    }
    expect(spot).not.toBeNull();
    const [x, y0, z] = spot!;
    attachStability(w, () => {});
    for (let y = y0; y < y0 + 30; y++) place(w, x, y, z);
    expect(w.getBlock(x, y0 + 29, z)).toBe(BlockType.PLANKS);
    mine(w, x, y0 + 1, z);
    expect(w.getBlock(x, y0, z)).toBe(BlockType.PLANKS);
    expect(w.getBlock(x, y0 + 29, z)).toBe(BlockType.AIR);
  }, 30000); // erzeugt 25 Chunks echten Geländes; unter Last länger als das Standardlimit
});
