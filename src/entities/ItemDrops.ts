import { localX, localZ } from '../core/RenderOrigin';
import { deltaX, deltaZ, wrapX, wrapZ } from '../world/Torus';
import { BoxGeometry, DataTexture, Mesh, MeshLambertMaterial, NearestFilter, Scene } from 'three';
import { BlockRegistry, isPlaceable } from '../blocks/BlockRegistry';
import { generateTile, TILE_SIZE } from '../blocks/TextureAtlas';
import { VoxelBody } from '../engine/VoxelBody';
import { ItemContainer } from '../inventory/ItemContainer';
import { hasItem, item, type ItemStack } from '../items/Items';
import type { World } from '../world/World';
import { nextEntityId } from './EntityIds';
import { TICK_S } from '../core/Ticks';
import type { SavedDrop } from '../persistence/SaveStore';

/**
 * Gegenstände in der Welt: abgebaute Blöcke lassen Items fallen, die sich drehen und beim Darüberlaufen
 * aufgesammelt werden. Sie fallen mit Schwerkraft und Kollision. Nach `DROP_LIFETIME` Sekunden verschwinden
 * sie. Gegenstände werden mit der Welt gespeichert.
 */
export const DROP_LIFETIME = 120;
const SIZE = 0.25;
const GRAVITY = 28;
const TERMINAL = 40;
/** Abstand (in Blöcken) zur Brust, ab dem man einen Gegenstand aufnimmt. */
const PICKUP_RANGE = 1.3;
/** Bremsung auf dem Boden, je Sekunde. */
const FRICTION = 8;

interface Drop {
  /** Stabile ID, siehe EntityIds. */
  id: number;
  body: VoxelBody;
  stack: ItemStack;
  mesh: Mesh;
  age: number;
  /** Sekunden, bis man diesen Gegenstand wieder aufnehmen darf. */
  delay: number;
}

const geometry = new BoxGeometry(SIZE, SIZE, SIZE);
const materials = new Map<string, MeshLambertMaterial>();

/** Blöcke zeigen ihre Kachel, alle anderen Items eine Farbe. Je Item wird nur einmal ein Material angelegt. */
function materialFor(key: string): MeshLambertMaterial {
  let m = materials.get(key);
  if (m) return m;
  const def = item(key);
  if (def.placesBlock !== undefined && isPlaceable(def.placesBlock)) {
    const tex = new DataTexture(new Uint8Array(generateTile(BlockRegistry.get(def.placesBlock).tiles.side)), TILE_SIZE, TILE_SIZE);
    tex.magFilter = NearestFilter;
    tex.minFilter = NearestFilter;
    tex.needsUpdate = true;
    m = new MeshLambertMaterial({ map: tex });
  } else {
    m = new MeshLambertMaterial({ color: def.color || '#cccccc' });
  }
  materials.set(key, m);
  return m;
}

export class ItemDrops {
  readonly list: Drop[] = [];

  constructor(private scene: Scene, private world: World) {}

  /** Legt einen Stapel in die Welt. `velocity` gibt den Anfangsschwung, `delay` die Wartezeit bis zum Aufnehmen. */
  spawn(stack: ItemStack, x: number, y: number, z: number, velocity: [number, number, number] = [0, 0, 0], delay = 0.5): void {
    if (!hasItem(stack.key)) return;
    const body = new VoxelBody(SIZE, SIZE);
    body.pos = [wrapX(x), y, wrapZ(z)];
    body.vel = [...velocity];
    body.snap();
    const mesh = new Mesh(geometry, materialFor(stack.key));
    this.scene.add(mesh);
    this.list.push({ id: nextEntityId(), body, stack: { ...stack }, mesh, age: 0, delay });
  }

  /**
   * Bewegt die Gegenstände und nimmt sie auf, wenn der Spieler nah genug ist. Passt ein Stapel nur
   * teilweise ins Inventar, bleibt der Rest liegen.
   */
  update(dt: number, px: number, py: number, pz: number, inv: ItemContainer): void {
    for (const d of [...this.list]) {
      d.age += dt;
      d.delay -= dt;
      if (d.age >= DROP_LIFETIME) {
        this.remove(d);
        continue;
      }
      const b = d.body;
      b.beginTick();
      if (this.world.isLoadedAt(b.pos[0], b.pos[2], b.pos[1])) {
        b.vel[1] = Math.max(b.vel[1] - GRAVITY * dt, -TERMINAL);
        if (b.onGround) {
          const f = Math.max(0, 1 - FRICTION * dt);
          b.vel[0] *= f;
          b.vel[2] *= f;
        }
        b.sweep(dt, this.world);
      }

      if (d.delay > 0) continue;
      const dx = deltaX(px, b.pos[0]), dy = b.pos[1] + SIZE / 2 - (py + 0.9), dz = deltaZ(pz, b.pos[2]);
      if (dx * dx + dy * dy + dz * dz > PICKUP_RANGE * PICKUP_RANGE) continue;
      const rest = inv.add({ ...d.stack });
      if (rest) d.stack = rest;
      else this.remove(d);
    }
  }

  /** Darstellung jedes Bild: Position zwischen den Ticks, Schweben und Drehung laufen weiter. */
  render(alpha: number): void {
    for (const d of this.list) {
      const [x, y, z] = d.body.renderPos(alpha);
      const t = d.age + alpha * TICK_S;
      d.mesh.position.set(localX(x), y + SIZE / 2 + 0.05 * Math.sin(t * 3), localZ(z));
      d.mesh.rotation.y = t * 2;
    }
  }

  /** Stand zum Speichern (B10). */
  snapshot(): SavedDrop[] {
    return this.list.map((d) => ({ stack: { ...d.stack }, x: d.body.pos[0], y: d.body.pos[1], z: d.body.pos[2], age: d.age }));
  }

  restore(saved: SavedDrop[]): void {
    for (const s of saved) {
      const before = this.list.length;
      this.spawn(s.stack, s.x, s.y, s.z);
      if (this.list.length > before) this.list[before].age = s.age;
    }
  }

  clear(): void {
    for (const d of [...this.list]) this.remove(d);
  }

  private remove(d: Drop): void {
    const i = this.list.indexOf(d);
    if (i >= 0) this.list.splice(i, 1);
    this.scene.remove(d.mesh);
  }
}
