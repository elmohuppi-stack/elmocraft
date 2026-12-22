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
  /** Teilboxen in Blockkoordinaten 0..1 (x0, y0, z0, x1, y1, z1). Ohne Angabe: voller Würfel. */
  boxes?: Box[];
  /** Textur der gekreuzten Flächen (Standard: obere Seite). */
  crossTile?: TileName;
}

export type Box = [number, number, number, number, number, number];

/** Stufe: halber Block. */
const SLAB: Box[] = [[0, 0, 0, 1, 0.5, 1]];
/** Treppe, die nach Norden (-z) ansteigt: unten voll, oben die nördliche Hälfte. */
const STAIRS_BOXES_N: Box[] = [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 1, 1, 0.5]];
const STAIRS_BOXES_S: Box[] = [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0.5, 1, 1, 1]];
const STAIRS_BOXES_W: Box[] = [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 0.5, 1, 1]];
const STAIRS_BOXES_E: Box[] = [[0, 0, 0, 1, 0.5, 1], [0.5, 0.5, 0, 1, 1, 1]];
const STAIRS_ITEM = 'voxel:stairs';
const DOOR_ITEM = 'voxel:door';
/** Tür, Platte in der Ebene entlang x (geschlossen): dünn in z. */
const DOOR_X_BOXES: Box[] = [[0, 0, 0.4375, 1, 1, 0.5625]];
/** Tür, geöffnet: schwingt um die Angel an der Westkante, liegt dann an der Westkante in z. */
const DOOR_X_OPEN_BOXES: Box[] = [[0, 0, 0, 0.125, 1, 1]];
const DOOR_Z_BOXES: Box[] = [[0.4375, 0, 0, 0.5625, 1, 1]];
const DOOR_Z_OPEN_BOXES: Box[] = [[0, 0, 0, 1, 1, 0.125]];
/** Form der Tür nach den Bits entlang z (1) und offen (2): Index = Bits & 3. */
const DOOR_SHAPES: Box[][] = [DOOR_X_BOXES, DOOR_Z_BOXES, DOOR_X_OPEN_BOXES, DOOR_Z_OPEN_BOXES];
/** Treppe (D5): eine Block-ID; die Richtung steht im Zustandsbyte (0 Norden, 1 Osten, 2 Süden, 3 Westen). */
export const STAIR_BLOCK = BlockType.STAIRS_N;
const STAIR_SHAPES: Box[][] = [STAIRS_BOXES_N, STAIRS_BOXES_E, STAIRS_BOXES_S, STAIRS_BOXES_W];
/** Zwei gekreuzte Scheite, niedrig. */
const CAMPFIRE_BOXES: Box[] = [[0.05, 0, 0.4, 0.95, 0.3, 0.6], [0.4, 0, 0.05, 0.6, 0.3, 0.95]];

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
  def(BlockType.PLANK_SLAB, 'Holzstufe', all('planks'), { opaque: false, hardness: 1.5, tool: 'axe', boxes: SLAB }),
  def(BlockType.STAIRS_N, 'Treppe', all('planks'), { opaque: false, hardness: 1.5, tool: 'axe', boxes: STAIRS_BOXES_N, drops: [STAIRS_ITEM] }),
  def(BlockType.STAIRS_E, 'Treppe', all('planks'), { opaque: false, hardness: 1.5, tool: 'axe', boxes: STAIRS_BOXES_E, drops: [STAIRS_ITEM] }),
  def(BlockType.STAIRS_S, 'Treppe', all('planks'), { opaque: false, hardness: 1.5, tool: 'axe', boxes: STAIRS_BOXES_S, drops: [STAIRS_ITEM] }),
  def(BlockType.STAIRS_W, 'Treppe', all('planks'), { opaque: false, hardness: 1.5, tool: 'axe', boxes: STAIRS_BOXES_W, drops: [STAIRS_ITEM] }),
  def(BlockType.CAMPFIRE, 'Lagerfeuer', { top: 'log_top', bottom: 'log_top', side: 'log_side' }, { opaque: false, hardness: 1, tool: 'axe', light: 12, boxes: CAMPFIRE_BOXES, cross: true, crossTile: 'torch' }),
  def(BlockType.DOOR_X, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_X_BOXES, drops: [DOOR_ITEM] }),
  def(BlockType.DOOR_X_OPEN, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_X_OPEN_BOXES, drops: [DOOR_ITEM] }),
  def(BlockType.DOOR_Z, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_Z_BOXES, drops: [DOOR_ITEM] }),
  def(BlockType.DOOR_Z_OPEN, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_Z_OPEN_BOXES, drops: [DOOR_ITEM] }),
  // Obere Hälfte: gleiche Form, wird beim Platzieren über der unteren gesetzt
  def(BlockType.DOOR_X_TOP, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_X_BOXES, drops: [DOOR_ITEM] }),
  def(BlockType.DOOR_X_TOP_OPEN, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_X_OPEN_BOXES, drops: [DOOR_ITEM] }),
  def(BlockType.DOOR_Z_TOP, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_Z_BOXES, drops: [DOOR_ITEM] }),
  def(BlockType.DOOR_Z_TOP_OPEN, 'Tür', all('planks'), { opaque: false, hardness: 1, tool: 'axe', boxes: DOOR_Z_OPEN_BOXES, drops: [DOOR_ITEM] }),
];

/** Tür-Block (D5): alle Türen sind diese eine Block-ID. Ausrichtung und Stellung stehen im Zustandsbyte. */
export const DOOR_BLOCK = BlockType.DOOR_X;
export const DOOR_IDS = new Set<number>([DOOR_BLOCK]);

/** Bits im Zustandsbyte einer Tür: entlang z (sonst entlang x), offen, obere Hälfte. */
export const DOOR_BIT_ALONG_Z = 1;
export const DOOR_BIT_OPEN = 2;
export const DOOR_BIT_TOP = 4;

export interface DoorState {
  /** Die Tür ist dünn in z (Wand entlang x) oder dünn in x. */
  along: 'x' | 'z';
  open: boolean;
  /** Obere Hälfte; die untere steht darunter. */
  top: boolean;
}

/** Stellung einer Tür-Hälfte aus ihrem Zustandsbyte. */
export function doorState(bits: number): DoorState {
  return { along: bits & DOOR_BIT_ALONG_Z ? 'z' : 'x', open: (bits & DOOR_BIT_OPEN) !== 0, top: (bits & DOOR_BIT_TOP) !== 0 };
}

/** Zustandsbyte für eine Stellung. */
export function doorBits(s: DoorState): number {
  return (s.along === 'z' ? DOOR_BIT_ALONG_Z : 0) | (s.open ? DOOR_BIT_OPEN : 0) | (s.top ? DOOR_BIT_TOP : 0);
}

/** Zustandsbyte mit der anderen Offen-Stellung (offen ↔ geschlossen); Ausrichtung und Hälfte bleiben. */
export function toggledDoorBits(bits: number): number {
  return bits ^ DOOR_BIT_OPEN;
}

/**
 * Wo die andere Hälfte liegt: +1 für die untere Hälfte (die obere steht darüber), −1 für die obere,
 * 0 für Blöcke, die keine Tür sind.
 */
export function doorPartnerDy(id: number, bits = 0): number {
  if (!DOOR_IDS.has(id)) return 0;
  return bits & DOOR_BIT_TOP ? -1 : 1;
}

/**
 * Zustandsbyte für die Blickrichtung: Die Tür steht quer zur Blickrichtung, also in einer
 * Wand, die man vor sich sieht. Blickt man nach Osten oder Westen, ist sie dünn in x.
 */
export function doorBitsForYaw(yaw: number): number {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return Math.abs(fx) > Math.abs(fz) ? DOOR_BIT_ALONG_Z : 0;
}

/**
 * Altbestand (vor D5): Türen hatten je Stellung eine eigene Block-ID. Liefert das Zustandsbyte dafür,
 * null für alle anderen Blöcke. Die geschlossene Tür entlang x hat dieselbe ID wie heute, Zustand 0.
 */
export function legacyDoorBits(id: number): number | null {
  switch (id) {
    case BlockType.DOOR_X_OPEN: return DOOR_BIT_OPEN;
    case BlockType.DOOR_Z: return DOOR_BIT_ALONG_Z;
    case BlockType.DOOR_Z_OPEN: return DOOR_BIT_ALONG_Z | DOOR_BIT_OPEN;
    case BlockType.DOOR_X_TOP: return DOOR_BIT_TOP;
    case BlockType.DOOR_X_TOP_OPEN: return DOOR_BIT_TOP | DOOR_BIT_OPEN;
    case BlockType.DOOR_Z_TOP: return DOOR_BIT_TOP | DOOR_BIT_ALONG_Z;
    case BlockType.DOOR_Z_TOP_OPEN: return DOOR_BIT_TOP | DOOR_BIT_ALONG_Z | DOOR_BIT_OPEN;
    default: return null;
  }
}

/** Treppen-Varianten nach Richtung, in die sie ansteigen (Item: `voxel:stairs`). */
export const STAIR_IDS = [BlockType.STAIRS_N, BlockType.STAIRS_E, BlockType.STAIRS_S, BlockType.STAIRS_W];
export const STAIRS_ITEM_KEY = STAIRS_ITEM;

/**
 * Zustand der Treppe für die Blickrichtung: Die hohe Seite zeigt vom Spieler weg, also in die Richtung,
 * in die er schaut. Yaw wie im Spieler: Vorwärts ist (-sin yaw, -cos yaw).
 */
export function stairStateFor(yaw: number): number {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if (Math.abs(fx) > Math.abs(fz)) return fx < 0 ? 3 : 1;
  return fz < 0 ? 0 : 2;
}

/**
 * Altbestand (vor D5): Türen und Treppen hatten je Stellung bzw. Richtung eine eigene Block-ID.
 * Liefert Block-ID und Zustandsbyte dafür, null für alle anderen Blöcke.
 */
export function legacyStateOf(id: number): { id: number; state: number } | null {
  const bits = legacyDoorBits(id);
  if (bits !== null) return { id: DOOR_BLOCK, state: bits };
  if (id === BlockType.STAIRS_E) return { id: STAIR_BLOCK, state: 1 };
  if (id === BlockType.STAIRS_S) return { id: STAIR_BLOCK, state: 2 };
  if (id === BlockType.STAIRS_W) return { id: STAIR_BLOCK, state: 3 };
  return null;
}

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
/** Textur-Ebene der gekreuzten Flächen je Block-ID. */
export const CROSS_LAYER = new Float32Array(BLOCK_COUNT);
/** Teilboxen statt Würfel (Stufe, Treppe). */
export const IS_BOXED = new Uint8Array(BLOCK_COUNT);
export const BOXES: (Box[] | undefined)[] = new Array(BLOCK_COUNT);

/** Teilboxen eines Blocks im Zustand `state`. Türen hängen am Zustandsbyte, alle anderen Blöcke an der ID. */
export function boxesFor(id: number, state = 0): Box[] | undefined {
  if (id === DOOR_BLOCK) return DOOR_SHAPES[state & 3];
  if (id === STAIR_BLOCK) return STAIR_SHAPES[state & 3];
  return BOXES[id];
}
/** Blocklicht-Quelle je Block-ID (0 = keine). */
export const LIGHT_EMIT = new Uint8Array(BLOCK_COUNT);
/** Index: id*3 + (0=top, 1=bottom, 2=side) */
export const FACE_LAYER = new Float32Array(BLOCK_COUNT * 3);

for (const d of DEFINITIONS) {
  IS_OPAQUE[d.id] = d.opaque ? 1 : 0;
  IS_SOLID[d.id] = d.solid ? 1 : 0;
  IS_TARGETABLE[d.id] = d.targetable ? 1 : 0;
  IS_CROSS[d.id] = d.cross ? 1 : 0;
  CROSS_LAYER[d.id] = tileIndex(d.crossTile ?? d.tiles.top);
  IS_BOXED[d.id] = d.boxes ? 1 : 0;
  BOXES[d.id] = d.boxes;
  LIGHT_EMIT[d.id] = d.light ?? 0;
  FACE_LAYER[d.id * 3] = tileIndex(d.tiles.top);
  FACE_LAYER[d.id * 3 + 1] = tileIndex(d.tiles.bottom);
  FACE_LAYER[d.id * 3 + 2] = tileIndex(d.tiles.side);
}

/** Item-Schlüssel eines Blocks, z. B. `voxel:iron_ore`. */
/**
 * Feste Schlüssel je Block (Palette im Spielstand, Items). Nicht aus dem Enum-Namen ableiten: eine
 * Umbenennung im Code darf keine Spielstände ungültig machen. Neue Blöcke bekommen hier einen Eintrag.
 */
export const BLOCK_KEYS: Record<number, string> = {
  [BlockType.AIR]: 'voxel:air',
  [BlockType.GRASS]: 'voxel:grass',
  [BlockType.DIRT]: 'voxel:dirt',
  [BlockType.STONE]: 'voxel:stone',
  [BlockType.SAND]: 'voxel:sand',
  [BlockType.WATER]: 'voxel:water',
  [BlockType.WOOD]: 'voxel:wood',
  [BlockType.LEAVES]: 'voxel:leaves',
  [BlockType.COAL_ORE]: 'voxel:coal_ore',
  [BlockType.IRON_ORE]: 'voxel:iron_ore',
  [BlockType.SNOW]: 'voxel:snow',
  [BlockType.CACTUS]: 'voxel:cactus',
  [BlockType.PLANKS]: 'voxel:planks',
  [BlockType.GLASS]: 'voxel:glass',
  [BlockType.BEDROCK]: 'voxel:bedrock',
  [BlockType.GRAVEL]: 'voxel:gravel',
  [BlockType.WORKBENCH]: 'voxel:workbench',
  [BlockType.FURNACE]: 'voxel:furnace',
  [BlockType.CHEST]: 'voxel:chest',
  [BlockType.TORCH]: 'voxel:torch',
  [BlockType.BED]: 'voxel:bed',
  [BlockType.GOLD_ORE]: 'voxel:gold_ore',
  [BlockType.CRYSTAL_ORE]: 'voxel:crystal_ore',
  [BlockType.BIRCH_LOG]: 'voxel:birch_log',
  [BlockType.BIRCH_LEAVES]: 'voxel:birch_leaves',
  [BlockType.SPRUCE_LOG]: 'voxel:spruce_log',
  [BlockType.SPRUCE_LEAVES]: 'voxel:spruce_leaves',
  [BlockType.PALM_LOG]: 'voxel:palm_log',
  [BlockType.PALM_LEAVES]: 'voxel:palm_leaves',
  [BlockType.WILLOW_LEAVES]: 'voxel:willow_leaves',
  [BlockType.MUSHROOM_STEM]: 'voxel:mushroom_stem',
  [BlockType.MUSHROOM_CAP]: 'voxel:mushroom_cap',
  [BlockType.PLANK_SLAB]: 'voxel:plank_slab',
  [BlockType.STAIRS_N]: 'voxel:stairs_n',
  [BlockType.STAIRS_E]: 'voxel:stairs_e',
  [BlockType.STAIRS_S]: 'voxel:stairs_s',
  [BlockType.STAIRS_W]: 'voxel:stairs_w',
  [BlockType.CAMPFIRE]: 'voxel:campfire',
  [BlockType.DOOR_X]: 'voxel:door_x',
  [BlockType.DOOR_X_OPEN]: 'voxel:door_x_open',
  [BlockType.DOOR_Z]: 'voxel:door_z',
  [BlockType.DOOR_Z_OPEN]: 'voxel:door_z_open',
  [BlockType.DOOR_X_TOP]: 'voxel:door_x_top',
  [BlockType.DOOR_X_TOP_OPEN]: 'voxel:door_x_top_open',
  [BlockType.DOOR_Z_TOP]: 'voxel:door_z_top',
  [BlockType.DOOR_Z_TOP_OPEN]: 'voxel:door_z_top_open',
};

/** Schlüssel eines Blocks; fest hinterlegt, unabhängig vom Namen im Code. */
export const blockKey = (id: number): string => {
  const key = BLOCK_KEYS[id];
  if (key === undefined) throw new Error(`Kein Schlüssel für Block ${id}`);
  return key;
};

/** Blöcke, die man aus dem Inventar platzieren kann (Luft, Wasser und Grundgestein nicht). */
export const isPlaceable = (id: number): boolean =>
  id !== BlockType.AIR && id !== BlockType.WATER && id !== BlockType.BEDROCK && !STAIR_IDS.includes(id) && !DOOR_IDS.has(id)
  // Alte Tür-Stellungen (Altbestand) sind keine Items mehr: das Item „Tür“ deckt alle ab
  && legacyDoorBits(id) === null;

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
