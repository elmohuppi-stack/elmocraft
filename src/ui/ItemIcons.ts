import { BlockRegistry } from '../blocks/BlockRegistry';
import type { ItemDefinition } from '../items/Items';
import { generateTile, TILE_SIZE } from '../blocks/TextureAtlas';

/**
 * Icons der Items: jedes Item bekommt ein eigenes Bild, das es erkennen lässt (kein Kürzel, keine
 * fremde Blocktextur). Blöcke, die man platziert, zeigen ihre Textur, wenn die Textur sie erkennen
 * lässt; Türen, Treppen, Holzstufen und Lagerfeuer haben eigene Zeichnungen, weil ihre Textur sonst
 * wie ein Vollblock aussieht.
 */

const OUT = '#1d1d22';
const WOOD = '#8a5a34';
const WOOD_D = '#5a3a20';
const WOOD_L = '#c9a06a';

type Kind =
  | 'stick' | 'coal' | 'iron_ingot' | 'gold_ingot' | 'apple' | 'raw_meat' | 'cooked_meat' | 'wool'
  | 'crystal' | 'feather' | 'leather' | 'string' | 'bone' | 'slime_ball'
  | 'door' | 'stairs' | 'slab' | 'campfire'
  | 'pickaxe' | 'axe' | 'shovel' | 'sword'
  | 'helmet' | 'chestplate' | 'leggings' | 'boots'
  | 'block';

const SPECIAL: Record<string, Kind> = {
  'voxel:stick': 'stick', 'voxel:coal': 'coal', 'voxel:iron_ingot': 'iron_ingot', 'voxel:gold_ingot': 'gold_ingot',
  'voxel:apple': 'apple', 'voxel:raw_meat': 'raw_meat', 'voxel:cooked_meat': 'cooked_meat', 'voxel:wool': 'wool',
  'voxel:crystal': 'crystal', 'voxel:feather': 'feather', 'voxel:leather': 'leather', 'voxel:string': 'string',
  'voxel:bone': 'bone', 'voxel:slime_ball': 'slime_ball', 'voxel:door': 'door', 'voxel:stairs': 'stairs',
  'voxel:plank_slab': 'slab', 'voxel:campfire': 'campfire',
};

const TOOL_OR_ARMOR = /_(pickaxe|axe|shovel|sword|helmet|chestplate|leggings|boots)$/;

/** Welche Zeichnung ein Item bekommt; null, wenn es keine gibt (das soll nicht vorkommen, siehe Tests). */
export function iconKind(def: ItemDefinition): Kind | null {
  const special = SPECIAL[def.key];
  if (special) return special;
  const m = TOOL_OR_ARMOR.exec(def.key);
  if (m) return m[1] as Kind;
  if (def.placesBlock !== undefined) return 'block';
  return null;
}

type Ctx = CanvasRenderingContext2D;

function fill(g: Ctx, color: string, outline = true): void {
  g.fillStyle = color;
  g.fill();
  if (outline) {
    g.strokeStyle = OUT;
    g.lineWidth = 1.2;
    g.stroke();
  }
}

/** Gerader Strich mit dunkler Umrandung. */
function bar(g: Ctx, x1: number, y1: number, x2: number, y2: number, w: number, color: string): void {
  g.lineCap = 'round';
  g.strokeStyle = OUT;
  g.lineWidth = w + 1.6;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  g.strokeStyle = color;
  g.lineWidth = w;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}

function ellipse(g: Ctx, x: number, y: number, rx: number, ry: number, rot: number, color: string): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  fill(g, color);
}

function circle(g: Ctx, x: number, y: number, r: number, color: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  fill(g, color);
}

function poly(g: Ctx, pts: [number, number][], color: string): void {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
  g.closePath();
  fill(g, color);
}

function rect(g: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  g.beginPath();
  g.rect(x, y, w, h);
  fill(g, color);
}

function ingot(g: Ctx, top: string, front: string): void {
  poly(g, [[8, 9], [24, 9], [28, 13], [4, 13]], top);
  poly(g, [[4, 13], [28, 13], [26, 23], [6, 23]], front);
}

function bone(g: Ctx, color: string): void {
  bar(g, 10, 22, 22, 10, 4, color);
  circle(g, 8, 22, 3.6, color);
  circle(g, 11, 25, 3.6, color);
  circle(g, 21, 9, 3.6, color);
  circle(g, 24, 7, 3.6, color);
}

function meat(g: Ctx, color: string): void {
  ellipse(g, 14, 18, 10, 7, -0.5, color);
}

/** Werkzeuge: Stiel aus Holz, Kopf in der Materialfarbe. */
const TOOLS: Record<'pickaxe' | 'axe' | 'shovel' | 'sword', (g: Ctx, c: string) => void> = {
  pickaxe(g, c) {
    bar(g, 7, 27, 16, 8, 3.4, WOOD);
    g.lineCap = 'round';
    g.strokeStyle = OUT;
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(3, 12); g.quadraticCurveTo(16, -3, 29, 12); g.stroke();
    g.strokeStyle = c;
    g.lineWidth = 4.2;
    g.beginPath(); g.moveTo(3, 12); g.quadraticCurveTo(16, -3, 29, 12); g.stroke();
  },
  axe(g, c) {
    bar(g, 7, 27, 17, 11, 3.4, WOOD);
    poly(g, [[11, 8], [24, 3], [29, 12], [21, 17], [13, 13]], c);
  },
  shovel(g, c) {
    bar(g, 7, 27, 16, 15, 3.2, WOOD);
    g.beginPath();
    g.ellipse(21, 9, 5.5, 8, Math.PI / 4, 0, Math.PI * 2);
    fill(g, c);
  },
  sword(g, c) {
    bar(g, 10, 21, 27, 4, 4.2, c);
    bar(g, 6.5, 17.5, 13.5, 24.5, 3.4, WOOD_D);
    bar(g, 10, 21, 4, 27, 3.4, WOOD);
  },
};

/** Rüstungsteile: Form in der Materialfarbe. */
const ARMOR: Record<'helmet' | 'chestplate' | 'leggings' | 'boots', (g: Ctx, c: string) => void> = {
  helmet(g, c) {
    g.beginPath();
    g.moveTo(5, 22);
    g.arc(16, 16, 11, Math.PI, 0);
    g.lineTo(27, 24);
    g.lineTo(5, 24);
    g.closePath();
    fill(g, c);
    rect(g, 8, 18, 16, 3, '#2b2b30');
  },
  chestplate(g, c) {
    poly(g, [[9, 5], [23, 5], [28, 9], [28, 15], [24, 15], [24, 28], [8, 28], [8, 15], [4, 15], [4, 9]], c);
    g.beginPath(); g.arc(16, 5, 4, 0, Math.PI); g.strokeStyle = OUT; g.lineWidth = 1.5; g.stroke();
  },
  leggings(g, c) {
    rect(g, 7, 5, 18, 6, c);
    rect(g, 7, 11, 8, 17, c);
    rect(g, 17, 11, 8, 17, c);
  },
  boots(g, c) {
    rect(g, 5, 6, 8, 15, c);
    rect(g, 5, 18, 12, 9, c);
    rect(g, 19, 6, 8, 15, c);
    rect(g, 15, 18, 12, 9, c);
  },
};

const DRAW: Record<Exclude<Kind, 'block' | 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'helmet' | 'chestplate' | 'leggings' | 'boots'>, (g: Ctx, c: string) => void> = {
  stick(g) { bar(g, 8, 24, 24, 8, 3.2, '#b08050'); },
  coal(g) {
    ellipse(g, 13, 19, 8, 6.5, -0.2, '#2e2e33');
    ellipse(g, 21, 13, 6, 5, 0.3, '#3a3a42');
    ellipse(g, 11, 16, 2.4, 1.6, 0, '#6a6a72');
  },
  iron_ingot(g) { ingot(g, '#eeeef2', '#b0b0ba'); },
  gold_ingot(g) { ingot(g, '#f8dc6a', '#c9a02a'); },
  apple(g) {
    circle(g, 16, 18, 10, '#c8322e');
    ellipse(g, 12, 14, 2.4, 3.4, 0.3, '#f08a8a');
    bar(g, 16, 9, 17, 4, 1.8, '#6b4424');
    ellipse(g, 21, 6, 4, 2, -0.5, '#4caf50');
  },
  raw_meat(g) {
    bar(g, 17, 15, 26, 7, 3, '#f4f4f0');
    circle(g, 26, 6, 2.6, '#f4f4f0');
    circle(g, 28, 9, 2.6, '#f4f4f0');
    meat(g, '#e07a7a');
  },
  cooked_meat(g) {
    bar(g, 17, 15, 26, 7, 3, '#f4f4f0');
    circle(g, 26, 6, 2.6, '#f4f4f0');
    circle(g, 28, 9, 2.6, '#f4f4f0');
    meat(g, '#8a4a20');
    g.strokeStyle = '#4a2410'; g.lineWidth = 1.2;
    for (const dx of [-4, 0, 4]) { g.beginPath(); g.moveTo(10 + dx, 12); g.lineTo(14 + dx, 23); g.stroke(); }
  },
  wool(g) {
    circle(g, 11, 14, 6, '#f2f2ee');
    circle(g, 19, 12, 6, '#f2f2ee');
    circle(g, 21, 20, 5.5, '#f2f2ee');
    circle(g, 11, 21, 5.5, '#f2f2ee');
    circle(g, 16, 17, 6.5, '#f2f2ee');
  },
  crystal(g) {
    poly(g, [[16, 3], [26, 11], [22, 27], [10, 27], [6, 11]], '#9ff0ff');
    g.strokeStyle = '#4fb8d6'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(6, 11); g.lineTo(26, 11); g.moveTo(16, 3); g.lineTo(16, 27); g.stroke();
    poly(g, [[12, 8], [15, 6], [14, 12]], '#ffffff');
  },
  feather(g) {
    g.beginPath();
    g.moveTo(24, 4);
    g.quadraticCurveTo(29, 18, 12, 28);
    g.quadraticCurveTo(5, 14, 24, 4);
    fill(g, '#f4f4f0');
    bar(g, 24, 4, 8, 28, 1.4, '#9a9a9a');
  },
  leather(g) {
    g.beginPath();
    g.roundRect(6, 7, 20, 18, 4);
    fill(g, '#8a5a34');
    g.fillStyle = '#e8d8b8';
    for (let x = 10; x <= 22; x += 4) { circle(g, x, 10, 0.9, '#e8d8b8'); circle(g, x, 22, 0.9, '#e8d8b8'); }
  },
  string(g) {
    circle(g, 15, 16, 10, '#e8e0c8');
    g.strokeStyle = '#b8ad90'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(15, 16, 6, 0.3, 3.5); g.stroke();
    g.beginPath(); g.arc(15, 16, 3, 2, 5); g.stroke();
    bar(g, 23, 21, 29, 28, 1.6, '#e8e0c8');
  },
  bone(g) { bone(g, '#f4f4f0'); },
  slime_ball(g) {
    circle(g, 16, 16, 10, '#6fd36f');
    circle(g, 12, 12, 3, '#c8f5c8');
  },
  door(g) {
    rect(g, 7, 3, 18, 26, WOOD_L);
    g.strokeStyle = WOOD_D; g.lineWidth = 1.4;
    g.strokeRect(10, 6, 12, 9);
    g.strokeRect(10, 17, 12, 9);
    circle(g, 21, 16, 1.8, '#e2c040');
    g.strokeStyle = OUT; g.lineWidth = 1.2; g.strokeRect(7, 3, 18, 26);
  },
  stairs(g) {
    rect(g, 3, 6, 13, 10, WOOD_L);
    rect(g, 3, 16, 26, 13, WOOD_L);
    g.strokeStyle = WOOD_D; g.lineWidth = 1;
    g.beginPath(); g.moveTo(3, 21); g.lineTo(29, 21); g.stroke();
  },
  slab(g) {
    poly(g, [[4, 14], [9, 9], [29, 9], [24, 14]], WOOD_L);
    rect(g, 4, 14, 24, 11, '#a87c4c');
    g.strokeStyle = WOOD_D; g.lineWidth = 1;
    g.beginPath(); g.moveTo(4, 19); g.lineTo(28, 19); g.stroke();
  },
  campfire(g) {
    bar(g, 6, 26, 26, 16, 4, '#7a4a24');
    bar(g, 6, 16, 26, 26, 4, '#7a4a24');
    g.beginPath();
    g.moveTo(16, 2);
    g.quadraticCurveTo(25, 11, 22, 17);
    g.quadraticCurveTo(16, 12, 10, 17);
    g.quadraticCurveTo(7, 11, 16, 2);
    fill(g, '#f08a2e');
    g.beginPath();
    g.moveTo(16, 9);
    g.quadraticCurveTo(19, 13, 17, 16);
    g.quadraticCurveTo(14, 13, 16, 9);
    fill(g, '#f7d24a', false);
  },
};

/**
 * Zeichnet das Icon eines Items auf ein Canvas. `color` ist die Materialfarbe von Werkzeugen und
 * Rüstung. Blöcke nehmen ihre Textur.
 */
export function drawItemIcon(def: ItemDefinition): HTMLCanvasElement {
  const kind = iconKind(def);
  const cv = document.createElement('canvas');
  const size = 32;
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  if (!kind) return cv;
  if (kind === 'block') {
    const t = document.createElement('canvas');
    t.width = t.height = TILE_SIZE;
    const tile = BlockRegistry.get(def.placesBlock!).tiles.side;
    t.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(generateTile(tile)), TILE_SIZE, TILE_SIZE), 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(t, 0, 0, size, size);
    return cv;
  }
  g.lineJoin = 'round';
  if (kind in TOOLS) TOOLS[kind as keyof typeof TOOLS](g, def.color);
  else if (kind in ARMOR) ARMOR[kind as keyof typeof ARMOR](g, def.color);
  else DRAW[kind as keyof typeof DRAW](g, def.color);
  return cv;
}
