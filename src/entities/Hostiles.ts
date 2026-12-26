import { localX, localZ } from '../core/RenderOrigin';
import { nearX, nearZ, deltaX, deltaZ, wrapX, wrapZ } from '../world/Torus';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Scene } from 'three';
import { FOLIAGE, IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { playSfx } from '../audio/SoundFx';
import { rayBox } from '../engine/rayBox';
import { VoxelBody } from '../engine/VoxelBody';
import { worldRandom } from '../core/Random';
import { nextEntityId } from './EntityIds';
import { blockLightOf, skyOf } from '../world/Lighting';
import type { World } from '../world/World';

/**
 * Nachtgegner: tauchen im Dunkeln auf, verfolgen den Spieler in Sichtweite und greifen an.
 * Zombie (Nahkampf, langsam), Spinne (schnell, schwach), Skelett (Fernangriff, hält Abstand),
 * Schleim (hüpft, teilt sich beim Tod in kleinere Schleime, nur in Höhlen).
 * Gegner werden nicht gespeichert.
 */
export type MonsterKind = 'zombie' | 'spider' | 'skeleton' | 'slime';

interface Box { w: number; h: number; d: number; y: number; z?: number }

interface MonsterSpec {
  hp: number;
  width: number;
  height: number;
  wander: number;
  chase: number;
  damage: number;
  /** Ab dieser Entfernung (horizontal, in Blöcken) wird der Spieler verfolgt. */
  sight: number;
  /** Reichweite des Nahkampfs (0 = kein Nahkampf). */
  reach: number;
  cooldown: number;
  /** Fernangriff: hält Abstand und schießt. */
  ranged?: boolean;
  /** Springt in diesem Abstand (Sekunden). */
  hopEvery?: number;
  body?: Box;
  head?: Box;
  bodyColor: number;
  headColor: number;
  eyes: boolean;
}

const MONSTERS: Record<Exclude<MonsterKind, 'slime'>, MonsterSpec> & { slime: MonsterSpec } = {
  zombie: {
    hp: 10, width: 0.6, height: 1.7, wander: 1, chase: 3, damage: 2, sight: 14, reach: 1.5, cooldown: 1,
    body: { w: 0.6, h: 0.9, d: 0.4, y: 0.45 }, head: { w: 0.44, h: 0.44, d: 0.44, y: 1.3 },
    bodyColor: 0x3a3450, headColor: 0x4a4260, eyes: true,
  },
  spider: {
    hp: 6, width: 0.9, height: 0.6, wander: 1.5, chase: 4.5, damage: 1, sight: 16, reach: 1.3, cooldown: 0.8,
    body: { w: 0.9, h: 0.4, d: 0.9, y: 0.3 }, head: { w: 0.5, h: 0.4, d: 0.5, y: 0.35, z: 0.6 },
    bodyColor: 0x2b1e1e, headColor: 0x3a2626, eyes: true,
  },
  skeleton: {
    hp: 8, width: 0.5, height: 1.9, wander: 0.9, chase: 2.2, damage: 2, sight: 16, reach: 0, cooldown: 2.2, ranged: true,
    body: { w: 0.45, h: 0.8, d: 0.3, y: 0.9 }, head: { w: 0.4, h: 0.4, d: 0.4, y: 1.5 },
    bodyColor: 0xd8d8d0, headColor: 0xe8e8e0, eyes: true,
  },
  slime: {
    hp: 6, width: 1, height: 1, wander: 1, chase: 2.2, damage: 1, sight: 12, reach: 1.1, cooldown: 1.2, hopEvery: 1.4,
    bodyColor: 0x6fd36f, headColor: 0x6fd36f, eyes: false,
  },
};

export const MONSTER_KINDS = Object.keys(MONSTERS) as MonsterKind[];

/** Höchstzahl gleichzeitig lebender Gegner. */
export const HOSTILE_CAP = 12;
/** Schaden eines Zombie-Angriffs in Gesundheitspunkten (zwei Punkte sind ein Herz). */
export const HOSTILE_DAMAGE = 2;
const GRAVITY = 28;
const TERMINAL = 40;
const JUMP = 7.5;
const CHASE_KNOCK = 5;
const STAGGER_SECONDS = 0.3;
const FLASH_SECONDS = 0.2;
/** Sekunden im Hellen, nach denen ein Gegner verschwindet (Schleime bleiben in Höhlen). */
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
/** Unter dieser Höhe (Blöcke) gelten Standflächen ohne Himmelslicht als Höhle. */
const CAVE_Y = 50;
const SLIME_CAVE_CHANCE = 0.3;
const SKELETON_MIN_RANGE = 3;
const SKELETON_KEEP_DISTANCE = 7;

/** Dunkel genug für Gegner? Das Blocklicht muss niedrig sein; das Himmelslicht zählt nur bei Nacht. */
export function isDark(packed: number, daylight: number): boolean {
  if (blockLightOf(packed) > DARK_LEVEL) return false;
  return skyOf(packed) <= DARK_LEVEL || daylight < NIGHT_DAYLIGHT;
}

/** Geometrie je Art (und Größe bei Schleimen), geteilt und nie entsorgt. */
interface Geo {
  body: BoxGeometry;
  head?: BoxGeometry;
  eyeL?: BoxGeometry;
  eyeR?: BoxGeometry;
}
const geos = new Map<string, Geo>();
let eyeMat: MeshBasicMaterial | null = null;
const getEyeMat = () => (eyeMat ??= new MeshBasicMaterial({ color: 0xff3030 }));

function geoFor(kind: MonsterKind, size: number): Geo {
  const key = kind === 'slime' ? `slime${size}` : kind;
  let g = geos.get(key);
  if (g) return g;
  const spec = MONSTERS[kind];
  if (kind === 'slime') {
    const s = 0.5 * size;
    g = { body: new BoxGeometry(s, s, s).translate(0, s / 2, 0) };
  } else {
    const b = spec.body!, h = spec.head!;
    g = {
      body: new BoxGeometry(b.w, b.h, b.d).translate(0, b.y, b.z ?? 0),
      head: new BoxGeometry(h.w, h.h, h.d).translate(0, h.y, h.z ?? 0),
    };
    if (spec.eyes) {
      // Augen auf der Vorderseite des Kopfes
      const ez = (h.z ?? 0) + h.d / 2 + 0.015, ey = h.y + 0.03;
      g.eyeL = new BoxGeometry(0.12, 0.07, 0.03).translate(-0.12, ey, ez);
      g.eyeR = new BoxGeometry(0.12, 0.07, 0.03).translate(0.12, ey, ez);
    }
  }
  geos.set(key, g);
  return g;
}

export class Hostile extends VoxelBody {
  readonly id = nextEntityId();
  readonly group = new Group();
  hp: number;
  readonly spec: MonsterSpec;
  /** Sekunden, die dieser Gegner schon im Hellen steht. */
  litSeconds = 0;
  private dir: [number, number] = [0, 0];
  private wandering = false;
  private wanderTimer = 1 + worldRandom.hostiles.next() * 3;
  private attackCooldown = 0;
  private hopTimer = 0;
  /** Ein Fernangriff ist fällig; der Manager holt ihn mit takeShot() ab. */
  private shot = false;
  private stagger = 0;
  private flash = 0;
  private bodyMat: MeshLambertMaterial;
  private headMat: MeshLambertMaterial;

  constructor(readonly kind: MonsterKind, x: number, y: number, z: number, readonly size = 1) {
    const spec = MONSTERS[kind];
    const s = kind === 'slime' ? 0.5 * size : spec.width;
    super(kind === 'slime' ? s : spec.width, kind === 'slime' ? s : spec.height);
    this.spec = spec;
    this.hp = kind === 'slime' ? 3 * size : spec.hp;
    this.pos = [x, y, z];
    this.snap();
    this.bodyMat = new MeshLambertMaterial({ color: spec.bodyColor });
    this.headMat = kind === 'slime' ? this.bodyMat : new MeshLambertMaterial({ color: spec.headColor });
    const g = geoFor(kind, size);
    this.group.add(new Mesh(g.body, this.bodyMat));
    if (g.head) this.group.add(new Mesh(g.head, this.headMat));
    if (g.eyeL && g.eyeR) this.group.add(new Mesh(g.eyeL, getEyeMat()), new Mesh(g.eyeR, getEyeMat()));
    this.syncGroup();
  }

  /** Schaden aus Richtung des Angreifers: der Gegner wird zurückgestoßen und blinkt rot. Gibt true zurück, wenn er tot ist. */
  hurt(amount: number, fromX: number, fromZ: number): boolean {
    this.hp -= amount;
    const dx = deltaX(fromX, this.pos[0]), dz = deltaZ(fromZ, this.pos[2]);
    const len = Math.hypot(dx, dz) || 1;
    this.dir = [dx / len, dz / len];
    this.stagger = STAGGER_SECONDS;
    this.flash = FLASH_SECONDS;
    this.bodyMat.emissive.setHex(0x880000);
    this.headMat.emissive.setHex(0x880000);
    return this.hp <= 0;
  }

  /** Bewegt den Gegner und prüft den Nahkampf. Gibt true zurück, wenn er in diesem Schritt zuschlägt. */
  update(dt: number, world: World, px: number, py: number, pz: number): boolean {
    this.beginTick();
    if (!world.isLoadedAt(this.pos[0], this.pos[2], this.pos[1])) return false;
    const s = this.spec;
    this.attackCooldown -= dt;
    this.stagger -= dt;
    if (this.flash > 0) {
      this.flash -= dt;
      if (this.flash <= 0) {
        this.bodyMat.emissive.setHex(0);
        this.headMat.emissive.setHex(0);
      }
    }

    const dx = deltaX(this.pos[0], px), dz = deltaZ(this.pos[2], pz);
    const dist = Math.hypot(dx, dz);
    let speed = 0;
    let melee = false;
    if (this.stagger > 0) {
      speed = CHASE_KNOCK;
    } else if (dist < s.sight) {
      if (dist > 1e-6) this.dir = [dx / dist, dz / dist];
      if (s.ranged) {
        // Hält Abstand: nähert sich bei Ferne, weicht bei Nähe zurück, schießt in Sichtweite
        if (dist > SKELETON_KEEP_DISTANCE) speed = s.chase;
        else if (dist < SKELETON_MIN_RANGE) speed = -s.chase;
        if (dist > SKELETON_MIN_RANGE && this.attackCooldown <= 0) {
          this.shot = true;
          this.attackCooldown = s.cooldown;
        }
      } else {
        speed = dist > s.reach * 0.7 ? s.chase : 0;
        if (s.reach > 0 && dist < s.reach && Math.abs(py - this.pos[1]) < 2 && this.attackCooldown <= 0) {
          melee = true;
          this.attackCooldown = s.cooldown;
        }
      }
    } else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) this.chooseWander();
      speed = this.wandering ? s.wander : 0;
    }

    const startX = this.pos[0], startZ = this.pos[2];
    this.vel[0] = this.dir[0] * speed;
    this.vel[2] = this.dir[1] * speed;
    this.vel[1] = Math.max(this.vel[1] - GRAVITY * dt, -TERMINAL);
    if (s.hopEvery && this.onGround && speed !== 0) {
      this.hopTimer -= dt;
      if (this.hopTimer <= 0) {
        this.vel[1] = JUMP * 0.9;
        this.hopTimer = s.hopEvery;
      }
    }
    this.sweep(dt, world);

    // Steckt der Gegner fest, springt er hoch; beim Umherirren wählt er eine neue Richtung
    if (speed > 0 && this.stagger <= 0) {
      const moved = Math.hypot(deltaX(startX, this.pos[0]), deltaZ(startZ, this.pos[2]));
      if (moved < speed * dt * 0.4) {
        if (this.onGround) this.vel[1] = JUMP;
        if (this.wandering) this.chooseWander();
      }
    }
    this.syncGroup();
    return melee;
  }

  /** Holt einen fälligen Fernangriff ab (einmal pro Schuss). */
  takeShot(): boolean {
    const s = this.shot;
    this.shot = false;
    return s;
  }

  /** Entfernt die eigenen Materialien, die Geometrie gehört allen Gegnern. */
  dispose(): void {
    this.bodyMat.dispose();
    if (this.headMat !== this.bodyMat) this.headMat.dispose();
  }

  private chooseWander(): void {
    this.wandering = worldRandom.hostiles.next() < 0.5;
    const a = worldRandom.hostiles.next() * Math.PI * 2;
    this.dir = [Math.cos(a), Math.sin(a)];
    this.wanderTimer = this.wandering ? 2 + worldRandom.hostiles.next() * 2 : 2 + worldRandom.hostiles.next() * 3;
  }

  /** Darstellung zwischen den Ticks; `alpha` siehe VoxelBody.renderPos. */
  syncGroup(alpha = 1): void {
    const [x, y, z] = this.renderPos(alpha);
    this.group.position.set(localX(x), y, localZ(z));
    this.group.rotation.y = Math.atan2(this.dir[0], this.dir[1]);
  }
}

export interface RayHostile {
  hostile: Hostile;
  dist: number;
}

export interface HostileHooks {
  /** Ein Gegner trifft den Spieler; `amount` ist der Schaden in Gesundheitspunkten. */
  onHitPlayer(amount: number): void;
  /** Ein Gegner ist gestorben (für Drops). */
  onKill?(kind: MonsterKind, x: number, y: number, z: number): void;
}

/** Verwaltung aller Gegner: Spawn in der Nähe des Spielers, Verschwinden, Treffer. */
export class Hostiles {
  readonly list: Hostile[] = [];
  private spawnTimer = SPAWN_EVERY;

  constructor(private scene: Scene, private world: World, private hooks: HostileHooks) {}

  add(kind: MonsterKind, x: number, y: number, z: number, size = 1): Hostile {
    const h = new Hostile(kind, x, y, z, size);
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

  /** Darstellung jedes Bild, `alpha` ist der Fortschritt zum nächsten Tick. */
  render(alpha: number): void {
    for (const h of this.list) h.syncGroup(alpha);
  }

  /** Ist ein Gegner im Umkreis (horizontal) um den Punkt? */
  nearby(px: number, pz: number, radius: number): boolean {
    return this.list.some((h) => Math.hypot(deltaX(px, h.pos[0]), deltaZ(pz, h.pos[2])) <= radius);
  }

  /**
   * Ein Tick: spawnt, bewegt und entfernt Gegner. `enabled` false (Kreativmodus) entfernt alle.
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
      for (let i = 0; i < SPAWN_TRIES && this.list.length < HOSTILE_CAP; i++) this.trySpawn(px, pz, viewDistance, daylight, py);
    }
    for (const h of [...this.list]) {
      if (Math.hypot(deltaX(px, h.pos[0]), deltaZ(pz, h.pos[2])) > DESPAWN_DISTANCE) {
        this.remove(h);
        continue;
      }
      // Im Hellen verschwindet ein Gegner nach kurzer Zeit (Licht vertreibt ihn); Schleime bleiben in Höhlen
      const light = this.world.lightAt(Math.floor(h.pos[0]), Math.floor(h.pos[1] + 1), Math.floor(h.pos[2]));
      if (h.kind !== 'slime' && light !== null && !isDark(light, daylight)) {
        h.litSeconds += dt;
        if (h.litSeconds >= LIT_DESPAWN_SECONDS) {
          this.remove(h);
          continue;
        }
      } else {
        h.litSeconds = 0;
      }
      if (h.update(dt, this.world, px, py, pz)) this.hooks.onHitPlayer(h.spec.damage);
      if (h.takeShot() && this.lineOfSight(h, px, py, pz)) {
        playSfx('place');
        this.hooks.onHitPlayer(h.spec.damage);
      }
    }
  }

  /** Freie Sicht vom Skelett zum Spieler: kein fester Block dazwischen. */
  private lineOfSight(h: Hostile, px: number, py: number, pz: number): boolean {
    const ox = h.pos[0], oy = h.pos[1] + h.height * 0.8, oz = h.pos[2];
    const tx = nearX(ox, px), ty = py + 1.2, tz = nearZ(oz, pz);
    const len = Math.hypot(tx - ox, ty - oy, tz - oz);
    const steps = Math.ceil(len / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = Math.floor(ox + (tx - ox) * t), y = Math.floor(oy + (ty - oy) * t), z = Math.floor(oz + (tz - oz) * t);
      if (IS_SOLID[this.world.getBlock(x, y, z)]) return false;
    }
    return true;
  }

  /** Nächster Gegner, den der Strahl innerhalb der Reichweite trifft. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): RayHostile | null {
    let best: RayHostile | null = null;
    for (const h of this.list) {
      const hw = h.width / 2;
      const dist = rayBox(
        [ox, oy, oz], [dx, dy, dz],
        [nearX(ox, h.pos[0]) - hw, h.pos[1], nearZ(oz, h.pos[2]) - hw], [nearX(ox, h.pos[0]) + hw, h.pos[1] + h.height, nearZ(oz, h.pos[2]) + hw],
        maxDist,
      );
      if (dist !== null && (!best || dist < best.dist)) best = { hostile: h, dist };
    }
    return best;
  }

  /** Schlag auf einen Gegner. Bei Tod: Entfernen, Geräusch, Drop; Schleime teilen sich. Gibt true zurück, wenn er tot ist. */
  attack(h: Hostile, damage: number, fromX: number, fromZ: number): boolean {
    const dead = h.hurt(damage, fromX, fromZ);
    if (dead) {
      const { kind, size } = h;
      const [x, y, z] = h.pos;
      this.remove(h);
      playSfx('pop');
      if (kind === 'slime' && size > 1) {
        // Ein großer Schleim zerfällt in zwei kleine
        this.add('slime', x + 0.4, y, z, size - 1);
        this.add('slime', x - 0.4, y, z, size - 1);
      }
      this.hooks.onKill?.(kind, x, y, z);
    } else {
      playSfx('hit');
    }
    return dead;
  }

  /** Ein Spawnversuch: zufällige Stelle im Umkreis, eine freie Standfläche in der Säule (auch Höhlenböden). */
  private trySpawn(px: number, pz: number, viewDistance: number, daylight: number, py: number): void {
    const maxR = Math.min(viewDistance * 16 * 0.7, SPAWN_MAX);
    if (maxR <= SPAWN_MIN) return;
    const a = worldRandom.hostiles.next() * Math.PI * 2;
    const r = SPAWN_MIN + worldRandom.hostiles.next() * (maxR - SPAWN_MIN);
    const x = wrapX(Math.floor(px + Math.cos(a) * r)), z = wrapZ(Math.floor(pz + Math.sin(a) * r));
    if (!this.world.isLoadedAt(x, z, py)) return;
    // Gleichmäßig eine von mehreren möglichen Standflächen wählen (Reservoir-Auswahl mit einem Element)
    let found = -Infinity, seen = 0;
    const [low, high] = this.world.scanRange(x, z, py);
    for (let y = low; y < high - 1; y++) {
      const id = this.world.getBlock(x, y, z);
      if (!IS_SOLID[id] || FOLIAGE.has(id)) continue;
      if (this.world.getBlock(x, y + 1, z) !== BlockType.AIR || this.world.getBlock(x, y + 2, z) !== BlockType.AIR) continue;
      seen++;
      if (worldRandom.hostiles.next() * seen < 1) found = y;
    }
    if (found === -Infinity) return;
    const light = this.world.lightAt(x, found + 1, z);
    if (light === null) return;
    // Höhle: tief und ohne Himmelslicht. Dort erscheinen auch Schleime, unabhängig von der Tageszeit.
    const cave = found < CAVE_Y && skyOf(light) === 0;
    if (cave && worldRandom.hostiles.next() < SLIME_CAVE_CHANCE) {
      this.add('slime', x + 0.5, found + 1, z + 0.5, 2);
      return;
    }
    if (!isDark(light, daylight)) return;
    const pool: MonsterKind[] = cave ? ['zombie', 'spider', 'skeleton'] : ['zombie', 'spider'];
    this.add(pool[Math.floor(worldRandom.hostiles.next() * pool.length)], x + 0.5, found + 1, z + 0.5);
  }
}
