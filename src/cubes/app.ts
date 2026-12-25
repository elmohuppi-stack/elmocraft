/**
 * Die Würfelwelt (`?cubes=1`), Stufe 3: herumfliegen, abbauen und Blöcke setzen. Noch ohne Speichern und
 * Kollision: Änderungen bleiben nur, bis die Seite neu geladen wird. Läuft neben dem Spiel und berührt keine gespeicherte Welt.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, EdgesGeometry, LineBasicMaterial, LineSegments, Mesh, PerspectiveCamera, Scene, Sphere, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { BlockType } from '../blocks/BlockTypes';
import { raycast, type RayHit } from '../gameplay/Raycast';
import { CUBE_SIZE, cubeIndex, instantiateCubes } from '../kern/cube';
import { cubeSlot, floorSlot, type Surroundings } from '../kern/view';
import type { ChunkMeshData, MeshArrays } from '../meshing/GreedyMesher';
import { createChunkMaterials } from '../world/ChunkMaterials';
import { deltaX, deltaZ, WORLD_BLOCKS, wrapX, wrapZ } from '../world/Torus';
import { ISLAND_HIGH, ISLAND_LOW, TERRAIN_CUBES } from './generate';
import { affectedBy } from './edit';
import { pack, type Packed } from './pack';
import type { CubeRequest } from './worker';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? 'voxel';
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
/** Veränderte Würfel. Sie bleiben, auch wenn man wegfliegt, bis die Seite neu geladen wird. */
const edited = new Map<string, Packed>();

// Worker: Aufträge der Reihe nach verteilen
const workers = Array.from({ length: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.postMessage({ type: 'init', wasm, seed, sizeX: WORLD_BLOCKS, sizeZ: WORLD_BLOCKS } satisfies CubeRequest);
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
  workers[slot % workers.length].postMessage(job);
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
  const f = Math.max(0.08, Math.min(1, 1 + y / 96));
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

const player = { x: 8, y: Number(params.get('y')) || 100, z: 8, yaw: 0, pitch: -0.3, speed: 30 };
const keys = new Set<string>();
let lamp = false;
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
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
window.addEventListener('wheel', (e) => { player.speed = Math.max(5, Math.min(300, player.speed * (e.deltaY < 0 ? 1.25 : 0.8))); });

function move(dt: number) {
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const up = (keys.has('Space') ? 1 : 0) - (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0);
  const step = player.speed * dt;
  player.x = wrapX(player.x + (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * r) * step);
  player.z = wrapZ(player.z + (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * r) * step);
  player.y += up * step;
}

const entries = new Map<string, Entry>();
const keyOf = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;
const wrapCube = (c: number) => ((c % (WORLD_BLOCKS / S)) + WORLD_BLOCKS / S) % (WORLD_BLOCKS / S);
let wanted: { cx: number; cy: number; cz: number; d: number; inner: boolean }[] = [];
let center = '';

/** Welche Würfel gebraucht werden, die nächsten zuerst; außen eine Schicht mehr als Nachbarn zum Meshen. */
function recenter(pcx: number, pcy: number, pcz: number) {
  wanted = [];
  const keep = new Set<string>();
  // Nach oben zwei Ebenen mehr: von dort kommen die Schatten
  for (let dy = -RY - 1; dy <= RY + 3; dy++) for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
    const cx = wrapCube(pcx + dx), cy = pcy + dy, cz = wrapCube(pcz + dz);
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

function generate(cx: number, cy: number, cz: number) {
  const key = keyOf(cx, cy, cz);
  const e: Entry = { cx, cy, cz, cube: null, meshed: false, version: 0, meshes: [] };
  entries.set(key, e);
  const changed = edited.get(key);
  if (changed || (cy >= TERRAIN_CUBES && ((cy + 1) * S <= ISLAND_LOW || cy * S >= ISLAND_HIGH))) {
    e.cube = changed ?? air;
    return;
  }
  submit({ type: 'gen', id: jobId++, cx, cy, cz }, ({ cube }) => {
    if (entries.get(key) === e) e.cube = cube; // sonst inzwischen entladen
  });
}

const at = (e: Entry, dx: number, dy: number, dz: number) => entries.get(keyOf(wrapCube(e.cx + dx), e.cy + dy, wrapCube(e.cz + dz)))?.cube;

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
  entries.get(keyOf(Math.floor(wrapX(x) / S), Math.floor(y / S), Math.floor(wrapZ(z) / S)));

/** Block-ID an der Stelle; Luft, wo noch nichts geladen ist. */
function blockAt(x: number, y: number, z: number): number {
  const cube = entryAt(x, y, z)?.cube;
  return cube ? cellsOf(cube)[cubeIndex(mod(x), mod(y), mod(z))] & 0xffff : BlockType.AIR;
}

/** Setzt einen Block und berechnet alles neu, was davon abhängt. false, wenn die Stelle nicht geladen ist. */
function setBlock(x: number, y: number, z: number, id: number): boolean {
  const e = entryAt(x, y, z);
  if (!e?.cube) return false;
  const cells = cellsOf(e.cube).slice();
  cells[cubeIndex(mod(x), mod(y), mod(z))] = id;
  const next = pack(kern, cells);
  decoded.set(next, cells);
  const floorChanged = next.floor.some((v, i) => v !== e.cube!.floor[i]);
  e.cube = next;
  edited.set(keyOf(e.cx, e.cy, e.cz), next);
  const group = new Group();
  for (const [dx, dy, dz] of affectedBy(mod(x), mod(y), mod(z), floorChanged)) {
    const n = entries.get(keyOf(wrapCube(e.cx + dx), e.cy + dy, wrapCube(e.cz + dz)));
    // Noch nicht berechnete kommen beim Nachladen ohnehin mit den neuen Daten dran
    if (n?.meshed) mesh(n, group);
  }
  group.close();
  return true;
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
  if (target) marker.position.set(deltaX(player.x, target.x + 0.5), target.y + 0.5, deltaZ(player.z, target.z + 0.5));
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
    const here = wrapX(x) === Math.floor(player.x) && y === Math.floor(player.y) && wrapZ(z) === Math.floor(player.z);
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
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  move(dt);
  const t0 = performance.now();
  const missing = stream();
  const t1 = performance.now();
  paintSky(player.y);
  camera.position.set(0, player.y, 0);
  camera.rotation.set(player.pitch, player.yaw, 0);
  aim();
  let shown = 0;
  for (const e of entries.values()) {
    for (const m of e.meshes) m.position.set(deltaX(player.x, e.cx * S), e.cy * S, deltaZ(player.z, e.cz * S));
    if (e.meshes.length) shown++;
  }
  const t2 = performance.now();
  renderer.render(scene, camera);
  cost.stream = t1 - t0; cost.place = t2 - t1; cost.render = performance.now() - t2;
  hud.textContent = `Würfelwelt (Probe: Änderungen werden noch nicht gespeichert)
x ${Math.floor(player.x)}  y ${Math.floor(player.y)}  z ${Math.floor(player.z)}
Würfel ${entries.size} geladen, ${shown} sichtbar${missing || running ? ', lädt …' : ''}
${Math.round(fps)} Bilder/s · Tempo ${Math.round(player.speed)}
In der Hand: ${HOTBAR[slot][1]} (Tasten 1–9) · links abbauen, rechts setzen
Klick: Maus fangen · WASD, Leertaste hoch, Umschalt runter · Mausrad: Tempo · L: Lampe`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Nur im Entwicklungsserver und im Test-Build: Zugriff zum Testen
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (window as unknown as { cubes: unknown }).cubes = {
    player,
    blockAt,
    setBlock,
    target: () => target,
    state: () => ({ loaded: entries.size, meshed: [...entries.values()].filter((e) => e.meshes.length).length, running, wanted: wanted.length, ...cost, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  };
}
