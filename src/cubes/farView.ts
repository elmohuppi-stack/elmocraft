/**
 * Fernsicht der Würfelwelt in 3D: ein Baum aus groben Würfeln (kern/src/terrain/lod.rs), nahe fein, ferne grob.
 * Stufe `l` hat 16³ Zellen zu 2^l Blöcken; acht Würfel einer Stufe füllen einen der nächsten.
 *
 * Grobes wird nie dort gezeigt, wo die vollen Würfel zu sehen sind, sonst schiene es durch Gegrabenes. Beim
 * Wechsel der Stufe bleibt der alte Stand, bis der neue ganz da ist, damit kein Loch entsteht.
 */
import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3, type Scene } from 'three';
import { IS_CROSS } from '../blocks/BlockRegistry';
import { localX, localZ } from '../core/RenderOrigin';
import { CUBE_SIZE, cubeIndex } from '../kern/cube';
import { LOD_CELLS, lodIndex, type LodTile } from '../kern/view';
import type { MeshArrays } from '../meshing/GreedyMesher';
import type { ChunkMaterials } from '../world/ChunkMaterials';
import type { CubeWorld } from './CubeWorld';
import type { Fader } from './fade';
import type { CubeRequest } from './worker';

const S = CUBE_SIZE;
const T = LOD_CELLS;
const TOP = 5;
/** So weit reicht die Sicht. */
export const LOD_REACH = 2560;
/**
 * Versuch (ROADMAP, Schritt 3): gleich viel Detail je Grad. Ein Würfel wird geteilt, solange er näher ist als
 * `ratio` mal die Größe seiner Zellen. Eine Zelle erscheint damit höchstens unter dem Winkel 1/ratio.
 */
export const LOD_DETAILS = [
  { name: 'Detail: 2° je Zelle', ratio: 29 },
  { name: 'Detail: 1° je Zelle', ratio: 57 },
  { name: 'Detail: ½° je Zelle', ratio: 115 },
];
const DETAIL_KEY = 'elmo.cubes.detail';

/** Versuch: die drei Formen der Ferne. Ab Stufe `from` (Zellen zu 2^from Blöcken) freie Polygone statt Klötzen. */
export const LOD_STYLES = [
  { name: 'Ferne: nur Klötze', from: 99 },
  { name: 'Ferne: Klötze, dann Polygone', from: 2 },
  { name: 'Ferne: nur Polygone', from: 1 },
];
const STYLE_KEY = 'elmo.cubes.form';

/** Darunter ist nur Fels, darüber nur Luft. */
const LOW = -64, HIGH = 448;
const JOBS = 3;

/** Die gewählte Einstellung: aus der Adresse, sonst wie zuletzt. */
function chosen(list: unknown[], param: string, key: string): number {
  const n = Number(new URLSearchParams(location.search).get(param) ?? localStorage.getItem(key) ?? 0);
  return list[n] ? n : 0;
}

interface Tile {
  l: number; x: number; y: number; z: number;
  wanted: boolean;
  /** Ergebnis da (auch ein leeres). */
  ready: boolean;
  /** Veraltet: neu berechnen, bis dahin das Alte zeigen. */
  stale: boolean;
  busy: boolean;
  queued: boolean;
  shown: boolean;
  /** Das Mesh ist wirklich zu sehen: gezeigt, über Tage und nicht von vollen Würfeln verdeckt. */
  seen: boolean;
  mesh: Mesh | null;
}

const keyOf = (l: number, x: number, y: number, z: number) => `${l},${x},${y},${z}`;
const edge = (l: number) => T << l;

export class CubeFarView {
  private readonly tiles = new Map<string, Tile>();
  private readonly workers: Worker[];
  private readonly waiting = new Map<number, (mesh: MeshArrays | null) => void>();
  private jobId = 0;
  private running = 0;
  /** Noch zu berechnen, die nächsten zuerst. */
  private queue: Tile[] = [];
  private center = '';
  private seen = -1;
  private dirty = false;
  private near = { x: 0, y: 0, z: 0 };
  private hidden = false;
  private wait = 0;
  private style = 0;
  private detail = 0;

  constructor(
    private readonly scene: Scene,
    private readonly materials: ChunkMaterials,
    private readonly world: CubeWorld,
    wasm: ArrayBuffer,
    private readonly fader: Fader,
  ) {
    this.workers = Array.from({ length: Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 4) - 2)) }, () => {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.postMessage({ type: 'init', wasm, shape: world.shape } satisfies CubeRequest);
      w.onmessage = (e: MessageEvent<{ id: number; mesh: MeshArrays | null }>) => {
        this.running--;
        const done = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        done?.(e.data.mesh);
      };
      w.onerror = (e) => console.error('Fernsicht-Worker', e.message);
      return w;
    });
    world.onCubeChanged = (cx, cy, cz) => this.changed(cx, cy, cz);
    this.detail = chosen(LOD_DETAILS, 'fein', DETAIL_KEY);
    this.style = chosen(LOD_STYLES, 'form', STYLE_KEY);
  }

  /** Schaltet zur nächsten Feinheit und gibt ihren Namen zurück. */
  nextDetail(): string {
    this.detail = (this.detail + 1) % LOD_DETAILS.length;
    localStorage.setItem(DETAIL_KEY, String(this.detail));
    this.select();
    return LOD_DETAILS[this.detail].name;
  }

  /** Schaltet zur nächsten Darstellung und gibt ihren Namen zurück. Das Alte bleibt, bis das Neue da ist. */
  nextStyle(): string {
    this.style = (this.style + 1) % LOD_STYLES.length;
    localStorage.setItem(STYLE_KEY, String(this.style));
    for (const t of this.tiles.values()) if (t.ready || t.busy) t.stale = true;
    // Neu einreihen, von nah nach fern; `pending` zählt damit sofort richtig
    this.select();
    return LOD_STYLES[this.style].name;
  }

  get stats() {
    let shown = 0;
    for (const t of this.tiles.values()) if (t.seen) shown++;
    return { style: this.style, detail: this.detail, tiles: this.tiles.size, shown, pending: this.queue.length + this.running };
  }

  /** Für die Tests: Ist in der Säule (x, z) irgendetwas zu sehen? */
  covers(x: number, z: number): boolean {
    for (const t of this.tiles.values()) {
      if (t.seen && Math.floor(x / edge(t.l)) === t.x && Math.floor(z / edge(t.l)) === t.z) return true;
    }
    return this.world.visibleColumn(Math.floor(x / S), Math.floor(z / S));
  }

  /** Einmal je Bild. Unter Tage (`visible` = false) ruht die Fernsicht. */
  update(px: number, py: number, pz: number, visible: boolean): void {
    if (visible === this.hidden) {
      this.hidden = !visible;
      this.dirty = true;
    }
    this.near = { x: px, y: py, z: pz };
    // Die Auswahl ändert sich erst nach ein paar Schritten
    const center = `${Math.floor(px / S)},${Math.floor(py / S)},${Math.floor(pz / S)},${this.world.radius}`;
    if (center !== this.center) {
      this.center = center;
      this.select();
    }
    if (visible) this.work();
    // Nicht jedes Bild: das geht durch alle Würfel
    if (--this.wait <= 0 && (this.dirty || this.seen !== this.world.coverVersion)) {
      this.wait = 4;
      this.dirty = false;
      this.seen = this.world.coverVersion;
      this.show();
    }
  }

  place(): void {
    for (const t of this.tiles.values()) t.mesh?.position.set(localX(t.x * edge(t.l)), t.y * edge(t.l), localZ(t.z * edge(t.l)));
  }

  /** Welche Würfel gezeigt werden sollen. */
  private select(): void {
    for (const t of this.tiles.values()) t.wanted = false;
    const { x: px, y: py, z: pz } = this.near;
    const R = (this.world.radius + 1) * S;
    const wanted: { t: Tile; d: number }[] = [];
    const visit = (l: number, x: number, y: number, z: number) => {
      const e = edge(l);
      if ((y + 1) * e <= LOW || y * e >= HIGH) return;
      const gap = (p: number, lo: number) => Math.max(lo - p, 0, p - lo - e);
      const dx = gap(px, x * e), dy = gap(py, y * e), dz = gap(pz, z * e);
      const d = Math.hypot(dx, dy, dz);
      if (l === TOP && d > LOD_REACH) return;
      // Im Bereich der vollen Würfel immer bis zur feinsten Stufe, damit sie sich genau abwechseln
      if (l > 1 && (d < (1 << l) * LOD_DETAILS[this.detail].ratio || (dx < R && dz < R && dy < R + S))) {
        for (let i = 0; i < 8; i++) visit(l - 1, x * 2 + (i & 1), y * 2 + (i >> 1 & 1), z * 2 + (i >> 2));
        return;
      }
      const key = keyOf(l, x, y, z);
      let t = this.tiles.get(key);
      if (!t) this.tiles.set(key, (t = { l, x, y, z, wanted: true, ready: false, stale: false, busy: false, queued: false, shown: false, seen: false, mesh: null }));
      t.wanted = true;
      wanted.push({ t, d });
    };
    const e = edge(TOP), n = Math.ceil(LOD_REACH / e);
    const cx = Math.floor(px / e), cz = Math.floor(pz / e);
    for (let y = Math.floor(LOW / e); y * e < HIGH; y++) {
      for (let z = cz - n; z <= cz + n; z++) for (let x = cx - n; x <= cx + n; x++) visit(TOP, x, y, z);
    }
    for (const t of this.queue) t.queued = false;
    this.queue = [];
    for (const { t } of wanted.sort((a, b) => a.d - b.d)) if (!t.ready || t.stale) this.enqueue(t);
    this.dirty = true;
  }

  private enqueue(t: Tile, first = false): void {
    if (t.queued) return;
    t.queued = true;
    if (first) this.queue.unshift(t);
    else this.queue.push(t);
  }

  private work(): void {
    let i = 0;
    while (this.running < this.workers.length * JOBS && i < this.queue.length) {
      const t = this.queue[i];
      // Noch in Arbeit und schon wieder veraltet: später
      if (t.busy) {
        i++;
        continue;
      }
      this.queue.splice(i, 1);
      t.queued = false;
      // Wo die vollen Würfel zu sehen sind, braucht es vorerst nichts; `show` holt es bei Bedarf nach
      if (t.wanted && (!t.ready || t.stale) && !(t.l === 1 && this.world.drawn(t.x, t.y, t.z))) this.build(t);
    }
  }

  private build(t: Tile): void {
    t.busy = true;
    t.stale = false;
    const tile: LodTile = { size: 1 << t.l, tx: t.x, ty: t.y, tz: t.z, patch: this.patch(t), smooth: t.l >= LOD_STYLES[this.style].from };
    const id = this.jobId++;
    this.waiting.set(id, (mesh) => {
      t.busy = false;
      if (this.tiles.get(keyOf(t.l, t.x, t.y, t.z)) !== t) return;
      // Derselbe Würfel neu berechnet: ohne Überblenden getauscht
      const seen = t.seen;
      this.drop(t, false);
      t.ready = true;
      if (mesh) t.mesh = this.toMesh(t, mesh);
      if (seen && t.mesh) {
        this.scene.add(t.mesh);
        t.seen = true;
      }
      if (t.stale) this.enqueue(t, true);
      this.dirty = true;
    });
    this.running++;
    this.workers[id % this.workers.length].postMessage({ type: 'lod', id, tile } satisfies CubeRequest, [tile.patch.buffer as ArrayBuffer]);
  }

  /** Veränderte Würfel in diesem Bereich, auf seine Zellen verkleinert: fest, wo ein Viertel belegt ist. */
  private patch(t: Tile): Uint32Array {
    if (!this.world.changed) return new Uint32Array(0);
    const s = 1 << t.l, per = S / s, cubes = edge(t.l) / S;
    const out: number[] = [];
    for (let cy = -1; cy <= cubes; cy++) for (let cz = -1; cz <= cubes; cz++) for (let cx = -1; cx <= cubes; cx++) {
      const cells = this.world.editsAt(t.x * cubes + cx, t.y * cubes + cy, t.z * cubes + cz);
      if (!cells) continue;
      for (let j = 0; j < per; j++) for (let k = 0; k < per; k++) for (let i = 0; i < per; i++) {
        const x = cx * per + i, y = cy * per + j, z = cz * per + k;
        if (x < -1 || x > T || y < -1 || y > T + 2 || z < -1 || z > T) continue;
        let filled = 0, block = 0;
        // Von oben, damit der oberste Block die Zelle färbt
        for (let dy = s - 1; dy >= 0; dy--) for (let dz = 0; dz < s; dz++) for (let dx = 0; dx < s; dx++) {
          const id = cells[cubeIndex(i * s + dx, j * s + dy, k * s + dz)] & 0xffff;
          if (!id || IS_CROSS[id]) continue;
          filled++;
          block ||= id;
        }
        out.push(lodIndex(x, y, z), filled * 4 >= s * s * s ? block : 0);
      }
    }
    return Uint32Array.from(out);
  }

  private changed(cx: number, cy: number, cz: number): void {
    // Auch die Nachbarn zeigen den Rand dieses Würfels
    for (let l = 1; l <= TOP; l++) {
      const cubes = edge(l) / S, step = 1 << (l - 1);
      const seen = new Set<string>();
      for (const dy of [-step, 0, step]) for (const dz of [-step, 0, step]) for (const dx of [-step, 0, step]) {
        const key = keyOf(l, Math.floor((cx + dx / step) / cubes), Math.floor((cy + dy / step) / cubes), Math.floor((cz + dz / step) / cubes));
        const t = this.tiles.get(key);
        if (!t || seen.has(key)) continue;
        seen.add(key);
        t.stale = true;
        this.enqueue(t, true);
      }
    }
  }

  /** Legt fest, was zu sehen ist, und räumt Überholtes weg. */
  private show(): void {
    // Alte Würfel bleiben, bis alles da ist, was ihren Platz einnimmt
    const waiting = new Set<string>();
    const up = (t: { l: number; x: number; y: number; z: number }, visit: (key: string) => void) => {
      for (let l = t.l + 1, x = t.x, y = t.y, z = t.z; l <= TOP; l++) {
        x >>= 1; y >>= 1; z >>= 1;
        visit(keyOf(l, x, y, z));
      }
    };
    const present = (t: Tile) => t.ready || (t.l === 1 && this.world.drawn(t.x, t.y, t.z));
    for (const t of this.tiles.values()) {
      if (!t.wanted || present(t)) continue;
      up(t, (key) => waiting.add(key));
      waiting.add(keyOf(t.l, t.x, t.y, t.z));
    }
    const kept = new Set<string>();
    const above = new Set<string>();
    for (const [key, t] of this.tiles) {
      if (t.wanted) continue;
      let needed = false;
      if (t.shown) {
        // Ersatz durch feinere (darunter) oder durch einen gröberen (darüber)
        needed = waiting.has(key);
        up(t, (k) => { if (this.tiles.get(k)?.wanted && !this.tiles.get(k)!.ready) needed = true; });
      }
      if (needed) {
        kept.add(key);
        up(t, (k) => above.add(k));
      } else {
        this.drop(t, true);
        this.tiles.delete(key);
      }
    }
    // Gröberes, in dem volle Würfel zu sehen sind, verschwindet in jedem Fall
    const covered = new Set<string>();
    this.world.forEachDrawn((x, y, z) => {
      covered.add(keyOf(1, x, y, z));
      up({ l: 1, x, y, z }, (k) => covered.add(k));
    });
    for (const [key, t] of this.tiles) {
      let blocked = above.has(key);
      if (t.wanted) up(t, (k) => { blocked ||= kept.has(k); });
      t.shown = t.ready && !blocked;
      // Was nur noch den Platz hält, bleibt auch neben vollen Würfeln, sonst verschwände dort die Landschaft
      this.setSeen(t, t.shown && !this.hidden && (kept.has(key) || !covered.has(key)));
      // Freigelegt, aber nie berechnet, weil bisher volle Würfel davor waren
      if (t.wanted && t.l === 1 && (!t.ready || t.stale) && !t.busy && !covered.has(key)) this.enqueue(t, true);
    }
    // Entladene volle Würfel gehen erst, wenn das Stück Ferne an ihrer Stelle da ist (oder keines kommt)
    this.world.releaseLeaving((cx, cy, cz) => {
      if (this.hidden) return true;
      for (let l = 1, x = cx, y = cy, z = cz; l <= TOP; l++, x >>= 1, y >>= 1, z >>= 1) {
        const t = this.tiles.get(keyOf(l, x, y, z));
        if (t?.wanted) return t.ready;
      }
      return true;
    });
  }

  private setSeen(t: Tile, on: boolean): void {
    if (!t.mesh || t.seen === on) return;
    t.seen = on;
    if (on) this.fader.in(t.mesh);
    else this.fader.out(t.mesh, t.x * edge(t.l), t.y * edge(t.l), t.z * edge(t.l));
  }

  /** Das Mesh wegräumen, auf Wunsch ausblendend. */
  private drop(t: Tile, fade: boolean): void {
    const mesh = t.mesh;
    if (!mesh) return;
    t.mesh = null;
    const remove = () => {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    };
    if (fade && t.seen) this.fader.out(mesh, t.x * edge(t.l), t.y * edge(t.l), t.z * edge(t.l), () => mesh.geometry.dispose());
    else {
      this.fader.end(mesh);
      remove();
    }
    t.seen = false;
  }

  private toMesh(t: Tile, a: MeshArrays): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(a.position, 3));
    g.setAttribute('uv', new BufferAttribute(a.uv, 2));
    g.setAttribute('layer', new BufferAttribute(a.layer, 1));
    g.setAttribute('shade', new BufferAttribute(a.shade, 1));
    g.setAttribute('light', new BufferAttribute(a.light, 1));
    g.setIndex(new BufferAttribute(a.index, 1));
    g.boundingSphere = new Sphere(new Vector3(T / 2, T / 2, T / 2), (Math.sqrt(3) * T) / 2 + 3);
    const m = new Mesh(g, this.materials.opaque);
    m.scale.setScalar(1 << t.l);
    const e = edge(t.l);
    m.position.set(localX(t.x * e), t.y * e, localZ(t.z * e));
    return m;
  }
}
