import { IS_SOLID } from '../blocks/BlockRegistry';
import type { World } from '../world/World';

const EPS = 1e-4;

/**
 * Aufrechte AABB mit Position am Fußpunkt (Mitte unten), Bewegung achsenweise gegen die Voxel-Daten.
 * Gemeinsame Basis für Spieler und Tiere. Die Aufrufer setzen Geschwindigkeit und Schwerkraft,
 * `sweep` bewegt den Körper mit Kollision.
 */
export class VoxelBody {
  pos: [number, number, number] = [0, 80, 0];
  vel: [number, number, number] = [0, 0, 0];
  onGround = false;

  constructor(readonly width: number, readonly height: number) {}

  protected get half(): number {
    return this.width / 2;
  }

  /** Bewegt den Körper um `vel * dt` in Teilschritten (höchstens 0,4 Blöcke), damit nichts übersprungen wird. */
  sweep(dt: number, world: World): void {
    const maxDisp = Math.max(Math.abs(this.vel[0]), Math.abs(this.vel[1]), Math.abs(this.vel[2])) * dt;
    const steps = Math.max(1, Math.ceil(maxDisp / 0.4));
    const sdt = dt / steps;
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      this.moveAxis(0, this.vel[0] * sdt, world);
      this.moveAxis(2, this.vel[2] * sdt, world);
      this.moveAxis(1, this.vel[1] * sdt, world);
    }
  }

  /** Überlappt der Körper an dieser Position einen festen Block? */
  overlapsSolid(world: World, px: number, py: number, pz: number): boolean {
    const h = this.half;
    for (let x = Math.floor(px - h); x <= Math.floor(px + h - 1e-6); x++)
      for (let y = Math.floor(py); y <= Math.floor(py + this.height - 1e-6); y++)
        for (let z = Math.floor(pz - h); z <= Math.floor(pz + h - 1e-6); z++)
          if (IS_SOLID[world.getBlock(x, y, z)]) return true;
    return false;
  }

  /** Würde ein Block an dieser Position den Körper überlappen? */
  intersectsBlock(bx: number, by: number, bz: number): boolean {
    const h = this.half;
    const [px, py, pz] = this.pos;
    return px + h > bx && px - h < bx + 1 && py + this.height > by && py < by + 1 && pz + h > bz && pz - h < bz + 1;
  }

  private moveAxis(axis: 0 | 1 | 2, delta: number, world: World): void {
    if (delta === 0) return;
    this.pos[axis] += delta;
    const h = this.half;
    const [px, py, pz] = this.pos;
    const x0 = Math.floor(px - h), x1 = Math.floor(px + h - 1e-6);
    const y0 = Math.floor(py), y1 = Math.floor(py + this.height - 1e-6);
    const z0 = Math.floor(pz - h), z1 = Math.floor(pz + h - 1e-6);
    let hit = false;
    let limit = delta > 0 ? Infinity : -Infinity;
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (!IS_SOLID[world.getBlock(x, y, z)]) continue;
          hit = true;
          const b = axis === 0 ? x : axis === 1 ? y : z;
          const ext = axis === 1 ? this.height : h;
          if (delta > 0) limit = Math.min(limit, b - ext - EPS);
          else limit = Math.max(limit, b + 1 + (axis === 1 ? 0 : h) + EPS);
        }
      }
    }
    if (hit) {
      this.pos[axis] = limit;
      this.vel[axis] = 0;
      if (axis === 1 && delta < 0) this.onGround = true;
    }
  }
}
