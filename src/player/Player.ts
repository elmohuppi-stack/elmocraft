import { BlockType } from '../blocks/BlockTypes';
import { IS_SOLID } from '../blocks/BlockRegistry';
import { VoxelBody } from '../engine/VoxelBody';
import type { World } from '../world/World';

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

/** Spieler: Eingabe, Schwerkraft und Wasser; Kollision kommt von `VoxelBody`. */
export class Player extends VoxelBody {
  yaw = 0;
  pitch = 0;
  flying = false;
  inWater = false;
  sneaking = false;

  constructor() {
    super(PLAYER_WIDTH, PLAYER_HEIGHT);
  }

  get eyeHeight() { return this.sneaking ? 1.37 : 1.62; }

  /** Der Spieler bewegt sich gerade aktiv (für Hunger und Animation). */
  moving = false;

  update(dt: number, input: MoveInput, world: World): void {
    if (!world.isLoadedAt(this.pos[0], this.pos[2])) return; // warten, bis der Boden geladen ist
    dt = Math.min(dt, 0.05);

    this.sneaking = input.sneak && !this.flying;
    this.inWater = world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.9), Math.floor(this.pos[2])) === BlockType.WATER;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let speed = this.sneaking ? 1.8 : input.sprint && input.forward > 0 ? 7.2 : 4.4;
    if (this.inWater) speed *= 0.6;
    if (this.flying) speed *= 3;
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
    if (this.pos[1] < -64) { this.pos[1] = 100; this.vel[1] = 0; } // Sicherheitsnetz
  }

  collides(world: World): boolean {
    return this.overlapsSolid(world, this.pos[0], this.pos[1], this.pos[2]);
  }

  /** Sucht eine Spawn-Höhe über dem obersten festen Block der Spalte. */
  spawnAt(world: World, x: number, z: number): boolean {
    if (!world.isLoadedAt(x, z)) return false;
    for (let y = 127; y > 0; y--) {
      const id = world.getBlock(Math.floor(x), y, Math.floor(z));
      if (IS_SOLID[id]) {
        this.pos = [Math.floor(x) + 0.5, y + 1 + EPS, Math.floor(z) + 0.5];
        this.vel = [0, 0, 0];
        return true;
      }
      if (id === BlockType.WATER) return false;
    }
    return false;
  }
}
