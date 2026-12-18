import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Scene } from 'three';
import { IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { playSfx } from '../audio/SoundFx';
import { CHUNK_HEIGHT } from '../core/Config';
import { rayBox } from '../engine/rayBox';
import { VoxelBody } from '../engine/VoxelBody';
import { blockLightOf, skyOf } from '../world/Lighting';
import type { World } from '../world/World';

/**
 * Nachtgegner („Schleicher“): tauchen im Dunkeln auf, verfolgen den Spieler in Sichtweite und greifen
 * im Nahkampf an. Im Hellen verschwinden sie nach kurzer Zeit. Gegner werden nicht gespeichert.
 */

/** Höchstzahl gleichzeitig lebender Gegner. */
export const HOSTILE_CAP = 8;
/** Schaden eines Angriffs in Gesundheitspunkten (zwei Punkte sind ein Herz). */
export const HOSTILE_DAMAGE = 2;
const HP = 10;
const WIDTH = 0.6;
const HEIGHT = 1.7;
const GRAVITY = 28;
const TERMINAL = 40;
const JUMP = 7.5;
const WANDER_SPEED = 1;
const CHASE_SPEED = 3;
const KNOCK_SPEED = 5;
/** Ab dieser Entfernung (horizontal, in Blöcken) wird der Spieler verfolgt. */
const SIGHT = 14;
/** Reichweite des Nahkampfs. */
const REACH = 1.5;
const ATTACK_SECONDS = 1;
const STAGGER_SECONDS = 0.3;
const FLASH_SECONDS = 0.2;
/** Sekunden im Hellen, nach denen ein Gegner verschwindet. */
const LIT_DESPAWN_SECONDS = 4;
const DESPAWN_DISTANCE = 48;
const SPAWN_MIN = 10;
const SPAWN_MAX = 40;
const SPAWN_EVERY = 3;
const SPAWN_TRIES = 6;
/** Höchstes Licht (Himmel und Block), bei dem es als dunkel gilt. */
export const DARK_LEVEL = 7;
/** Unter diesem Tageslicht gilt auch eine offene Fläche unter freiem Himmel als dunkel. */
const NIGHT_DAYLIGHT = 0.35;

/** Dunkel genug für Gegner? Das Blocklicht muss niedrig sein; das Himmelslicht zählt nur bei Nacht. */
export function isDark(packed: number, daylight: number): boolean {
  if (blockLightOf(packed) > DARK_LEVEL) return false;
  return skyOf(packed) <= DARK_LEVEL || daylight < NIGHT_DAYLIGHT;
}

interface Shared {
  body: BoxGeometry;
  head: BoxGeometry;
  eyeL: BoxGeometry;
  eyeR: BoxGeometry;
  eyeMat: MeshBasicMaterial;
}
let shared: Shared | null = null;
/** Geometrie und Augen-Material werden von allen Gegnern geteilt und nie entsorgt. */
function sharedParts(): Shared {
  if (!shared) {
    shared = {
      body: new BoxGeometry(0.6, 0.9, 0.4).translate(0, 0.45, 0),
      head: new BoxGeometry(0.44, 0.44, 0.44).translate(0, 1.3, 0),
      eyeL: new BoxGeometry(0.12, 0.07, 0.03).translate(-0.12, 1.33, 0.235),
      eyeR: new BoxGeometry(0.12, 0.07, 0.03).translate(0.12, 1.33, 0.235),
      eyeMat: new MeshBasicMaterial({ color: 0xff3030 }),
    };
  }
  return shared;
}

export class Hostile extends VoxelBody {
  readonly group = new Group();
  hp = HP;
  /** Sekunden, die dieser Gegner schon im Hellen steht. */
  litSeconds = 0;
  private dir: [number, number] = [0, 0];
  private wandering = false;
  private wanderTimer = 1 + Math.random() * 3;
  private attackCooldown = 0;
  private stagger = 0;
  private flash = 0;
  private bodyMat = new MeshLambertMaterial({ color: 0x3a3450 });
  private headMat = new MeshLambertMaterial({ color: 0x4a4260 });

  constructor(x: number, y: number, z: number) {
    super(WIDTH, HEIGHT);
    this.pos = [x, y, z];
    const s = sharedParts();
    this.group.add(
      new Mesh(s.body, this.bodyMat),
      new Mesh(s.head, this.headMat),
      new Mesh(s.eyeL, s.eyeMat),
      new Mesh(s.eyeR, s.eyeMat),
    );
    this.syncGroup();
  }

  /** Schaden aus Richtung des Angreifers: der Gegner wird zurückgestoßen und blinkt rot. Gibt true zurück, wenn er tot ist. */
  hurt(amount: number, fromX: number, fromZ: number): boolean {
    this.hp -= amount;
    const dx = this.pos[0] - fromX, dz = this.pos[2] - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    this.dir = [dx / len, dz / len];
    this.stagger = STAGGER_SECONDS;
    this.flash = FLASH_SECONDS;
    this.bodyMat.emissive.setHex(0x880000);
    this.headMat.emissive.setHex(0x880000);
    return this.hp <= 0;
  }

  /** Bewegt den Gegner und prüft den Angriff. Gibt true zurück, wenn er in diesem Schritt zuschlägt. */
  update(dt: number, world: World, px: number, py: number, pz: number): boolean {
    if (!world.isLoadedAt(this.pos[0], this.pos[2])) return false;
    this.attackCooldown -= dt;
    this.stagger -= dt;
    if (this.flash > 0) {
      this.flash -= dt;
      if (this.flash <= 0) {
        this.bodyMat.emissive.setHex(0);
        this.headMat.emissive.setHex(0);
      }
    }

    const dx = px - this.pos[0], dz = pz - this.pos[2];
    const dist = Math.hypot(dx, dz);
    let speed = 0;
    let attacked = false;
    if (this.stagger > 0) {
      speed = KNOCK_SPEED;
    } else if (dist < SIGHT) {
      if (dist > 1e-6) this.dir = [dx / dist, dz / dist];
      speed = dist > REACH * 0.7 ? CHASE_SPEED : 0;
      if (dist < REACH && Math.abs(py - this.pos[1]) < 2 && this.attackCooldown <= 0) {
        attacked = true;
        this.attackCooldown = ATTACK_SECONDS;
      }
    } else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) this.chooseWander();
      speed = this.wandering ? WANDER_SPEED : 0;
    }

    const startX = this.pos[0], startZ = this.pos[2];
    this.vel[0] = this.dir[0] * speed;
    this.vel[2] = this.dir[1] * speed;
    this.vel[1] = Math.max(this.vel[1] - GRAVITY * dt, -TERMINAL);
    this.sweep(dt, world);

    // Steckt der Gegner fest, springt er hoch; beim Umherirren wählt er eine neue Richtung
    if (speed > 0 && this.stagger <= 0) {
      const moved = Math.hypot(this.pos[0] - startX, this.pos[2] - startZ);
      if (moved < speed * dt * 0.4) {
        if (this.onGround) this.vel[1] = JUMP;
        if (this.wandering) this.chooseWander();
      }
    }
    this.syncGroup();
    return attacked;
  }

  /** Entfernt die eigenen Materialien, die Geometrie gehört allen Gegnern. */
  dispose(): void {
    this.bodyMat.dispose();
    this.headMat.dispose();
  }

  private chooseWander(): void {
    this.wandering = Math.random() < 0.5;
    const a = Math.random() * Math.PI * 2;
    this.dir = [Math.cos(a), Math.sin(a)];
    this.wanderTimer = this.wandering ? 2 + Math.random() * 2 : 2 + Math.random() * 3;
  }

  private syncGroup(): void {
    this.group.position.set(this.pos[0], this.pos[1], this.pos[2]);
    this.group.rotation.y = Math.atan2(this.dir[0], this.dir[1]);
  }
}

export interface RayHostile {
  hostile: Hostile;
  dist: number;
}

export interface HostileHooks {
  /** Ein Gegner schlägt zu; `amount` ist der Schaden in Gesundheitspunkten. */
  onHitPlayer(amount: number): void;
}

/** Verwaltung aller Gegner: Spawn im Dunkeln in der Nähe des Spielers, Verschwinden, Treffer. */
export class Hostiles {
  readonly list: Hostile[] = [];
  private spawnTimer = SPAWN_EVERY;

  constructor(private scene: Scene, private world: World, private hooks: HostileHooks) {}

  add(x: number, y: number, z: number): Hostile {
    const h = new Hostile(x, y, z);
    this.list.push(h);
    this.scene.add(h.group);
    return h;
  }

  remove(h: Hostile): void {
    const i = this.list.indexOf(h);
    if (i >= 0) this.list.splice(i, 1);
    this.scene.remove(h.group);
    h.dispose();
  }

  clear(): void {
    for (const h of [...this.list]) this.remove(h);
  }

  /** Ist ein Gegner im Umkreis (horizontal) um den Punkt? */
  nearby(px: number, pz: number, radius: number): boolean {
    return this.list.some((h) => Math.hypot(h.pos[0] - px, h.pos[2] - pz) <= radius);
  }

  /**
   * Spawnt, bewegt und entfernt Gegner. `enabled` false (Kreativmodus) entfernt alle.
   * `daylight` kommt vom Tag-Nacht-Zyklus, `viewDistance` in Chunks begrenzt den Spawnradius.
   */
  update(dt: number, px: number, py: number, pz: number, viewDistance: number, daylight: number, enabled: boolean): void {
    if (!enabled) {
      this.clear();
      return;
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SPAWN_EVERY;
      for (let i = 0; i < SPAWN_TRIES && this.list.length < HOSTILE_CAP; i++) this.trySpawn(px, pz, viewDistance, daylight);
    }
    for (const h of [...this.list]) {
      if (Math.hypot(h.pos[0] - px, h.pos[2] - pz) > DESPAWN_DISTANCE) {
        this.remove(h);
        continue;
      }
      // Im Hellen verschwindet ein Gegner nach kurzer Zeit (Licht vertreibt ihn)
      const light = this.world.lightAt(Math.floor(h.pos[0]), Math.floor(h.pos[1] + 1), Math.floor(h.pos[2]));
      if (light !== null && !isDark(light, daylight)) {
        h.litSeconds += dt;
        if (h.litSeconds >= LIT_DESPAWN_SECONDS) {
          this.remove(h);
          continue;
        }
      } else {
        h.litSeconds = 0;
      }
      if (h.update(dt, this.world, px, py, pz)) this.hooks.onHitPlayer(HOSTILE_DAMAGE);
    }
  }

  /** Nächster Gegner, den der Strahl innerhalb der Reichweite trifft. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): RayHostile | null {
    let best: RayHostile | null = null;
    const hw = WIDTH / 2;
    for (const h of this.list) {
      const dist = rayBox(
        [ox, oy, oz], [dx, dy, dz],
        [h.pos[0] - hw, h.pos[1], h.pos[2] - hw], [h.pos[0] + hw, h.pos[1] + HEIGHT, h.pos[2] + hw],
        maxDist,
      );
      if (dist !== null && (!best || dist < best.dist)) best = { hostile: h, dist };
    }
    return best;
  }

  /** Schlag auf einen Gegner. Bei Tod: Entfernen und Geräusch. Gibt true zurück, wenn er tot ist. */
  attack(h: Hostile, damage: number, fromX: number, fromZ: number): boolean {
    const dead = h.hurt(damage, fromX, fromZ);
    if (dead) {
      this.remove(h);
      playSfx('pop');
    } else {
      playSfx('hit');
    }
    return dead;
  }

  /** Ein Spawnversuch: zufällige Stelle im Umkreis, eine freie Standfläche in der Säule (auch Höhlenböden), nur im Dunkeln. */
  private trySpawn(px: number, pz: number, viewDistance: number, daylight: number): void {
    const maxR = Math.min(viewDistance * 16 * 0.7, SPAWN_MAX);
    if (maxR <= SPAWN_MIN) return;
    const a = Math.random() * Math.PI * 2;
    const r = SPAWN_MIN + Math.random() * (maxR - SPAWN_MIN);
    const x = Math.floor(px + Math.cos(a) * r), z = Math.floor(pz + Math.sin(a) * r);
    if (!this.world.isLoadedAt(x, z)) return;
    // Gleichmäßig eine von mehreren möglichen Standflächen wählen (Reservoir-Auswahl mit einem Element)
    let found = -1, seen = 0;
    for (let y = 0; y < CHUNK_HEIGHT - 2; y++) {
      const id = this.world.getBlock(x, y, z);
      if (!IS_SOLID[id] || id === BlockType.LEAVES) continue;
      if (this.world.getBlock(x, y + 1, z) !== BlockType.AIR || this.world.getBlock(x, y + 2, z) !== BlockType.AIR) continue;
      seen++;
      if (Math.random() * seen < 1) found = y;
    }
    if (found < 0) return;
    const light = this.world.lightAt(x, found + 1, z);
    if (light === null || !isDark(light, daylight)) return;
    this.add(x + 0.5, found + 1, z + 0.5);
  }
}
