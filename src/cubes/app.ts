/**
 * Die Würfelwelt (`?cubes=1`): laufen oder fliegen, abbauen und Blöcke setzen, mit Statik und Speichern (save.ts).
 *
 * Koordinaten werden nie umgebrochen: man läuft über jeden Rand einfach weiter. Was dort liegt, sagt die
 * Form der Welt (form.ts). Läuft neben dem Spiel und berührt dessen gespeicherte Welten nicht.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, EdgesGeometry, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Sphere, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { BlockRegistry, IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { raycast, type RayHit } from '../gameplay/Raycast';
import { CUBE_SIZE, cubeIndex, instantiateCubes } from '../kern/cube';
import { cubeSlot, floorSlot, type Surroundings } from '../kern/view';
import type { ChunkMeshData, MeshArrays } from '../meshing/GreedyMesher';
import { acquireWorldLock, releaseWorldLock } from '../persistence/WorldLock';
import type { SavedCube } from '../persistence/cubeStorage';
import { createChunkMaterials } from '../world/ChunkMaterials';
import { tileAverageColor } from '../blocks/TextureAtlas';
import { analyze, type Structure } from '../world/Stability';
import { CubePlayer } from './body';
import { Falling, type FallingBlock } from './falling';
import { seedToNumber } from '../world/WorldSeed';
import { canonical, formNumber, FORMS, mirrorCells, parseShape, SIZES, type WorldShape } from './form';
import { affectedBy } from './edit';
import { pack, type Packed } from './pack';
import { fromSaved, openCubeDb, readFalling, readLast, readPlayer, toSaved, worldId, writeFalling, writeLast, writePlayer, type CubeDb, type EditedCube } from './save';
import type { CubeRequest } from './worker';

const params = new URLSearchParams(location.search);
// Ohne Angaben in der Adresse öffnet sich die zuletzt besuchte Welt
const lastOpened = ['seed', 'form', 'size'].some((n) => params.has(n)) ? null : readLast();
const seedText = params.get('seed') ?? lastOpened?.seed ?? 'voxel';
const shape: WorldShape = { seed: BigInt(seedToNumber(seedText)), ...parseShape(params.get('form') ?? lastOpened?.form ?? null, params.get('size') ?? lastOpened?.size ?? null) };
const world = worldId(shape);
writeLast({ seed: seedText, form: shape.form, size: `${shape.sizeX}x${shape.sizeZ}` });
/** Ab dieser Höhe ist nur noch Luft (SKY_TOP in kern/src/terrain.rs). */
const SKY_TOP = 416;
/** Sichtweite in Würfeln, waagrecht und senkrecht. */
const R = Math.max(2, Math.min(10, Number(params.get('rd')) || 5));
/** Senkrecht so weit, dass man von den Inseln den Boden sieht. */
const RY = 6;
const S = CUBE_SIZE;

interface Entry {
  cx: number; cy: number; cz: number;
  /** null, solange der Würfel noch erzeugt wird. */
  cube: Packed | null;
  meshed: boolean;
  /** Zählt die Aufträge: nur das Ergebnis des neuesten wird angezeigt. */
  version: number;
  meshes: Mesh[];
}

const res = await fetch(new URL('kern/elmo_kern.wasm', document.baseURI));
if (!res.ok) throw new Error(`Weltkern nicht geladen (${res.status})`);
const wasm = await res.arrayBuffer();

/** Hoch in der Luft gibt es nichts zu rechnen: alle diese Würfel sind derselbe leere. */
const kern = await instantiateCubes(wasm);
const air: Packed = pack(kern, new Uint32Array(S * S * S));
/** Veränderte Würfel im Grundrechteck: `stored` aus dem Speicher, `edited` sobald einer gebraucht wurde. */
const edited = new Map<string, EditedCube>();
let stored = new Map<string, SavedCube>();
/** Würfel, die sich nicht lesen ließen. Sie werden nie überschrieben (B9). */
const broken = new Set<string>();
/** Noch nicht bestätigt gespeichert. */
const dirty = new Set<string>();
/** Warum nichts geändert werden kann, bzw. warum das Speichern gerade nicht klappt. */
let locked = '', saveError = '';
let db: CubeDb | null = null;
if (!(await acquireWorldLock(`cubes|${world}`))) {
  locked = 'Diese Welt ist in einem anderen Tab offen: hier lässt sich nichts ändern.';
}
try {
  db = await openCubeDb();
  stored = await db.load(world);
} catch (e) {
  console.warn('Spielstand nicht erreichbar', e);
  // Lieber nichts ändern lassen, als Gespeichertes mit einem Stand ohne es zu überschreiben
  locked = 'Der Spielstand lässt sich nicht öffnen: hier lässt sich nichts ändern.';
}

function editedCube(key: string): EditedCube | undefined {
  let cube = edited.get(key);
  const saved = cube ? undefined : stored.get(key);
  if (saved && !broken.has(key)) {
    try {
      edited.set(key, (cube = fromSaved(kern, saved)));
    } catch (e) {
      console.warn('Gespeicherter Würfel nicht lesbar', key, e);
      broken.add(key);
    }
  }
  return cube;
}

function save() {
  if (!db || !dirty.size) return;
  const keys = [...dirty];
  dirty.clear();
  const failed = (e: unknown) => {
    console.warn('Speichern fehlgeschlagen', e);
    for (const k of keys) dirty.add(k);
    saveError = 'Speichern fehlgeschlagen, wird erneut versucht.';
  };
  try {
    db.write(world, keys.map((k) => [k, toSaved(kern, edited.get(k)!)])).then(() => { saveError = ''; }, failed);
  } catch (e) {
    failed(e);
  }
}

// Worker: Aufträge der Reihe nach verteilen
const workers = Array.from({ length: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.postMessage({ type: 'init', wasm, shape } satisfies CubeRequest);
  return w;
});
type Reply = { cube: Packed; mesh: ChunkMeshData };
const waiting = new Map<number, (data: Reply) => void>();
let jobId = 0, running = 0;
for (const w of workers) {
  w.onmessage = (e) => {
    running--;
    const done = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    done?.(e.data);
  };
  w.onerror = (e) => console.error('Würfel-Worker', e.message);
}
const free = () => workers.length * 3 - running;
function submit(job: Extract<CubeRequest, { id: number }>, done: (d: Reply) => void) {
  waiting.set(job.id, done);
  running++;
  // Alle Würfel einer Säule an denselben Worker, damit er deren Gelände nur einmal berechnet
  const slot = job.type === 'gen' ? job.cx * 3 + job.cz : job.id;
  workers[Math.abs(slot) % workers.length].postMessage(job);
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
// Anzeigen des Spiels, die hier nichts bedeuten
for (const id of ['overlay', 'stats', 'hotbar', 'break', 'notice']) document.getElementById(id)!.style.display = 'none';
const hud = document.getElementById('hud')!;
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new Scene();
const sky = new Color();
scene.background = sky;
const camera = new PerspectiveCamera(75, 1, 0.1, (R + 3) * S * 2);
camera.rotation.order = 'YXZ';
const materials = createChunkMaterials();
/** Himmel und Nebel haben dieselbe Farbe; in der Tiefe wird beides dunkel. */
function paintSky(y: number) {
  const f = Math.max(0.04, Math.min(1, 1 + y / 32));
  sky.setRGB(0.6 * f, 0.78 * f, 0.95 * f, SRGBColorSpace);
  materials.setFog([0.6 * f, 0.78 * f, 0.95 * f], (R - 1.5) * S, R * S);
}
const resize = () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
};
window.addEventListener('resize', resize);
resize();

const num = (name: string, fallback: number) => (params.has(name) ? Number(params.get(name)) || 0 : fallback);
const heightAt = (x: number, z: number) => kern.height(shape.seed, formNumber(shape.form), shape.sizeX, shape.sizeZ, x, z);
/** Ein Startplatz an Land mit etwas Abwechslung in der Nähe: der beste von ein paar Dutzend. */
function startSpot(): [number, number] {
  let best: [number, number] = [8, 8], score = -1;
  for (let i = 0; i < 80; i++) {
    const x = 8 + ((i * 389) % 4096), z = 8 + ((i * 1013) % 4096);
    const h = heightAt(x, z);
    if (h < 68 || h > 100) continue;
    const near = [[150, 0], [-150, 0], [0, 150], [0, -150], [0, -300]].map(([dx, dz]) => heightAt(x + dx, z + dz));
    const spread = Math.min(80, Math.max(...near) - Math.min(...near));
    if (spread > score) [best, score] = [[x, z], spread];
  }
  return best;
}
const given = ['x', 'y', 'z'].some((n) => params.has(n));
const back = given ? null : readPlayer(world);
const [spotX, spotZ] = back ? [back.x, back.z] : params.has('x') || params.has('z') ? [8, 8] : startSpot();
const startX = num('x', spotX), startZ = num('z', spotZ);
const ground = heightAt(Math.floor(startX), Math.floor(startZ));
const body = new CubePlayer();
/** `y` ist die Augenhöhe; `speed` gilt beim Fliegen. */
const player = {
  x: startX, y: back?.y ?? num('y', Math.max(64, ground) + 4 + body.eyeHeight), z: startZ,
  yaw: back?.yaw ?? 0, pitch: back?.pitch ?? -0.2, speed: 30,
  // Wer eine Höhe in die Adresse schreibt, will dorthin schauen und nicht fallen
  flying: back ? !!back.flying : params.has('y'),
};

const keep = () => {
  if (locked) return;
  writePlayer(world, { x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch, flying: player.flying });
  writeFalling(world, falling.list().map(({ id, x, y, z }) => ({ id, x, y, z })));
};
setInterval(() => { keep(); save(); }, 2000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { keep(); save(); } });
window.addEventListener('pagehide', () => { keep(); save(); releaseWorldLock(); });
// Aus dem Zurück-Speicher des Browsers geholt: die Sperre ist weg, also neu laden
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
const keys = new Set<string>();
let lamp = false;
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyG' && !e.repeat) {
    player.flying = !player.flying;
    body.vel = [0, 0, 0];
  }
  if (e.code === 'KeyL' && !e.repeat) materials.setLamp((lamp = !lamp) ? 1 : 0);
  const digit = /^Digit([1-9])$/.exec(e.code);
  if (digit) slot = Number(digit[1]) - 1;
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('click', () => { void canvas.requestPointerLock(); });
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0025;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - e.movementY * 0.0025));
});
// Beim Laufen ändert das Rad nichts
window.addEventListener('wheel', (e) => { player.speed = Math.max(5, Math.min(300, player.speed * (e.deltaY < 0 ? 1.25 : 0.8))); });

/** Die Welt, wie die Spielfigur sie sieht. Solange der Boden darunter fehlt, wird nicht gerechnet. */
const solids = {
  getBlock: (x: number, y: number, z: number) => blockAt(x, y, z),
  getCellState: () => 0,
  isLoadedAt: (x: number, z: number) => {
    const y = body.pos[1];
    return [-4, 0, 3].every((dy) => entryAt(Math.floor(x), Math.floor(y + dy), Math.floor(z))?.cube);
  },
};

function walk(dt: number) {
  body.pos = [player.x, player.y - body.eyeHeight, player.z];
  body.yaw = player.yaw;
  if (!solids.isLoadedAt(player.x, player.z)) return;
  // In einem Block (nach dem Fliegen, oder verschüttet): nach oben heraus
  if (body.overlapsSolid(solids, ...body.pos)) {
    player.y = Math.floor(body.pos[1]) + 1.001 + body.eyeHeight;
    body.vel = [0, 0, 0];
    return;
  }
  const down = (...codes: string[]) => codes.some((c) => keys.has(c));
  body.update(dt, {
    forward: (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0),
    strafe: (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0),
    jump: down('Space'),
    sprint: down('ShiftLeft', 'ShiftRight'),
    sneak: down('KeyC'),
  }, solids);
  player.x = body.pos[0];
  player.y = body.pos[1] + body.eyeHeight;
  player.z = body.pos[2];
}

function move(dt: number) {
  if (!player.flying) return walk(dt);
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const up = (keys.has('Space') ? 1 : 0) - (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0);
  const step = player.speed * dt;
  player.x += (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * r) * step;
  player.z += (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * r) * step;
  player.y += up * step;
}

const entries = new Map<string, Entry>();
const keyOf = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;
/** Derselbe Würfel im Grundrechteck: Schlüssel für Änderungen, und wie er hier gespiegelt ist. */
function home(cx: number, cy: number, cz: number) {
  const c = canonical(shape.form, cx, cz, shape.sizeX / S, shape.sizeZ / S);
  return { key: keyOf(c.x, cy, c.z), mirrorX: c.mirrorX, mirrorZ: c.mirrorZ };
}
let wanted: { cx: number; cy: number; cz: number; d: number; inner: boolean }[] = [];
let center = '';

/** Welche Würfel gebraucht werden, die nächsten zuerst; außen eine Schicht mehr als Nachbarn zum Meshen. */
function recenter(pcx: number, pcy: number, pcz: number) {
  wanted = [];
  const keep = new Set<string>();
  // Nach oben zwei Ebenen mehr: von dort kommen die Schatten
  for (let dy = -RY - 1; dy <= RY + 3; dy++) for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
    const cx = pcx + dx, cy = pcy + dy, cz = pcz + dz;
    const inner = Math.abs(dx) <= R && Math.abs(dz) <= R && Math.abs(dy) <= RY;
    wanted.push({ cx, cy, cz, inner, d: dx * dx + dz * dz + 2 * dy * dy });
    keep.add(keyOf(cx, cy, cz));
  }
  wanted.sort((a, b) => a.d - b.d);
  for (const [key, e] of entries) {
    if (keep.has(key)) continue;
    drop(e);
    entries.delete(key);
  }
}

function drop(e: Entry) {
  for (const m of e.meshes) {
    scene.remove(m);
    m.geometry.dispose();
  }
  e.meshes = [];
}

const bounds = new Sphere(new Vector3(S / 2, S / 2, S / 2), (Math.sqrt(3) * S) / 2 + 1);
function toMesh(a: MeshArrays, transparent: boolean): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(a.position, 3));
  g.setAttribute('uv', new BufferAttribute(a.uv, 2));
  g.setAttribute('layer', new BufferAttribute(a.layer, 1));
  g.setAttribute('shade', new BufferAttribute(a.shade, 1));
  g.setAttribute('light', new BufferAttribute(a.light, 1));
  g.setIndex(new BufferAttribute(a.index, 1));
  g.boundingSphere = bounds.clone();
  const m = new Mesh(g, transparent ? materials.transparent : materials.opaque);
  if (transparent) m.renderOrder = 1;
  return m;
}

/** Der veränderte Stand dieses Würfels, so gespiegelt, wie er hier liegt; null, wenn unverändert. */
function fromEdits(cx: number, cy: number, cz: number): Packed | null {
  const h = home(cx, cy, cz);
  const cells = editedCube(h.key)?.cells;
  return cells ? pack(kern, mirrorCells(cells, h.mirrorX, h.mirrorZ)) : null;
}

function generate(cx: number, cy: number, cz: number) {
  const key = keyOf(cx, cy, cz);
  const e: Entry = { cx, cy, cz, cube: null, meshed: false, version: 0, meshes: [] };
  entries.set(key, e);
  const changed = fromEdits(cx, cy, cz);
  if (changed || cy * S >= SKY_TOP) {
    e.cube = changed ?? air;
    return;
  }
  submit({ type: 'gen', id: jobId++, cx, cy, cz }, ({ cube }) => {
    // Inzwischen entladen? Oder in einem anderen Abbild geändert, während dieser Würfel entstand?
    if (entries.get(key) === e) e.cube = fromEdits(cx, cy, cz) ?? cube;
  });
}

const at = (e: Entry, dx: number, dy: number, dz: number) => entries.get(keyOf(e.cx + dx, e.cy + dy, e.cz + dz))?.cube;

/**
 * Flächen und Licht eines Würfels berechnen, sobald seine Umgebung da ist: alle 26 Nachbarn und für die
 * Schatten die beiden Ebenen darüber.
 */
function mesh(e: Entry, group?: Group) {
  const around: Surroundings = { cubes: [], floors: [] };
  let empty = e.cube!.empty, solid = e.cube!.solid;
  for (let dy = -1; dy <= 3; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = at(e, dx, dy, dz);
    if (!c) return;
    if (dy <= 1) {
      around.cubes[cubeSlot(dx, dy, dz)] = c.data;
      // Nur volle Würfel an den sechs Seiten verdecken alles
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) === 1) solid &&= c.solid;
    } else around.floors[floorSlot(dx, dy - 2, dz)] = c.floor;
  }
  e.meshed = true;
  const version = ++e.version;
  const show = (data: ChunkMeshData | null) => () => {
    if (e.version !== version || entries.get(keyOf(e.cx, e.cy, e.cz)) !== e) return;
    drop(e);
    if (data?.opaque) e.meshes.push(toMesh(data.opaque, false));
    if (data?.transparent) e.meshes.push(toMesh(data.transparent, true));
    for (const m of e.meshes) scene.add(m);
  };
  if (group) group.open++;
  const done = (apply: () => void) => (group ? group.finish(apply) : apply());
  if (empty || solid) done(show(null));
  else submit({ type: 'mesh', id: jobId++, around }, ({ mesh: data }) => done(show(data)));
}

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

const decoded = new WeakMap<Packed, Uint32Array>();
function cellsOf(cube: Packed): Uint32Array {
  let cells = decoded.get(cube);
  if (!cells) {
    const c = kern.decode(cube.data)!;
    decoded.set(cube, (cells = c.cells()));
    c.free();
  }
  return cells;
}

const mod = (v: number) => ((v % S) + S) % S;
const entryAt = (x: number, y: number, z: number) =>
  entries.get(keyOf(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S)));

/** Block-ID an der Stelle; Luft, wo noch nichts geladen ist. */
function blockAt(x: number, y: number, z: number): number {
  const cube = entryAt(x, y, z)?.cube;
  return cube ? cellsOf(cube)[cubeIndex(mod(x), mod(y), mod(z))] & 0xffff : BlockType.AIR;
}

type Change = [x: number, y: number, z: number, id: number];

/** Zellenindex im Grundrechteck zur Stelle (x, y, z). */
function homeCell(x: number, y: number, z: number, h: { mirrorX: boolean; mirrorZ: boolean }): number {
  return cubeIndex(h.mirrorX ? S - 1 - mod(x) : mod(x), mod(y), h.mirrorZ ? S - 1 - mod(z) : mod(z));
}

/** Bekannt und veränderbar. */
function isKnown(x: number, y: number, z: number): boolean {
  const e = entryAt(x, y, z);
  if (!e?.cube || locked) return false;
  const key = home(e.cx, e.cy, e.cz).key;
  editedCube(key);
  return !broken.has(key);
}

const structure: Structure = {
  isKnown,
  getBlock: blockAt,
  isPlaced: (x, y, z) => {
    const h = home(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S));
    return editedCube(h.key)?.placed.has(homeCell(x, y, z, h)) ?? false;
  },
};

/** Trägt Blöcke ein und berechnet alles neu, was davon abhängt. Stellen, an denen das nicht geht, bleiben. */
function write(changes: Change[]) {
  const touched = new Map<string, EditedCube>();
  for (const [x, y, z, id] of changes) {
    if (!isKnown(x, y, z)) continue;
    const e = entryAt(x, y, z)!;
    const h = home(e.cx, e.cy, e.cz);
    let cube = touched.get(h.key);
    if (!cube) {
      const before = editedCube(h.key);
      cube = { cells: before?.cells.slice() ?? mirrorCells(cellsOf(e.cube!), h.mirrorX, h.mirrorZ).slice(), placed: new Set(before?.placed) };
      touched.set(h.key, cube);
    }
    const cell = homeCell(x, y, z, h);
    cube.cells[cell] = id;
    if (id === BlockType.AIR) cube.placed.delete(cell);
    else cube.placed.add(cell);
  }
  if (!touched.size) return;
  for (const [key, cube] of touched) {
    edited.set(key, cube);
    dirty.add(key);
  }
  const stale = new Set<Entry>();
  // Derselbe Würfel kann mehrfach geladen sein, nahe den Drehpunkten der projektiven Ebene
  for (const copy of entries.values()) {
    if (copy.cube && touched.has(home(copy.cx, copy.cy, copy.cz).key)) renew(copy, stale);
  }
  const group = new Group();
  for (const e of stale) mesh(e, group);
  group.close();
  save();
}

/** Übernimmt den geänderten Stand in einen geladenen Würfel und merkt vor, was neu berechnet werden muss. */
function renew(e: Entry, stale: Set<Entry>) {
  const before = e.cube!;
  const next = fromEdits(e.cx, e.cy, e.cz)!;
  const old = cellsOf(before), now = cellsOf(next);
  e.cube = next;
  const floorChanged = next.floor.some((v, i) => v !== before.floor[i]);
  for (let i = 0; i < now.length; i++) {
    if (now[i] === old[i]) continue;
    for (const [dx, dy, dz] of affectedBy(i % S, Math.floor(i / (S * S)), Math.floor(i / S) % S, floorChanged)) {
      const n = entries.get(keyOf(e.cx + dx, e.cy + dy, e.cz + dz));
      // Noch nicht berechnete kommen beim Nachladen ohnehin mit den neuen Daten dran
      if (n?.meshed) stale.add(n);
    }
  }
}

const falling = new Falling();
falling.add(readFalling(world));

const AROUND = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Nach Änderungen: was nicht mehr gehalten wird, verschwindet aus dem Gitter und fällt. */
function settle(changes: Change[]) {
  const starts = changes.flatMap(([x, y, z]) => AROUND.map(([dx, dy, dz]): [number, number, number] => [x + dx, y + dy, z + dz]));
  const collapsed: FallingBlock[] = analyze(structure, starts);
  if (!collapsed.length) return;
  write(collapsed.map((b): Change => [b.x, b.y, b.z, BlockType.AIR]));
  falling.add(collapsed);
  keep();
}

/** Setzt einen Block. false, wenn das hier gerade nicht geht. */
function setBlock(x: number, y: number, z: number, id: number): boolean {
  if (!isKnown(x, y, z)) return false;
  write([[x, y, z, id]]);
  settle([[x, y, z, id]]);
  return true;
}

// Fallende Blöcke: als einfarbige Würfel, gelandet wieder im Gitter
const fallingBox = new BoxGeometry(0.98, 0.98, 0.98);
const fallingColors = new Map<number, MeshBasicMaterial>();
let fallingMeshes: Mesh[] = [];
function fall(dt: number) {
  if (locked) return;
  const landed = falling.update(dt, { isKnown, getBlock: blockAt });
  if (landed.length) {
    const changes = landed.map((b): Change => [b.x, b.y, b.z, b.id]);
    write(changes);
    settle(changes);
    keep();
  }
  const list = falling.list();
  while (fallingMeshes.length > list.length) scene.remove(fallingMeshes.pop()!);
  list.forEach((f, i) => {
    let material = fallingColors.get(f.id);
    if (!material) fallingColors.set(f.id, (material = new MeshBasicMaterial({ color: tileAverageColor(BlockRegistry.get(f.id).tiles.side) })));
    let m = fallingMeshes[i];
    if (!m) scene.add((m = fallingMeshes[i] = new Mesh(fallingBox, material)));
    m.material = material;
    const below = IS_SOLID[blockAt(f.x, f.y - 1, f.z)] ? 0 : f.t;
    m.position.set(f.x + 0.5 - player.x, f.y + 0.5 - below, f.z + 0.5 - player.z);
  });
}

// Zielen, abbauen, setzen
const REACH = 8;
const HOTBAR: [number, string][] = [
  [BlockType.GRASS, 'Gras'], [BlockType.DIRT, 'Erde'], [BlockType.STONE, 'Stein'], [BlockType.PLANKS, 'Bretter'],
  [BlockType.WOOD, 'Stamm'], [BlockType.GLASS, 'Glas'], [BlockType.SAND, 'Sand'], [BlockType.LEAVES, 'Laub'],
  [BlockType.TORCH, 'Fackel'],
];
let slot = 2;
let target: RayHit | null = null;

const marker = new LineSegments(new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004)), new LineBasicMaterial({ color: 0x000000 }));
marker.visible = false;
scene.add(marker);

function aim() {
  const c = Math.cos(player.pitch);
  target = raycast(
    (x, y, z) => { const id = blockAt(x, y, z); return id !== BlockType.AIR && id !== BlockType.WATER; },
    player.x, player.y, player.z,
    -Math.sin(player.yaw) * c, Math.sin(player.pitch), -Math.cos(player.yaw) * c,
    REACH,
  );
  marker.visible = !!target;
  if (target) marker.position.set(target.x + 0.5 - player.x, target.y + 0.5, target.z + 0.5 - player.z);
}

function use(button: number) {
  aim();
  if (!target) return;
  if (button === 0) setBlock(target.x, target.y, target.z, BlockType.AIR);
  else if (button === 1) {
    const found = HOTBAR.findIndex(([id]) => id === blockAt(target!.x, target!.y, target!.z));
    if (found >= 0) slot = found;
  } else if (button === 2) {
    const x = target.x + target.nx, y = target.y + target.ny, z = target.z + target.nz;
    const free = [BlockType.AIR, BlockType.WATER].includes(blockAt(x, y, z));
    // Nicht in den eigenen Kopf bauen
    const here = player.flying
      ? x === Math.floor(player.x) && y === Math.floor(player.y) && z === Math.floor(player.z)
      : body.intersectsBlock(x, y, z);
    if (free && !here) setBlock(x, y, z, HOTBAR[slot][0]);
  }
}

window.addEventListener('mousedown', (e) => {
  if (document.pointerLockElement !== canvas) return; // der erste Klick fängt nur die Maus
  e.preventDefault();
  use(e.button);
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

/** Höchstzeit je Bild fürs Nachladen auf dem Haupt-Thread, damit es beim Fliegen nicht ruckelt. */
const STREAM_MS = 6;

function stream() {
  const started = performance.now();
  const pcx = Math.floor(player.x / S), pcy = Math.floor(player.y / S), pcz = Math.floor(player.z / S);
  if (keyOf(pcx, pcy, pcz) !== center) {
    center = keyOf(pcx, pcy, pcz);
    recenter(pcx, pcy, pcz);
  }
  let missing = 0;
  for (const w of wanted) {
    const e = entries.get(keyOf(w.cx, w.cy, w.cz));
    if (!e) {
      missing++;
      if (free() > 0) generate(w.cx, w.cy, w.cz);
    } else if (w.inner && !e.meshed && e.cube) {
      if (free() > 0) mesh(e);
    }
    if (free() <= 0 || performance.now() - started > STREAM_MS) break;
  }
  return missing;
}

let last = performance.now(), fps = 60;
const cost = { stream: 0, place: 0, render: 0 };
/** Stelle im Grundrechteck, und ob man gerade in einem gespiegelten Abbild ist. */
function whereAmI(): string {
  const c = canonical(shape.form, Math.floor(player.x), Math.floor(player.z), shape.sizeX, shape.sizeZ);
  const mirrored = c.mirrorX || c.mirrorZ ? '  (gespiegelt)' : '';
  const buried = blockAt(Math.floor(player.x), Math.floor(player.y), Math.floor(player.z)) !== BlockType.AIR ? '  (im Block)' : '';
  return `x ${c.x}  y ${Math.floor(player.y)}  z ${c.z}${mirrored}${buried}`;
}

// Form und Größe wählen: lädt die Seite mit der neuen Welt
const panel = document.createElement('form');
panel.style.cssText = 'position:fixed;right:8px;top:8px;display:flex;gap:6px;font:13px system-ui,sans-serif';
const choice = (name: string, options: [string, string][], value: string) => {
  const select = document.createElement('select');
  select.name = name;
  for (const [v, text] of options) select.add(new Option(text, v, false, v === value));
  panel.append(select);
};
choice('form', FORMS.map((f) => [f.id, f.label]), shape.form);
const current = shape.sizeX === shape.sizeZ ? `${shape.sizeX}` : `${shape.sizeX}x${shape.sizeZ}`;
const sizes: [string, string][] = SIZES.map((n) => [`${n}`, `${n.toLocaleString('de')} Blöcke`]);
if (!sizes.some(([v]) => v === current)) sizes.push([current, current]);
choice('size', sizes, current);
const seedInput = document.createElement('input');
seedInput.name = 'seed';
seedInput.value = seedText;
seedInput.title = 'Seed: ein anderer Text ergibt eine andere Welt';
seedInput.style.width = '9em';
// Tippen im Feld bewegt nicht die Spielfigur
seedInput.addEventListener('keydown', (e) => e.stopPropagation());
panel.prepend(seedInput);
const go = document.createElement('button');
go.textContent = 'Welt öffnen';
panel.append(go);
panel.addEventListener('submit', (e) => {
  e.preventDefault();
  keep();
  const next = new URLSearchParams({ cubes: '1' });
  for (const [k, v] of new FormData(panel)) next.set(k, String(v));
  location.search = next.toString();
});
document.body.append(panel);

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  move(dt);
  fall(dt);
  const t0 = performance.now();
  const missing = stream();
  const t1 = performance.now();
  paintSky(player.y);
  camera.position.set(0, player.y, 0);
  camera.rotation.set(player.pitch, player.yaw, 0);
  aim();
  let shown = 0;
  for (const e of entries.values()) {
    for (const m of e.meshes) m.position.set(e.cx * S - player.x, e.cy * S, e.cz * S - player.z);
    if (e.meshes.length) shown++;
  }
  const t2 = performance.now();
  renderer.render(scene, camera);
  cost.stream = t1 - t0; cost.place = t2 - t1; cost.render = performance.now() - t2;
  const note = locked || saveError || (broken.size ? 'Ein Teil des Spielstands ist nicht lesbar und bleibt unangetastet.' : '');
  hud.textContent = `Würfelwelt (Probe)${note ? `\n${note}` : ''}
${whereAmI()}
Würfel ${entries.size} geladen, ${shown} sichtbar${missing || running ? ', lädt …' : ''}
${Math.round(fps)} Bilder/s · ${player.flying ? `Fliegen, Tempo ${Math.round(player.speed)}` : 'Laufen'}
In der Hand: ${HOTBAR[slot][1]} (Tasten 1–9) · links abbauen, rechts setzen
Klick: Maus fangen · G: ${player.flying ? 'laufen' : 'fliegen'} · L: Lampe
${player.flying ? 'WASD, Leertaste hoch, Umschalt runter · Mausrad: Tempo' : 'WASD, Leertaste springen, Umschalt rennen, C ducken'}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Nur im Entwicklungsserver und im Test-Build: Zugriff zum Testen
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (window as unknown as { cubes: unknown }).cubes = {
    player,
    blockAt,
    setBlock,
    falling: () => falling.count,
    target: () => target,
    state: () => ({ loaded: entries.size, meshed: [...entries.values()].filter((e) => e.meshes.length).length, running, wanted: wanted.length, ...cost, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  };
}
