import { consumeGrid, findCraft, findSmelting, resultOf } from '../crafting/Recipes';
import { fuelTime, item, ITEM_LIST, makeStack, type ItemStack } from '../items/Items';
import { ARMOR_SLOT_NAMES, armorSlotOf } from '../gameplay/Armor';
import { clickSlot, ItemContainer, type Accept, type Cursor } from '../inventory/ItemContainer';
import {
  CHEST_SLOTS, FURNACE_FUEL, FURNACE_IN, FURNACE_OUT, type BlockEntity, type StationKind,
} from '../world/BlockEntities';
import { SlotView } from './SlotView';

export type ScreenKind = 'inventory' | StationKind;

export interface Pos { x: number; y: number; z: number }

export interface ScreenOptions {
  inventory: ItemContainer;
  /** Rüstungsplätze (Kopf, Brust, Beine, Füße). */
  armor: ItemContainer;
  cursor: Cursor;
  /** Bildschirm geht auf oder zu (Maus-Sperre und Overlay richten sich danach). */
  onOpenChange(open: boolean): void;
  /** Bildschirm wurde geschlossen; bei Blöcken mit Inhalt kommt die Position mit. */
  onClose(pos: Pos | null): void;
  /** Maus wieder einfangen (nach Schließen mit E). */
  lock(): void;
  /** Änderungen an Plätzen einer Block-Entity; sie laufen über die Command-Schicht der Welt. */
  commit?(pos: Pos, changes: { slot: number; stack: ItemStack | null }[]): void;
  /** Kreativmodus: das Inventar zeigt zusätzlich alle Items zum Nehmen. */
  creative?(): boolean;
}

interface Bound {
  view: SlotView;
  box: ItemContainer;
  index: number;
  accept: Accept;
}

const TITLES: Record<ScreenKind, string> = {
  inventory: 'Inventar',
  workbench: 'Werkbank',
  furnace: 'Ofen',
  chest: 'Truhe',
};

const anything: Accept = () => true;
const nothing: Accept = () => false;

/**
 * Bildschirme für Inventar, Werkbank, Ofen und Truhe. Die Bedienung läuft über `clickSlot`,
 * Rezepte und Schmelzvorgänge kommen aus der Logik, dieser Controller zeigt sie nur an.
 */
export class ScreenController {
  /** Stapel, die gerade weder im Inventar noch in der Welt liegen: Craftingraster und Mauszeiger (B10). */
  heldStacks(): ItemStack[] {
    const out: ItemStack[] = [];
    for (let i = 0; i < (this.grid?.size ?? 0); i++) {
      const s = this.grid!.get(i);
      if (s) out.push({ ...s });
    }
    if (this.opts.cursor.stack) out.push({ ...this.opts.cursor.stack });
    return out;
  }

  private root = document.getElementById('screen')!;
  private body = document.getElementById('sbody')!;
  private title = document.getElementById('stitle')!;
  private heldEl = document.getElementById('held')!;
  private held = new SlotView('sv');
  private hand = new ItemContainer(4);
  private bench = new ItemContainer(9);
  private result = new ItemContainer(1);
  /** Alle Items für den Kreativmodus; Klicks nehmen daraus, statt hineinzulegen. */
  private palette = paletteContainer();
  private bound: Bound[] = [];
  private kind: ScreenKind | null = null;
  private entity: BlockEntity | null = null;
  private pos: Pos | null = null;
  private grid: ItemContainer | null = null;
  private gridWidth = 2;
  private bars: { flame: HTMLElement; cook: HTMLElement } | null = null;
  private mouse = { x: 0, y: 0 };

  constructor(private opts: ScreenOptions) {
    this.heldEl.append(this.held.el);
    window.addEventListener('keydown', (e) => {
      if (!this.kind) return;
      if (e.code === 'Escape' || e.code === 'KeyE') {
        const relock = e.code === 'KeyE';
        this.close();
        if (relock) this.opts.lock();
      }
    });
    window.addEventListener('mousemove', (e) => {
      this.mouse = { x: e.clientX, y: e.clientY };
      if (this.kind) this.placeHeld();
    });
  }

  get isOpen(): boolean {
    return this.kind !== null;
  }

  open(kind: ScreenKind, entity: BlockEntity | null = null, pos: Pos | null = null): void {
    if (this.kind) this.close();
    this.kind = kind;
    this.entity = entity;
    this.pos = pos;
    this.grid = kind === 'inventory' ? this.hand : kind === 'workbench' ? this.bench : null;
    this.gridWidth = kind === 'inventory' ? 2 : 3;
    this.title.textContent = TITLES[kind];
    this.body.replaceChildren();
    this.bound = [];
    this.bars = null;
    this.build(kind, entity);
    this.root.classList.add('open');
    this.opts.onOpenChange(true);
    this.refresh();
    this.placeHeld();
  }

  close(): void {
    if (!this.kind) return;
    const inv = this.opts.inventory;
    const pos = this.pos;
    // Im Raster liegende Zutaten gehen zurück ins Inventar, was nicht passt bleibt liegen
    if (this.grid) {
      for (let i = 0; i < this.grid.size; i++) {
        const s = this.grid.get(i);
        if (s) this.grid.set(i, inv.add(s));
      }
    }
    if (this.opts.cursor.stack) this.opts.cursor.stack = inv.add(this.opts.cursor.stack);
    this.kind = null;
    this.entity = null;
    this.pos = null;
    this.grid = null;
    this.bound = [];
    this.bars = null;
    this.root.classList.remove('open');
    this.body.replaceChildren();
    this.heldEl.style.display = 'none';
    this.opts.onOpenChange(false);
    this.opts.onClose(pos);
  }

  /** Jeden Frame: Ofenbalken, Rezeptergebnis und Slots nachziehen. */
  tick(): void {
    if (!this.kind) return;
    const e = this.entity;
    if (this.bars && e) {
      const burn = e.burnTotal > 0 ? e.burnLeft / e.burnTotal : 0;
      const time = findSmelting(e.inv.get(FURNACE_IN)?.key ?? '')?.time ?? 1;
      this.bars.flame.style.height = `${Math.max(0, burn) * 100}%`;
      this.bars.cook.style.width = `${Math.min(1, e.cook / time) * 100}%`;
    }
    this.refresh();
  }

  private build(kind: ScreenKind, entity: BlockEntity | null): void {
    const inv = this.opts.inventory;
    const top = document.createElement('div');
    top.className = 'sec';

    if (kind === 'chest' && entity) {
      top.append(this.area('Truhe', entity.inv, 9, range(0, CHEST_SLOTS)));
    } else if (kind === 'furnace' && entity) {
      top.append(this.furnace(entity));
    } else if (this.grid) {
      top.append(this.crafting(this.grid, this.gridWidth));
    }
    if (kind === 'inventory') top.prepend(this.armorColumn());

    // Hauptinventar (9–35) zuerst, danach die Hotbar als unterste Reihe
    const mainRows = [...range(9, 36), ...range(0, 9)];
    if (kind === 'inventory' && this.opts.creative?.()) {
      const pal = this.area('Alle Items (Klick: Stapel, Rechtsklick: eins, mit Item in der Hand: löschen)', this.palette, 12, range(0, this.palette.size), nothing);
      pal.classList.add('palette');
      this.body.append(top, pal, this.area('Inventar', inv, 9, mainRows));
    } else {
      this.body.append(top, this.area('Inventar', inv, 9, mainRows));
    }
  }

  private area(label: string, box: ItemContainer, cols: number, indices: number[], accept: Accept = anything): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'sec-col';
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = label;
    const grid = document.createElement('div');
    grid.className = 'grid';
    grid.style.gridTemplateColumns = `repeat(${cols}, 44px)`;
    for (const i of indices) grid.append(this.slot(box, i, accept));
    wrap.append(cap, grid);
    return wrap;
  }

  /** Vier Rüstungsplätze untereinander, links neben dem Herstellen. Jeder nimmt nur sein Teil an. */
  private armorColumn(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'sec-col';
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = 'Rüstung';
    const grid = document.createElement('div');
    grid.className = 'grid';
    grid.style.gridTemplateColumns = 'repeat(1, 44px)';
    ARMOR_SLOT_NAMES.forEach((_, i) => grid.append(this.slot(this.opts.armor, i, (k) => armorSlotOf(k) === i)));
    wrap.append(cap, grid);
    return wrap;
  }

  private crafting(grid: ItemContainer, width: number): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'sec-col';
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = width === 2 ? 'Herstellen' : 'Werkbank';
    const row = document.createElement('div');
    row.className = 'craft';
    const g = document.createElement('div');
    g.className = 'grid';
    g.style.gridTemplateColumns = `repeat(${width}, 44px)`;
    for (let i = 0; i < grid.size; i++) g.append(this.slot(grid, i));
    const arrow = document.createElement('div');
    arrow.className = 'arrow';
    row.append(g, arrow, this.slot(this.result, 0, nothing));
    wrap.append(cap, row);
    return wrap;
  }

  private furnace(e: BlockEntity): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'sec-col';
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = 'Ofen';
    const row = document.createElement('div');
    row.className = 'craft';

    const inputs = document.createElement('div');
    inputs.className = 'fcol';
    inputs.append(
      this.slot(e.inv, FURNACE_IN, (k) => findSmelting(k) !== undefined),
      this.slot(e.inv, FURNACE_FUEL, (k) => fuelTime(k) > 0),
    );

    const mid = document.createElement('div');
    mid.className = 'fmid';
    const flameBox = document.createElement('div');
    flameBox.className = 'flame';
    const flame = document.createElement('div');
    flame.className = 'flame-fill';
    flameBox.append(flame);
    const cookBox = document.createElement('div');
    cookBox.className = 'bar';
    const cook = document.createElement('div');
    cookBox.append(cook);
    mid.append(flameBox, cookBox);
    this.bars = { flame, cook };

    row.append(inputs, mid, this.slot(e.inv, FURNACE_OUT, nothing));
    wrap.append(cap, row);
    return wrap;
  }

  private slot(box: ItemContainer, index: number, accept: Accept = anything): HTMLElement {
    const view = new SlotView('sv');
    const b: Bound = { view, box, index, accept };
    this.bound.push(b);
    view.el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.onSlot(b, e.button);
    });
    return view.el;
  }

  private onSlot(b: Bound, button: number): void {
    if (b.box === this.result) this.craft();
    else if (b.box === this.palette) creativePick(this.palette, b.index, button, this.opts.cursor);
    else if (this.entity && b.box === this.entity.inv && this.pos && this.opts.commit) this.clickEntitySlot(b, button, this.pos, this.opts.commit);
    else clickSlot(b.box, b.index, button, this.opts.cursor, b.accept);
    this.refresh();
  }

  /**
   * Klick auf einen Platz einer Truhe oder eines Ofens: die Regel läuft auf einer Kopie, die Unterschiede
   * gehen als Commands an die Welt. So ändert nur die Command-Schicht den Inhalt.
   */
  private clickEntitySlot(b: Bound, button: number, pos: Pos, commit: (pos: Pos, changes: { slot: number; stack: ItemStack | null }[]) => void): void {
    const real = b.box;
    const copy = new ItemContainer(real.size);
    for (let i = 0; i < real.size; i++) {
      const s = real.get(i);
      copy.set(i, s ? { ...s } : null);
    }
    clickSlot(copy, b.index, button, this.opts.cursor, b.accept);
    const changes: { slot: number; stack: ItemStack | null }[] = [];
    for (let i = 0; i < real.size; i++) {
      const before = real.get(i), after = copy.get(i);
      const same = before?.key === after?.key && before?.count === after?.count;
      if (!same) changes.push({ slot: i, stack: after ? { ...after } : null });
    }
    if (changes.length > 0) commit(pos, changes);
  }

  private craft(): void {
    if (!this.grid) return;
    const r = findCraft(this.grid.slots, this.gridWidth);
    if (!r) return;
    const out = resultOf(r);
    const cur = this.opts.cursor;
    if (cur.stack) {
      const stackable = cur.stack.key === out.key && cur.stack.durability === undefined && out.durability === undefined;
      if (!stackable || cur.stack.count + out.count > item(out.key).maxStack) return;
      cur.stack.count += out.count;
    } else {
      cur.stack = out;
    }
    consumeGrid(this.grid);
  }

  private refresh(): void {
    if (this.grid) {
      const r = findCraft(this.grid.slots, this.gridWidth);
      this.result.set(0, r ? resultOf(r) : null);
    } else {
      this.result.set(0, null);
    }
    for (const b of this.bound) b.view.set(b.box.get(b.index));
    const cur: ItemStack | null = this.opts.cursor.stack;
    this.held.set(cur);
    this.heldEl.style.display = cur ? '' : 'none';
  }

  private placeHeld(): void {
    this.heldEl.style.left = `${this.mouse.x - 22}px`;
    this.heldEl.style.top = `${this.mouse.y - 22}px`;
  }
}

/** Ein Slot je Item, in der Reihenfolge der Registrierung. */
function paletteContainer(): ItemContainer {
  const box = new ItemContainer(ITEM_LIST.length);
  ITEM_LIST.forEach((def, i) => box.set(i, makeStack(def.key, 1)));
  return box;
}

/**
 * Klick in die Kreativ-Palette: leere Hand nimmt einen vollen Stapel (Rechtsklick: eins),
 * mit einem Item in der Hand wird dieses gelöscht.
 */
export function creativePick(palette: ItemContainer, index: number, button: number, cursor: Cursor): void {
  if (cursor.stack) {
    cursor.stack = null;
    return;
  }
  const s = palette.get(index);
  if (!s) return;
  cursor.stack = makeStack(s.key, button === 2 ? 1 : item(s.key).maxStack);
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => from + i);
}
