import { IS_SOLID, BlockRegistry } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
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
const HALF = PLAYER_WIDTH / 2;
const EPS = 1e-4;
const GRAVITY = 28;
const JUMP_SPEED = 8.8;
const TERMINAL = 50;

/** Aufrechte AABB, Bewegung achsenweise gegen die Voxel-Daten. */
export class Player {
  pos = [0, 80, 0];
  vel = [0, 0, 0];
  yaw = 0;
  pitch = 0;
  onGround = false;
  flying = false;
  inWater = false;
  sneaking = false;

  get eyeHeight() { return this.sneaking ? 1.37 : 1.62; }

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

    // Teilschritte, damit schnelle Bewegung keine Blöcke überspringt
    const maxDisp = Math.max(Math.abs(this.vel[0]), Math.abs(this.vel[1]), Math.abs(this.vel[2])) * dt;
    const steps = Math.max(1, Math.ceil(maxDisp / 0.4));
    const sdt = dt / steps;
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      this.moveAxis(0, this.vel[0] * sdt, world);
      this.moveAxis(2, this.vel[2] * sdt, world);
      this.moveAxis(1, this.vel[1] * sdt, world);
    }
    if (this.pos[1] < -64) { this.pos[1] = 100; this.vel[1] = 0; } // Sicherheitsnetz
  }

  collides(world: World): boolean {
    return this.overlapsSolid(world, this.pos[0], this.pos[1], this.pos[2]);
  }

  private overlapsSolid(world: World, px: number, py: number, pz: number): boolean {
    for (let x = Math.floor(px - HALF); x <= Math.floor(px + HALF - 1e-6); x++)
      for (let y = Math.floor(py); y <= Math.floor(py + PLAYER_HEIGHT - 1e-6); y++)
        for (let z = Math.floor(pz - HALF); z <= Math.floor(pz + HALF - 1e-6); z++)
          if (IS_SOLID[world.getBlock(x, y, z)]) return true;
    return false;
  }

  private moveAxis(axis: 0 | 1 | 2, delta: number, world: World): void {
    if (delta === 0) return;
    this.pos[axis] += delta;
    const [px, py, pz] = this.pos;
    const x0 = Math.floor(px - HALF), x1 = Math.floor(px + HALF - 1e-6);
    const y0 = Math.floor(py), y1 = Math.floor(py + PLAYER_HEIGHT - 1e-6);
    const z0 = Math.floor(pz - HALF), z1 = Math.floor(pz + HALF - 1e-6);
    let hit = false;
    let limit = delta > 0 ? Infinity : -Infinity;
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (!IS_SOLID[world.getBlock(x, y, z)]) continue;
          hit = true;
          const b = axis === 0 ? x : axis === 1 ? y : z;
          const ext = axis === 1 ? PLAYER_HEIGHT : HALF;
          if (delta > 0) limit = Math.min(limit, b - ext - EPS);
          else limit = Math.max(limit, b + 1 + (axis === 1 ? 0 : HALF) + EPS);
        }
      }
    }
    if (hit) {
      this.pos[axis] = limit;
      this.vel[axis] = 0;
      if (axis === 1 && delta < 0) this.onGround = true;
    }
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

  /** Würde ein Block an dieser Position den Spieler überlappen? */
  intersectsBlock(bx: number, by: number, bz: number): boolean {
    const [px, py, pz] = this.pos;
    return px + HALF > bx && px - HALF < bx + 1 && py + PLAYER_HEIGHT > by && py < by + 1 && pz + HALF > bz && pz - HALF < bz + 1;
  }
}

void BlockRegistry;
