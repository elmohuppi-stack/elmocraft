/**
 * Messung zu R5: Würfel-Chunks mit 16³ gegen 32³, dazu die heutigen Säulen (16×256×16) als Vergleich.
 * Alle drei bekommen dasselbe Gelände und Licht. Gestartet wird das mit `npm run r5`.
 */
import { BufferAttribute, BufferGeometry, Color, Mesh, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer } from 'three';
import { BlockType } from '../../src/blocks/BlockTypes';
import { FACE_LAYER, IS_BOXED, IS_CROSS, IS_OPAQUE } from '../../src/blocks/BlockRegistry';
import { meshChunk, PADDED_SIZE, paddedIndex, type ChunkMeshData, type MeshArrays } from '../../src/meshing/GreedyMesher';
import { createChunkMaterials } from '../../src/world/ChunkMaterials';
import { computeLight, SKY_OPEN } from '../../src/world/Lighting';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

const H = 256;

/** Gelände und Licht für side×side Blöcke plus 16 Blöcke Rand. */
function buildWorld(side: number) {
  const cols = side / 16 + 2, W = cols * 16;
  const gen = new TerrainGenerator('messung');
  const chunks = [...Array(cols * cols)].map((_, i) => gen.generateChunk((i % cols) - 1, Math.floor(i / cols) - 1));
  const none = { west: null, east: null, north: null, south: null };
  const first = chunks.map((b) => computeLight(b, none));
  const lit = chunks.map((b, i) => computeLight(b, {
    west: i % cols > 0 ? first[i - 1] : null, east: i % cols < cols - 1 ? first[i + 1] : null,
    north: first[i - cols] ?? null, south: first[i + cols] ?? null,
  }));
  const blocks = new Uint16Array(W * W * H), light = new Uint8Array(W * W * H);
  chunks.forEach((b, i) => {
    const ox = (i % cols) * 16, oz = Math.floor(i / cols) * 16;
    for (let y = 0; y < H; y++) for (let z = 0; z < 16; z++) {
      const from = (y * 16 + z) * 16, to = (y * W + oz + z) * W + ox;
      blocks.set(b.subarray(from, from + 16), to);
      light.set(lit[i].subarray(from, from + 16), to);
    }
  });
  // Koordinaten 0..side liegen um den Rand von 16 verschoben im Feld
  const at = (x: number, y: number, z: number) => (y * W + z + 16) * W + x + 16;
  return { blocks, light, at };
}
type Terrain = ReturnType<typeof buildWorld>;

function faceVisible(self: number, other: number): boolean {
  if (other === BlockType.AIR) return true;
  if (self === other) return false;
  return !IS_OPAQUE[other];
}

/** Greedy-Meshing eines Würfels, dieselbe Regel wie in GreedyMesher. `p` und `pl` haben einen Rand von 1. */
function meshCube(N: number, p: Uint16Array, pl: Uint8Array, transparentPass: boolean): MeshArrays | null {
  const P = N + 2;
  const position: number[] = [], uv: number[] = [], layer: number[] = [], shade: number[] = [], light: number[] = [], index: number[] = [];
  const mask = new Int32Array(N * N);
  const c = [0, 0, 0];
  const idx = () => ((c[1] + 1) * P + c[2] + 1) * P + c[0] + 1;
  const inPass = (id: number) => id !== BlockType.AIR && !IS_CROSS[id] && !IS_BOXED[id] && (IS_OPAQUE[id] === 0) === transparentPass;
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    for (let i = 0; i <= N; i++) {
      let n = 0;
      for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) {
        c[d] = i - 1; c[u] = j; c[v] = k;
        const ia = idx(), a = p[ia], la = pl[ia];
        c[d] = i;
        const ib = idx(), bb = p[ib], lb = pl[ib];
        let m = 0;
        if (a !== bb) {
          // Flächen an der Würfelgrenze gehören nur dem Würfel, in dem ihr Block liegt
          if (i > 0 && inPass(a) && faceVisible(a, bb)) m = ((a << 8) | lb) + 1;
          else if (i < N && inPass(bb) && faceVisible(bb, a)) m = -(((bb << 8) | la) + 1);
        }
        mask[n++] = m;
      }
      n = 0;
      for (let k = 0; k < N; k++) for (let j = 0; j < N; ) {
        const m = mask[n];
        if (m === 0) { j++; n++; continue; }
        let w = 1;
        while (j + w < N && mask[n + w] === m) w++;
        let h = 1;
        outer: while (k + h < N) {
          for (let q = 0; q < w; q++) if (mask[n + q + h * N] !== m) break outer;
          h++;
        }
        for (let hh = 0; hh < h; hh++) for (let q = 0; q < w; q++) mask[n + q + hh * N] = 0;
        const positive = m > 0, key = Math.abs(m) - 1, id = key >> 8;
        const face = d === 1 ? (positive ? 0 : 1) : 2;
        const base = position.length / 3;
        for (const [a, b] of [[0, 0], [w, 0], [w, h], [0, h]]) {
          const pos = [0, 0, 0];
          pos[d] = i; pos[u] = j + a; pos[v] = k + b;
          position.push(pos[0], pos[1], pos[2]);
          if (d === 2) uv.push(a, b); else uv.push(b, a);
          layer.push(FACE_LAYER[id * 3 + face]);
          shade.push(d === 1 ? (positive ? 1 : 0.55) : d === 0 ? 0.8 : 0.68);
          light.push(key & 255);
        }
        if (positive) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
        j += w; n += w;
      }
    }
  }
  if (!index.length) return null;
  return {
    position: Float32Array.from(position), uv: Float32Array.from(uv), layer: Float32Array.from(layer),
    shade: Float32Array.from(shade), light: Float32Array.from(light), index: Uint32Array.from(index),
  };
}

interface Unit { x: number; y: number; z: number; sx: number; sy: number }
const units = (sx: number, sy: number, side: number): Unit[] => {
  const out: Unit[] = [];
  for (let y = 0; y < H; y += sy) for (let z = 0; z < side; z += sx) for (let x = 0; x < side; x += sx) out.push({ x, y, z, sx, sy });
  return out;
};

/** Würfel meshen; null, wenn er ohne Meshing als leer erkennbar ist (nur Luft oder rundum verdeckt). */
function meshUnit(t: Terrain, u: Unit): ChunkMeshData | null {
  if (u.sy === H) {
    const p = new Uint16Array(PADDED_SIZE), l = new Uint8Array(PADDED_SIZE);
    for (let y = 0; y < H; y++) for (let z = -1; z <= 16; z++) {
      const from = t.at(u.x - 1, y, u.z + z), to = paddedIndex(-1, y, z);
      p.set(t.blocks.subarray(from, from + 18), to);
      l.set(t.light.subarray(from, from + 18), to);
    }
    return meshChunk(p, l);
  }
  const N = u.sx, P = N + 2;
  const p = new Uint16Array(P * P * P), l = new Uint8Array(P * P * P);
  let air = true, solid = true;
  for (let y = -1; y <= N; y++) for (let z = -1; z <= N; z++) {
    const to = ((y + 1) * P + z + 1) * P, wy = u.y + y;
    if (wy < 0 || wy >= H) {
      // unter der Welt: nie Flächen (fester Block), darüber: offener Himmel
      if (wy < 0) p.fill(BlockType.STONE, to, to + P); else l.fill(SKY_OPEN, to, to + P);
      continue;
    }
    const from = t.at(u.x - 1, wy, u.z + z);
    p.set(t.blocks.subarray(from, from + P), to);
    l.set(t.light.subarray(from, from + P), to);
  }
  for (let i = 0; i < p.length && (air || solid); i++) {
    if (p[i] !== BlockType.AIR) air = false;
    if (!IS_OPAQUE[p[i]]) solid = false;
  }
  if (air || solid) return null;
  return { opaque: meshCube(N, p, l, false), transparent: meshCube(N, p, l, true) };
}

/** Bytes für Blöcke und Licht: ein Array, in dem überall derselbe Wert steht, braucht keinen Speicher. */
function dataBytes(t: Terrain, u: Unit) {
  const b0 = t.blocks[t.at(u.x, u.y, u.z)], l0 = t.light[t.at(u.x, u.y, u.z)];
  let sameB = true, sameL = true;
  for (let y = u.y; y < u.y + u.sy; y++) for (let z = u.z; z < u.z + u.sx; z++) {
    const from = t.at(u.x, y, z);
    for (let x = 0; x < u.sx; x++) {
      if (t.blocks[from + x] !== b0) sameB = false;
      if (t.light[from + x] !== l0) sameL = false;
    }
  }
  const cells = u.sx * u.sx * u.sy;
  return (sameB ? 0 : 2 * cells) + (sameL ? 0 : cells);
}

const median = (v: number[], q = 0.5) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))];

async function run(kind: '16' | '32' | 'saeule', side: number) {
  const t = buildWorld(side);
  const list = kind === 'saeule' ? units(16, H, side) : units(Number(kind), Number(kind), side);

  // Meshing: drei Durchgänge, der erste dient dem Warmlaufen
  const times = list.map(() => [] as number[]);
  const totals: number[] = [];
  let meshes: (ChunkMeshData | null)[] = [];
  for (let pass = 0; pass < 3; pass++) {
    let total = 0;
    meshes = list.map((u, i) => {
      const a = performance.now();
      const m = meshUnit(t, u);
      const ms = performance.now() - a;
      total += ms;
      if (pass > 0) times[i].push(ms);
      return m;
    });
    if (pass > 0) totals.push(total);
  }
  const full = times.filter((_, i) => meshes[i]?.opaque || meshes[i]?.transparent).map((v) => (v[0] + v[1]) / 2);

  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const scene = new Scene();
  scene.background = new Color(0x9cc7f2);
  const materials = createChunkMaterials();
  materials.setFog([0.33, 0.57, 0.89], side, side * 2);

  let geometryBytes = 0, triangles = 0, count = 0;
  list.forEach((u, i) => {
    for (const transparent of [false, true]) {
      const a = transparent ? meshes[i]?.transparent : meshes[i]?.opaque;
      if (!a) continue;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(a.position, 3));
      g.setAttribute('uv', new BufferAttribute(a.uv, 2));
      g.setAttribute('layer', new BufferAttribute(a.layer, 1));
      g.setAttribute('shade', new BufferAttribute(a.shade, 1));
      g.setAttribute('light', new BufferAttribute(a.light, 1));
      g.setIndex(new BufferAttribute(a.index, 1));
      g.boundingSphere = new Sphere(new Vector3(u.sx / 2, u.sy / 2, u.sx / 2), Math.hypot(u.sx, u.sy, u.sx) / 2);
      const m = new Mesh(g, transparent ? materials.transparent : materials.opaque);
      m.position.set(u.x, u.y, u.z);
      if (transparent) m.renderOrder = 1;
      scene.add(m);
      geometryBytes += a.position.byteLength + a.uv.byteLength + a.layer.byteLength + a.shade.byteLength + a.light.byteLength + a.index.byteLength;
      triangles += a.index.length / 3;
      count++;
    }
  });

  // Kamera: in der Mitte, 6 Blöcke über dem Boden, dreht sich
  let ground = H - 1;
  while (ground > 0 && t.blocks[t.at(side / 2, ground, side / 2)] === BlockType.AIR) ground--;
  const camera = new PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 2000);
  camera.position.set(side / 2, ground + 6, side / 2);
  const frameMs: number[] = [], renderMs: number[] = [], calls: number[] = [];
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  for (let f = -60; f < 720; f++) {
    await new Promise((r) => requestAnimationFrame(r));
    camera.rotation.set(-0.15, (f / 720) * Math.PI * 4, 0, 'YXZ');
    const a = performance.now();
    renderer.render(scene, camera);
    const b = performance.now();
    // Ein Pixel zurücklesen wartet, bis die Grafikkarte fertig ist
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (f >= 0) {
      renderMs.push(b - a);
      frameMs.push(performance.now() - a);
      calls.push(renderer.info.render.calls);
    }
  }
  // Ein letztes Bild in Blickrichtung für die Sichtkontrolle
  camera.rotation.set(-0.15, 0, 0, 'YXZ');
  renderer.render(scene, camera);
  const info = gl.getExtension('WEBGL_debug_renderer_info');

  return {
    gpu: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '?',
    einheiten: list.length,
    mitGeometrie: full.length,
    datenMB: list.reduce((s, u) => s + dataBytes(t, u), 0) / 1048576,
    geometrieMB: geometryBytes / 1048576,
    dreiecke: triangles,
    meshGesamtMs: (totals[0] + totals[1]) / 2,
    meshMedianMs: median(full),
    meshP95Ms: median(full, 0.95),
    meshes: count,
    drawCalls: median(calls),
    drawCallsMax: Math.max(...calls),
    renderMs: median(renderMs),
    bildMs: median(frameMs),
    bildP95Ms: median(frameMs, 0.95),
  };
}

(window as unknown as { r5: typeof run }).r5 = run;
