import { BlockRegistry, IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import type { ToolProps } from '../items/Items';
import type { World } from './World';
import { chunkKey } from './World';

/**
 * Verankerung (F18, Stufe 1): Ein massiver Block muss über eine Kette massiver Blöcke
 * mit dem Boden verbunden sein. Sonst fällt die ganze unverbundene Gruppe herunter.
 *
 * Geerdet heißt: Der Block liegt auf Höhe 0, oder die Säule unter ihm ist lückenlos massiv
 * bis zum Boden. Eine Säule, die in eine Höhle oder an eine ungeladene Grenze reicht, gilt
 * als gestützt, damit es keine falschen Einstürze gibt.
 */

/** Obergrenze für eine Gruppe. Größere Gruppen gelten als gestützt. */
export const STABILITY_LIMIT = 512;

export interface Collapsed {
  x: number;
  y: number;
  z: number;
  id: number;
}

type Pos = [number, number, number];

const NEIGHBORS: Pos[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

function isLoaded(w: World, x: number, z: number): boolean {
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
  const c = w.chunks.get(chunkKey(cx, cz));
  return !!c && !!c.blocks;
}

function isSolid(w: World, x: number, y: number, z: number): boolean {
  return IS_SOLID[w.getBlock(x, y, z)] === 1;
}

/** true, wenn der Block geerdet ist oder seine Säule an eine ungeladene Grenze reicht. */
function grounded(w: World, x: number, y: number, z: number): boolean {
  if (y === 0) return true;
  for (let yy = y - 1; yy >= 0; yy--) {
    if (!isLoaded(w, x, z)) return true;
    if (!isSolid(w, x, yy, z)) return false;
  }
  return true;
}

/**
 * Sucht die massive Gruppe um (sx, sy, sz). Gibt die Blöcke der Gruppe zurück, wenn keiner geerdet ist.
 * null bedeutet: gestützt, unbekannt (ungeladene Grenze) oder zu groß zum Prüfen.
 */
export function findUnsupported(w: World, sx: number, sy: number, sz: number): Collapsed[] | null {
  if (!isSolid(w, sx, sy, sz)) return null;
  const seen = new Set<string>([keyOf(sx, sy, sz)]);
  const queue: Pos[] = [[sx, sy, sz]];
  const out: Collapsed[] = [];
  for (let i = 0; i < queue.length; i++) {
    const [x, y, z] = queue[i];
    if (!isLoaded(w, x, z)) return null;
    if (grounded(w, x, y, z)) return null;
    out.push({ x, y, z, id: w.getBlock(x, y, z) });
    if (out.length > STABILITY_LIMIT) return null;
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= CHUNK_HEIGHT) continue;
      const k = keyOf(nx, ny, nz);
      if (seen.has(k)) continue;
      if (!isLoaded(w, nx, nz)) return null;
      if (!isSolid(w, nx, ny, nz)) continue;
      seen.add(k);
      queue.push([nx, ny, nz]);
    }
  }
  return out;
}

/**
 * Hängt die Verankerung an die Command-Schicht. Nach jedem angewendeten Command wird die Gruppe
 * an der geänderten Stelle und an ihren Nachbarn geprüft. Unverankerte Gruppen werden entfernt
 * und über `onCollapse` gemeldet, damit das Spiel Items fallen lassen kann.
 * Liefert eine Funktion zum Abmelden.
 */
export function attachStability(world: World, onCollapse: (blocks: Collapsed[]) => void): () => void {
  let busy = false;
  return world.onCommand((cmd, applied) => {
    if (!applied || busy || cmd.kind !== 'setBlock') return;
    busy = true;
    try {
      const groups = new Map<string, Collapsed>();
      const origins: Pos[] = [[cmd.x, cmd.y, cmd.z], ...NEIGHBORS.map(([dx, dy, dz]) => [cmd.x + dx, cmd.y + dy, cmd.z + dz] as Pos)];
      for (const [x, y, z] of origins) {
        const group = findUnsupported(world, x, y, z);
        if (group) for (const b of group) groups.set(keyOf(b.x, b.y, b.z), b);
      }
      if (groups.size === 0) return;
      const blocks = [...groups.values()];
      for (const b of blocks) world.applyCommand({ kind: 'setBlock', x: b.x, y: b.y, z: b.z, id: BlockType.AIR });
      onCollapse(blocks);
    } finally {
      busy = false;
    }
  });
}

/** Werkzeug, mit dem ein eingestürzter Block zuverlässig Drops gibt (wie beim Abbauen mit passender Stufe). */
export function collapseTool(id: number): ToolProps {
  return { kind: BlockRegistry.get(id).tool ?? 'pickaxe', tier: 3, speed: 1, durability: 1 };
}
