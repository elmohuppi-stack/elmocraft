import { CHUNK_HEIGHT } from '../../src/core/Config';
import { describe, expect, it, vi } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

function makeWorld(cx = 0, cz = 0) {
  const w = new World();
  const c = new Chunk(cx, cz);
  c.blocks = new Uint16Array(16 * 16 * CHUNK_HEIGHT);
  c.state = 'ready';
  w.chunks.set(chunkKey(cx, cz), c);
  return { w, c };
}

describe('Command-Schicht', () => {
  it('setBlock über applyCommand setzt den Block', () => {
    const { w } = makeWorld();
    expect(w.applyCommand({ kind: 'setBlock', x: 3, y: 10, z: 4, id: BlockType.STONE })).toBe(true);
    expect(w.getBlock(3, 10, 4)).toBe(BlockType.STONE);
  });

  it('ruft Listener mit applied=true auf', () => {
    const { w } = makeWorld();
    const listener = vi.fn();
    w.onCommand(listener);
    const cmd = { kind: 'setBlock' as const, x: 1, y: 1, z: 1, id: BlockType.DIRT };
    w.applyCommand(cmd);
    expect(listener).toHaveBeenCalledWith(cmd, true);
  });

  it('meldet fehlgeschlagene Commands mit applied=false, ohne die Welt zu ändern', () => {
    const { w } = makeWorld();
    const listener = vi.fn();
    w.onCommand(listener);
    // Position außerhalb geladener Chunks
    const ok = w.applyCommand({ kind: 'setBlock', x: 500, y: 1, z: 500, id: BlockType.STONE });
    expect(ok).toBe(false);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ x: 500 }), false);
  });

  it('legt die angegebene Block-Entity an', () => {
    const { w } = makeWorld();
    w.applyCommand({ kind: 'setBlock', x: 2, y: 5, z: 2, id: BlockType.FURNACE, entity: 'furnace' });
    expect(w.entityAt(2, 5, 2)?.kind).toBe('furnace');
  });

  it('ohne entity bleibt keine Block-Entity zurück', () => {
    const { w } = makeWorld();
    w.applyCommand({ kind: 'setBlock', x: 2, y: 5, z: 2, id: BlockType.STONE, entity: null });
    expect(w.entityAt(2, 5, 2)).toBeUndefined();
  });

  it('Abmelden stoppt die Benachrichtigung', () => {
    const { w } = makeWorld();
    const listener = vi.fn();
    const off = w.onCommand(listener);
    off();
    w.applyCommand({ kind: 'setBlock', x: 1, y: 1, z: 1, id: BlockType.DIRT });
    expect(listener).not.toHaveBeenCalled();
  });
});
