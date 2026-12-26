/**
 * Die Würfelwelt als Welt des Spiels: hält die geladenen Würfel 32³, lädt und zeichnet sie um den Spieler herum
 * und beantwortet die Fragen, die das Spiel an seine Welt stellt (world/World.ts). Alles, was auf dieser
 * Schnittstelle aufbaut (Abbauen, Statik, Öfen, Tiere, Gegner), läuft damit auch hier.
 *
 * Koordinaten werden nie umgebrochen. Was jenseits eines Randes liegt, sagt die Form der Welt (form.ts);
 * veränderte Würfel stehen einmal, im Grundrechteck.
 */
import { BufferAttribute, BufferGeometry, Mesh, Scene, Sphere, Vector3 } from 'three';
import { IS_OPAQUE, LIGHT_EMIT } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { localX, localZ } from '../core/RenderOrigin';
import { CUBE_SIZE, cubeIndex, type CubeFactory } from '../kern/cube';
import { cubeSlot, floorSlot, type Surroundings } from '../kern/view';
import type { ChunkMeshData, MeshArrays } from '../meshing/GreedyMesher';
import type { SavedCube } from '../persistence/cubeStorage';
import type { ChunkMaterials } from '../world/ChunkMaterials';
import { createEntity, type BlockEntity, type EntityKind } from '../world/BlockEntities';
import { packLight } from '../world/Lighting';
import { World } from '../world/World';
import { affectedBy } from './edit';
import type { Fader } from './fade';
import { LOD_REACH } from './farView';
import { canonical, cubeNear, formNumber, mirrorCells, mirrorValue, type WorldShape } from './form';
import { pack, type Packed } from './pack';
import { fromSaved, toSaved, type EditedCube } from './save';
import type { CubeRequest } from './worker';

const S = CUBE_SIZE;
/** Ab dieser Höhe erzeugt der Generator nur noch Luft (SKY_TOP in kern/src/terrain.rs). */
const SKY_TOP = 416;
/** Senkrecht so weit, dass man von den Inseln den Boden sieht. */
const RY = 6;
/** Höchstzeit je Bild fürs Nachladen auf dem Haupt-Thread, damit es beim Fliegen nicht ruckelt. */
const STREAM_MS = 6;
/** So weit nach oben wird nach einem Dach gesucht (Himmelslicht für die Gegner). */
const SKY_REACH = 48;
/** Bis hierhin (Blöcke) liegen veränderte Würfel im Arbeitsspeicher, weil die Fernsicht sie zeigt (K28). */
const HOLD = LOD_REACH + 1024;
/** Erst jenseits davon verlassen sie ihn wieder, damit an der Grenze nichts hin und her geladen wird. */
const FORGET = HOLD + 512;

interface Entry {
  cx: number; cy: number; cz: number;
  /** null, solange der Würfel noch erzeugt wird. */
  cube: Packed | null;
  meshed: boolean;
  /** Die berechneten Flächen hängen in der Szene. */
  drawn: boolean;
  /** Zählt die Aufträge: nur das Ergebnis des neuesten wird angezeigt. */
  version: number;
  meshes: Mesh[];
  /** Schlüssel des Würfels im Grundrechteck, dessen Abbild das hier ist. */
  home: string;
}

type Reply = { id: number; cube: Packed; mesh: ChunkMeshData };
type Writable = { key: string; cell: number; cube: EditedCube; mirrorX: boolean; mirrorZ: boolean };

const keyOf = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;
const mod = (v: number) => ((v % S) + S) % S;

export class CubeWorld extends World {
  override readonly minY: number = -Infinity;
  override readonly maxY: number = Infinity;
  /** Sichtweite in Würfeln, waagrecht. */
  radius = 5;
  readonly stats = { meshed: 0, generating: 0, meshing: 0, queued: 0 };
  /** Wird nach jeder Änderung gerufen, damit bald gespeichert wird. */
  onChanged: (() => void) | null = null;
  /** Wird für jeden geladenen Würfel gerufen, dessen Inhalt sich geändert hat (für die Fernsicht). */
  onCubeChanged: ((cx: number, cy: number, cz: number) => void) | null = null;

  private readonly entries = new Map<string, Entry>();
  /** Entladene Würfel, deren Flächen noch stehen, bis die Ferne ihren Platz übernehmen kann. */
  private readonly leaving = new Map<string, Entry>();
  /** Zu jedem Würfel im Grundrechteck seine geladenen Abbilder. */
  private readonly images = new Map<string, Set<Entry>>();
  /**
   * Veränderte Würfel im Grundrechteck: `indexed` nennt alle gespeicherten, `stored` hält die in der Nähe,
   * `edited` die aufgeklappten.
   */
  private readonly edited = new Map<string, EditedCube>();
  private stored = new Map<string, SavedCube>();
  private indexed = new Set<string>();
  private read: ((keys: string[]) => Promise<Map<string, SavedCube>>) | null = null;
  private readonly loading = new Set<string>();
  /** Gerade im Schreiben: Solange bleibt der Würfel im Speicher, falls das Schreiben fehlschlägt. */
  private readonly saving = new Map<string, number>();
  /** Würfel, die sich nicht lesen ließen. Sie werden nie überschrieben (B9). */
  private readonly broken = new Set<string>();
  private readonly dirtyKeys = new Set<string>();
  /** Geänderte Zellen, deren Flächen noch nicht neu berechnet sind. */
  private readonly stale = new Map<string, Set<number>>();
  /** Zellen mit leuchtenden Blöcken je verändertem Würfel. */
  private readonly lamps = new Map<string, Set<number>>();
  private readonly decoded = new WeakMap<Packed, Uint32Array>();
  private readonly air: Packed;

  private readonly workers: Worker[];
  private readonly waiting = new Map<number, (data: Reply) => void>();
  private jobId = 0;
  private running = 0;
  private wanted: { cx: number; cy: number; cz: number; d: number; inner: boolean }[] = [];
  private center = '';
  private scene: Scene | null = null;
  private materials: ChunkMaterials | null = null;
  private fader: Fader | null = null;

  constructor(readonly kern: CubeFactory, wasm: ArrayBuffer, readonly shape: WorldShape) {
    super();
    this.air = pack(kern, new Uint32Array(S * S * S));
    this.workers = Array.from({ length: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.postMessage({ type: 'init', wasm, shape } satisfies CubeRequest);
      w.onmessage = (e: MessageEvent<Reply>) => {
        this.running--;
        const done = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        done?.(e.data);
      };
      w.onerror = (e) => console.error('Würfel-Worker', e.message);
      return w;
    });
  }

  /** Wohin gezeichnet wird. Vor dem ersten `update` nötig. */
  show(scene: Scene, materials: ChunkMaterials, fader: Fader): void {
    this.fader = fader;
    this.scene = scene;
    this.materials = materials;
  }

  /** Geländehöhe der Spalte, ohne Überhänge und Bauten. */
  height(x: number, z: number): number {
    const s = this.shape;
    return this.kern.height(s.seed, formNumber(s.form), s.sizeX, s.sizeZ, Math.floor(x), Math.floor(z));
  }

  // ----- Speicherstand -----

  /** Welche Würfel gespeichert sind und wie man sie holt. Geladen wird nur, was in der Nähe liegt. */
  setSource(keys: Iterable<string>, read: (keys: string[]) => Promise<Map<string, SavedCube>>): void {
    this.indexed = new Set(keys);
    this.read = read;
    this.center = '';
  }

  /** Gespeichert, aber gerade nicht im Speicher: dann ist über den Würfel nichts bekannt. */
  private absent(key: string): boolean {
    return this.indexed.has(key) && !this.stored.has(key) && !this.edited.has(key);
  }

  private near(key: string, x: number, z: number, blocks: number): boolean {
    const [cx, , cz] = key.split(',').map(Number);
    const s = this.shape;
    return cubeNear(s.form, cx, cz, Math.floor(x / S), Math.floor(z / S), s.sizeX / S, s.sizeZ / S, Math.ceil(blocks / S));
  }

  /** Holt die gespeicherten Würfel um die Stelle. */
  async fetchAround(x: number, z: number): Promise<void> {
    const keys = [...this.indexed].filter((k) => this.absent(k) && !this.loading.has(k) && this.near(k, x, z, HOLD));
    if (!keys.length || !this.read) return;
    for (const k of keys) this.loading.add(k);
    try {
      const cubes = await this.read(keys);
      for (const [key, cube] of cubes) if (this.absent(key)) this.stored.set(key, cube);
      // Fehlt einer doch, ist er nicht mehr gespeichert
      for (const key of keys) if (!cubes.has(key)) this.indexed.delete(key);
      this.arrived(new Set(keys), x, z);
    } finally {
      for (const k of keys) this.loading.delete(k);
    }
  }

  /** Wartende Würfel füllen und die Fernsicht neu rechnen lassen. */
  private arrived(keys: Set<string>, x: number, z: number): void {
    for (const e of this.entries.values()) {
      if (!e.cube && keys.has(e.home)) e.cube = this.fromEdits(e.cx, e.cy, e.cz);
    }
    const s = this.shape, nx = s.sizeX / S, nz = s.sizeZ / S;
    const pcx = Math.floor(x / S), pcz = Math.floor(z / S);
    for (const key of keys) {
      const [cx, cy, cz] = key.split(',').map(Number);
      // Alle Abbilder in der Umgebung: verschoben um die Weltgröße, in den gespiegelten Formen auch gespiegelt
      const axis = (c: number, p: number, n: number) => [c, n - 1 - c].map((v) => v + Math.round((p - v) / n) * n);
      for (const ix of new Set(axis(cx, pcx, nx))) for (const iz of new Set(axis(cz, pcz, nz))) {
        if (this.home(ix, cy, iz).key === key) this.onCubeChanged?.(ix, cy, iz);
      }
    }
  }

  /** Was weit weg und gesichert ist, verlässt den Arbeitsspeicher. */
  private forget(x: number, z: number): void {
    const busy = (key: string) => this.dirtyKeys.has(key) || this.saving.has(key) || this.stale.has(key) || this.images.has(key);
    for (const key of this.edited.keys()) {
      if (busy(key)) continue;
      // Aufgeklappt braucht ihn niemand mehr; gepackt liegt er in `stored`
      if (this.stored.has(key)) {
        this.edited.delete(key);
        this.lamps.delete(key);
      }
    }
    for (const key of this.stored.keys()) {
      if (busy(key) || this.edited.has(key) || this.broken.has(key) || !this.indexed.has(key)) continue;
      if (!this.near(key, x, z, FORGET)) this.stored.delete(key);
    }
  }

  /** Für die Tests und die Anzeige: wie viele veränderte Würfel es gibt und wie viele im Speicher liegen. */
  get held(): { known: number; packed: number; open: number } {
    return { known: this.indexed.size, packed: this.stored.size, open: this.edited.size };
  }

  /** Die seit dem letzten Mal veränderten Würfel, fertig zum Schreiben. */
  takeDirty(): [string, SavedCube][] {
    const out: [string, SavedCube][] = [];
    for (const key of this.dirtyKeys) {
      out.push([key, toSaved(this.kern, this.edited.get(key)!)]);
      this.saving.set(key, (this.saving.get(key) ?? 0) + 1);
    }
    this.dirtyKeys.clear();
    return out;
  }

  /** Das Schreiben ist gelungen. */
  confirmSaved(cubes: [string, SavedCube][]): void {
    for (const [key, cube] of cubes) {
      this.stored.set(key, cube);
      this.indexed.add(key);
      this.release(key);
    }
  }

  /** Macht `takeDirty` rückgängig, wenn das Schreiben fehlschlägt. */
  putBackDirty(cubes: [string, SavedCube][]): void {
    for (const [key] of cubes) {
      this.dirtyKeys.add(key);
      this.release(key);
    }
  }

  private release(key: string): void {
    const open = (this.saving.get(key) ?? 1) - 1;
    if (open) this.saving.set(key, open);
    else this.saving.delete(key);
  }

  override hasDirty(): boolean {
    return this.dirtyKeys.size > 0;
  }

  private touch(key: string): void {
    this.dirtyKeys.add(key);
    this.onChanged?.();
  }

  private editedCube(key: string): EditedCube | undefined {
    let cube = this.edited.get(key);
    const saved = cube ? undefined : this.stored.get(key);
    if (saved && !this.broken.has(key)) {
      try {
        cube = fromSaved(this.kern, saved);
        this.edited.set(key, cube);
        const lamps = new Set<number>();
        cube.cells.forEach((v, i) => { if (LIGHT_EMIT[v & 0xffff] && !IS_OPAQUE[v & 0xffff]) lamps.add(i); });
        this.lamps.set(key, lamps);
      } catch (e) {
        console.warn('Gespeicherter Würfel nicht lesbar', key, e);
        this.broken.add(key);
        this.onLocked?.(0, 0);
      }
    }
    return cube;
  }

  // ----- Stellen -----

  /** Derselbe Würfel im Grundrechteck: Schlüssel für Änderungen, und wie er hier gespiegelt ist. */
  private home(cx: number, cy: number, cz: number) {
    const s = this.shape;
    const c = canonical(s.form, cx, cz, s.sizeX / S, s.sizeZ / S);
    return { key: keyOf(c.x, cy, c.z), mirrorX: c.mirrorX, mirrorZ: c.mirrorZ };
  }

  /** Würfel und Zellenindex im Grundrechteck zur Stelle (x, y, z). */
  private locateCell(x: number, y: number, z: number) {
    const h = this.home(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S));
    const lx = mod(x), lz = mod(z);
    return { key: h.key, cell: cubeIndex(h.mirrorX ? S - 1 - lx : lx, mod(y), h.mirrorZ ? S - 1 - lz : lz), mirrorX: h.mirrorX, mirrorZ: h.mirrorZ };
  }

  private entryAt(x: number, y: number, z: number): Entry | undefined {
    return this.entries.get(keyOf(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S)));
  }

  private cellsOf(cube: Packed): Uint32Array {
    let cells = this.decoded.get(cube);
    if (!cells) {
      const c = this.kern.decode(cube.data)!;
      this.decoded.set(cube, (cells = c.cells()));
      c.free();
    }
    return cells;
  }

  /** Zellwert an der Stelle; 0 (Luft), wo noch nichts geladen ist. */
  private value(x: number, y: number, z: number): number {
    const at = this.locateCell(x, y, z);
    const changed = this.editedCube(at.key);
    if (changed) return mirrorValue(changed.cells[at.cell], at.mirrorX, at.mirrorZ);
    const cube = this.entryAt(x, y, z)?.cube;
    return cube ? this.cellsOf(cube)[cubeIndex(mod(x), mod(y), mod(z))] : 0;
  }

  // ----- Die Schnittstelle des Spiels -----

  override getBlock(x: number, y: number, z: number): number {
    return this.value(x, y, z) & 0xffff;
  }

  override getCellState(x: number, y: number, z: number): number {
    return (this.value(x, y, z) >>> 16) & 0xff;
  }

  override isKnown(x: number, y: number, z: number): boolean {
    if (!this.entryAt(x, y, z)?.cube) return false;
    const key = this.locateCell(x, y, z).key;
    if (this.absent(key)) return false;
    this.editedCube(key);
    return !this.broken.has(key);
  }

  override isLoadedAt(x: number, z: number, y = this.height(x, z) + 1): boolean {
    return [-4, 0, 3].every((dy) => !!this.entryAt(Math.floor(x), Math.floor(y + dy), Math.floor(z))?.cube);
  }

  override isLocked(): boolean {
    return false;
  }

  override scanRange(x: number, z: number, y?: number): [number, number] {
    if (y !== undefined) return [Math.floor(y) - 40, Math.floor(y) + 40];
    const h = this.height(x, z);
    return [h - 20, h + 40];
  }

  private writable(x: number, y: number, z: number): Writable | null {
    if (!this.isKnown(x, y, z)) return null;
    const at = this.locateCell(x, y, z);
    let cube = this.editedCube(at.key);
    if (!cube) {
      const e = this.entryAt(x, y, z)!;
      const h = this.home(e.cx, e.cy, e.cz);
      cube = { cells: mirrorCells(this.cellsOf(e.cube!), h.mirrorX, h.mirrorZ).slice(), placed: new Set(), entities: new Map() };
      // Erst eingetragen, wenn wirklich etwas geändert wird
    }
    return { ...at, cube };
  }

  /** `value` so, wie er an der angefragten Stelle aussehen soll. */
  private change(at: Writable, value: number): void {
    const { key, cell, cube } = at;
    this.edited.set(key, cube);
    cube.cells[cell] = mirrorValue(value >>> 0, at.mirrorX, at.mirrorZ);
    let cells = this.stale.get(key);
    if (!cells) this.stale.set(key, (cells = new Set()));
    cells.add(cell);
    let lamps = this.lamps.get(key);
    if (!lamps) this.lamps.set(key, (lamps = new Set()));
    const id = value & 0xffff;
    if (LIGHT_EMIT[id] && !IS_OPAQUE[id]) lamps.add(cell);
    else lamps.delete(cell);
    this.touch(key);
  }

  override setBlock(x: number, y: number, z: number, id: number, state = 0): boolean {
    const at = this.writable(x, y, z);
    if (!at) return false;
    const old = at.cube.cells[at.cell] & 0xffff;
    if (old !== id) at.cube.entities.delete(at.cell); // ein anderer Block: der Inhalt verschwindet
    if (id === BlockType.AIR) at.cube.placed.delete(at.cell);
    this.change(at, (id & 0xffff) | ((state & 0xff) << 16));
    return true;
  }

  override setCellState(x: number, y: number, z: number, value: number): boolean {
    const at = this.writable(x, y, z);
    if (!at) return false;
    this.change(at, (at.cube.cells[at.cell] & 0xffff) | ((value & 0xff) << 16));
    return true;
  }

  override isPlaced(x: number, y: number, z: number): boolean {
    const at = this.locateCell(x, y, z);
    return this.editedCube(at.key)?.placed.has(at.cell) ?? false;
  }

  override markPlaced(x: number, y: number, z: number, on: boolean): void {
    const at = this.writable(x, y, z);
    if (!at || at.cube.placed.has(at.cell) === on) return;
    this.edited.set(at.key, at.cube);
    if (on) at.cube.placed.add(at.cell);
    else at.cube.placed.delete(at.cell);
    this.touch(at.key);
  }

  override entityAt(x: number, y: number, z: number): BlockEntity | undefined {
    const at = this.locateCell(x, y, z);
    return this.editedCube(at.key)?.entities.get(at.cell);
  }

  override ensureEntity(x: number, y: number, z: number, kind: EntityKind): BlockEntity | undefined {
    const at = this.writable(x, y, z);
    if (!at) return undefined;
    let e = at.cube.entities.get(at.cell);
    if (!e) {
      e = createEntity(kind);
      at.cube.entities.set(at.cell, e);
      this.edited.set(at.key, at.cube);
      this.touch(at.key);
    }
    return e;
  }

  override markEntityChanged(x: number, y: number, z: number): void {
    const key = this.locateCell(x, y, z).key;
    if (this.edited.has(key)) this.touch(key);
  }

  override forEachEntity(visit: (x: number, y: number, z: number, e: BlockEntity) => void): void {
    for (const [key, cube] of this.edited) {
      if (!cube.entities.size) continue;
      // Läuft, sobald irgendein Abbild geladen ist, und dann genau einmal; gemeldet wird die Stelle dort
      const image = this.images.get(key)?.values().next().value;
      if (!image) continue;
      const { mirrorX, mirrorZ } = this.home(image.cx, image.cy, image.cz);
      for (const [cell, e] of [...cube.entities]) {
        const lx = cell % S, lz = Math.floor(cell / S) % S;
        visit(
          image.cx * S + (mirrorX ? S - 1 - lx : lx),
          image.cy * S + Math.floor(cell / (S * S)),
          image.cz * S + (mirrorZ ? S - 1 - lz : lz),
          e,
        );
      }
    }
  }

  /**
   * Näherung des Lichts für die Regeln der Gegner; das gezeichnete Licht rechnet der Mesher. Himmel: kein
   * undurchsichtiger Block darüber. Blocklicht: Fackeln in der Nähe, ohne Wände zu beachten.
   */
  override lightAt(x: number, y: number, z: number): number | null {
    if (!this.entryAt(x, y, z)?.cube) return null;
    let sky = 15;
    for (let i = 0; i <= SKY_REACH && sky; i++) if (IS_OPAQUE[this.getBlock(x, y + i, z)]) sky = 0;
    let block = 0;
    const cx = Math.floor(x / S), cy = Math.floor(y / S), cz = Math.floor(z / S);
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const h = this.home(cx + dx, cy + dy, cz + dz);
      for (const cell of this.lamps.get(h.key) ?? []) {
        const lx = cell % S, ly = Math.floor(cell / (S * S)), lz = Math.floor(cell / S) % S;
        const d = Math.abs((cx + dx) * S + (h.mirrorX ? S - 1 - lx : lx) - x)
          + Math.abs((cy + dy) * S + ly - y)
          + Math.abs((cz + dz) * S + (h.mirrorZ ? S - 1 - lz : lz) - z);
        block = Math.max(block, 14 - d);
      }
    }
    return packLight(sky, block);
  }

  // ----- Laden und Zeichnen -----

  /** Wächst, wenn Würfel erstmals gezeichnet oder entladen werden. */
  coverVersion = 0;

  /** Alle Würfel, die zu sehen sind. */
  forEachDrawn(visit: (cx: number, cy: number, cz: number) => void): void {
    for (const e of this.entries.values()) if (e.drawn) visit(e.cx, e.cy, e.cz);
  }

  /** Gibt es irgendwo veränderte Würfel? */
  get changed(): boolean {
    return this.indexed.size > 0 || this.edited.size > 0;
  }

  /** Die veränderten Zellen dieses Würfels, wie er hier liegt; null, wenn unverändert. */
  editsAt(cx: number, cy: number, cz: number): Uint32Array | null {
    const h = this.home(cx, cy, cz);
    let cube = this.edited.get(h.key);
    if (!cube) {
      // Für die Fernsicht nicht aufgeklappt behalten: das wären 128 KB je Würfel
      const saved = this.stored.get(h.key);
      if (!saved || this.broken.has(h.key)) return null;
      if (this.images.has(h.key)) cube = this.editedCube(h.key);
      else {
        try {
          cube = fromSaved(this.kern, saved);
        } catch {
          return null;
        }
      }
    }
    return cube ? mirrorCells(cube.cells, h.mirrorX, h.mirrorZ) : null;
  }

  /** Liegt in dieser Würfelsäule irgendeine Fläche? */
  visibleColumn(cx: number, cz: number): boolean {
    for (const map of [this.entries, this.leaving]) {
      for (const e of map.values()) if (e.cx === cx && e.cz === cz && e.meshes.length) return true;
    }
    return false;
  }

  /** Für die Tests: entladene Würfel, die noch stehen. */
  get lingering(): number {
    return this.leaving.size;
  }

  /** Blendet die entladenen Würfel aus, deren Ersatz laut `ready` da ist. */
  releaseLeaving(ready: (cx: number, cy: number, cz: number) => boolean): void {
    for (const [key, e] of this.leaving) {
      if (!ready(e.cx, e.cy, e.cz)) continue;
      for (const m of e.meshes) this.fader?.out(m, e.cx * S, e.cy * S, e.cz * S, () => m.geometry.dispose());
      this.leaving.delete(key);
    }
  }

  /** Ist dieser Würfel zu sehen (auch wenn er keine Flächen hat)? */
  drawn(cx: number, cy: number, cz: number): boolean {
    return this.entries.get(keyOf(cx, cy, cz))?.drawn ?? false;
  }

  /** Ist der Boden um die Stelle da und gezeichnet? */
  readyAt(x: number, y: number, z: number): boolean {
    return this.isLoadedAt(x, z, y) && !!this.entryAt(Math.floor(x), Math.floor(y), Math.floor(z))?.meshed;
  }

  get loadState() {
    return { loaded: this.entries.size, wanted: this.wanted.length, running: this.running };
  }

  /** Einmal je Bild: Änderungen nachzeichnen und um die Stelle herum nachladen. */
  update(px: number, py: number, pz: number): void {
    this.flush();
    const started = performance.now();
    const pcx = Math.floor(px / S), pcy = Math.floor(py / S), pcz = Math.floor(pz / S);
    const center = `${keyOf(pcx, pcy, pcz)},${this.radius}`;
    if (center !== this.center) {
      this.center = center;
      this.recenter(pcx, pcy, pcz);
      this.forget(px, pz);
      // Schlägt das Lesen fehl, wird es beim nächsten Würfelwechsel noch einmal versucht
      this.fetchAround(px, pz).catch((e) => console.error('Gespeicherte Würfel nicht gelesen', e));
    }
    let missing = 0;
    for (const w of this.wanted) {
      const e = this.entries.get(keyOf(w.cx, w.cy, w.cz));
      if (!e) {
        missing++;
        if (this.free() > 0) this.generate(w.cx, w.cy, w.cz);
      } else if (w.inner && !e.meshed && e.cube) {
        if (this.free() > 0) this.mesh(e);
      }
      if (this.free() <= 0 || performance.now() - started > STREAM_MS) break;
    }
    this.stats.queued = missing;
  }

  /** Alle Meshes relativ zum Bezugspunkt setzen. */
  placeMeshes(): void {
    let shown = 0;
    for (const e of this.leaving.values()) {
      for (const m of e.meshes) m.position.set(localX(e.cx * S), e.cy * S, localZ(e.cz * S));
    }
    for (const e of this.entries.values()) {
      for (const m of e.meshes) m.position.set(localX(e.cx * S), e.cy * S, localZ(e.cz * S));
      if (e.meshes.length) shown++;
    }
    this.stats.meshed = shown;
  }

  private free(): number {
    return this.workers.length * 3 - this.running;
  }

  private submit(job: Extract<CubeRequest, { id: number }>, done: (d: Reply) => void): void {
    this.waiting.set(job.id, done);
    this.running++;
    // Alle Würfel einer Säule an denselben Worker, damit er deren Gelände nur einmal berechnet
    const slot = job.type === 'gen' ? job.cx * 3 + job.cz : job.id;
    this.workers[Math.abs(slot) % this.workers.length].postMessage(job);
  }

  /** Welche Würfel gebraucht werden, die nächsten zuerst; außen eine Schicht mehr als Nachbarn zum Meshen. */
  private recenter(pcx: number, pcy: number, pcz: number): void {
    this.wanted = [];
    const keep = new Set<string>();
    const R = this.radius;
    // Nach oben zwei Ebenen mehr: von dort kommen die Schatten
    for (let dy = -RY - 1; dy <= RY + 3; dy++) for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
      const cx = pcx + dx, cy = pcy + dy, cz = pcz + dz;
      const inner = Math.abs(dx) <= R && Math.abs(dz) <= R && Math.abs(dy) <= RY;
      this.wanted.push({ cx, cy, cz, inner, d: dx * dx + dz * dz + 2 * dy * dy });
      keep.add(keyOf(cx, cy, cz));
    }
    this.wanted.sort((a, b) => a.d - b.d);
    for (const [key, e] of this.entries) {
      if (keep.has(key)) continue;
      if (e.meshes.length) this.leaving.set(key, e);
      this.entries.delete(key);
      const images = this.images.get(e.home);
      images?.delete(e);
      if (images && !images.size) this.images.delete(e.home);
      this.coverVersion++;
    }
  }

  private drop(e: Entry): void {
    for (const m of e.meshes) {
      this.fader?.end(m);
      this.scene?.remove(m);
      m.geometry.dispose();
    }
    e.meshes = [];
  }

  /** Der veränderte Stand dieses Würfels, so gespiegelt, wie er hier liegt; null, wenn unverändert. */
  private fromEdits(cx: number, cy: number, cz: number): Packed | null {
    const h = this.home(cx, cy, cz);
    const cube = this.editedCube(h.key);
    return cube ? pack(this.kern, mirrorCells(cube.cells, h.mirrorX, h.mirrorZ)) : null;
  }

  private generate(cx: number, cy: number, cz: number): void {
    const key = keyOf(cx, cy, cz);
    const e: Entry = { cx, cy, cz, cube: null, meshed: false, drawn: false, version: 0, meshes: [], home: this.home(cx, cy, cz).key };
    this.entries.set(key, e);
    let images = this.images.get(e.home);
    if (!images) this.images.set(e.home, (images = new Set()));
    images.add(e);
    // Gespeichert, aber noch nicht gelesen: warten, sonst stünde hier unverändertes Gelände
    if (this.absent(e.home)) return;
    const changed = this.fromEdits(cx, cy, cz);
    if (changed || cy * S >= SKY_TOP) {
      e.cube = changed ?? this.air;
      return;
    }
    this.submit({ type: 'gen', id: this.jobId++, cx, cy, cz }, ({ cube }) => {
      // Inzwischen entladen? Oder in einem anderen Abbild geändert, während dieser Würfel entstand?
      if (this.entries.get(key) === e && !this.absent(e.home)) e.cube = this.fromEdits(cx, cy, cz) ?? cube;
    });
  }

  /**
   * Flächen und Licht eines Würfels berechnen, sobald seine Umgebung da ist: alle 26 Nachbarn und für die
   * Schatten die beiden Ebenen darüber.
   */
  private mesh(e: Entry, group?: Group): void {
    const around: Surroundings = { cubes: [], floors: [] };
    const empty = e.cube!.empty;
    let solid = e.cube!.solid;
    for (let dy = -1; dy <= 3; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const c = this.entries.get(keyOf(e.cx + dx, e.cy + dy, e.cz + dz))?.cube;
      if (!c) return;
      if (dy <= 1) {
        around.cubes[cubeSlot(dx, dy, dz)] = c.data;
        // Nur volle Würfel an den sechs Seiten verdecken alles
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) === 1) solid &&= c.solid;
      } else around.floors[floorSlot(dx, dy - 2, dz)] = c.floor;
    }
    e.meshed = true;
    const version = ++e.version;
    const apply = (data: ChunkMeshData | null) => () => {
      if (e.version !== version || this.entries.get(keyOf(e.cx, e.cy, e.cz)) !== e) return;
      // Stand hier noch der entladene Würfel, löst der neue ihn ohne Überblenden ab
      const at = keyOf(e.cx, e.cy, e.cz);
      const old = this.leaving.get(at);
      if (old) {
        this.drop(old);
        this.leaving.delete(at);
      }
      this.drop(e);
      if (data?.opaque) e.meshes.push(this.toMesh(e, data.opaque, false));
      if (data?.transparent) e.meshes.push(this.toMesh(e, data.transparent, true));
      // Neu Erschienenes blendet ein, eine Änderung ist sofort da
      for (const m of e.meshes) {
        if (e.drawn || old) this.scene?.add(m);
        else this.fader?.in(m);
      }
      if (!e.drawn) {
        e.drawn = true;
        this.coverVersion++;
      }
    };
    if (group) group.open++;
    const done = (f: () => void) => (group ? group.finish(f) : f());
    if (empty || solid) done(apply(null));
    else this.submit({ type: 'mesh', id: this.jobId++, around }, ({ mesh: data }) => done(apply(data)));
  }

  private toMesh(e: Entry, a: MeshArrays, transparent: boolean): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(a.position, 3));
    g.setAttribute('uv', new BufferAttribute(a.uv, 2));
    g.setAttribute('layer', new BufferAttribute(a.layer, 1));
    g.setAttribute('shade', new BufferAttribute(a.shade, 1));
    g.setAttribute('light', new BufferAttribute(a.light, 1));
    g.setIndex(new BufferAttribute(a.index, 1));
    g.boundingSphere = BOUNDS.clone();
    const m = new Mesh(g, transparent ? this.materials!.transparent : this.materials!.opaque);
    m.position.set(localX(e.cx * S), e.cy * S, localZ(e.cz * S));
    if (transparent) m.renderOrder = 1;
    return m;
  }

  /** Geänderte Würfel neu packen und alles neu berechnen, was davon abhängt; alle zusammen getauscht. */
  private flush(): void {
    if (!this.stale.size) return;
    const again = new Set<Entry>();
    // Derselbe Würfel kann mehrfach geladen sein, nahe den Drehpunkten der projektiven Ebene
    for (const e of this.entries.values()) {
      if (!e.cube) continue;
      const h = this.home(e.cx, e.cy, e.cz);
      const cells = this.stale.get(h.key);
      if (!cells) continue;
      const before = e.cube;
      e.cube = this.fromEdits(e.cx, e.cy, e.cz)!;
      this.onCubeChanged?.(e.cx, e.cy, e.cz);
      const floorChanged = e.cube.floor.some((v, i) => v !== before.floor[i]);
      for (const cell of cells) {
        const lx = cell % S, ly = Math.floor(cell / (S * S)), lz = Math.floor(cell / S) % S;
        for (const [dx, dy, dz] of affectedBy(h.mirrorX ? S - 1 - lx : lx, ly, h.mirrorZ ? S - 1 - lz : lz, floorChanged)) {
          const n = this.entries.get(keyOf(e.cx + dx, e.cy + dy, e.cz + dz));
          // Noch nicht berechnete kommen beim Nachladen ohnehin mit den neuen Daten dran
          if (n?.meshed) again.add(n);
        }
      }
    }
    this.stale.clear();
    const group = new Group();
    for (const e of again) this.mesh(e, group);
    group.close();
  }
}

const BOUNDS = new Sphere(new Vector3(S / 2, S / 2, S / 2), (Math.sqrt(3) * S) / 2 + 1);

/** Alle Würfel einer Änderung werden gleichzeitig getauscht, sonst klafft kurz ein Loch an den Grenzen. */
class Group {
  open = 0;
  private ready: (() => void)[] = [];
  private closed = false;

  finish(apply: () => void) {
    this.ready.push(apply);
    this.flush();
  }

  /** Erst aufrufen, wenn alle Aufträge vergeben sind. */
  close() {
    this.closed = true;
    this.flush();
  }

  private flush() {
    if (!this.closed || this.ready.length < this.open) return;
    for (const apply of this.ready) apply();
    this.ready = [];
  }
}
