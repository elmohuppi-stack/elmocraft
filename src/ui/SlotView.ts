import { generateTile, TILE_SIZE } from '../blocks/TextureAtlas';
import { BlockRegistry } from '../blocks/BlockRegistry';
import { item, maxDurability, type ItemStack } from '../items/Items';

/** Icon eines Items: Block-Kachel bei platzierbaren Blöcken, sonst farbige Kurzbeschriftung. */
function makeIcon(key: string): HTMLElement {
  const def = item(key);
  if (def.placesBlock !== undefined) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = TILE_SIZE;
    const tile = BlockRegistry.get(def.placesBlock).tiles.side;
    cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(generateTile(tile)), TILE_SIZE, TILE_SIZE), 0, 0);
    return cv;
  }
  const el = document.createElement('div');
  el.className = 'lbl';
  el.textContent = def.label;
  el.style.background = def.color;
  return el;
}

/**
 * Ein Slot im DOM. `set` aktualisiert nur, was sich geändert hat, damit der Render-Loop
 * nicht jede Frame die Oberfläche neu aufbaut.
 */
export class SlotView {
  readonly el: HTMLElement;
  private icon: HTMLElement | null = null;
  private countEl = document.createElement('span');
  private barEl = document.createElement('div');
  private fillEl = document.createElement('div');
  private key = '';
  private count = -1;
  private dur = -2;

  constructor(cls: string) {
    this.el = document.createElement('div');
    this.el.className = cls;
    this.countEl.className = 'cnt';
    this.barEl.className = 'dur';
    this.barEl.append(this.fillEl);
    this.el.append(this.countEl, this.barEl);
  }

  set(s: ItemStack | null): void {
    const key = s?.key ?? '';
    const count = s?.count ?? 0;
    const dur = s?.durability ?? -1;
    if (key !== this.key) {
      this.key = key;
      this.icon?.remove();
      this.icon = key ? makeIcon(key) : null;
      if (this.icon) this.el.prepend(this.icon);
      this.el.title = key ? item(key).name : '';
      this.count = -1;
      this.dur = -2;
    }
    if (count !== this.count) {
      this.count = count;
      this.countEl.textContent = count > 1 ? String(count) : '';
    }
    if (dur !== this.dur) {
      this.dur = dur;
      if (dur < 0) {
        this.barEl.style.display = 'none';
      } else {
        this.barEl.style.display = '';
        this.fillEl.style.width = `${Math.max(0, dur / maxDurability(key)) * 100}%`;
      }
    }
  }
}
