import { BlockType } from '../blocks/BlockTypes';
import { FACE_LAYER, IS_OPAQUE } from '../blocks/BlockRegistry';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';

/** Gepolsterte Blockdaten: 1 Block Rand in X/Z (aus den Nachbar-Chunks). */
export const PAD = CHUNK_SIZE + 2;
export const PADDED_SIZE = PAD * PAD * CHUNK_HEIGHT;
export const paddedIndex = (x: number, y: number, z: number) => (y * PAD + (z + 1)) * PAD + (x + 1);

export interface MeshArrays {
  position: Float32Array;
  uv: Float32Array;
  layer: Float32Array;
  shade: Float32Array;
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
  index: number[] = [];

  finish(): MeshArrays | null {
    if (this.index.length === 0) return null;
    return {
      position: Float32Array.from(this.position),
      uv: Float32Array.from(this.uv),
      layer: Float32Array.from(this.layer),
      shade: Float32Array.from(this.shade),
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

function greedyPass(p: Uint16Array, transparentPass: boolean): MeshArrays | null {
  const b = new Builder();
  const mask = new Int32Array(CHUNK_HEIGHT * CHUNK_SIZE);
  const c = [0, 0, 0];

  const get = (): number => {
    const y = c[1];
    if (y < 0) return -1; // unter der Welt: nie Flächen erzeugen
    if (y >= CHUNK_HEIGHT) return BlockType.AIR;
    return p[paddedIndex(c[0], y, c[2])];
  };
  const inPass = (id: number) => id !== BlockType.AIR && (IS_OPAQUE[id] === 0) === transparentPass;

  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    const du = DIMS[u], dv = DIMS[v];

    for (let i = 0; i <= DIMS[d]; i++) {
      let n = 0;
      for (let k = 0; k < dv; k++) {
        for (let j = 0; j < du; j++) {
          c[d] = i - 1; c[u] = j; c[v] = k;
          const a = get();
          c[d] = i;
          const bb = get();
          let m = 0;
          if (a !== bb && a !== -1) {
            if (inPass(a) && faceVisible(a, bb)) m = a;
            else if (inPass(bb) && faceVisible(bb, a)) m = -bb;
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
          const id = positive ? m : -m;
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
          }
          if (positive) b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
          else b.index.push(base, base + 2, base + 1, base, base + 3, base + 2);

          j += w; n += w;
        }
      }
    }
  }
  return b.finish();
}

export function meshChunk(padded: Uint16Array): ChunkMeshData {
  return { opaque: greedyPass(padded, false), transparent: greedyPass(padded, true) };
}

export function collectBuffers(m: ChunkMeshData): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const part of [m.opaque, m.transparent]) {
    if (!part) continue;
    out.push(part.position.buffer as ArrayBuffer, part.uv.buffer as ArrayBuffer, part.layer.buffer as ArrayBuffer, part.shade.buffer as ArrayBuffer, part.index.buffer as ArrayBuffer);
  }
  return out;
}
