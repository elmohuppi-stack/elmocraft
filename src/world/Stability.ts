import { IS_SOLID } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import type { World } from './World';
import { chunkKey } from './World';

/**
 * Statik (F18), Modell „Reichweite“ (siehe docs/DECISIONS.md).
 *
 * - Anker: natürliches Gelände (vom Generator, nicht vom Spieler gesetzt) und unbekannter Boden an
 *   ungeladenen Chunks. Anker fallen nie.
 * - Gebaute Blöcke (World.isPlaced) haben eine Reichweite je Material: wie weit sie über eine Stütze
 *   hinausragen dürfen. Der Wert eines Blocks ist die Reichweite, die ihm noch bleibt:
 *     - steht er auf einem Anker: seine Materialreichweite,
 *     - steht er auf einem gebauten Block: min(eigene Reichweite, Wert des Blocks darunter),
 *     - hängt er seitlich an einem Block: min(eigene Reichweite, Wert des Nachbarn) − 1.
 *   Der höchste dieser Werte gilt. Ist er kleiner als 0 (oder fehlt jede Stütze), fällt der Block.
 * - Ein Turm auf dem Boden trägt sich also beliebig hoch, ein Arm aus Sand hält einen Block weit,
 *   einer aus Stein sechs. Von oben hängen trägt nicht.
 * - Laub und nicht massive Blöcke sind keine Struktur: sie tragen nicht und fallen nicht.
 *
 * Das Ergebnis ist ein Fixpunkt und hängt nicht von der Reihenfolge der Prüfung ab. Geprüft wird nur
 * die zusammenhängende Gruppe gebauter Blöcke um eine Änderung, nie das Gelände.
 */

/** Obergrenze für eine Gruppe gebauter Blöcke. Größere Gruppen gelten als gestützt (Laufzeit-Schutz). */
export const STABILITY_LIMIT = 16384;

export interface Collapsed {
  x: number;
  y: number;
  z: number;
  id: number;
}

type Pos = [number, number, number];

const NEIGHBORS: Pos[] = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
const SIDES: Pos[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

const LEAF_IDS = new Set<number>([
  BlockType.LEAVES, BlockType.BIRCH_LEAVES, BlockType.SPRUCE_LEAVES,
  BlockType.PALM_LEAVES, BlockType.WILLOW_LEAVES, BlockType.MUSHROOM_CAP,
]);
const LOOSE_IDS = new Set<number>([BlockType.SAND, BlockType.GRAVEL, BlockType.GLASS]);
const SOFT_IDS = new Set<number>([BlockType.GRASS, BlockType.DIRT, BlockType.SNOW]);
const STONE_IDS = new Set<number>([BlockType.STONE, BlockType.COAL_ORE]);
const HARD_IDS = new Set<number>([BlockType.IRON_ORE, BlockType.GOLD_ORE, BlockType.CRYSTAL_ORE]);

/**
 * Reichweite eines Materials: wie viele Blöcke es seitlich über eine Stütze hinausragen darf.
 * Richtwerte: Sand, Kies und Glas 1, Erde 2, Holz 4, Stein 6, Erze 8.
 */
export function reachOf(id: number): number {
  if (LOOSE_IDS.has(id)) return 1;
  if (SOFT_IDS.has(id)) return 2;
  if (STONE_IDS.has(id)) return 6;
  if (HARD_IDS.has(id)) return 8;
  return 4;
}

/** Teil der Statik: massiv und kein Laub. */
export function isStructural(id: number): boolean {
  return IS_SOLID[id] === 1 && !LEAF_IDS.has(id);
}

const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** Was die Statik von einer Welt wissen muss. */
export interface Structure {
  /** Bekannt und veränderbar. Unbekanntes gilt als Anker. */
  isKnown(x: number, y: number, z: number): boolean;
  getBlock(x: number, y: number, z: number): number;
  isPlaced(x: number, y: number, z: number): boolean;
}

/** Die Säulenwelt: endet bei 0 und CHUNK_HEIGHT. Gesperrte Chunks gelten wie ungeladene als Anker. */
function columns(w: World): Structure {
  return {
    isKnown: (x, y, z) => {
      // Außerhalb der Welthöhe liegt Luft, die weder trägt noch fällt
      if (y < 0 || y >= CHUNK_HEIGHT) return true;
      const c = w.chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
      return !!c && !!c.blocks && !c.locked;
    },
    getBlock: (x, y, z) => w.getBlock(x, y, z),
    isPlaced: (x, y, z) => w.isPlaced(x, y, z),
  };
}

/** Gebauter, tragender Block: Teil einer Gruppe, die geprüft wird. */
function isBuilt(w: Structure, x: number, y: number, z: number): boolean {
  return w.isKnown(x, y, z) && isStructural(w.getBlock(x, y, z)) && w.isPlaced(x, y, z);
}

/** Anker: natürliches tragendes Gelände, oder unbekannt (ungeladen). */
function isAnchor(w: Structure, x: number, y: number, z: number): boolean {
  if (!w.isKnown(x, y, z)) return true;
  return isStructural(w.getBlock(x, y, z)) && !w.isPlaced(x, y, z);
}

/**
 * Prüft die Gruppen gebauter Blöcke um die Startpositionen. Gibt alle Blöcke zurück, die fallen.
 * Leer bedeutet: alles hält, oder die Gruppe ist größer als STABILITY_LIMIT.
 */
export function analyzeStructure(w: World, starts: Pos[]): Collapsed[] {
  return analyze(columns(w), starts);
}

/** Wie `analyzeStructure`, für jede Welt. */
export function analyze(w: Structure, starts: Pos[]): Collapsed[] {
  // 1. Gruppe einsammeln: nur gebaute Blöcke, das Gelände wird nie betreten
  const nodes = new Map<string, { pos: Pos; id: number; value: number }>();
  const queue: Pos[] = [];
  const add = (x: number, y: number, z: number) => {
    const k = keyOf(x, y, z);
    if (nodes.has(k) || !isBuilt(w, x, y, z)) return;
    nodes.set(k, { pos: [x, y, z], id: w.getBlock(x, y, z), value: -1 });
    queue.push([x, y, z]);
  };
  for (const [x, y, z] of starts) add(x, y, z);
  for (let i = 0; i < queue.length; i++) {
    if (nodes.size > STABILITY_LIMIT) return [];
    const [x, y, z] = queue[i];
    for (const [dx, dy, dz] of NEIGHBORS) add(x + dx, y + dy, z + dz);
  }
  if (nodes.size === 0) return [];

  // 2. Werte ausbreiten, höchste zuerst (ein Eimer je Wert). Jeder Block behält seinen besten Wert.
  let maxReach = 0;
  for (const n of nodes.values()) maxReach = Math.max(maxReach, reachOf(n.id));
  const buckets: string[][] = Array.from({ length: maxReach + 1 }, () => []);
  const offer = (k: string, v: number) => {
    const n = nodes.get(k);
    if (!n || v < 0 || v <= n.value) return;
    n.value = v;
    buckets[v].push(k);
  };
  for (const [k, n] of nodes) {
    const [x, y, z] = n.pos;
    const r = reachOf(n.id);
    if (isAnchor(w, x, y - 1, z)) offer(k, r);
    for (const [dx, , dz] of SIDES) if (isAnchor(w, x + dx, y, z + dz)) offer(k, r - 1);
  }
  for (let v = maxReach; v >= 0; v--) {
    const bucket = buckets[v];
    for (let i = 0; i < bucket.length; i++) {
      const n = nodes.get(bucket[i])!;
      if (n.value !== v) continue; // inzwischen besser erreicht
      const [x, y, z] = n.pos;
      const aboveKey = keyOf(x, y + 1, z);
      const above = nodes.get(aboveKey);
      if (above) offer(aboveKey, Math.min(reachOf(above.id), v));
      for (const [dx, , dz] of SIDES) {
        const sk = keyOf(x + dx, y, z + dz);
        const side = nodes.get(sk);
        if (side) offer(sk, Math.min(reachOf(side.id), v) - 1);
      }
    }
  }

  // 3. Was keinen Wert bekommen hat, fällt
  const out: Collapsed[] = [];
  for (const n of nodes.values()) {
    if (n.value < 0) out.push({ x: n.pos[0], y: n.pos[1], z: n.pos[2], id: n.id });
  }
  return out;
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
