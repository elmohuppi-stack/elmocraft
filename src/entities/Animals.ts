import { BoxGeometry, Color, Group, Mesh, MeshLambertMaterial, Scene } from 'three';
import { BlockType } from '../blocks/BlockTypes';
import { playSfx } from '../audio/SoundFx';
import { VoxelBody } from '../engine/VoxelBody';
import type { World } from '../world/World';

/**
 * Friedliche Tiere (Schwein, Schaf) als Nahrungsquelle. Einfache Quader als Modell, Zustände:
 * stehen, wandern, fliehen. Tiere werden nicht gespeichert (siehe docs/DECISIONS.md, L5).
 */
export type AnimalKind = 'pig' | 'sheep';

const KINDS: Record<AnimalKind, { hp: number; skin: number; face: number }> = {
  pig: { hp: 5, skin: 0xf2a7b0, face: 0xe58d99 },
  sheep: { hp: 5, skin: 0xf2f2ee, face: 0x3a3a3a },
};

const WIDTH = 0.8;
const HEIGHT = 0.7;
const GRAVITY = 28;
const TERMINAL = 40;
const JUMP = 7.5;
const WANDER_SPEED = 1.1;
const FLEE_SPEED = 4.2;
const FLEE_SECONDS = 6;
/** Höchstzahl gleichzeitig lebender Tiere. */
export const ANIMAL_CAP = 10;
const SPAWN_MIN = 14;
const DESPAWN_DISTANCE = 72;
const SPAWN_EVERY = 2.5;
const SPAWN_TRIES = 4;

/** Geometrie und Material je Art, geteilt von allen Tieren dieser Art (nie entsorgt). */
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
      body: new BoxGeometry(WIDTH, 0.5, 0.75).translate(0, 0.4, 0),
      head: new BoxGeometry(0.45, 0.4, 0.4).translate(0, 0.5, 0.45),
      bodyMat: new MeshLambertMaterial({ color: new Color(k.skin) }),
      headMat: new MeshLambertMaterial({ color: new Color(k.face) }),
    };
    shared.set(kind, s);
  }
  return s;
}

export class Animal extends VoxelBody {
  readonly group = new Group();
  hp: number;
  private state: 'idle' | 'wander' | 'flee' = 'idle';
  private timer = 1 + Math.random() * 3;
  private dir: [number, number] = [0, 0];

  constructor(readonly kind: AnimalKind, x: number, y: number, z: number) {
    super(WIDTH, HEIGHT);
    this.pos = [x, y, z];
    this.hp = KINDS[kind].hp;
    const s = sharedFor(kind);
    this.group.add(new Mesh(s.body, s.bodyMat), new Mesh(s.head, s.headMat));
    this.syncGroup();
  }

  /** Schaden aus Richtung des Angreifers; das Tier flieht danach. Gibt true zurück, wenn es tot ist. */
  hurt(amount: number, fromX: number, fromZ: number): boolean {
    this.hp -= amount;
    const dx = this.pos[0] - fromX, dz = this.pos[2] - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    this.dir = [dx / len, dz / len];
    this.state = 'flee';
    this.timer = FLEE_SECONDS;
    return this.hp <= 0;
  }

  update(dt: number, world: World): void {
    if (!world.isLoadedAt(this.pos[0], this.pos[2])) return;
    this.timer -= dt;
    let speed = 0;
    if (this.state === 'flee') {
      speed = FLEE_SPEED;
      if (this.timer <= 0) this.state = 'idle';
    } else if (this.state === 'wander') {
      speed = WANDER_SPEED;
      if (this.timer <= 0) this.state = 'idle';
    }
    if (this.state === 'idle' && this.timer <= 0) {
      if (Math.random() < 0.6) {
        this.state = 'wander';
        this.pickDirection();
        this.timer = 2 + Math.random() * 2;
      } else {
        this.timer = 2 + Math.random() * 3;
      }
    }

    const startX = this.pos[0], startZ = this.pos[2];
    this.vel[0] = this.dir[0] * speed;
    this.vel[2] = this.dir[1] * speed;
    this.vel[1] = Math.max(this.vel[1] - GRAVITY * dt, -TERMINAL);
    this.sweep(dt, world);

    // Steckt das Tier fest, springt es hoch (Stufe) oder wählt eine neue Richtung.
    if (speed > 0) {
      const moved = Math.hypot(this.pos[0] - startX, this.pos[2] - startZ);
      if (moved < speed * dt * 0.4) {
        if (this.onGround) this.vel[1] = JUMP;
        if (this.state === 'wander') this.pickDirection();
      }
    }
    this.syncGroup();
  }

  private pickDirection(): void {
    const a = Math.random() * Math.PI * 2;
    this.dir = [Math.cos(a), Math.sin(a)];
  }

  private syncGroup(): void {
    this.group.position.set(this.pos[0], this.pos[1], this.pos[2]);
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

  /** Spawnt, bewegt und entfernt Tiere. `viewDistance` in Chunks begrenzt den Spawnradius. */
  update(dt: number, px: number, pz: number, viewDistance: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SPAWN_EVERY;
      // Mehrere Versuche je Takt: die meisten Stellen sind kein Gras
      for (let i = 0; i < SPAWN_TRIES && this.list.length < ANIMAL_CAP; i++) this.trySpawn(px, pz, viewDistance);
    }
    for (const a of [...this.list]) {
      if (Math.hypot(a.pos[0] - px, a.pos[2] - pz) > DESPAWN_DISTANCE) {
        this.remove(a);
        continue;
      }
      a.update(dt, this.world);
    }
  }

  /** Ein Spawnversuch: zufällige Stelle im Umkreis, nur auf Gras mit freiem Raum darüber. */
  private trySpawn(px: number, pz: number, viewDistance: number): void {
    const maxR = viewDistance * 16 * 0.7;
    if (maxR <= SPAWN_MIN) return;
    const a = Math.random() * Math.PI * 2;
    const r = SPAWN_MIN + Math.random() * (maxR - SPAWN_MIN);
    const x = Math.floor(px + Math.cos(a) * r), z = Math.floor(pz + Math.sin(a) * r);
    if (!this.world.isLoadedAt(x, z)) return;
    for (let y = 127; y > 0; y--) {
      const id = this.world.getBlock(x, y, z);
      if (id === BlockType.AIR) continue;
      if (id !== BlockType.GRASS) return;
      if (this.world.getBlock(x, y + 1, z) !== BlockType.AIR || this.world.getBlock(x, y + 2, z) !== BlockType.AIR) return;
      const kind: AnimalKind = Math.random() < 0.5 ? 'pig' : 'sheep';
      this.add(kind, x + 0.5, y + 1, z + 0.5);
      return;
    }
  }

  /** Nächstes Tier, das der Strahl innerhalb der Reichweite trifft. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): RayBeast | null {
    let best: RayBeast | null = null;
    const hw = WIDTH / 2;
    for (const a of this.list) {
      const min = [a.pos[0] - hw, a.pos[1], a.pos[2] - hw];
      const max = [a.pos[0] + hw, a.pos[1] + HEIGHT, a.pos[2] + hw];
      const o = [ox, oy, oz], d = [dx, dy, dz];
      let tmin = 0, tmax = maxDist, ok = true;
      for (let i = 0; i < 3 && ok; i++) {
        if (Math.abs(d[i]) < 1e-9) {
          if (o[i] < min[i] || o[i] > max[i]) ok = false;
        } else {
          let t1 = (min[i] - o[i]) / d[i], t2 = (max[i] - o[i]) / d[i];
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) ok = false;
        }
      }
      if (ok && (!best || tmin < best.dist)) best = { animal: a, dist: tmin };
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
