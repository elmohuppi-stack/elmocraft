import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { BlockType } from '../../src/blocks/BlockTypes';
import { TickClock, TICK_S } from '../../src/core/Ticks';
import type { InputManager } from '../../src/engine/InputManager';
import type { Animals } from '../../src/entities/Animals';
import type { Hostiles } from '../../src/entities/Hostiles';
import { breakTime } from '../../src/gameplay/Mining';
import { InteractionSystem } from '../../src/gameplay/InteractionSystem';
import { ItemContainer } from '../../src/inventory/ItemContainer';
import { CHUNK_CELLS } from '../../src/persistence/chunkCodec';
import { Player } from '../../src/player/Player';
import { Chunk } from '../../src/world/Chunk';
import { chunkKey, World } from '../../src/world/World';

/** Spieler schaut nach Norden (-z) auf einen Block in Augenhöhe. */
function setup(id: number) {
  const world = new World();
  const c = new Chunk(0, 0);
  c.blocks = new Uint16Array(CHUNK_CELLS);
  c.state = 'ready';
  world.chunks.set(chunkKey(0, 0), c);
  const player = new Player();
  player.pos = [8.5, 40, 8.5];
  const y = Math.floor(40 + player.eyeHeight);
  world.setBlock(8, y, 6, id);
  const none = { raycast: () => null };
  const sys = new InteractionSystem(world, player, new Scene(), new ItemContainer(36), {
    onSelect() {}, onStation() {}, onBed() {}, onBroken() {}, onEat: () => false, notify() {},
  }, none as unknown as Animals, none as unknown as Hostiles);
  const input = { buttons: new Set<number>(), wheel: 0, wasPressed: () => false };
  const frame = (dt: number) => sys.update(dt, input as unknown as InputManager);
  const broken = () => world.getBlock(8, y, 6) === BlockType.AIR;
  return { sys, input, frame, broken };
}

/** Spielt Bilder mit fester Rate ab, bis der Block weg ist, und gibt die Zahl der Ticks zurück. */
function ticksToBreak(fps: number): number {
  const s = setup(BlockType.STONE);
  const clock = new TickClock();
  s.input.buttons.add(0);
  let ticks = 0;
  for (let i = 0; i < 10 * fps; i++) {
    s.frame(1 / fps);
    for (let t = clock.advance(1 / fps); t > 0; t--) {
      s.sys.tick(TICK_S);
      ticks++;
      if (s.broken()) return ticks;
    }
  }
  return -1;
}

describe('Abbau im festen Takt (K19)', () => {
  it('dauert bei jeder Bildrate gleich viele Ticks', () => {
    const expected = Math.ceil(breakTime(BlockType.STONE, null) / TICK_S - 1e-6);
    for (const fps of [15, 30, 60, 144]) expect(ticksToBreak(fps)).toBe(expected);
  });

  it('Bilder ohne Tick bauen nichts ab', () => {
    const s = setup(BlockType.STONE);
    s.input.buttons.add(0);
    for (let i = 0; i < 1000; i++) s.frame(0.1);
    expect(s.broken()).toBe(false);
    expect(s.sys.breakRatio).toBe(0);
  });

  it('ein kurzer Klick zwischen zwei Ticks entfernt eine Fackel', () => {
    const s = setup(BlockType.TORCH);
    s.input.buttons.add(0);
    s.frame(0.007);
    s.input.buttons.delete(0);
    s.frame(0.007);
    s.sys.tick(TICK_S);
    expect(s.broken()).toBe(true);
  });

  it('nach dem Loslassen und nach release() läuft nichts weiter', () => {
    const s = setup(BlockType.STONE);
    s.input.buttons.add(0);
    s.frame(0.016);
    s.sys.tick(TICK_S);
    s.input.buttons.delete(0);
    s.frame(0.016);
    for (let i = 0; i < 100; i++) s.sys.tick(TICK_S);
    expect(s.broken()).toBe(false);
    s.input.buttons.add(0);
    s.frame(0.016);
    s.sys.release();
    for (let i = 0; i < 100; i++) s.sys.tick(TICK_S);
    expect(s.broken()).toBe(false);
  });
});
