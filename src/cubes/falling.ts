/** Eingestürzte Blöcke: sie fallen Zelle für Zelle durch Luft und Wasser und werden unten wieder Blöcke. */
import { IS_SOLID } from '../blocks/BlockRegistry';
import { FALL_STEP } from '../entities/FallingBlocks';

export interface FallingBlock {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface Ground {
  /** Geladen: sonst wartet der Block, damit er nicht verloren geht. */
  isKnown(x: number, y: number, z: number): boolean;
  getBlock(x: number, y: number, z: number): number;
}

export class Falling {
  private items: (FallingBlock & { timer: number })[] = [];

  get count(): number {
    return this.items.length;
  }

  add(blocks: FallingBlock[]): void {
    for (const { id, x, y, z } of blocks) this.items.push({ id, x, y, z, timer: 0 });
  }

  /** Stand zum Speichern und Zeichnen; `t` ist der Anteil des Wegs zur nächsten Zelle. */
  list(): (FallingBlock & { t: number })[] {
    return this.items.map(({ id, x, y, z, timer }) => ({ id, x, y, z, t: Math.min(1, timer / FALL_STEP) }));
  }

  /** Liefert die Blöcke, die jetzt gelandet sind, mit ihrem Platz. Sie müssen dort eingetragen werden. */
  update(dt: number, ground: Ground): FallingBlock[] {
    const landed: FallingBlock[] = [];
    const taken = new Set<string>();
    const solid = (x: number, y: number, z: number) => taken.has(`${x},${y},${z}`) || IS_SOLID[ground.getBlock(x, y, z)] === 1;
    // Von unten nach oben, damit ein Stapel nicht ineinander landet
    this.items.sort((a, b) => a.y - b.y);
    this.items = this.items.filter((f) => {
      f.timer += Math.min(dt, FALL_STEP);
      if (f.timer < FALL_STEP) return true;
      f.timer -= FALL_STEP;
      if (!ground.isKnown(f.x, f.y - 1, f.z)) return true;
      if (!solid(f.x, f.y - 1, f.z)) {
        f.y -= 1;
        return true;
      }
      let y = f.y;
      while (solid(f.x, y, f.z)) y++;
      taken.add(`${f.x},${y},${f.z}`);
      landed.push({ id: f.id, x: f.x, y, z: f.z });
      return false;
    });
    return landed;
  }
}
