/**
 * Die Würfelwelt (`?cubes=1`), Stufe 1: ansehen und darin herumfliegen. Noch ohne Licht, Bauen, Speichern
 * und Kollision. Läuft neben dem Spiel und berührt keine gespeicherte Welt.
 */
import { BufferAttribute, BufferGeometry, Color, Mesh, PerspectiveCamera, Scene, Sphere, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { IS_OPAQUE } from '../blocks/BlockRegistry';
import { CUBE_SIZE, instantiateCubes, type Cube } from '../kern/cube';
import type { ChunkMeshData, MeshArrays } from '../meshing/GreedyMesher';
import { createChunkMaterials } from '../world/ChunkMaterials';
import { deltaX, deltaZ, WORLD_BLOCKS, wrapX, wrapZ } from '../world/Torus';
import { ISLAND_HIGH, ISLAND_LOW, TERRAIN_CUBES } from './generate';
import { NEIGHBORS, padCube } from './mesher';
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
  cube: Cube | null;
  /** Nur Luft bzw. nur ein undurchsichtiger Block: dann muss oft nichts gemeshed werden. */
  empty: boolean;
  solid: boolean;
  meshed: boolean;
  busy: boolean;
  meshes: Mesh[];
}

const factory = await (async () => {
  const res = await fetch(new URL('kern/elmo_kern.wasm', document.baseURI));
  if (!res.ok) throw new Error(`Weltkern nicht geladen (${res.status})`);
  return instantiateCubes(await res.arrayBuffer());
})();

// Worker: Aufträge der Reihe nach verteilen
const workers = Array.from({ length: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.postMessage({ type: 'init', seed, sizeX: WORLD_BLOCKS, sizeZ: WORLD_BLOCKS } satisfies CubeRequest);
  return w;
});
const waiting = new Map<number, (data: { cells: Uint32Array; mesh: ChunkMeshData }) => void>();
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
function submit(job: Extract<CubeRequest, { id: number }>, transfer: Transferable[], done: (d: { cells: Uint32Array; mesh: ChunkMeshData }) => void) {
  waiting.set(job.id, done);
  running++;
  // Alle Würfel einer Säule an denselben Worker, damit er deren Gelände nur einmal berechnet
  const slot = job.type === 'gen' ? job.cx * 3 + job.cz : job.id;
  workers[slot % workers.length].postMessage(job, transfer);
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
window.addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); });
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
  for (let dy = -RY - 1; dy <= RY + 1; dy++) for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
    const cx = wrapCube(pcx + dx), cy = pcy + dy, cz = wrapCube(pcz + dz);
    const inner = Math.abs(dx) <= R && Math.abs(dz) <= R && Math.abs(dy) <= RY;
    wanted.push({ cx, cy, cz, inner, d: dx * dx + dz * dz + 2 * dy * dy });
    keep.add(keyOf(cx, cy, cz));
  }
  wanted.sort((a, b) => a.d - b.d);
  for (const [key, e] of entries) {
    if (keep.has(key)) continue;
    drop(e);
    e.cube?.free();
    e.cube = null;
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
  const e: Entry = { cx, cy, cz, cube: null, empty: false, solid: false, meshed: false, busy: false, meshes: [] };
  entries.set(key, e);
  // Hoch in der Luft gibt es nichts zu rechnen
  if (cy >= TERRAIN_CUBES && ((cy + 1) * S <= ISLAND_LOW || cy * S >= ISLAND_HIGH)) {
    e.empty = true;
    e.cube = factory.create(0);
    return;
  }
  submit({ type: 'gen', id: jobId++, cx, cy, cz }, [], ({ cells }) => {
    if (entries.get(key) !== e) return; // inzwischen entladen
    const uniform = cells.every((v) => v === cells[0]);
    e.empty = uniform && cells[0] === 0;
    e.solid = uniform && IS_OPAQUE[cells[0] & 0xffff] === 1;
    e.cube = factory.fromCells(cells);
  });
}

function mesh(e: Entry) {
  const around = NEIGHBORS.map(([dx, dy, dz]) => entries.get(keyOf(wrapCube(e.cx + dx), e.cy + dy, wrapCube(e.cz + dz))));
  if (around.some((n) => !n?.cube)) return;
  e.meshed = true;
  if (e.empty || (e.solid && around.every((n) => n!.solid))) return;
  const padded = padCube(e.cube!.cells(), around.map((n) => n!.cube!.cells()));
  e.busy = true;
  submit({ type: 'mesh', id: jobId++, padded }, [padded.buffer], ({ mesh: data }) => {
    e.busy = false;
    if (entries.get(keyOf(e.cx, e.cy, e.cz)) !== e) return;
    drop(e);
    if (data.opaque) e.meshes.push(toMesh(data.opaque, false));
    if (data.transparent) e.meshes.push(toMesh(data.transparent, true));
    for (const m of e.meshes) scene.add(m);
  });
}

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
  let shown = 0;
  for (const e of entries.values()) {
    for (const m of e.meshes) m.position.set(deltaX(player.x, e.cx * S), e.cy * S, deltaZ(player.z, e.cz * S));
    if (e.meshes.length) shown++;
  }
  const t2 = performance.now();
  renderer.render(scene, camera);
  cost.stream = t1 - t0; cost.place = t2 - t1; cost.render = performance.now() - t2;
  hud.textContent = `Würfelwelt (Probe: noch ohne Licht, Bauen und Speichern)
x ${Math.floor(player.x)}  y ${Math.floor(player.y)}  z ${Math.floor(player.z)}
Würfel ${entries.size} geladen, ${shown} sichtbar${missing || running ? ', lädt …' : ''}
${Math.round(fps)} Bilder/s · Tempo ${Math.round(player.speed)}
Klick: Maus fangen · WASD, Leertaste hoch, Umschalt runter · Mausrad: Tempo`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Nur im Entwicklungsserver und im Test-Build: Zugriff zum Testen
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (window as unknown as { cubes: unknown }).cubes = {
    player,
    state: () => ({ loaded: entries.size, meshed: [...entries.values()].filter((e) => e.meshes.length).length, running, wanted: wanted.length, ...cost, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  };
}
