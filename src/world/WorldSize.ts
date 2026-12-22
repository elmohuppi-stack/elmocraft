import { CHUNK_SIZE } from '../core/Config';
import { WORLD_BLOCKS } from './Torus';

/** Größen für neue Welten (R6): Umfang je Richtung in Blöcken. Alle sind Vielfache der Chunk-Größe. */
export const WORLD_SIZE_PRESETS = [
  { id: '2048x2048', label: 'Klein (2048 × 2048)', sizeX: 2048, sizeZ: 2048 },
  { id: '8192x8192', label: 'Mittel (8192 × 8192)', sizeX: 8192, sizeZ: 8192 },
  { id: '8192x1024', label: 'Lang (8192 × 1024)', sizeX: 8192, sizeZ: 1024 },
  { id: `${WORLD_BLOCKS}x${WORLD_BLOCKS}`, label: 'Groß (2²² × 2²²)', sizeX: WORLD_BLOCKS, sizeZ: WORLD_BLOCKS },
] as const;

export interface WorldSize {
  sizeX: number;
  sizeZ: number;
}

/**
 * Liest „2048x1024“ aus der URL. null bei fehlender oder ungültiger Angabe: dann gilt die Standardwelt.
 * Gültig ist jede Größe zwischen einem Chunk und 2²² Blöcken, die ein Vielfaches der Chunk-Größe ist.
 */
export function parseWorldSize(raw: string | null): WorldSize | null {
  if (!raw) return null;
  const m = /^(\d+)x(\d+)$/.exec(raw.trim());
  if (!m) return null;
  const sizeX = Number(m[1]), sizeZ = Number(m[2]);
  const ok = (n: number) => n >= CHUNK_SIZE && n <= WORLD_BLOCKS && n % CHUNK_SIZE === 0;
  return ok(sizeX) && ok(sizeZ) ? { sizeX, sizeZ } : null;
}
