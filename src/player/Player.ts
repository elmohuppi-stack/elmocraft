import { CHUNK_HEIGHT } from '../core/Config';
import { BlockType } from '../blocks/BlockTypes';
import { FOLIAGE, IS_SOLID, TREE_WOOD } from '../blocks/BlockRegistry';
import { VoxelBody, type Solids } from '../engine/VoxelBody';
import type { World } from '../world/World';
import { wrapX, wrapZ } from '../world/Torus';

export interface MoveInput {
  forward: number; // -1..1
  strafe: number;
  jump: boolean;
  sprint: boolean;
  sneak: boolean;
}

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.8;
const GRAVITY = 28;
const JUMP_SPEED = 8.8;
const TERMINAL = 50;
const EPS = 1e-4;
/** Radius (in Blöcken) um den Spieler, in dem im strengen Spawn-Modus kein fester Block stehen darf. */
const SPAWN_CLEARANCE = 2;

/** Spieler: Eingabe, Schwerkraft und Wasser; Kollision kommt von `VoxelBody`. */
/** Fluggeschwindigkeit nach einem Mausrad-Schritt: jeder Schritt ×1,25 oder ÷1,25, begrenzt auf 0,1 … 16. */
export function adjustFlySpeed(current: number, wheel: number): number {
  return Math.min(16, Math.max(0.1, current * 1.25 ** wheel));
}

export class Player extends VoxelBody {
  yaw = 0;
  pitch = 0;
  flying = false;
  /** Zusätzlicher Faktor für die Fluggeschwindigkeit, verstellbar mit dem Mausrad im Flugmodus. */
  flySpeed = 1;
  inWater = false;
  sneaking = false;

  constructor() {
    super(PLAYER_WIDTH, PLAYER_HEIGHT);
  }

  get eyeHeight() { return this.sneaking ? 1.37 : 1.62; }

  /** Der Spieler bewegt sich gerade aktiv (für Hunger und Animation). */
  moving = false;

  /** Wer tiefer fällt, wird zurückgesetzt (Sicherheitsnetz). */
  protected voidFloor = -64;

  update(dt: number, input: MoveInput, world: Solids & Pick<World, 'isLoadedAt'>): void {
    if (!world.isLoadedAt(this.pos[0], this.pos[2])) return; // warten, bis der Boden geladen ist
    dt = Math.min(dt, 0.05);

    this.sneaking = input.sneak && !this.flying;
    this.inWater = world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.9), Math.floor(this.pos[2])) === BlockType.WATER;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let speed = this.sneaking ? 1.8 : input.sprint && input.forward > 0 ? 7.2 : 4.4;
    if (this.inWater) speed *= 0.6;
    if (this.flying) speed *= 3 * this.flySpeed;
    const len = Math.hypot(input.forward, input.strafe) || 1;
    const wx = (-sin * input.forward + cos * input.strafe) / len;
    const wz = (-cos * input.forward - sin * input.strafe) / len;
    const tx = wx * speed, tz = wz * speed;
    this.moving = input.forward !== 0 || input.strafe !== 0;

    const k = this.flying ? 10 : this.onGround ? 14 : this.inWater ? 6 : 3.5;
    const a = 1 - Math.exp(-k * dt);
    this.vel[0] += (tx - this.vel[0]) * a;
    this.vel[2] += (tz - this.vel[2]) * a;

    if (this.flying) {
      const target = (input.jump ? 1 : 0) * 9 - (input.sneak ? 1 : 0) * 9;
      this.vel[1] += (target - this.vel[1]) * (1 - Math.exp(-10 * dt));
    } else if (this.inWater) {
      this.vel[1] -= 6 * dt;
      this.vel[1] *= Math.exp(-2.5 * dt);
      if (input.jump) this.vel[1] = Math.min(this.vel[1] + 24 * dt, 3.6);
    } else {
      this.vel[1] -= GRAVITY * dt;
      if (this.vel[1] < -TERMINAL) this.vel[1] = -TERMINAL;
      if (input.jump && this.onGround) {
        this.vel[1] = JUMP_SPEED;
        this.onGround = false;
      }
    }

    this.sweep(dt, world);
    if (this.pos[1] < this.voidFloor) { this.pos[1] = 100; this.vel[1] = 0; }
  }

  collides(world: World): boolean {
    return this.overlapsSolid(world, this.pos[0], this.pos[1], this.pos[2]);
  }

  /** Setzt das Spiel an der gespeicherten Stelle fort, auch unter der Erde. false, wenn dort jetzt Blöcke sind. */
  resumeAt(world: World, x: number, y: number, z: number): boolean {
    if (!world.isLoadedAt(x, z) || this.overlapsSolid(world, x, y, z)) return false;
    this.pos = [wrapX(x), y, wrapZ(z)];
    this.vel = [0, 0, 0];
    this.snap();
    return true;
  }

  /**
   * Stellt den Spieler auf den obersten festen Block der Spalte. Abgelehnt werden Wasser, Laub
   * oder Holz als Untergrund. Im strengen Modus muss zusätzlich der Körperbereich im Umkreis von
   * zwei Blöcken frei sein, sonst steht man im Wald zwischen Stämmen und sieht nur Blätter.
   */
  spawnAt(world: World, x: number, z: number, strict = true): boolean {
    if (!world.isLoadedAt(x, z)) return false;
    const bx = Math.floor(x), bz = Math.floor(z);
    const surface = findSurface(world, bx, bz);
    if (!surface || FOLIAGE.has(surface.id) || TREE_WOOD.has(surface.id)) return false;
    const feet = surface.y + 1;
    if (strict) {
      for (let dz = -SPAWN_CLEARANCE; dz <= SPAWN_CLEARANCE; dz++) {
        for (let dx = -SPAWN_CLEARANCE; dx <= SPAWN_CLEARANCE; dx++) {
          for (let y = feet; y <= feet + 1; y++) {
            if (IS_SOLID[world.getBlock(bx + dx, y, bz + dz)]) return false;
          }
        }
      }
    }
    this.pos = [wrapX(bx + 0.5), feet + EPS, wrapZ(bz + 0.5)];
    this.vel = [0, 0, 0];
    this.snap();
    return true;
  }
}

/** Oberster fester Block einer Spalte; null, wenn vorher Wasser kommt oder es keinen gibt. */
function findSurface(world: World, bx: number, bz: number): { y: number; id: number } | null {
  for (let y = CHUNK_HEIGHT - 1; y > 0; y--) {
    const id = world.getBlock(bx, y, bz);
    if (IS_SOLID[id]) return { y, id };
    if (id === BlockType.WATER) return null;
  }
  return null;
}
