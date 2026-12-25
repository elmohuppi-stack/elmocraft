/**
 * Greedy-Meshing eines Würfels 32³ (Stufe 1: volle Blöcke, noch ohne Licht). Die Daten haben rundum einen
 * Rand von einer Zelle aus den Nachbarwürfeln. Flächen entstehen nur für Blöcke im Würfel selbst, damit sie
 * an den Grenzen nicht doppelt gezeichnet werden.
 */
import { FACE_LAYER, IS_BOXED, IS_CROSS, IS_OPAQUE } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { CUBE_SIZE } from '../kern/cube';
import type { MeshArrays } from '../meshing/GreedyMesher';
import { SKY_OPEN } from '../world/Lighting';

const N = CUBE_SIZE, P = N + 2;
export const PADDED_CELLS = P * P * P;
export const paddedAt = (x: number, y: number, z: number): number => ((y + 1) * P + z + 1) * P + x + 1;

function pass(p: Uint16Array, transparent: boolean): MeshArrays | null {
  const position: number[] = [], uv: number[] = [], layer: number[] = [], shade: number[] = [], light: number[] = [], index: number[] = [];
  const inPass = (id: number) => id !== BlockType.AIR && !IS_CROSS[id] && !IS_BOXED[id] && (IS_OPAQUE[id] === 0) === transparent;
  const visible = (self: number, other: number) => other === BlockType.AIR || (self !== other && !IS_OPAQUE[other]);
  const mask = new Int32Array(N * N);
  const c = [0, 0, 0];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    for (let i = 0; i <= N; i++) {
      let n = 0;
      for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) {
        c[d] = i - 1; c[u] = j; c[v] = k;
        const a = p[paddedAt(c[0], c[1], c[2])];
        c[d] = i;
        const b = p[paddedAt(c[0], c[1], c[2])];
        let m = 0;
        if (a !== b) {
          if (i > 0 && inPass(a) && visible(a, b)) m = a;
          else if (i < N && inPass(b) && visible(b, a)) m = -b;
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
        const positive = m > 0, id = positive ? m : -m;
        const tile = FACE_LAYER[id * 3 + (d === 1 ? (positive ? 0 : 1) : 2)];
        const s = d === 1 ? (positive ? 1 : 0.55) : d === 0 ? 0.8 : 0.68;
        const base = position.length / 3;
        for (const [a, b] of [[0, 0], [w, 0], [w, h], [0, h]]) {
          const pos = [0, 0, 0];
          pos[d] = i; pos[u] = j + a; pos[v] = k + b;
          position.push(pos[0], pos[1], pos[2]);
          if (d === 2) uv.push(a, b); else uv.push(b, a);
          layer.push(tile); shade.push(s); light.push(SKY_OPEN);
        }
        if (positive) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
        j += w; n += w;
      }
    }
  }
  if (index.length === 0) return null;
  return {
    position: Float32Array.from(position), uv: Float32Array.from(uv), layer: Float32Array.from(layer),
    shade: Float32Array.from(shade), light: Float32Array.from(light), index: Uint32Array.from(index),
  };
}

export const meshCube = (padded: Uint16Array) => ({ opaque: pass(padded, false), transparent: pass(padded, true) });

/** Offsets der sechs Nachbarn in der Reihenfolge, die `padCube` erwartet: −x, +x, −y, +y, −z, +z. */
export const NEIGHBORS: [number, number, number][] = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];

/** Zellen eines Würfels samt der angrenzenden Schicht jedes Nachbarn (Block-ID = untere 16 Bit). */
export function padCube(own: Uint32Array, neighbors: Uint32Array[]): Uint16Array {
  const out = new Uint16Array(PADDED_CELLS);
  const at = (x: number, y: number, z: number) => (y * N + z) * N + x;
  for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) out[paddedAt(x, y, z)] = own[at(x, y, z)];
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    out[paddedAt(-1, a, b)] = neighbors[0][at(N - 1, a, b)];
    out[paddedAt(N, a, b)] = neighbors[1][at(0, a, b)];
    out[paddedAt(b, -1, a)] = neighbors[2][at(b, N - 1, a)];
    out[paddedAt(b, N, a)] = neighbors[3][at(b, 0, a)];
    out[paddedAt(b, a, -1)] = neighbors[4][at(b, a, N - 1)];
    out[paddedAt(b, a, N)] = neighbors[5][at(b, a, 0)];
  }
  return out;
}
