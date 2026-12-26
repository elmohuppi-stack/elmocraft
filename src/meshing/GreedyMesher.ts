import { BlockType } from '../blocks/BlockTypes';
import { boxesFor, CROSS_LAYER, FACE_LAYER, IS_BOXED, IS_CROSS, IS_OPAQUE, type Box } from '../blocks/BlockRegistry';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { SKY_OPEN } from '../world/Lighting';

/** Gepolsterte Blockdaten: 1 Block Rand in X/Z (aus den Nachbar-Chunks). */
export const PAD = CHUNK_SIZE + 2;
export const PADDED_SIZE = PAD * PAD * CHUNK_HEIGHT;
export const paddedIndex = (x: number, y: number, z: number) => (y * PAD + (z + 1)) * PAD + (x + 1);

export interface MeshArrays {
  position: Float32Array;
  uv: Float32Array;
  layer: Float32Array;
  shade: Float32Array;
  /** Gepacktes Licht der angrenzenden Zelle je Vertex (Himmel oben, Block unten). */
  light: Float32Array;
  index: Uint32Array;
}
export interface ChunkMeshData {
  opaque: MeshArrays | null;
  transparent: MeshArrays | null;
}

const DIMS = [CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_SIZE];

class Builder {
  position: number[] = [];
  uv: number[] = [];
  layer: number[] = [];
  shade: number[] = [];
  light: number[] = [];
  index: number[] = [];

  finish(): MeshArrays | null {
    if (this.index.length === 0) return null;
    return {
      position: Float32Array.from(this.position),
      uv: Float32Array.from(this.uv),
      layer: Float32Array.from(this.layer),
      shade: Float32Array.from(this.shade),
      light: Float32Array.from(this.light),
      index: Uint32Array.from(this.index),
    };
  }
}

/** Ist die Fläche von `self` Richtung `other` sichtbar? */
function faceVisible(self: number, other: number): boolean {
  if (other === BlockType.AIR) return true;
  if (self === other) return false;
  if (IS_OPAQUE[self]) return !IS_OPAQUE[other];
  return !IS_OPAQUE[other]; // transparent (Wasser/Glas) neben anderem transparenten Block
}

/**
 * Schlüssel für die Maske: Block und Licht der Nachbarzelle. Flächen werden nur zusammengefasst,
 * wenn beides gleich ist, damit das Licht über eine große Fläche korrekt bleibt.
 */
const keyOf = (id: number, light: number): number => ((id << 8) | light) + 1;

function greedyPass(p: Uint16Array, pl: Uint8Array, transparentPass: boolean, ps: Uint8Array): MeshArrays | null {
  const b = new Builder();
  const mask = new Int32Array(CHUNK_HEIGHT * CHUNK_SIZE);
  const c = [0, 0, 0];

  const get = (): number => {
    const y = c[1];
    if (y < 0) return -1; // unter der Welt: nie Flächen erzeugen
    if (y >= CHUNK_HEIGHT) return BlockType.AIR;
    return p[paddedIndex(c[0], y, c[2])];
  };
  const getLight = (): number => {
    const y = c[1];
    if (y < 0) return 0;
    if (y >= CHUNK_HEIGHT) return SKY_OPEN;
    return pl[paddedIndex(c[0], y, c[2])];
  };
  // Gekreuzte Blöcke (Fackeln) erzeugen keine Würfelflächen; sie stehen im transparenten Durchlauf.
  const inPass = (id: number) =>
    id !== BlockType.AIR && IS_CROSS[id] === 0 && IS_BOXED[id] === 0 && (IS_OPAQUE[id] === 0) === transparentPass;

  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    const du = DIMS[u], dv = DIMS[v];

    for (let i = 0; i <= DIMS[d]; i++) {
      let n = 0;
      for (let k = 0; k < dv; k++) {
        for (let j = 0; j < du; j++) {
          c[d] = i - 1; c[u] = j; c[v] = k;
          const a = get();
          const la = getLight();
          c[d] = i;
          const bb = get();
          const lb = getLight();
          let m = 0;
          if (a !== bb && a !== -1) {
            // Die Fläche gehört zu dem Block, der sichtbar ist; das Licht kommt von der Zelle davor.
            if (inPass(a) && faceVisible(a, bb)) m = keyOf(a, lb);
            else if (inPass(bb) && faceVisible(bb, a)) m = -keyOf(bb, la);
          }
          mask[n++] = m;
        }
      }

      n = 0;
      for (let k = 0; k < dv; k++) {
        for (let j = 0; j < du; ) {
          const m = mask[n];
          if (m === 0) { j++; n++; continue; }
          let w = 1;
          while (j + w < du && mask[n + w] === m) w++;
          let h = 1;
          outer: while (k + h < dv) {
            for (let q = 0; q < w; q++) if (mask[n + q + h * du] !== m) break outer;
            h++;
          }
          for (let hh = 0; hh < h; hh++) for (let q = 0; q < w; q++) mask[n + q + hh * du] = 0;

          const positive = m > 0;
          const key = (positive ? m : -m) - 1;
          const id = key >> 8;
          const light = key & 255;
          const face = d === 1 ? (positive ? 0 : 1) : 2;
          const layer = FACE_LAYER[id * 3 + face];
          const shade = d === 1 ? (positive ? 1 : 0.55) : d === 0 ? 0.8 : 0.68;

          const base = b.position.length / 3;
          const corner = [[0, 0], [w, 0], [w, h], [0, h]];
          for (const [a, bq] of corner) {
            const pos = [0, 0, 0];
            pos[d] = i; pos[u] = j + a; pos[v] = k + bq;
            b.position.push(pos[0], pos[1], pos[2]);
            if (d === 2) b.uv.push(a, bq); else b.uv.push(bq, a);
            b.layer.push(layer);
            b.shade.push(shade);
            b.light.push(light);
          }
          if (positive) b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
          else b.index.push(base, base + 2, base + 1, base, base + 3, base + 2);

          j += w; n += w;
        }
      }
    }
  }
  if (transparentPass) addCrossBlocks(b, p, pl);
  else addBoxBlocks(b, p, pl, ps);
  return b.finish();
}

/**
 * Blöcke mit Teilboxen (Stufe, Treppe): jede Box wird als sechs Flächen erzeugt, ohne Verdeckungsprüfung.
 * Die Flächen zeigen nach außen, egal wie die Eckenreihenfolge gewählt ist.
 */
function addBoxBlocks(b: Builder, p: Uint16Array, pl: Uint8Array, ps: Uint8Array): void {
  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const pi = paddedIndex(x, y, z);
        const id = p[pi];
        if (IS_BOXED[id] === 0) continue;
        const layer = [FACE_LAYER[id * 3], FACE_LAYER[id * 3 + 1], FACE_LAYER[id * 3 + 2]];
        const light = pl[pi];
        for (const box of boxesFor(id, ps[pi]) ?? []) addBox(b, x, y, z, box, layer, light);
      }
    }
  }
}

export interface BoxCell { x: number; y: number; z: number; id: number; state: number; light: number }

/** Nur die Teilkästen der genannten Zellen (für die Würfelwelt, deren Flächen sonst im Kern entstehen). */
export function boxMesh(cells: BoxCell[]): MeshArrays | null {
  const b = new Builder();
  for (const c of cells) {
    const layer = [FACE_LAYER[c.id * 3], FACE_LAYER[c.id * 3 + 1], FACE_LAYER[c.id * 3 + 2]];
    for (const box of boxesFor(c.id, c.state) ?? []) addBox(b, c.x, c.y, c.z, box, layer, c.light);
  }
  return b.finish();
}

export function joinArrays(a: MeshArrays | null, b: MeshArrays | null): MeshArrays | null {
  if (!a || !b) return a ?? b;
  const join = (x: Float32Array, y: Float32Array) => {
    const out = new Float32Array(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  const index = new Uint32Array(a.index.length + b.index.length);
  index.set(a.index);
  const offset = a.position.length / 3;
  b.index.forEach((v, i) => { index[a.index.length + i] = v + offset; });
  return {
    position: join(a.position, b.position), uv: join(a.uv, b.uv), layer: join(a.layer, b.layer),
    shade: join(a.shade, b.shade), light: join(a.light, b.light), index,
  };
}

/** Corner-Reihenfolge je Fläche, mit der äußeren Normale. Koordinaten in 0..1 der Box. */
const BOX_FACES: { n: [number, number, number]; corners: [number, number, number][]; face: 'top' | 'bottom' | 'side' }[] = [
  { n: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], face: 'side' },
  { n: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], face: 'side' },
  { n: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], face: 'top' },
  { n: [0, -1, 0], corners: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]], face: 'bottom' },
  { n: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], face: 'side' },
  { n: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], face: 'side' },
];
const BOX_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

function addBox(b: Builder, x: number, y: number, z: number, box: Box, layer: number[], light: number): void {
  const [x0, y0, z0, x1, y1, z1] = box;
  const lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (const f of BOX_FACES) {
    // Ecken in Weltkoordinaten: 0 nimmt die Box-Untergrenze, 1 die Obergrenze
    const pts = f.corners.map(([cx, cy, cz]) => [
      x + (cx ? hi[0] : lo[0]), y + (cy ? hi[1] : lo[1]), z + (cz ? hi[2] : lo[2]),
    ] as [number, number, number]);
    // Windung prüfen: die Normale des ersten Dreiecks muss nach außen zeigen
    const [a, bb, c] = pts;
    const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const flip = nx * f.n[0] + ny * f.n[1] + nz * f.n[2] < 0;
    const shade = f.n[1] === 1 ? 1 : f.n[1] === -1 ? 0.55 : f.n[0] !== 0 ? 0.8 : 0.68;
    const tile = f.face === 'top' ? layer[0] : f.face === 'bottom' ? layer[1] : layer[2];
    const base = b.position.length / 3;
    for (let k = 0; k < 4; k++) {
      const p = pts[k];
      b.position.push(p[0], p[1], p[2]);
      b.uv.push(BOX_UV[k][0], BOX_UV[k][1]);
      b.layer.push(tile);
      b.shade.push(shade);
      b.light.push(light);
    }
    if (flip) b.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** Fackeln: zwei gekreuzte Flächen je Zelle, von beiden Seiten sichtbar (Material ist doppelseitig). */
const CROSS_QUADS = [
  [[0, 0, 0], [1, 0, 1], [1, 1, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, 1], [0, 1, 1], [1, 1, 0]],
];
const CROSS_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

function addCrossBlocks(b: Builder, p: Uint16Array, pl: Uint8Array): void {
  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const pi = paddedIndex(x, y, z);
        const id = p[pi];
        if (IS_CROSS[id] === 0) continue;
        const layer = CROSS_LAYER[id];
        const light = pl[pi];
        for (const quad of CROSS_QUADS) {
          const base = b.position.length / 3;
          for (let k = 0; k < 4; k++) {
            b.position.push(x + quad[k][0], y + quad[k][1], z + quad[k][2]);
            b.uv.push(CROSS_UV[k][0], CROSS_UV[k][1]);
            b.layer.push(layer);
            b.shade.push(1);
            b.light.push(light);
          }
          b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }
}

/**
 * Meshing eines Chunks. `paddedLight` hat dieselbe Polsterung wie `padded`.
 * Ohne Licht gilt voller Himmel (Tests, Vergleichsfälle).
 */
export function meshChunk(
  padded: Uint16Array,
  paddedLight: Uint8Array = new Uint8Array(PADDED_SIZE).fill(SKY_OPEN),
  paddedStates: Uint8Array = new Uint8Array(PADDED_SIZE),
): ChunkMeshData {
  return {
    opaque: greedyPass(padded, paddedLight, false, paddedStates),
    transparent: greedyPass(padded, paddedLight, true, paddedStates),
  };
}

export function collectBuffers(m: ChunkMeshData): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const part of [m.opaque, m.transparent]) {
    if (!part) continue;
    out.push(
      part.position.buffer as ArrayBuffer, part.uv.buffer as ArrayBuffer, part.layer.buffer as ArrayBuffer,
      part.shade.buffer as ArrayBuffer, part.light.buffer as ArrayBuffer, part.index.buffer as ArrayBuffer,
    );
  }
  return out;
}
