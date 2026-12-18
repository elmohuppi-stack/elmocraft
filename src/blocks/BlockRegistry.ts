import { BlockType } from './BlockTypes';
import { tileIndex, type TileName } from './TextureAtlas';

export interface BlockDefinition {
  id: BlockType;
  name: string;
  solid: boolean; // Kollision
  opaque: boolean; // verdeckt dahinterliegende Flächen
  liquid: boolean;
  targetable: boolean; // vom Fadenkreuz auswählbar
  hardness: number;
  tiles: { top: TileName; bottom: TileName; side: TileName };
}

const all = (t: TileName) => ({ top: t, bottom: t, side: t });

function def(id: BlockType, name: string, tiles: BlockDefinition['tiles'], o: Partial<BlockDefinition> = {}): BlockDefinition {
  return { id, name, solid: true, opaque: true, liquid: false, targetable: true, hardness: 1, tiles, ...o };
}

const DEFINITIONS: BlockDefinition[] = [
  def(BlockType.AIR, 'Luft', all('stone'), { solid: false, opaque: false, targetable: false, hardness: 0 }),
  def(BlockType.GRASS, 'Gras', { top: 'grass_top', bottom: 'dirt', side: 'grass_side' }, { hardness: 0.6 }),
  def(BlockType.DIRT, 'Erde', all('dirt'), { hardness: 0.5 }),
  def(BlockType.STONE, 'Stein', all('stone'), { hardness: 1.5 }),
  def(BlockType.SAND, 'Sand', all('sand'), { hardness: 0.5 }),
  def(BlockType.WATER, 'Wasser', all('water'), { solid: false, opaque: false, liquid: true, targetable: false, hardness: 0 }),
  def(BlockType.WOOD, 'Holz', { top: 'log_top', bottom: 'log_top', side: 'log_side' }, { hardness: 1 }),
  def(BlockType.LEAVES, 'Blätter', all('leaves'), { hardness: 0.2 }),
  def(BlockType.COAL_ORE, 'Kohle', all('coal_ore'), { hardness: 2 }),
  def(BlockType.IRON_ORE, 'Eisenerz', all('iron_ore'), { hardness: 2.5 }),
  def(BlockType.SNOW, 'Schnee', all('snow'), { hardness: 0.3 }),
  def(BlockType.CACTUS, 'Kaktus', { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' }, { hardness: 0.4 }),
  def(BlockType.PLANKS, 'Bretter', all('planks'), { hardness: 1 }),
  def(BlockType.GLASS, 'Glas', all('glass'), { opaque: false, hardness: 0.3 }),
  def(BlockType.BEDROCK, 'Grundgestein', all('bedrock'), { hardness: Infinity }),
  def(BlockType.GRAVEL, 'Kies', all('gravel'), { hardness: 0.6 }),
];

export const BLOCK_COUNT = DEFINITIONS.length;

/** Flache Lookup-Tabellen, damit der Mesher (auch im Worker) schnell nachschlagen kann. */
export const IS_OPAQUE = new Uint8Array(BLOCK_COUNT);
export const IS_SOLID = new Uint8Array(BLOCK_COUNT);
export const IS_TARGETABLE = new Uint8Array(BLOCK_COUNT);
/** Index: id*3 + (0=top, 1=bottom, 2=side) */
export const FACE_LAYER = new Float32Array(BLOCK_COUNT * 3);

for (const d of DEFINITIONS) {
  IS_OPAQUE[d.id] = d.opaque ? 1 : 0;
  IS_SOLID[d.id] = d.solid ? 1 : 0;
  IS_TARGETABLE[d.id] = d.targetable ? 1 : 0;
  FACE_LAYER[d.id * 3] = tileIndex(d.tiles.top);
  FACE_LAYER[d.id * 3 + 1] = tileIndex(d.tiles.bottom);
  FACE_LAYER[d.id * 3 + 2] = tileIndex(d.tiles.side);
}

export const BlockRegistry = {
  get(id: number): BlockDefinition {
    return DEFINITIONS[id];
  },
  all(): readonly BlockDefinition[] {
    return DEFINITIONS;
  },
};
