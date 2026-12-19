import { describe, expect, it, vi } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { Chunk } from '../../src/world/Chunk';
import { attachStability, findUnsupported, STABILITY_LIMIT } from '../../src/world/Stability';
import { chunkKey, World } from '../../src/world/World';

/** Eine Chunk-Welt mit massivem Boden bis y=4 (Oberfläche bei y=5). */
function makeWorld() {
  const w = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(16 * 16 * 128);
  c.state = 'ready';
  w.chunks.set(chunkKey(0, 0), c);
  for (let y = 0; y <= 4; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) c.blocks[(y * 16 + z) * 16 + x] = BlockType.STONE;
  return w;
}

const place = (w: World, x: number, y: number, z: number) =>
  w.applyCommand({ kind: 'setBlock', x, y, z, id: BlockType.STONE });
const remove = (w: World, x: number, y: number, z: number) =>
  w.applyCommand({ kind: 'setBlock', x, y, z, id: BlockType.AIR });

describe('Verankerung (F18 Stufe 1)', () => {
  it('ein Turm auf dem Boden bleibt stehen', () => {
    const w = makeWorld();
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    for (let y = 5; y <= 9; y++) place(w, 5, y, 5);
    expect(w.getBlock(5, 9, 5)).toBe(BlockType.STONE);
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it('entfernt man den Sockel, fällt der Turm darüber', () => {
    const w = makeWorld();
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    for (let y = 5; y <= 9; y++) place(w, 5, y, 5);
    remove(w, 5, 5, 5);
    for (let y = 6; y <= 9; y++) expect(w.getBlock(5, y, 5)).toBe(BlockType.AIR);
    expect(onCollapse).toHaveBeenCalledTimes(1);
    expect(onCollapse.mock.calls[0][0]).toHaveLength(4);
  });

  it('ein frei platzierter Block in der Luft fällt sofort', () => {
    const w = makeWorld();
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    place(w, 10, 50, 10);
    expect(w.getBlock(10, 50, 10)).toBe(BlockType.AIR);
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it('ein Block, der seitlich an eine geerdete Wand grenzt, bleibt', () => {
    const w = makeWorld();
    attachStability(w, () => {});
    for (let y = 5; y <= 20; y++) place(w, 4, y, 3);
    place(w, 3, 20, 3);
    expect(w.getBlock(3, 20, 3)).toBe(BlockType.STONE);
  });

  it('Blöcke an der ungeladenen Chunkgrenze gelten als gestützt', () => {
    const w = makeWorld();
    attachStability(w, () => {});
    place(w, 15, 50, 5);
    expect(w.getBlock(15, 50, 5)).toBe(BlockType.STONE);
  });

  it('zu große Gruppen werden nicht geprüft und bleiben stehen', () => {
    const w = makeWorld();
    const onCollapse = vi.fn();
    attachStability(w, onCollapse);
    // Drei Lagen à 256 Blöcke direkt setzen (ohne Command, damit nichts ausgelöst wird)
    for (let y = 60; y < 63; y++)
      for (let z = 0; z < 16; z++)
        for (let x = 0; x < 16; x++) w.setBlock(x, y, z, BlockType.STONE);
    expect(3 * 256).toBeGreaterThan(STABILITY_LIMIT);
    place(w, 0, 63, 0);
    expect(onCollapse).not.toHaveBeenCalled();
    expect(w.getBlock(7, 61, 7)).toBe(BlockType.STONE);
  });

  it('findUnsupported liefert die Gruppe ohne Boden-Anschluss', () => {
    const w = makeWorld();
    w.setBlock(8, 40, 8, BlockType.STONE);
    w.setBlock(8, 41, 8, BlockType.STONE);
    const group = findUnsupported(w, 8, 40, 8);
    expect(group).toHaveLength(2);
  });

  it('nach dem Einsturz bleibt die Welt konsistent und Abmelden stoppt die Prüfung', () => {
    const w = makeWorld();
    const onCollapse = vi.fn();
    const off = attachStability(w, onCollapse);
    off();
    place(w, 10, 50, 10);
    expect(w.getBlock(10, 50, 10)).toBe(BlockType.STONE);
    expect(onCollapse).not.toHaveBeenCalled();
  });
});
