import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { MemorySaveStore, type PlayerSave } from '../../src/persistence/SaveStore';
import { WorldPersistence } from '../../src/persistence/WorldPersistence';
import { FURNACE_FUEL, FURNACE_IN, tickBlockEntities } from '../../src/world/BlockEntities';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';
import { Rng } from '../../src/core/Random';
import { TickClock, TICK_S } from '../../src/core/Ticks';
import { makeStack } from '../../src/items/Items';
import { BlockType } from '../../src/blocks/BlockTypes';

// Abnahme Schritt 1c (Fundament). Prüft die vier Zusagen des Schritts:
// 1. gleiche Commands ergeben denselben Weltzustand (Determinismus)
// 2. Ticks sind fest und begrenzt, Zeit wird nicht nachgeholt
// 3. Block-Entities ändern sich nur über Commands
// 4. der Speicher hält nur, was nicht auf dem Datenträger liegt

const PLAYER: PlayerSave = { x: 0, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, inventory: [] };

function readyChunk(w: World, cx: number, cz: number): Chunk {
  const c = new Chunk(cx, cz);
  c.blocks = new Uint16Array(CHUNK_CELLS);
  c.state = 'ready';
  w.chunks.set(chunkKey(cx, cz), c);
  return c;
}

/** Ein festes Skript aus Commands und Ticks. Die Zufallsfolge kommt aus einem Seed. */
function runScript(seed: number): { blocks: number[]; furnace: unknown; ticks: number } {
  const w = new World();
  readyChunk(w, 0, 0);
  const rng = new Rng(seed);
  w.applyCommand({ kind: 'ensureEntity', x: 1, y: 5, z: 2, entity: 'furnace' });
  for (let i = 0; i < 40; i++) {
    const x = rng.int(0, 15), z = rng.int(0, 15), y = rng.int(20, 60);
    w.applyCommand({ kind: 'setBlock', x, y, z, id: BlockType.STONE });
    if (i % 10 === 0) {
      w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: FURNACE_IN, stack: makeStack('voxel:iron_ore', 1 + (i % 3)) });
      w.applyCommand({ kind: 'setSlot', x: 1, y: 5, z: 2, slot: FURNACE_FUEL, stack: makeStack('voxel:coal', 1) });
    }
    for (let t = 0; t < 7; t++) tickBlockEntities(w, TICK_S);
  }
  const c = w.getChunk(0, 0)!;
  const e = w.entityAt(1, 5, 2)!;
  return { blocks: Array.from(c.blocks!), furnace: { inv: Array.from({ length: e.inv.size }, (_, i) => e.inv.get(i)), burnLeft: e.burnLeft, cook: e.cook }, ticks: 40 * 7 };
}

describe('Abnahme Schritt 1c', () => {
  it('1. gleiche Commands und gleicher Seed ergeben denselben Weltzustand', () => {
    const a = runScript(0x1234);
    const b = runScript(0x1234);
    expect(b).toEqual(a);
    expect((a.furnace as { inv: unknown[] }).inv[2]).not.toBeNull(); // der Ofen hat wirklich gekocht
    expect(runScript(0x9999)).not.toEqual(a); // andere Zufallsfolge, anderer Stand
  });

  it('2. ein Bild holt höchstens MAX_TICKS_PER_FRAME Ticks nach, egal wie lang es dauert', () => {
    const clock = new TickClock();
    const ticks = clock.advance(60); // eine Minute Stillstand
    expect(ticks).toBeLessThanOrEqual(5);
    expect(clock.advance(TICK_S / 2)).toBe(0);
  });

  it('3. Block-Entities werden nur über Commands verändert', () => {
    const src = join(process.cwd(), 'src');
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) {
          const text = readFileSync(p, 'utf8');
          // stepFurnace darf nur der Command-Schicht gehören
          if (/\bstepFurnace\(/.test(text) && !/World\.ts$|BlockEntities\.ts$/.test(p)) offenders.push(p);
        }
      }
    };
    walk(src);
    expect(offenders).toEqual([]);
  });

  it('4. der Speicher hält keine Chunks, die schon auf dem Datenträger liegen', async () => {
    const store = new MemorySaveStore();
    const w = new World();
    const p = new WorldPersistence(w, store, 'abnahme-4', 1);
    for (let i = 0; i < 50; i++) {
      const c = readyChunk(w, i, 0);
      w.setBlock(i * 16 + 3, 5, 3, BlockType.STONE);
      w.removeChunk(c);
      await p.save(PLAYER, 0.5);
      expect(w.savedCount).toBe(0);
      expect(w.hasStored(i, 0)).toBe(true);
    }
  });
});
