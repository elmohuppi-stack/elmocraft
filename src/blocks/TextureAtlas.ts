/** Prozedural erzeugte 16x16-Kacheln (keine Bilddateien nötig). Reihe 0 = unten. */
export const TILE_SIZE = 16;

export const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'water', 'log_top', 'log_side',
  'leaves', 'coal_ore', 'iron_ore', 'snow', 'cactus_top', 'cactus_side', 'planks',
  'glass', 'bedrock', 'gravel',
  'workbench_top', 'workbench_side', 'furnace_side', 'furnace_front', 'chest_top', 'chest_side',
  'torch', 'bed_top', 'bed_side', 'gold_ore', 'crystal_ore',
  'birch_top', 'birch_side', 'birch_leaves', 'spruce_side', 'spruce_leaves', 'palm_side', 'palm_leaves',
  'willow_leaves', 'mushroom_stem', 'mushroom_cap',
] as const;
export type TileName = (typeof TILE_NAMES)[number];

export function tileIndex(name: TileName): number {
  return TILE_NAMES.indexOf(name);
}

function hash(seed: number, x: number, y: number): number {
  let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(seed + 1, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

type RGBA = [number, number, number, number];
const shade = (c: [number, number, number], f: number, a = 255): RGBA => [
  Math.max(0, Math.min(255, c[0] * f)),
  Math.max(0, Math.min(255, c[1] * f)),
  Math.max(0, Math.min(255, c[2] * f)),
  a,
];
const vary = (seed: number, x: number, y: number, amt: number) => 1 - amt + hash(seed, x, y) * amt * 2;

const DIRT: [number, number, number] = [134, 96, 67];
const STONE: [number, number, number] = [124, 124, 130];

function pixel(name: TileName, x: number, y: number): RGBA {
  // y = Abstand von oben
  const s = TILE_NAMES.indexOf(name) * 31;
  switch (name) {
    case 'grass_top': return shade([98, 164, 58], vary(s, x, y, 0.1));
    case 'grass_side': {
      const edge = 2 + (hash(s, x, 0) < 0.5 ? 1 : 0);
      return y < edge ? shade([98, 164, 58], vary(s, x, y, 0.1)) : shade(DIRT, vary(s, x, y, 0.09));
    }
    case 'dirt': return shade(DIRT, vary(s, x, y, 0.1));
    case 'stone': return shade(STONE, vary(s, x, y, 0.08) * (hash(s + 1, x >> 1, y >> 1) < 0.2 ? 0.9 : 1));
    case 'sand': return shade([220, 208, 152], vary(s, x, y, 0.05));
    case 'water': return shade([52, 108, 205], vary(s, x, y, 0.04), 175);
    case 'log_top': {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      return Math.floor(d) % 3 === 0 ? shade([120, 90, 55], vary(s, x, y, 0.05)) : shade([176, 140, 88], vary(s, x, y, 0.05));
    }
    case 'log_side': return shade([104, 78, 48], (x % 4 === 0 ? 0.82 : 1) * vary(s, x, y, 0.06));
    case 'leaves': return shade([52, 138, 52], hash(s, x, y) < 0.3 ? 0.68 : vary(s, x, y, 0.1));
    case 'coal_ore': return hash(s, x >> 1, y >> 1) < 0.22 ? shade([30, 30, 34], vary(s, x, y, 0.2)) : shade(STONE, vary(s + 99, x, y, 0.08));
    case 'iron_ore': return hash(s, x >> 1, y >> 1) < 0.22 ? shade([212, 160, 118], vary(s, x, y, 0.12)) : shade(STONE, vary(s + 99, x, y, 0.08));
    case 'snow': return shade([242, 247, 252], vary(s, x, y, 0.025));
    case 'cactus_top': return shade([62, 142, 72], vary(s, x, y, 0.06) * (x === 0 || y === 0 || x === 15 || y === 15 ? 0.8 : 1));
    case 'cactus_side': return shade([58, 134, 64], (x % 5 === 2 ? 1.15 : x === 0 || x === 15 ? 0.78 : 1) * vary(s, x, y, 0.04));
    case 'planks': return shade([180, 140, 88], (y % 4 === 3 ? 0.78 : 1) * vary(s, x, y, 0.05));
    case 'glass': return x === 0 || y === 0 || x === 15 || y === 15 ? shade([220, 240, 250], 1, 230) : (x + y === 5 || x + y === 6 ? shade([255, 255, 255], 1, 150) : shade([200, 230, 245], 1, 45));
    case 'bedrock': return shade([48, 48, 52], vary(s, x, y, 0.5));
    case 'gravel': return shade([138, 134, 132], vary(s, x, y, 0.22));
    case 'workbench_top': {
      const seam = x === 5 || x === 10 || y === 5 || y === 10;
      return shade([180, 140, 88], seam ? 0.6 : vary(s, x, y, 0.05));
    }
    case 'workbench_side': {
      const tool = y >= 4 && y <= 11 && x >= 3 && x <= 12 && (x + y) % 4 === 0;
      return shade([160, 120, 72], tool ? 0.55 : vary(s, x, y, 0.05));
    }
    case 'furnace_side': return shade(STONE, (y % 4 === 0 ? 0.8 : 1) * vary(s, x, y, 0.08));
    case 'furnace_front': {
      if (x >= 4 && x <= 11 && y >= 4 && y <= 10) {
        return x >= 6 && x <= 9 && y >= 5 && y <= 8 ? shade([255, 140, 40], 1) : shade([30, 30, 32], 1);
      }
      return shade(STONE, (y % 4 === 0 ? 0.8 : 1) * vary(s, x, y, 0.08));
    }
    case 'chest_top': {
      const edge = x === 0 || x === 15 || y === 0 || y === 15;
      return shade([180, 140, 88], (edge ? 0.7 : 1) * vary(s, x, y, 0.05));
    }
    case 'torch': {
      // Transparenter Hintergrund; Stab in der Mitte, Flamme oben (y = Abstand von oben)
      if (x >= 7 && x <= 8 && y >= 6) return shade([120, 85, 50], vary(s, x, y, 0.08));
      if (x >= 6 && x <= 9 && y >= 2 && y <= 5 && !(y === 2 && (x === 6 || x === 9))) {
        return y <= 3 ? shade([255, 230, 120], 1) : shade([255, 150, 40], 1);
      }
      return shade([0, 0, 0], 1, 0);
    }
    case 'gold_ore': return hash(s, x >> 1, y >> 1) < 0.2 ? shade([235, 195, 70], vary(s, x, y, 0.1)) : shade(STONE, vary(s + 99, x, y, 0.08));
    case 'crystal_ore': return hash(s, x >> 1, y >> 1) < 0.18 ? shade([120, 225, 245], vary(s, x, y, 0.1)) : shade(STONE, vary(s + 99, x, y, 0.08));
    case 'bed_top': {
      // Kissen oben, Decke darunter; y = Abstand von oben
      const pillow = y <= 4 && x >= 2 && x <= 13;
      const edge = x === 0 || x === 15 || y === 0 || y === 15;
      return pillow ? shade([240, 236, 230], vary(s, x, y, 0.03)) : shade([176, 44, 44], (edge ? 0.7 : 1) * vary(s, x, y, 0.05));
    }
    case 'bed_side': {
      // Unten Holzrahmen, oben die rote Decke
      const frame = y >= 11;
      return frame ? shade([140, 100, 62], (y === 11 ? 0.8 : 1) * vary(s, x, y, 0.05)) : shade([176, 44, 44], (x % 6 === 0 ? 0.85 : 1) * vary(s, x, y, 0.05));
    }
    case 'birch_top': {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      return Math.floor(d) % 3 === 0 ? shade([70, 66, 60], vary(s, x, y, 0.05)) : shade([228, 222, 208], vary(s, x, y, 0.05));
    }
    case 'birch_side': {
      const dash = y % 5 === 2 && hash(s, x, y) < 0.55;
      return dash ? shade([58, 56, 52], vary(s, x, y, 0.05)) : shade([232, 229, 222], vary(s, x, y, 0.04));
    }
    case 'birch_leaves': return shade([112, 178, 72], hash(s, x, y) < 0.3 ? 0.8 : vary(s, x, y, 0.1));
    case 'spruce_side': return shade([72, 52, 34], (x % 4 === 1 ? 0.8 : 1) * vary(s, x, y, 0.06));
    case 'spruce_leaves': return shade([30, 84, 50], hash(s, x, y) < 0.3 ? 0.7 : vary(s, x, y, 0.1));
    case 'palm_side': return shade([178, 142, 98], (y % 3 === 0 ? 0.8 : 1) * vary(s, x, y, 0.06));
    case 'palm_leaves': return shade([120, 172, 60], hash(s, x, y) < 0.25 ? 0.78 : vary(s, x, y, 0.1));
    case 'willow_leaves': return shade([136, 152, 66], hash(s, x, y) < 0.35 ? 0.72 : vary(s, x, y, 0.1));
    case 'mushroom_stem': return shade([226, 214, 190], vary(s, x, y, 0.05));
    case 'mushroom_cap': return hash(s, x >> 1, y >> 1) < 0.12 ? shade([250, 250, 245], 1) : shade([200, 40, 40], vary(s, x, y, 0.05));
    case 'chest_side': {
      const band = y === 7 || y === 8;
      if (x >= 7 && x <= 8 && y >= 6 && y <= 9) return shade([220, 190, 60], 1);
      return shade([180, 140, 88], (band ? 0.6 : x === 0 || x === 15 ? 0.8 : 1) * vary(s, x, y, 0.05));
    }
  }
}

/** Liefert RGBA-Daten (16*16*4), Reihe 0 = unten (für DataArrayTexture ohne flipY). */
export function generateTile(name: TileName): Uint8ClampedArray {
  const data = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const [r, g, b, a] = pixel(name, x, y);
      const row = TILE_SIZE - 1 - y;
      const o = (row * TILE_SIZE + x) * 4;
      data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
    }
  }
  return data;
}

export function generateAllTiles(): Uint8Array {
  const out = new Uint8Array(TILE_NAMES.length * TILE_SIZE * TILE_SIZE * 4);
  TILE_NAMES.forEach((n, i) => out.set(generateTile(n), i * TILE_SIZE * TILE_SIZE * 4));
  return out;
}

const averageCache = new Map<TileName, number>();
/** Mittlere Farbe einer Kachel als Hex-Zahl, z. B. für Bruchpartikel. */
export function tileAverageColor(name: TileName): number {
  let c = averageCache.get(name);
  if (c !== undefined) return c;
  const data = generateTile(name);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
  }
  c = n ? ((Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n)) : 0x808080;
  averageCache.set(name, c);
  return c;
}
