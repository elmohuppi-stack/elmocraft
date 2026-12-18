import { BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Scene } from 'three';
import { IS_SOLID, IS_TARGETABLE } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import type { InputManager } from '../engine/InputManager';
import type { Player } from '../player/Player';
import type { World } from '../world/World';
import { raycast, type RayHit } from './Raycast';

export const REACH = 6;

/** Abbauen (links) und Platzieren (rechts) auf Basis des DDA-Raycasts. */
export class InteractionSystem {
  target: RayHit | null = null;
  hotbar: BlockType[] = [BlockType.GRASS, BlockType.DIRT, BlockType.STONE, BlockType.SAND, BlockType.WOOD, BlockType.PLANKS, BlockType.GLASS, BlockType.LEAVES, BlockType.SNOW];
  selected = 0;
  onSelect: ((i: number) => void) | null = null;
  private highlight: LineSegments;
  private cooldown = 0;

  constructor(private world: World, private player: Player, scene: Scene) {
    const edges = new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004));
    this.highlight = new LineSegments(edges, new LineBasicMaterial({ color: 0x000000 }));
    this.highlight.visible = false;
    this.highlight.renderOrder = 2;
    scene.add(this.highlight);
  }

  /** Blickrichtung aus Yaw/Pitch. */
  private dir(): [number, number, number] {
    const { yaw, pitch } = this.player;
    return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  }

  update(dt: number, input: InputManager): void {
    const p = this.player;
    const [dx, dy, dz] = this.dir();
    this.target = raycast(
      (x, y, z) => IS_TARGETABLE[this.world.getBlock(x, y, z)] === 1,
      p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2], dx, dy, dz, REACH,
    );
    if (this.target) {
      this.highlight.visible = true;
      this.highlight.position.set(this.target.x + 0.5, this.target.y + 0.5, this.target.z + 0.5);
    } else this.highlight.visible = false;

    for (let i = 0; i < 9; i++) if (input.wasPressed(`Digit${i + 1}`)) this.select(i);
    if (input.wheel) this.select((this.selected + input.wheel + 9) % 9);

    this.cooldown -= dt;
    const t = this.target;
    if (!t) return;
    if (input.buttons.has(0) && this.cooldown <= 0) {
      if (this.world.getBlock(t.x, t.y, t.z) !== BlockType.BEDROCK) this.world.setBlock(t.x, t.y, t.z, BlockType.AIR);
      this.cooldown = 0.18;
    } else if (input.buttons.has(2) && this.cooldown <= 0) {
      this.tryPlace(t);
      this.cooldown = 0.2;
    } else if (input.buttons.has(1)) {
      // Mittlere Maustaste: Block aufnehmen
      const id = this.world.getBlock(t.x, t.y, t.z);
      const idx = this.hotbar.indexOf(id);
      if (idx >= 0) this.select(idx);
      else { this.hotbar[this.selected] = id; this.select(this.selected); }
    }
  }

  private tryPlace(t: RayHit): void {
    const bx = t.x + t.nx, by = t.y + t.ny, bz = t.z + t.nz;
    if (by < 0 || by > 127) return;
    const existing = this.world.getBlock(bx, by, bz);
    if (existing !== BlockType.AIR && existing !== BlockType.WATER) return;
    if (this.player.intersectsBlock(bx, by, bz) && IS_SOLID[this.hotbar[this.selected]]) return;
    this.world.setBlock(bx, by, bz, this.hotbar[this.selected]);
  }

  private select(i: number) {
    this.selected = i;
    this.onSelect?.(i);
  }
}
