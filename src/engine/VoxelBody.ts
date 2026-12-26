import { boxesFor, IS_SOLID, type Box } from '../blocks/BlockRegistry';
import type { World } from '../world/World';
import { deltaX, deltaZ, wrapX, wrapZ } from '../world/Torus';

const EPS = 1e-4;

/** Was ein Körper von der Welt wissen muss. */
export type Solids = Pick<World, 'getBlock' | 'getCellState'>;

const FULL: Box = [0, 0, 0, 1, 1, 1];
/** Teilboxen eines Blocks; ein Würfel, wenn keine angegeben sind. */
const boxesOf = (id: number, state = 0): Box[] => boxesFor(id, state) ?? [FULL];

/**
 * Aufrechte AABB mit Position am Fußpunkt (Mitte unten), Bewegung achsenweise gegen die Voxel-Daten.
 * Gemeinsame Basis für Spieler und Tiere. Die Aufrufer setzen Geschwindigkeit und Schwerkraft,
 * `sweep` bewegt den Körper mit Kollision.
 */
export class VoxelBody {
  pos: [number, number, number] = [0, 80, 0];
  vel: [number, number, number] = [0, 0, 0];
  onGround = false;
  /** Position am Anfang des letzten Ticks, für die Darstellung zwischen den Ticks. */
  private prev: [number, number, number] = [0, 80, 0];

  constructor(readonly width: number, readonly height: number) {}

  /** Merkt die Position vor dem Tick (Aufrufer: am Anfang jedes Ticks). */
  beginTick(): void {
    this.prev = [this.pos[0], this.pos[1], this.pos[2]];
  }

  /** Setzt die Darstellung ohne Zwischenschritt auf die aktuelle Position (nach Erzeugen oder Teleport). */
  snap(): void {
    this.beginTick();
  }

  /**
   * Position zwischen zwei Ticks: `alpha` 0 ist der letzte Tick, 1 der aktuelle. Auf dem Torus geht der
   * Weg über den kürzeren Umbruch, damit ein Körper an der Naht nicht quer durch die Welt gleitet.
   */
  renderPos(alpha: number): [number, number, number] {
    const [px, py, pz] = this.prev;
    const dx = deltaX(px, this.pos[0]);
    const dz = deltaZ(pz, this.pos[2]);
    return [px + dx * alpha, py + (this.pos[1] - py) * alpha, pz + dz * alpha];
  }

  protected get half(): number {
    return this.width / 2;
  }

  /** Bewegt den Körper um `vel * dt` in Teilschritten (höchstens 0,4 Blöcke), damit nichts übersprungen wird. */
  sweep(dt: number, world: Solids): void {
    const maxDisp = Math.max(Math.abs(this.vel[0]), Math.abs(this.vel[1]), Math.abs(this.vel[2])) * dt;
    const steps = Math.max(1, Math.ceil(maxDisp / 0.4));
    const sdt = dt / steps;
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      this.moveAxis(0, this.vel[0] * sdt, world);
      this.moveAxis(2, this.vel[2] * sdt, world);
      this.moveAxis(1, this.vel[1] * sdt, world);
    }
    this.wrap();
  }

  /** Auf dem Torus wiederholt sich die Welt in X und Z: die Position bleibt im Umfang. */
  protected wrap(): void {
    this.pos[0] = wrapX(this.pos[0]);
    this.pos[2] = wrapZ(this.pos[2]);
  }

  /** Überlappt der Körper an dieser Position einen festen Block? */
  overlapsSolid(world: Solids, px: number, py: number, pz: number): boolean {
    const h = this.half;
    for (let x = Math.floor(px - h); x <= Math.floor(px + h - 1e-6); x++)
      for (let y = Math.floor(py); y <= Math.floor(py + this.height - 1e-6); y++)
        for (let z = Math.floor(pz - h); z <= Math.floor(pz + h - 1e-6); z++) {
          const id = world.getBlock(x, y, z);
          if (!IS_SOLID[id]) continue;
          if (this.overlapsCell(x, y, z, id, world.getCellState(x, y, z), px, py, pz)) return true;
        }
    return false;
  }

  /** Überlappt der Körper an dieser Position den Block (Teilboxen werden einzeln geprüft)? */
  private overlapsCell(x: number, y: number, z: number, id: number, state: number, px: number, py: number, pz: number): boolean {
    const h = this.half;
    const eps = 1e-6;
    for (const b of boxesOf(id, state)) {
      if (px + h <= x + b[0] + eps || px - h >= x + b[3] - eps) continue;
      if (py + this.height <= y + b[1] + eps || py >= y + b[4] - eps) continue;
      if (pz + h <= z + b[2] + eps || pz - h >= z + b[5] - eps) continue;
      return true;
    }
    return false;
  }

  /** Würde ein Block an dieser Position den Körper überlappen? */
  intersectsBlock(bx: number, by: number, bz: number): boolean {
    const h = this.half;
    const [px, py, pz] = this.pos;
    return px + h > bx && px - h < bx + 1 && py + this.height > by && py < by + 1 && pz + h > bz && pz - h < bz + 1;
  }

  private moveAxis(axis: 0 | 1 | 2, delta: number, world: Solids): void {
    if (delta === 0) return;
    this.pos[axis] += delta;
    const h = this.half;
    const [px, py, pz] = this.pos;
    const x0 = Math.floor(px - h), x1 = Math.floor(px + h - 1e-6);
    const y0 = Math.floor(py), y1 = Math.floor(py + this.height - 1e-6);
    const z0 = Math.floor(pz - h), z1 = Math.floor(pz + h - 1e-6);
    let hit = false;
    let limit = delta > 0 ? Infinity : -Infinity;
    const ext = axis === 1 ? this.height : h;
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const id = world.getBlock(x, y, z);
          if (!IS_SOLID[id]) continue;
          // Nur die Teilboxen zählen, die der Körper an dieser Position tatsächlich berührt
          for (const bx of boxesOf(id, world.getCellState(x, y, z))) {
            if (px + h <= x + bx[0] + 1e-6 || px - h >= x + bx[3] - 1e-6) continue;
            if (py + this.height <= y + bx[1] + 1e-6 || py >= y + bx[4] - 1e-6) continue;
            if (pz + h <= z + bx[2] + 1e-6 || pz - h >= z + bx[5] - 1e-6) continue;
            hit = true;
            if (delta > 0) {
              const low = axis === 0 ? x + bx[0] : axis === 1 ? y + bx[1] : z + bx[2];
              limit = Math.min(limit, low - ext - EPS);
            } else {
              const high = axis === 0 ? x + bx[3] : axis === 1 ? y + bx[4] : z + bx[5];
              limit = Math.max(limit, high + (axis === 1 ? 0 : h) + EPS);
            }
          }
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
