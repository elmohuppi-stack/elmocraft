import { IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import type { World } from './World';
import { chunkKey } from './World';

/**
 * Statik (F18, Stufe 1 und 2).
 *
 * - Fundament: Ein Block, dessen Säule lückenlos massiv bis zum Boden reicht (oder an eine
 *   ungeladene Grenze). Fundamente werden nicht geprüft und tragen die Last weiter.
 * - Struktur: Massive Blöcke außerhalb des Fundaments, außer Laub. Laub trägt nicht und fällt nicht.
 * - Jede Struktur-Gruppe wird als Lastbaum von den Fundamenten aus aufgebaut. Jeder Block trägt
 *   sein Gewicht (1) plus die Last aller Blöcke, die über ihn hängen. Überschreitet die Last die
 *   Materialstärke, fällt der Block mit allem, was nur über ihn Halt hatte.
 * - Gruppen ohne Anschluss an ein Fundament fallen komplett.
 */

/** Obergrenze für eine Gruppe. Größere Gruppen gelten als gestützt (Laufzeit-Schutz, siehe Doku). */
export const STABILITY_LIMIT = 4096;

export interface Collapsed {
  x: number;
  y: number;
  z: number;
  id: number;
}

type Pos = [number, number, number];

/** Nachbarn, unten zuerst: Last geht bevorzugt nach unten. */
const NEIGHBORS: Pos[] = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];

const LEAF_IDS = new Set<number>([
  BlockType.LEAVES, BlockType.BIRCH_LEAVES, BlockType.SPRUCE_LEAVES,
  BlockType.PALM_LEAVES, BlockType.WILLOW_LEAVES, BlockType.MUSHROOM_CAP,
]);
const WEAK_IDS = new Set<number>([
  BlockType.GRASS, BlockType.DIRT, BlockType.SAND, BlockType.GRAVEL, BlockType.SNOW, BlockType.GLASS,
]);
const HARD_IDS = new Set<number>([BlockType.IRON_ORE, BlockType.GOLD_ORE, BlockType.CRYSTAL_ORE]);

/** Materialstärke: wie viel Last ein Block aushält (Gewicht je Block = 1). Richtwerte, vor allem zum Testen. */
export function strengthOf(id: number): number {
  if (WEAK_IDS.has(id)) return 2;
  if (id === BlockType.STONE || id === BlockType.COAL_ORE) return 8;
  if (HARD_IDS.has(id)) return 16;
  return 4;
}

/** Teil der Statik: massiv und kein Laub. */
export function isStructural(id: number): boolean {
  return IS_SOLID[id] === 1 && !LEAF_IDS.has(id);
}

const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

function isLoaded(w: World, x: number, z: number): boolean {
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
  const c = w.chunks.get(chunkKey(cx, cz));
  return !!c && !!c.blocks;
}

/** Fundament: Säule lückenlos massiv bis zum Boden, oder an eine ungeladene Grenze. */
function isFundament(w: World, x: number, y: number, z: number): boolean {
  if (y === 0) return true;
  for (let yy = y - 1; yy >= 0; yy--) {
    if (!isLoaded(w, x, z)) return true;
    if (!isStructural(w.getBlock(x, yy, z))) return false;
  }
  return true;
}

/**
 * Prüft die Gruppen um die Startpositionen. Gibt alle Blöcke zurück, die fallen.
 * Leer bedeutet: alles hält, oder die Gruppe ist zu groß oder grenzt an ungeladene Chunks.
 */
export function analyzeStructure(w: World, starts: Pos[]): Collapsed[] {
  const fundCache = new Map<string, boolean>();
  const isFund = (x: number, y: number, z: number) => {
    const k = keyOf(x, y, z);
    let v = fundCache.get(k);
    if (v === undefined) {
      v = isFundament(w, x, y, z);
      fundCache.set(k, v);
    }
    return v;
  };

  // 1. Struktur einsammeln, Fundamente nicht betreten
  const nodes = new Map<string, { pos: Pos; id: number }>();
  const queue: Pos[] = [];
  const add = (x: number, y: number, z: number) => {
    const k = keyOf(x, y, z);
    if (nodes.has(k)) return;
    nodes.set(k, { pos: [x, y, z], id: w.getBlock(x, y, z) });
    queue.push([x, y, z]);
  };
  for (const [x, y, z] of starts) {
    if (!isLoaded(w, x, z)) return [];
    if (!isStructural(w.getBlock(x, y, z)) || isFund(x, y, z)) continue;
    add(x, y, z);
  }
  for (let i = 0; i < queue.length; i++) {
    if (nodes.size > STABILITY_LIMIT) return [];
    const [x, y, z] = queue[i];
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= CHUNK_HEIGHT) continue;
      if (!isLoaded(w, nx, nz)) return [];
      if (!isStructural(w.getBlock(nx, ny, nz))) continue;
      if (isFund(nx, ny, nz)) continue;
      add(nx, ny, nz);
    }
  }
  if (nodes.size === 0) return [];

  // Nachbarn, die Fundament sind (Stützen von außen)
  const anchored = new Set<string>();
  for (const [k, { pos: [x, y, z] }] of nodes) {
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= CHUNK_HEIGHT) continue;
      if (isStructural(w.getBlock(nx, ny, nz)) && isFund(nx, ny, nz)) {
        anchored.add(k);
        break;
      }
    }
  }

  // 2. Lastbaum aufbauen und Versagen prüfen, bis nichts mehr fällt
  const alive = new Set(nodes.keys());
  const out: Collapsed[] = [];
  for (;;) {
    const { remove } = settle(nodes, alive, anchored);
    if (remove.size === 0) break;
    for (const k of remove) {
      const n = nodes.get(k)!;
      out.push({ x: n.pos[0], y: n.pos[1], z: n.pos[2], id: n.id });
      alive.delete(k);
    }
    if (alive.size === 0) break;
  }
  return out;
}

/** Ein Durchgang: Baum von den Stützen aus, Last je Block, und welche Blöcke fallen. */
function settle(
  nodes: Map<string, { pos: Pos; id: number }>,
  alive: Set<string>,
  roots: Set<string>,
): { remove: Set<string> } {
  const depth = new Map<string, number>();
  const frontier: string[] = [];
  for (const k of alive) {
    if (roots.has(k)) {
      depth.set(k, 0);
      frontier.push(k);
    }
  }
  for (let i = 0; i < frontier.length; i++) {
    const k = frontier[i];
    const [x, y, z] = nodes.get(k)!.pos;
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nk = keyOf(x + dx, y + dy, z + dz);
      if (!alive.has(nk) || depth.has(nk)) continue;
      depth.set(nk, depth.get(k)! + 1);
      frontier.push(nk);
    }
  }

  const remove = new Set<string>();
  for (const k of alive) if (!depth.has(k)) remove.add(k); // ohne Anschluss

  // Last: von oben nach unten. Jeder Block gibt seine Last gleichmäßig an alle Blöcke weiter, die
  // eine Ebene tiefer liegen und ihn tragen. Die Ebenen (Tiefe) sind unabhängig von der Reihenfolge,
  // die Verteilung daher auch. Ein Block mit zwei Stützen teilt also seine Last zwischen beiden.
  const load = new Map<string, number>();
  for (const k of frontier) load.set(k, 1);
  for (let i = frontier.length - 1; i >= 0; i--) {
    const k = frontier[i];
    const d = depth.get(k)!;
    if (d === 0) continue;
    const [x, y, z] = nodes.get(k)!.pos;
    const supports: string[] = [];
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nk = keyOf(x + dx, y + dy, z + dz);
      if (depth.get(nk) === d - 1) supports.push(nk);
    }
    const share = (load.get(k) ?? 1) / supports.length;
    for (const nk of supports) load.set(nk, (load.get(nk) ?? 1) + share);
  }
  for (const k of frontier) {
    const n = nodes.get(k)!;
    if (load.get(k)! > strengthOf(n.id)) remove.add(k);
  }
  return { remove };
}

/**
 * Hängt die Statik an die Command-Schicht. Nach jedem angewendeten Command wird die Umgebung
 * der geänderten Stelle geprüft. Fallende Blöcke werden entfernt und über `onCollapse` gemeldet.
 * Liefert eine Funktion zum Abmelden.
 */
export function attachStability(world: World, onCollapse: (blocks: Collapsed[]) => void): () => void {
  let busy = false;
  return world.onCommand((cmd, applied) => {
    if (!applied || busy || cmd.kind !== 'setBlock') return;
    busy = true;
    try {
      const starts: Pos[] = [[cmd.x, cmd.y, cmd.z], ...NEIGHBORS.map(([dx, dy, dz]) => [cmd.x + dx, cmd.y + dy, cmd.z + dz] as Pos)];
      const blocks = analyzeStructure(world, starts);
      if (blocks.length === 0) return;
      for (const b of blocks) world.applyCommand({ kind: 'setBlock', x: b.x, y: b.y, z: b.z, id: BlockType.AIR });
      onCollapse(blocks);
    } finally {
      busy = false;
    }
  });
}
