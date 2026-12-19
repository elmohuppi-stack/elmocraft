import type { ItemContainer } from '../inventory/ItemContainer';
import { versionLabel, type BuildInfo } from '../core/Version';
import { MAX_HEALTH, MAX_HUNGER } from '../gameplay/Survival';
import { SlotView } from './SlotView';

/** Version und Build, von vite.config.ts eingesetzt. */
declare const __BUILD_INFO__: BuildInfo;

export class HUD {
  private text = document.getElementById('hud')!;
  /** Dieselben Werte live im Debug-Menü. */
  private menuText = document.getElementById('dbg');
  private bar = document.getElementById('hotbar')!;
  private breakEl = document.getElementById('break')!;
  private breakFill = this.breakEl.firstElementChild as HTMLElement;
  private hpFill = document.querySelector<HTMLElement>('#stats .hp > div')!;
  private foodFill = document.querySelector<HTMLElement>('#stats .food > div')!;
  private noticeEl = document.getElementById('notice')!;
  private noticeTimer = 0;
  /** Roter Schleier beim Treffer. */
  private hurtEl = (() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;inset:0;background:rgba(200,0,0,0.35);pointer-events:none;opacity:0;transition:opacity 0.3s;z-index:5';
    document.body.append(el);
    return el;
  })();
  private hurtTimer = 0;
  private hotbar: SlotView[] = [];
  private frames = 0;
  private acc = 0;
  fps = 0;

  constructor(hotbarSize: number) {
    const version = document.createElement('div');
    version.textContent = versionLabel(__BUILD_INFO__);
    version.style.cssText = 'position:fixed;left:8px;bottom:6px;font:12px monospace;color:rgba(255,255,255,0.75);text-shadow:0 0 3px #000;pointer-events:none;z-index:4';
    document.body.append(version);
    for (let i = 0; i < hotbarSize; i++) {
      const view = new SlotView('slot');
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = String(i + 1);
      view.el.prepend(n);
      this.bar.append(view.el);
      this.hotbar.push(view);
    }
  }

  /** Hotbar an die ersten Inventarplätze binden und die gewählte Zelle hervorheben. */
  updateHotbar(inv: ItemContainer, selected: number) {
    this.hotbar.forEach((view, i) => {
      view.set(inv.get(i));
      view.el.classList.toggle('sel', i === selected);
    });
  }

  /** Debug-Anzeige im Spiel ein- oder ausblenden. */
  setDebugVisible(on: boolean) {
    this.text.classList.toggle('off', !on);
  }

  setBreak(ratio: number) {
    this.breakEl.style.opacity = ratio > 0 ? '1' : '0';
    this.breakFill.style.width = `${ratio * 100}%`;
  }

  /** Gesundheit und Hunger als Balken (je 20 Punkte). */
  setStats(health: number, hunger: number) {
    this.hpFill.style.width = `${Math.max(0, (health / MAX_HEALTH) * 100)}%`;
    this.foodFill.style.width = `${Math.max(0, (hunger / MAX_HUNGER) * 100)}%`;
  }

  /** Kurzes rotes Aufblinken, wenn der Spieler Schaden nimmt. */
  flashHurt() {
    this.hurtEl.style.opacity = '1';
    window.clearTimeout(this.hurtTimer);
    this.hurtTimer = window.setTimeout(() => (this.hurtEl.style.opacity = '0'), 150);
  }

  /** Kurze Meldung unten am Bildschirm, z. B. „Inventar voll“. */
  notify(message: string) {
    this.noticeEl.textContent = message;
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => (this.noticeEl.textContent = ''), 1500);
  }

  tick(dt: number, lines: () => string) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = Math.round(this.frames / this.acc);
      this.frames = 0;
      this.acc = 0;
      const t = `${this.fps} FPS\n${lines()}`;
      this.text.textContent = t;
      if (this.menuText) this.menuText.textContent = t;
    }
  }
}
