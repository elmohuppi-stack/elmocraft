/**
 * Licht und Flächen eines Würfels aus dem Rust-Kern (kern/src/view.rs). Läuft im Worker.
 */
import { BLOCK_COUNT, CROSS_LAYER, FACE_LAYER, IS_BOXED, IS_CROSS, IS_OPAQUE, LIGHT_EMIT } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { boxMesh, joinArrays, type BoxCell, type ChunkMeshData, type MeshArrays } from '../meshing/GreedyMesher';

interface ViewExports {
  memory: WebAssembly.Memory;
  kern_alloc(len: number): number;
  kern_free(ptr: number, len: number): void;
  kern_view_new(): number;
  kern_view_cube(view: number, dx: number, dy: number, dz: number, ptr: number, len: number): number;
  kern_view_floor(view: number, dx: number, level: number, dz: number, ptr: number): void;
  kern_view_mesh(view: number, table: number, len: number): number;
  kern_lod(
    seed: bigint, form: number, sizeX: number, sizeZ: number, size: number, tx: number, ty: number, tz: number,
    table: number, tableLen: number, patch: number, patchLen: number, smooth: number,
  ): number;
}

/** Umgebung eines Würfels: 27 kodierte Würfel (Reihenfolge y, z, x) und 18 Böden darüber (Ebene, z, x). */
export interface Surroundings {
  cubes: Uint8Array[];
  floors: Uint8Array[];
}

export const cubeSlot = (dx: number, dy: number, dz: number): number => ((dy + 1) * 3 + dz + 1) * 3 + dx + 1;
export const floorSlot = (dx: number, level: number, dz: number): number => (level * 3 + dz + 1) * 3 + dx + 1;

/** Unterste undurchsichtige Schicht je (x, z) eines Würfels; 255 = keine. */
export function floorOf(cells: Uint32Array): Uint8Array {
  const out = new Uint8Array(1024).fill(255);
  for (let y = 31; y >= 0; y--) for (let i = 0; i < 1024; i++) {
    if (IS_OPAQUE[cells[y * 1024 + i] & 0xffff]) out[i] = y;
  }
  return out;
}

/** Eigenschaften je Block in der Form, die der Kern erwartet. */
function blockTable(): Uint8Array {
  const t = new Uint8Array(BLOCK_COUNT * 5);
  for (let id = 0; id < BLOCK_COUNT; id++) {
    // Das Lagerfeuer ist beides: Teilkästen und gekreuzte Flammen
    const cross = IS_CROSS[id];
    t[id * 5] = (IS_OPAQUE[id] ? 1 : 0) | (cross || IS_BOXED[id] ? 2 : 0) | (cross ? 4 : 0) | (IS_BOXED[id] ? 8 : 0);
    t[id * 5 + 1] = LIGHT_EMIT[id];
    for (let f = 0; f < 3; f++) t[id * 5 + 2 + f] = cross ? CROSS_LAYER[id] : FACE_LAYER[id * 3 + f];
  }
  return t;
}

/** Die beiden Diagonalen einer Zelle, je vier Ecken. */
const CROSS_QUADS = [
  [[0, 0, 0], [1, 0, 1], [1, 1, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, 1], [0, 1, 1], [1, 1, 0]],
];
const CROSS_UV = [0, 0, 1, 0, 1, 1, 0, 1];

/** Macht aus den Vierecken des Kerns (je acht Bytes) die Felder für die Grafikkarte. */
function toArrays(quads: Uint8Array): MeshArrays | null {
  const n = quads.length / 8;
  if (n === 0) return null;
  const position = new Float32Array(n * 12), uv = new Float32Array(n * 8), layer = new Float32Array(n * 4);
  const shade = new Float32Array(n * 4), light = new Float32Array(n * 4), index = new Uint32Array(n * 6);
  for (let q = 0; q < n; q++) {
    const [axis, i, j, k, w, h, tile, l] = quads.subarray(q * 8, q * 8 + 8);
    const base = q * 4;
    if (axis === 3) {
      // Gekreuzte Fläche: i, j, k sind die Zelle, w die Diagonale
      CROSS_QUADS[w].forEach(([x, y, z], c) => position.set([i + x, j + y, k + z], (base + c) * 3));
      uv.set(CROSS_UV, q * 8);
      layer.fill(tile, base, base + 4);
      shade.fill(1, base, base + 4);
      light.fill(l, base, base + 4);
      index.set([base, base + 1, base + 2, base, base + 2, base + 3], q * 6);
      continue;
    }
    const d = axis & 3, positive = (axis & 4) !== 0, u = (d + 1) % 3, v = (d + 2) % 3;
    const s = d === 1 ? (positive ? 1 : 0.55) : d === 0 ? 0.8 : 0.68;
    for (let c = 0; c < 4; c++) {
      const a = c === 1 || c === 2 ? w : 0, b = c >= 2 ? h : 0;
      const at = q * 4 + c;
      position[at * 3 + d] = i;
      position[at * 3 + u] = j + a;
      position[at * 3 + v] = k + b;
      uv[at * 2] = d === 2 ? a : b;
      uv[at * 2 + 1] = d === 2 ? b : a;
      layer[at] = tile; shade[at] = s; light[at] = l;
    }
    index.set(positive ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2], q * 6);
  }
  return { position, uv, layer, shade, light, index };
}

/** Hängt die Teilkästen (Treppe, Tür, Lagerfeuer), die der Kern nur als Stellen meldet, an die Flächen an. */
function withBoxes(quads: Uint8Array): MeshArrays | null {
  const plain: number[] = [], boxed: BoxCell[] = [];
  for (let q = 0; q < quads.length; q += 8) {
    if (quads[q] !== 7) plain.push(q);
    else boxed.push({ x: quads[q + 1], y: quads[q + 2], z: quads[q + 3], state: quads[q + 4], id: quads[q + 5], light: quads[q + 7] });
  }
  if (!boxed.length) return toArrays(quads);
  const faces = new Uint8Array(plain.length * 8);
  plain.forEach((q, i) => faces.set(quads.subarray(q, q + 8), i * 8));
  return joinArrays(toArrays(faces), boxMesh(boxed));
}

export async function instantiateView(bytes: BufferSource): Promise<(around: Surroundings) => ChunkMeshData> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const k = instance.exports as unknown as ViewExports;
  const table = blockTable();
  /** Kopiert Daten in den Kern, ruft `use` auf und gibt den Puffer zurück. */
  const lend = <T>(data: Uint8Array, use: (ptr: number) => T): T => {
    const ptr = k.kern_alloc(data.length);
    new Uint8Array(k.memory.buffer).set(data, ptr);
    const result = use(ptr);
    k.kern_free(ptr, data.length);
    return result;
  };
  return ({ cubes, floors }) => {
    const view = k.kern_view_new();
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const data = cubes[cubeSlot(dx, dy, dz)];
      if (!lend(data, (ptr) => k.kern_view_cube(view, dx, dy, dz, ptr, data.length))) throw new Error('Würfel nicht lesbar');
    }
    for (let level = 0; level < 2; level++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      lend(floors[floorSlot(dx, level, dz)], (ptr) => k.kern_view_floor(view, dx, level, dz, ptr));
    }
    const out = lend(table, (ptr) => k.kern_view_mesh(view, ptr, table.length));
    const len = new DataView(k.memory.buffer).getUint32(out, true);
    const data = new Uint8Array(k.memory.buffer.slice(out + 4, out + 4 + len));
    k.kern_free(out, len + 4);
    const head = new DataView(data.buffer);
    const opaque = head.getUint32(0, true), transparent = head.getUint32(4, true);
    return {
      opaque: withBoxes(data.subarray(8, 8 + opaque * 8)),
      transparent: toArrays(data.subarray(8 + opaque * 8, 8 + (opaque + transparent) * 8)),
    };
  };
}

/**
 * Die freien Dreiecke der Fernsicht (kern/src/terrain/surface.rs): je Ecke x, y, z in Achtelzellen (um 4 verschoben)
 * und die Kachel. Helligkeit und Kachelkoordinaten folgen aus der Richtung der Fläche.
 */
function triangleArrays(bytes: Uint8Array): MeshArrays | null {
  const n = bytes.length / 4;
  if (n === 0) return null;
  const position = new Float32Array(n * 3), uv = new Float32Array(n * 2), layer = new Float32Array(n);
  const shade = new Float32Array(n), light = new Float32Array(n).fill(0xf0), index = new Uint32Array(n);
  for (let v = 0; v < n; v++) {
    for (let d = 0; d < 3; d++) position[v * 3 + d] = bytes[v * 4 + d] / 8 - 4;
    layer[v] = bytes[v * 4 + 3];
    index[v] = v;
  }
  for (let t = 0; t < n; t += 3) {
    const p = position.subarray(t * 3, t * 3 + 9);
    const a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], b = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
    const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
    const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    // Wie bei den Würfelseiten, für Schrägen gemischt
    const s = (Math.abs(x) * 0.8 + Math.abs(z) * 0.68 + Math.abs(y) * (y > 0 ? 1 : 0.55)) / sum;
    const flat = Math.abs(y) >= Math.max(Math.abs(x), Math.abs(z));
    for (let c = 0; c < 3; c++) {
      const at = c * 3;
      shade[t + c] = s;
      uv[(t + c) * 2] = flat ? p[at] : Math.abs(x) > Math.abs(z) ? p[at + 2] : p[at];
      uv[(t + c) * 2 + 1] = flat ? p[at + 2] : p[at + 1];
    }
  }
  return { position, uv, layer, shade, light, index };
}

/** Ein grober Würfel der Fernsicht: 16³ Zellen zu je `size` Blöcken an der Stelle (tx, ty, tz) · 16 · size. */
export interface LodTile {
  size: number;
  tx: number;
  ty: number;
  tz: number;
  /** Paare aus Zellenindex (samt Rand, siehe `lodIndex`) und Block: was dort verändert wurde. */
  patch: Uint32Array;
  /** Freie Polygone statt Klötzchen. */
  smooth?: boolean;
}

export const LOD_CELLS = 16;
export const lodIndex = (x: number, y: number, z: number): number =>
  ((y + 1) * (LOD_CELLS + 2) + z + 1) * (LOD_CELLS + 2) + x + 1;

export async function instantiateLod(
  bytes: BufferSource,
): Promise<(world: { seed: bigint; form: number; sizeX: number; sizeZ: number }, tile: LodTile) => MeshArrays | null> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const k = instance.exports as unknown as ViewExports;
  const table = blockTable();
  return (w, t) => {
    const patch = new Uint8Array(t.patch.buffer, t.patch.byteOffset, t.patch.byteLength);
    const tablePtr = k.kern_alloc(table.length), patchPtr = k.kern_alloc(patch.length);
    new Uint8Array(k.memory.buffer).set(table, tablePtr);
    new Uint8Array(k.memory.buffer).set(patch, patchPtr);
    const out = k.kern_lod(w.seed, w.form, w.sizeX, w.sizeZ, t.size, t.tx, t.ty, t.tz, tablePtr, table.length, patchPtr, patch.length / 8, t.smooth ? 1 : 0);
    const len = new DataView(k.memory.buffer).getUint32(out, true);
    const quads = new Uint8Array(k.memory.buffer.slice(out + 12, out + 4 + len));
    k.kern_free(out, len + 4);
    k.kern_free(tablePtr, table.length);
    k.kern_free(patchPtr, patch.length);
    const mesh = t.smooth ? triangleArrays(quads) : toArrays(quads);
    // Die Kachel wiederholt sich je Block, nicht je Zelle
    mesh?.uv.forEach((v, i) => { mesh.uv[i] = v * t.size; });
    // Das nahe Wasser ist durchsichtig und über tiefem Grund dunkler als seine Kachel: ferne Flächen angleichen
    mesh?.layer.forEach((l, i) => { if (l === FACE_LAYER[BlockType.WATER * 3]) mesh.shade[i] *= 0.75; });
    return mesh;
  };
}
