import { generateTile, TILE_SIZE } from '../blocks/TextureAtlas';
import { BlockRegistry } from '../blocks/BlockRegistry';
import type { BlockType } from '../blocks/BlockTypes';

export class HUD {
  private text = document.getElementById('hud')!;
  private bar = document.getElementById('hotbar')!;
  private slots: HTMLElement[] = [];
  private frames = 0;
  private acc = 0;
  fps = 0;

  buildHotbar(blocks: BlockType[]) {
    this.bar.innerHTML = '';
    this.slots = blocks.map((id, i) => {
      const el = document.createElement('div');
      el.className = 'slot';
      const cv = document.createElement('canvas');
      cv.width = cv.height = TILE_SIZE;
      const img = new ImageData(new Uint8ClampedArray(generateTile(BlockRegistry.get(id).tiles.side)), TILE_SIZE, TILE_SIZE);
      cv.getContext('2d')!.putImageData(img, 0, 0);
      el.title = BlockRegistry.get(id).name;
      const n = document.createElement('span');
      n.textContent = String(i + 1);
      el.append(cv, n);
      this.bar.append(el);
      return el;
    });
  }

  select(i: number) {
    this.slots.forEach((s, k) => s.classList.toggle('sel', k === i));
  }

  tick(dt: number, lines: () => string) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = Math.round(this.frames / this.acc);
      this.frames = 0;
      this.acc = 0;
      this.text.textContent = `${this.fps} FPS\n${lines()}`;
    }
  }
}
