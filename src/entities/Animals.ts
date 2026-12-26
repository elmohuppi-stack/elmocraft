import { localX, localZ } from '../core/RenderOrigin';
import { nearX, nearZ, deltaX, deltaZ, wrapX, wrapZ } from '../world/Torus';
import { BoxGeometry, Color, Group, Mesh, MeshLambertMaterial, Scene } from 'three';
import { BlockType } from '../blocks/BlockTypes';
import { playSfx } from '../audio/SoundFx';
import { rayBox } from '../engine/rayBox';
import { VoxelBody } from '../engine/VoxelBody';
import { worldRandom } from '../core/Random';
import { nextEntityId } from './EntityIds';
import type { World } from '../world/World';

/**
 * Friedliche Tiere als Nahrungsquelle. Einfache Quader als Modell, Zustände: stehen, wandern, fliehen.
 * Tiere werden nicht gespeichert (siehe docs/DECISIONS.md, L5).
 */
export type AnimalKind = 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit';

interface Box { w: number; h: number; d: number; y: number; z?: number }

interface AnimalSpec {
  hp: number;
  width: number;
  height: number;
  skin: number;
  face: number;
  body: Box;
  head: Box;
  wander: number;
  flee: number;
  fleeSeconds: number;
  /** Auf welchem Untergrund die Art spawnt. */
  ground: readonly BlockType[];
}

const GRASS = [BlockType.GRASS] as const;

const KINDS: Record<AnimalKind, AnimalSpec> = {
  pig: {
    hp: 5, width: 0.8, height: 0.7, skin: 0xf2a7b0, face: 0xe58d99,
    body: { w: 0.8, h: 0.5, d: 0.75, y: 0.4 }, head: { w: 0.45, h: 0.4, d: 0.4, y: 0.5, z: 0.45 },
    wander: 1.1, flee: 4.2, fleeSeconds: 6, ground: GRASS,
  },
  sheep: {
    hp: 5, width: 0.8, height: 0.7, skin: 0xf2f2ee, face: 0x3a3a3a,
    body: { w: 0.8, h: 0.5, d: 0.75, y: 0.4 }, head: { w: 0.45, h: 0.4, d: 0.4, y: 0.5, z: 0.45 },
    wander: 1.1, flee: 4.2, fleeSeconds: 6, ground: GRASS,
  },
  cow: {
    hp: 10, width: 0.9, height: 0.9, skin: 0xf4f4f0, face: 0x6b4a2e,
    body: { w: 0.9, h: 0.8, d: 1.2, y: 0.55 }, head: { w: 0.5, h: 0.5, d: 0.5, y: 0.75, z: 0.6 },
    wander: 0.8, flee: 2.6, fleeSeconds: 5, ground: GRASS,
  },
  chicken: {
    hp: 3, width: 0.4, height: 0.6, skin: 0xffffff, face: 0xf5c542,
    body: { w: 0.4, h: 0.35, d: 0.5, y: 0.35 }, head: { w: 0.28, h: 0.3, d: 0.28, y: 0.55, z: 0.2 },
    wander: 1.4, flee: 3.4, fleeSeconds: 4, ground: GRASS,
  },
  rabbit: {
    hp: 3, width: 0.45, height: 0.5, skin: 0xb08a60, face: 0xc9a57a,
    body: { w: 0.4, h: 0.35, d: 0.5, y: 0.25 }, head: { w: 0.3, h: 0.3, d: 0.3, y: 0.35, z: 0.3 },
    wander: 1.6, flee: 5.5, fleeSeconds: 4, ground: [BlockType.GRASS, BlockType.SAND],
  },
};

export const ANIMAL_KINDS = Object.keys(KINDS) as AnimalKind[];
/** Höchstzahl gleichzeitig lebender Tiere. */
export const ANIMAL_CAP = 16;
const GRAVITY = 28;
const TERMINAL = 40;
const JUMP = 7.5;
const SPAWN_MIN = 14;
const DESPAWN_DISTANCE = 72;
const SPAWN_EVERY = 2.5;
const SPAWN_TRIES = 4;

/** Ist dieser Untergrund für mindestens eine Tierart geeignet? */
export const isAnimalGround = (id: number): boolean => ANIMAL_KINDS.some((k) => KINDS[k].ground.includes(id));

/** Geometrie je Art, geteilt von allen Tieren dieser Art (nie entsorgt). */
interface Shared {
  body: BoxGeometry;
  head: BoxGeometry;
  bodyMat: MeshLambertMaterial;
  headMat: MeshLambertMaterial;
}
const shared = new Map<AnimalKind, Shared>();
function sharedFor(kind: AnimalKind): Shared {
  let s = shared.get(kind);
  if (!s) {
    const k = KINDS[kind];
    s = {
      body: new BoxGeometry(k.body.w, k.body.h, k.body.d).translate(0, k.body.y, k.body.z ?? 0),
      head: new BoxGeometry(k.head.w, k.head.h, k.head.d).translate(0, k.head.y, k.head.z ?? 0),
      bodyMat: new MeshLambertMaterial({ color: new Color(k.skin) }),
      headMat: new MeshLambertMaterial({ color: new Color(k.face) }),
    };
    shared.set(kind, s);
  }
  return s;
}

export class Animal extends VoxelBody {
  readonly id = nextEntityId();
  readonly group = new Group();
  hp: number;
  private state: 'idle' | 'wander' | 'flee' = 'idle';
  private timer = 1 + worldRandom.animals.next() * 3;
  private dir: [number, number] = [0, 0];
  private readonly spec: AnimalSpec;

  constructor(readonly kind: AnimalKind, x: number, y: number, z: number) {
    const spec = KINDS[kind];
    super(spec.width, spec.height);
    this.spec = spec;
    this.pos = [x, y, z];
    this.hp = spec.hp;
    const s = sharedFor(kind);
    this.group.add(new Mesh(s.body, s.bodyMat), new Mesh(s.head, s.headMat));
    this.snap();
    this.syncGroup();
  }

  /** Schaden aus Richtung des Angreifers; das Tier flieht danach. Gibt true zurück, wenn es tot ist. */
  hurt(amount: number, fromX: number, fromZ: number): boolean {
    this.hp -= amount;
    const dx = deltaX(fromX, this.pos[0]), dz = deltaZ(fromZ, this.pos[2]);
    const len = Math.hypot(dx, dz) || 1;
    this.dir = [dx / len, dz / len];
    this.state = 'flee';
    this.timer = this.spec.fleeSeconds;
    return this.hp <= 0;
  }

  update(dt: number, world: World): void {
    this.beginTick();
    if (!world.isLoadedAt(this.pos[0], this.pos[2], this.pos[1])) return;
    this.timer -= dt;
    let speed = 0;
    if (this.state === 'flee') {
      speed = this.spec.flee;
      if (this.timer <= 0) this.state = 'idle';
    } else if (this.state === 'wander') {
      speed = this.spec.wander;
      if (this.timer <= 0) this.state = 'idle';
    }
    if (this.state === 'idle' && this.timer <= 0) {
      if (worldRandom.animals.next() < 0.6) {
        this.state = 'wander';
        this.pickDirection();
        this.timer = 2 + worldRandom.animals.next() * 2;
      } else {
        this.timer = 2 + worldRandom.animals.next() * 3;
      }
    }

    const startX = this.pos[0], startZ = this.pos[2];
    this.vel[0] = this.dir[0] * speed;
    this.vel[2] = this.dir[1] * speed;
    this.vel[1] = Math.max(this.vel[1] - GRAVITY * dt, -TERMINAL);
    this.sweep(dt, world);

    // Steckt das Tier fest, springt es hoch (Stufe) oder wählt eine neue Richtung.
    if (speed > 0) {
      const moved = Math.hypot(deltaX(startX, this.pos[0]), deltaZ(startZ, this.pos[2]));
      if (moved < speed * dt * 0.4) {
        if (this.onGround) this.vel[1] = JUMP;
        if (this.state === 'wander') this.pickDirection();
      }
    }
  }

  private pickDirection(): void {
    const a = worldRandom.animals.next() * Math.PI * 2;
    this.dir = [Math.cos(a), Math.sin(a)];
  }

  /** Darstellung zwischen den Ticks; `alpha` siehe VoxelBody.renderPos. */
  syncGroup(alpha = 1): void {
    const [x, y, z] = this.renderPos(alpha);
    this.group.position.set(localX(x), y, localZ(z));
    this.group.rotation.y = Math.atan2(this.dir[0], this.dir[1]);
  }
}

export interface RayBeast {
  animal: Animal;
  dist: number;
}

/** Verwaltung aller Tiere: Spawn in der Nähe des Spielers, Entfernen, Treffer. */
export class Animals {
  readonly list: Animal[] = [];
  private spawnTimer = 2;

  /** `onKill` bekommt Art und Position eines getöteten Tieres (für den Drop). */
  constructor(
    private scene: Scene,
    private world: World,
    private onKill: (kind: AnimalKind, x: number, y: number, z: number) => void,
  ) {}

  add(kind: AnimalKind, x: number, y: number, z: number): Animal {
    const a = new Animal(kind, x, y, z);
    this.list.push(a);
    this.scene.add(a.group);
    return a;
  }

  remove(a: Animal): void {
    const i = this.list.indexOf(a);
    if (i >= 0) this.list.splice(i, 1);
    this.scene.remove(a.group);
  }

  /** Ein Tick: spawnt, bewegt und entfernt Tiere. `viewDistance` in Chunks begrenzt den Spawnradius. */
  update(dt: number, px: number, pz: number, viewDistance: number, py?: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SPAWN_EVERY;
      // Mehrere Versuche je Takt: die meisten Stellen sind kein passender Untergrund
      for (let i = 0; i < SPAWN_TRIES && this.list.length < ANIMAL_CAP; i++) this.trySpawn(px, pz, viewDistance, py);
    }
    for (const a of [...this.list]) {
      if (Math.hypot(deltaX(px, a.pos[0]), deltaZ(pz, a.pos[2])) > DESPAWN_DISTANCE) {
        this.remove(a);
        continue;
      }
      a.update(dt, this.world);
    }
  }

  /** Darstellung jedes Bild, `alpha` ist der Fortschritt zum nächsten Tick. */
  render(alpha: number): void {
    for (const a of this.list) a.syncGroup(alpha);
  }

  /** Ein Spawnversuch: zufällige Stelle im Umkreis, nur auf einem Untergrund mit freiem Raum darüber. */
  private trySpawn(px: number, pz: number, viewDistance: number, py?: number): void {
    const maxR = viewDistance * 16 * 0.7;
    if (maxR <= SPAWN_MIN) return;
    const a = worldRandom.animals.next() * Math.PI * 2;
    const r = SPAWN_MIN + worldRandom.animals.next() * (maxR - SPAWN_MIN);
    const x = wrapX(Math.floor(px + Math.cos(a) * r)), z = wrapZ(Math.floor(pz + Math.sin(a) * r));
    if (!this.world.isLoadedAt(x, z, py)) return;
    const [low, high] = this.world.scanRange(x, z, py);
    for (let y = high; y > low; y--) {
      const id = this.world.getBlock(x, y, z);
      if (id === BlockType.AIR) continue;
      if (!isAnimalGround(id)) return;
      if (this.world.getBlock(x, y + 1, z) !== BlockType.AIR || this.world.getBlock(x, y + 2, z) !== BlockType.AIR) return;
      const options = ANIMAL_KINDS.filter((k) => KINDS[k].ground.includes(id));
      const kind = options[Math.floor(worldRandom.animals.next() * options.length)];
      this.add(kind, x + 0.5, y + 1, z + 0.5);
      return;
    }
  }

  /** Nächstes Tier, das der Strahl innerhalb der Reichweite trifft. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): RayBeast | null {
    let best: RayBeast | null = null;
    for (const a of this.list) {
      const hw = a.width / 2;
      const dist = rayBox(
        [ox, oy, oz], [dx, dy, dz],
        [nearX(ox, a.pos[0]) - hw, a.pos[1], nearZ(oz, a.pos[2]) - hw], [nearX(ox, a.pos[0]) + hw, a.pos[1] + a.height, nearZ(oz, a.pos[2]) + hw],
        maxDist,
      );
      if (dist !== null && (!best || dist < best.dist)) best = { animal: a, dist };
    }
    return best;
  }

  /** Fügt einem Tier Schaden zu. Bei Tod: Entfernen, Geräusch und Drop. */
  attack(a: Animal, damage: number, fromX: number, fromZ: number): boolean {
    const dead = a.hurt(damage, fromX, fromZ);
    if (dead) {
      const [x, y, z] = a.pos;
      this.remove(a);
      playSfx('pop');
      this.onKill(a.kind, x, y, z);
    } else {
      playSfx('hit');
    }
    return dead;
  }
}
