import { localX, localZ } from '../core/RenderOrigin';
import { BoxGeometry, Mesh, MeshLambertMaterial, Scene } from 'three';
import { IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import type { World } from '../world/World';
import { nextEntityId } from './EntityIds';
import { blockKey } from '../blocks/BlockRegistry';
import { blockIdForKey } from '../persistence/chunkCodec';
import type { SavedFalling } from '../persistence/SaveStore';

/** Sekunden, die ein Block braucht, um eine Zelle tiefer zu fallen. */
export const FALL_STEP = 0.07;

interface Falling {
  /** Stabile Entity-ID, siehe EntityIds. `blockId` ist der Block selbst. */
  eid: number;
  blockId: number;
  x: number;
  y: number;
  z: number;
  timer: number;
  mesh: Mesh | null;
}

/**
 * Fallende Blöcke (F18): Eingestürzte Blöcke fallen zellenweise durch Luft und Wasser.
 * Landen sie auf einem massiven Block, werden sie wieder ein Block im Gitter, über die Command-Schicht.
 * Kollision mit Spieler und Blöcken kommt später.
 */
export class FallingBlocks {
  private items: Falling[] = [];
  private materials = new Map<number, MeshLambertMaterial>();
  private geometry = new BoxGeometry(0.98, 0.98, 0.98);

  constructor(
    private scene: Scene | null,
    private world: World,
    private colorOf: (id: number) => number = () => 0x9a8a6a,
    /** Ein Block, der beim Landen verdrängt wird (z. B. eine Fackel), wird hier gemeldet, damit er nicht verschwindet. */
    private onDisplaced: (id: number, x: number, y: number, z: number) => void = () => {},
  ) {}

  get count(): number {
    return this.items.length;
  }

  spawn(id: number, x: number, y: number, z: number): void {
    let mesh: Mesh | null = null;
    if (this.scene) {
      mesh = new Mesh(this.geometry, this.materialFor(id));
      this.scene.add(mesh);
    }
    // timer = FALL_STEP: der Block startet in seiner Zelle, der erste Schritt folgt im nächsten Update
    const f: Falling = { eid: nextEntityId(), blockId: id, x, y, z, timer: FALL_STEP, mesh };
    this.items.push(f);
    this.placeMesh(f);
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i];
      f.timer += dt;
      if (f.timer >= FALL_STEP) {
        if (!this.hasChunk(f.x, f.z)) {
          // Chunk nicht geladen: warten, damit der Block nicht verloren geht
          f.timer = FALL_STEP;
          this.placeMesh(f);
          continue;
        }
        if (this.canFallFrom(f)) {
          f.y -= 1;
          f.timer -= FALL_STEP;
        } else {
          this.land(f);
          this.items.splice(i, 1);
          continue;
        }
      }
      this.placeMesh(f);
    }
  }

  /** Stand zum Speichern (B10). */
  snapshot(): SavedFalling[] {
    return this.items.map((f) => ({ block: blockKey(f.blockId), x: f.x, y: f.y, z: f.z }));
  }

  restore(saved: SavedFalling[]): void {
    for (const s of saved) {
      const id = blockIdForKey(s.block);
      if (id !== undefined) this.spawn(id, s.x, s.y, s.z);
    }
  }

  /** Entfernt alle fallenden Blöcke aus der Szene. */
  clear(): void {
    for (const f of this.items) if (f.mesh && this.scene) this.scene.remove(f.mesh);
    this.items = [];
  }

  /** Nur ein fertig erzeugter Chunk zählt. Ein Chunk im Aufbau hat noch keine Blöcke. */
  private hasChunk(x: number, z: number): boolean {
    const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    return !!c && c.state === 'ready' && !!c.blocks && !c.locked;
  }

  /** Darf der Block eine Zelle tiefer fallen? Ja über Luft und Wasser, nein auf massivem Block oder am Boden. */
  private canFallFrom(f: Falling): boolean {
    if (f.y <= 0) return false;
    const below = f.y - 1;
    return IS_SOLID[this.world.getBlock(f.x, below, f.z)] === 0;
  }

  /** Setzt den Block in das Gitter. Ist die Zelle inzwischen belegt, landet er eine Zelle darüber. */
  private land(f: Falling): void {
    let y = f.y;
    while (y < CHUNK_HEIGHT - 1 && IS_SOLID[this.world.getBlock(f.x, y, f.z)] === 1) y++;
    // Nicht massive Blöcke (Fackel, Wasser) an der Landestelle werden ersetzt: sie melden sich vorher
    const displaced = this.world.getBlock(f.x, y, f.z);
    if (displaced !== BlockType.AIR) this.onDisplaced(displaced, f.x, y, f.z);
    this.world.applyCommand({ kind: 'setBlock', x: f.x, y, z: f.z, id: f.blockId });
    if (f.mesh && this.scene) this.scene.remove(f.mesh);
  }

  private placeMesh(f: Falling): void {
    if (!f.mesh) return;
    // Zwischen zwei Zellen gleitet der Block sichtbar nach unten
    const t = Math.min(f.timer / FALL_STEP, 1);
    f.mesh.position.set(localX(f.x + 0.5), f.y + 0.5 + (1 - t), localZ(f.z + 0.5));
  }

  private materialFor(id: number): MeshLambertMaterial {
    let m = this.materials.get(id);
    if (!m) {
      m = new MeshLambertMaterial({ color: this.colorOf(id) });
      this.materials.set(id, m);
    }
    return m;
  }
}
