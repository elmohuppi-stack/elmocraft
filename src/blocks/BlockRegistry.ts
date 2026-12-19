import { BlockType } from './BlockTypes';
import { tileIndex, type TileName } from './TextureAtlas';

/** Werkzeugart, die die Abbauzeit verkürzt und (mit minTier) den Drop freigibt. */
export type ToolKind = 'pickaxe' | 'axe' | 'shovel';

export interface BlockDefinition {
  id: BlockType;
  name: string;
  solid: boolean; // Kollision
  opaque: boolean; // verdeckt dahinterliegende Flächen
  liquid: boolean;
  targetable: boolean; // vom Fadenkreuz auswählbar
  hardness: number; // Abbauzeit = hardness / Werkzeuggeschwindigkeit
  tool?: ToolKind; // passende Werkzeugart
  minTier?: number; // Mindeststufe des passenden Werkzeugs, damit etwas fällt
  drops?: string[]; // Item-Schlüssel; undefined = der Block selbst (falls platzierbar)
  dropChance?: number; // Wahrscheinlichkeit (0 bis 1), dass der Drop überhaupt fällt
  tiles: { top: TileName; bottom: TileName; side: TileName };
  /** Blocklicht, das dieser Block abstrahlt (0 bis 15). */
  light?: number;
  /** Keine Würfelform, sondern gekreuzte Flächen (z. B. Fackel). */
  cross?: boolean;
}

const all = (t: TileName) => ({ top: t, bottom: t, side: t });

function def(id: BlockType, name: string, tiles: BlockDefinition['tiles'], o: Partial<BlockDefinition> = {}): BlockDefinition {
  return { id, name, solid: true, opaque: true, liquid: false, targetable: true, hardness: 1, tiles, ...o };
}

const DEFINITIONS: BlockDefinition[] = [
  def(BlockType.AIR, 'Luft', all('stone'), { solid: false, opaque: false, targetable: false, hardness: 0, drops: [] }),
  def(BlockType.GRASS, 'Gras', { top: 'grass_top', bottom: 'dirt', side: 'grass_side' }, { hardness: 0.6, tool: 'shovel', drops: ['voxel:dirt'] }),
  def(BlockType.DIRT, 'Erde', all('dirt'), { hardness: 0.5, tool: 'shovel' }),
  def(BlockType.STONE, 'Stein', all('stone'), { hardness: 1.5, tool: 'pickaxe', minTier: 1 }),
  def(BlockType.SAND, 'Sand', all('sand'), { hardness: 0.5, tool: 'shovel' }),
  def(BlockType.WATER, 'Wasser', all('water'), { solid: false, opaque: false, liquid: true, targetable: false, hardness: 0, drops: [] }),
  def(BlockType.WOOD, 'Holz', { top: 'log_top', bottom: 'log_top', side: 'log_side' }, { hardness: 1, tool: 'axe' }),
  def(BlockType.LEAVES, 'Blätter', all('leaves'), { hardness: 0.2, drops: ['voxel:apple'], dropChance: 0.05 }),
  def(BlockType.COAL_ORE, 'Kohleerz', all('coal_ore'), { hardness: 2, tool: 'pickaxe', minTier: 1, drops: ['voxel:coal'] }),
  def(BlockType.IRON_ORE, 'Eisenerz', all('iron_ore'), { hardness: 2.5, tool: 'pickaxe', minTier: 2 }),
  def(BlockType.SNOW, 'Schnee', all('snow'), { hardness: 0.3, tool: 'shovel' }),
  def(BlockType.CACTUS, 'Kaktus', { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' }, { hardness: 0.4 }),
  def(BlockType.PLANKS, 'Bretter', all('planks'), { hardness: 1, tool: 'axe' }),
  def(BlockType.GLASS, 'Glas', all('glass'), { opaque: false, hardness: 0.3, drops: [] }),
  def(BlockType.BEDROCK, 'Grundgestein', all('bedrock'), { hardness: Infinity }),
  def(BlockType.GRAVEL, 'Kies', all('gravel'), { hardness: 0.6, tool: 'shovel' }),
  def(BlockType.WORKBENCH, 'Werkbank', { top: 'workbench_top', bottom: 'planks', side: 'workbench_side' }, { hardness: 2.5, tool: 'axe' }),
  def(BlockType.FURNACE, 'Ofen', { top: 'furnace_side', bottom: 'furnace_side', side: 'furnace_front' }, { hardness: 3.5, tool: 'pickaxe', minTier: 1 }),
  def(BlockType.CHEST, 'Truhe', { top: 'chest_top', bottom: 'planks', side: 'chest_side' }, { hardness: 2.5, tool: 'axe' }),
  def(BlockType.TORCH, 'Fackel', all('torch'), { solid: false, opaque: false, hardness: 0, light: 14, cross: true }),
  def(BlockType.BED, 'Bett', { top: 'bed_top', bottom: 'planks', side: 'bed_side' }, { hardness: 1, tool: 'axe' }),
  def(BlockType.GOLD_ORE, 'Golderz', all('gold_ore'), { hardness: 3, tool: 'pickaxe', minTier: 3 }),
  def(BlockType.CRYSTAL_ORE, 'Kristallerz', all('crystal_ore'), { hardness: 3.5, tool: 'pickaxe', minTier: 3, drops: ['voxel:crystal'] }),
  def(BlockType.BIRCH_LOG, 'Birkenholz', { top: 'birch_top', bottom: 'birch_top', side: 'birch_side' }, { hardness: 1, tool: 'axe' }),
  def(BlockType.BIRCH_LEAVES, 'Birkenlaub', all('birch_leaves'), { hardness: 0.2, drops: [] }),
  def(BlockType.SPRUCE_LOG, 'Fichtenholz', { top: 'log_top', bottom: 'log_top', side: 'spruce_side' }, { hardness: 1, tool: 'axe' }),
  def(BlockType.SPRUCE_LEAVES, 'Fichtennadeln', all('spruce_leaves'), { hardness: 0.2, drops: [] }),
  def(BlockType.PALM_LOG, 'Palmenstamm', { top: 'log_top', bottom: 'log_top', side: 'palm_side' }, { hardness: 1, tool: 'axe' }),
  def(BlockType.PALM_LEAVES, 'Palmwedel', all('palm_leaves'), { hardness: 0.2, drops: [] }),
  def(BlockType.WILLOW_LEAVES, 'Weidenlaub', all('willow_leaves'), { hardness: 0.2, drops: [] }),
  def(BlockType.MUSHROOM_STEM, 'Pilzstiel', all('mushroom_stem'), { hardness: 0.6, tool: 'axe' }),
  def(BlockType.MUSHROOM_CAP, 'Pilzhut', all('mushroom_cap'), { hardness: 0.6, tool: 'axe' }),
];

/** Laubblöcke: beim Abbau fällt nur (in Eichenlaub) ein Apfel, sonst nichts. */
export const FOLIAGE = new Set<number>([
  BlockType.LEAVES, BlockType.BIRCH_LEAVES, BlockType.SPRUCE_LEAVES, BlockType.PALM_LEAVES, BlockType.WILLOW_LEAVES,
]);

/** Holzblöcke der Stämme (ohne Pilzstiel). */
export const TREE_WOOD = new Set<number>([
  BlockType.WOOD, BlockType.BIRCH_LOG, BlockType.SPRUCE_LOG, BlockType.PALM_LOG,
]);

export const BLOCK_COUNT = DEFINITIONS.length;

/** Flache Lookup-Tabellen, damit der Mesher (auch im Worker) schnell nachschlagen kann. */
export const IS_OPAQUE = new Uint8Array(BLOCK_COUNT);
export const IS_SOLID = new Uint8Array(BLOCK_COUNT);
export const IS_TARGETABLE = new Uint8Array(BLOCK_COUNT);
/** Gekreuzte Flächen statt Würfel (Fackel). */
export const IS_CROSS = new Uint8Array(BLOCK_COUNT);
/** Blocklicht-Quelle je Block-ID (0 = keine). */
export const LIGHT_EMIT = new Uint8Array(BLOCK_COUNT);
/** Index: id*3 + (0=top, 1=bottom, 2=side) */
export const FACE_LAYER = new Float32Array(BLOCK_COUNT * 3);

for (const d of DEFINITIONS) {
  IS_OPAQUE[d.id] = d.opaque ? 1 : 0;
  IS_SOLID[d.id] = d.solid ? 1 : 0;
  IS_TARGETABLE[d.id] = d.targetable ? 1 : 0;
  IS_CROSS[d.id] = d.cross ? 1 : 0;
  LIGHT_EMIT[d.id] = d.light ?? 0;
  FACE_LAYER[d.id * 3] = tileIndex(d.tiles.top);
  FACE_LAYER[d.id * 3 + 1] = tileIndex(d.tiles.bottom);
  FACE_LAYER[d.id * 3 + 2] = tileIndex(d.tiles.side);
}

/** Item-Schlüssel eines Blocks, z. B. `voxel:iron_ore`. */
export const blockKey = (id: number): string => `voxel:${BlockType[id].toLowerCase()}`;

/** Blöcke, die man aus dem Inventar platzieren kann (Luft, Wasser und Grundgestein nicht). */
export const isPlaceable = (id: number): boolean =>
  id !== BlockType.AIR && id !== BlockType.WATER && id !== BlockType.BEDROCK;

/** Item-Schlüssel, die ein Block beim Abbau liefert. */
export function dropKeys(id: number): string[] {
  const d = DEFINITIONS[id];
  if (d.drops) return d.drops;
  return isPlaceable(id) ? [blockKey(id)] : [];
}

export const BlockRegistry = {
  get(id: number): BlockDefinition {
    return DEFINITIONS[id];
  },
  all(): readonly BlockDefinition[] {
    return DEFINITIONS;
  },
};
