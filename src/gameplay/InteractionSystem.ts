import { localX, localZ } from '../core/RenderOrigin';
import { wrapX, wrapZ } from '../world/Torus';
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Scene } from 'three';
import { blockKey, DOOR_BIT_TOP, DOOR_BLOCK, DOOR_IDS, doorBitsForYaw, doorPartnerDy, doorState, IS_SOLID, IS_TARGETABLE, STAIR_BLOCK, stairStateFor, toggledDoorBits } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { playSfx } from '../audio/SoundFx';
import type { InputManager } from '../engine/InputManager';
import type { Animals } from '../entities/Animals';
import type { Hostiles } from '../entities/Hostiles';
import type { ItemContainer } from '../inventory/ItemContainer';
import { attackDamage, foodPoints, hasItem, item, makeStack, type ItemStack, type ToolProps } from '../items/Items';
import type { Player } from '../player/Player';
import { CHUNK_HEIGHT } from '../core/Config';
import { entityKindFor, stationFor } from '../world/BlockEntities';
import type { World } from '../world/World';
import { hitsBlockShape, raycast, type RayHit } from './Raycast';
import { breakTime, dropsFor, toolHint } from './Mining';

export const REACH = 6;
/** Die ersten Inventarplätze sind die Hotbar. */
export const HOTBAR_SIZE = 9;
/** Sekunden zwischen zwei Schlägen auf ein Tier. */
const ATTACK_SECONDS = 0.5;
/** Schaden eines Schlags mit bloßer Hand. */
const HAND_DAMAGE = 1;

export interface InteractionHooks {
  onSelect(i: number): void;
  /** Rechtsklick auf eine Werkbank, einen Ofen oder eine Truhe. */
  onStation(id: number, x: number, y: number, z: number): void;
  /** Rechtsklick auf ein Bett: Respawnpunkt setzen und, nachts, schlafen. */
  onBed(x: number, y: number, z: number): void;
  /** Ein Block ist abgebaut; `drops` sind die Items, die in die Welt fallen (leer im Kreativmodus). */
  onBroken(x: number, y: number, z: number, id: number, drops: ItemStack[]): void;
  /** Essen mit `points` Hunger-Punkten. false = man ist schon satt. */
  onEat(points: number): boolean;
  notify(text: string): void;
}

/** Abbauen (links halten), Platzieren und Öffnen (rechts) auf Basis des DDA-Raycasts. Schlägt Tiere. */
export class InteractionSystem {
  target: RayHit | null = null;
  selected = 0;
  /** Kreativmodus: Platzieren, Essen und Werkzeuge verbrauchen nichts, und Blöcke gibt es auf Abruf. */
  creative = false;
  private highlight: LineSegments;
  private cooldown = 0;
  private attackCooldown = 0;
  private breakKey = '';
  private progress = 0;
  private need = 0;
  /** Block, den der Spieler gerade abbauen will. Der Fortschritt läuft in `tick`. */
  private dig: [number, number, number] | null = null;
  /** `dig` hat noch keinen Tick gesehen, und ob die Taste schon wieder los ist (kurzer Klick). */
  private digFresh = false;
  private digReleased = false;

  constructor(
    private world: World,
    private player: Player,
    scene: Scene,
    private inv: ItemContainer,
    private hooks: InteractionHooks,
    private animals: Animals,
    private hostiles: Hostiles,
  ) {
    const edges = new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004));
    this.highlight = new LineSegments(edges, new LineBasicMaterial({ color: 0x000000 }));
    this.highlight.visible = false;
    this.highlight.renderOrder = 2;
    scene.add(this.highlight);
  }

  /** Anteil des laufenden Abbaus, 0 bis 1 (für die Fortschrittsanzeige). */
  get breakRatio(): number {
    return this.breakKey && Number.isFinite(this.need) && this.need > 0 ? Math.min(1, this.progress / this.need) : 0;
  }

  /** Stapel in der gewählten Hotbar-Zelle. */
  get held(): ItemStack | null {
    return this.inv.get(this.selected);
  }

  /** Blickrichtung aus Yaw/Pitch. */
  private dir(): [number, number, number] {
    const { yaw, pitch } = this.player;
    return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  }

  update(dt: number, input: InputManager): void {
    const p = this.player;
    const [dx, dy, dz] = this.dir();
    const eyeX = p.pos[0], eyeY = p.pos[1] + p.eyeHeight, eyeZ = p.pos[2];
    this.target = raycast(
      (x, y, z) => {
        const id = this.world.getBlock(x, y, z);
        return IS_TARGETABLE[id] === 1
          && hitsBlockShape(id, this.world.getCellState(x, y, z), eyeX, eyeY, eyeZ, dx, dy, dz, x, y, z);
      },
      eyeX, eyeY, eyeZ, dx, dy, dz, REACH,
    );
    if (this.target) {
      // Der Strahl kann über den Rand des Torus laufen: den Zielblock wieder in den Umfang bringen
      this.target.x = wrapX(this.target.x);
      this.target.z = wrapZ(this.target.z);
      this.highlight.visible = true;
      this.highlight.position.set(localX(this.target.x + 0.5), this.target.y + 0.5, localZ(this.target.z + 0.5));
    } else this.highlight.visible = false;

    for (let i = 0; i < HOTBAR_SIZE; i++) if (input.wasPressed(`Digit${i + 1}`)) this.select(i);
    if (input.wheel) this.select((this.selected + input.wheel + HOTBAR_SIZE) % HOTBAR_SIZE);

    this.cooldown -= dt;
    this.attackCooldown -= dt;

    // Ein Tier oder Gegner, der näher ist als der Block, hat Vorrang: draufschlagen statt abbauen
    const beast = this.animals.raycast(eyeX, eyeY, eyeZ, dx, dy, dz, REACH);
    const foe = this.hostiles.raycast(eyeX, eyeY, eyeZ, dx, dy, dz, REACH);
    const foeFirst = foe !== null && (beast === null || foe.dist <= beast.dist);
    const mobDist = foeFirst ? foe!.dist : (beast?.dist ?? Infinity);
    if (mobDist < (this.target?.dist ?? Infinity)) {
      this.resetBreak();
      if (input.buttons.has(0) && this.attackCooldown <= 0) {
        const damage = this.strike();
        if (foeFirst) this.hostiles.attack(foe!.hostile, damage, p.pos[0], p.pos[2]);
        else this.animals.attack(beast!.animal, damage, p.pos[0], p.pos[2]);
        this.attackCooldown = ATTACK_SECONDS;
      }
      return;
    }

    const t = this.target;
    if (!t) {
      this.resetBreak();
      return;
    }

    // Gesperrter Bereich (B9): nichts abbauen, öffnen oder setzen, sonst gehen Items verloren
    if (this.world.isLocked(t.x, t.z)) {
      this.resetBreak();
      if ((input.buttons.has(0) || input.buttons.has(2)) && this.cooldown <= 0) {
        this.hooks.notify('Dieser Bereich ist gesperrt: sein Spielstand ist nicht lesbar');
        this.cooldown = 1;
      }
      return;
    }

    if (input.buttons.has(0)) {
      if (!this.dig) this.digFresh = true;
      this.dig = [t.x, t.y, t.z];
      this.digReleased = false;
    } else if (this.digFresh) {
      this.digReleased = true; // losgelassen, bevor ein Tick kam: dieser Klick zählt noch
    } else this.resetBreak();

    if (input.buttons.has(1)) {
      this.pick(this.world.getBlock(t.x, t.y, t.z));
    }
    if (input.buttons.has(2) && this.cooldown <= 0) {
      const id = this.world.getBlock(t.x, t.y, t.z);
      if (id === BlockType.BED) {
        this.hooks.onBed(t.x, t.y, t.z);
        this.cooldown = 0.3;
      } else if (stationFor(id) !== null) {
        this.hooks.onStation(id, t.x, t.y, t.z);
        this.cooldown = 0.3;
      } else if (DOOR_IDS.has(id)) {
        this.toggleDoor(t.x, t.y, t.z, id);
        playSfx('place');
        this.cooldown = 0.3;
      } else if (id === BlockType.CAMPFIRE && this.tryCook()) {
        this.cooldown = 0.3;
      } else if (this.tryEat()) {
        this.cooldown = 0.3;
      } else {
        this.tryPlace(t);
        this.cooldown = 0.2;
      }
    }
  }

  /** Ein fester Tick: der Abbau läuft damit unabhängig von der Bildrate (K19). */
  tick(dt: number): void {
    if (!this.dig) return;
    this.digFresh = false;
    this.mine(dt, ...this.dig);
    if (this.digReleased) this.resetBreak();
  }

  /** Keine Eingabe möglich (Menü, Inventar): nicht weiter abbauen. Der Fortschritt bleibt. */
  release(): void {
    this.dig = null;
    this.digFresh = false;
    this.digReleased = false;
  }

  /**
   * Schaden des nächsten Schlags: die Waffe in der Hand oder die bloße Hand. Eine Waffe nutzt sich
   * dabei ab und zerbricht bei null Haltbarkeit (nicht im Kreativmodus).
   */
  private strike(): number {
    const s = this.held;
    const damage = s ? attackDamage(s.key) : 0;
    if (!s || damage <= 0) return HAND_DAMAGE;
    if (!this.creative && s.durability !== undefined) {
      s.durability -= 1;
      if (s.durability <= 0) this.inv.set(this.selected, null);
    }
    return damage;
  }

  private toolProps(): ToolProps | null {
    const s = this.held;
    return s ? item(s.key).tool ?? null : null;
  }

  private resetBreak(): void {
    this.breakKey = '';
    this.progress = 0;
    this.release();
  }

  private mine(dt: number, x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    if (id === BlockType.AIR) return this.resetBreak(); // zwischen Bild und Tick verschwunden
    const key = `${x},${y},${z}`;
    if (key !== this.breakKey) {
      this.breakKey = key;
      this.progress = 0;
      // Zu schwaches Werkzeug: sofort sagen, was fehlt, statt stillen Fehlschlags (F17)
      if (!this.creative) {
        const hint = toolHint(id, this.toolProps());
        if (hint) this.hooks.notify(hint);
      }
    }
    this.need = breakTime(id, this.toolProps());
    if (!Number.isFinite(this.need)) return;
    this.progress += dt;
    // Kleine Toleranz: 0,05 s mehrfach addiert liegt sonst knapp unter der Abbauzeit
    if (this.progress >= this.need - 1e-9) this.breakBlock(x, y, z, id);
  }

  private breakBlock(x: number, y: number, z: number, id: number): void {
    const drops = dropsFor(id, this.toolProps());
    const e = this.world.entityAt(x, y, z);
    if (e) drops.push(...e.inv.contents());
    // Kreativ: Items gehen direkt ins Inventar, was nicht passt verschwindet. Sonst fallen sie in die Welt.
    if (this.creative) for (const d of drops) this.inv.add(d);

    const tool = this.held;
    if (!this.creative && tool && tool.durability !== undefined) {
      tool.durability -= 1;
      if (tool.durability <= 0) this.inv.set(this.selected, null);
    }
    // Die andere Hälfte einer Tür verschwindet mit; das Item kommt nur einmal
    const dy = doorPartnerDy(id, this.world.getCellState(x, y, z));
    if (dy !== 0 && doorPartnerDy(this.world.getBlock(x, y + dy, z), this.world.getCellState(x, y + dy, z)) === -dy) {
      this.world.applyCommand({ kind: 'setBlock', x, y: y + dy, z, id: BlockType.AIR });
    }
    this.world.applyCommand({ kind: 'setBlock', x, y, z, id: BlockType.AIR });
    this.hooks.onBroken(x, y, z, id, this.creative ? [] : drops);
    playSfx('break');
    this.resetBreak();
  }

  /** Schaltet eine Tür um: beide Hälften bekommen dieselbe neue Stellung. */
  private toggleDoor(x: number, y: number, z: number, id: number): void {
    if (!DOOR_IDS.has(id)) return;
    const bits = this.world.getCellState(x, y, z);
    const lowerY = doorState(bits).top ? y - 1 : y;
    const open = toggledDoorBits(bits) & ~DOOR_BIT_TOP;
    this.world.applyCommand({ kind: 'setBlock', x, y: lowerY, z, id: DOOR_BLOCK, state: open });
    this.world.applyCommand({ kind: 'setBlock', x, y: lowerY + 1, z, id: DOOR_BLOCK, state: open | DOOR_BIT_TOP });
  }

  private tryPlace(t: RayHit): void {
    const s = this.held;
    if (!s) return;
    const base = item(s.key).placesBlock;
    if (base === undefined) return;
    // Treppen richten sich nach der Blickrichtung
    const bx = t.x + t.nx, by = t.y + t.ny, bz = t.z + t.nz;
    // Eine Tür belegt zwei Blöcke: unten die Ausrichtung, oben dieselbe mit obere Hälfte
    const doorBits = doorBitsForYaw(this.player.yaw);
    const cells: [number, number, number, number, number][] = base === DOOR_BLOCK
      ? [[bx, by, bz, DOOR_BLOCK, doorBits], [bx, by + 1, bz, DOOR_BLOCK, doorBits | DOOR_BIT_TOP]]
      : [[bx, by, bz, base, base === STAIR_BLOCK ? stairStateFor(this.player.yaw) : 0]];
    for (const [cx, cy, cz, id] of cells) {
      if (cy < 0 || cy >= CHUNK_HEIGHT || this.world.isLocked(cx, cz)) return;
      const existing = this.world.getBlock(cx, cy, cz);
      if (existing !== BlockType.AIR && existing !== BlockType.WATER) return;
      if (this.player.intersectsBlock(cx, cy, cz) && IS_SOLID[id]) return;
    }
    for (const [cx, cy, cz, id, st] of cells) {
      this.world.applyCommand({ kind: 'setBlock', x: cx, y: cy, z: cz, id, state: st, entity: entityKindFor(id) });
    }
    if (!this.creative) this.inv.consume(this.selected, 1);
    playSfx('place');
  }

  /** Rechtsklick mit Essen in der Hand: essen. Gibt false zurück, wenn es kein Essen ist. */
  /** Rohes Fleisch über einem Lagerfeuer wird gebraten. */
  private tryCook(): boolean {
    const s = this.held;
    if (!s || s.key !== 'voxel:raw_meat') return false;
    this.inv.set(this.selected, makeStack('voxel:cooked_meat', s.count));
    playSfx('place');
    return true;
  }

  private tryEat(): boolean {
    const s = this.held;
    const points = s ? foodPoints(s.key) : 0;
    if (!s || points <= 0) return false;
    if (this.hooks.onEat(points)) {
      if (!this.creative) this.inv.consume(this.selected, 1);
      playSfx('eat');
    }
    return true;
  }

  /** Mittlere Maustaste: Block aus dem Inventar in die gewählte Hotbar-Zelle holen. */
  private pick(id: number): void {
    // Beide Türhälften gehören zum Item „Tür“
    const key = DOOR_IDS.has(id) ? 'voxel:door' : blockKey(id);
    let j = -1;
    for (let i = 0; i < this.inv.size; i++) {
      if (this.inv.get(i)?.key === key) {
        j = i;
        break;
      }
    }
    if (j < 0) {
      if (this.creative) this.giveCreative(key);
      return;
    }
    if (j < HOTBAR_SIZE) {
      this.select(j);
      return;
    }
    const sel = this.selected;
    const a = this.inv.get(sel);
    this.inv.set(sel, this.inv.get(j));
    this.inv.set(j, a);
    this.select(sel);
  }

  /**
   * Kreativ: Ein Block, der nicht im Inventar liegt, kommt als voller Stapel in die erste freie
   * Hotbar-Zelle, sonst ersetzt er die gewählte Zelle.
   */
  private giveCreative(key: string): void {
    if (!hasItem(key)) return;
    let slot = this.selected;
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      if (!this.inv.get(i)) {
        slot = i;
        break;
      }
    }
    this.inv.set(slot, makeStack(key, item(key).maxStack));
    this.select(slot);
  }

  private select(i: number) {
    this.selected = i;
    this.hooks.onSelect(i);
  }
}
