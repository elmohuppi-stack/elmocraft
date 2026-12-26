/** Tastenübersicht (H): bleibt stehen, bis H sie wieder ausblendet. */

export const KEY_ROWS: [string, string][] = [
  ['W / S', 'vor / zurück'],
  ['A / D', 'seitwärts'],
  ['Space / Shift', 'springen / rennen'],
  ['C', 'schleichen'],
  ['Linke Maus halten', 'abbauen, Tiere schlagen'],
  ['Rechte Maus', 'platzieren, öffnen, essen'],
  ['Mittlere Maus', 'Block aufnehmen'],
  ['1–9 / Mausrad', 'Hotbar'],
  ['E', 'Inventar'],
  ['G', 'Flugmodus'],
  ['Q', 'Gegenstand fallen lassen'],
  ['M', 'Musik an / aus'],
  ['V', 'Ferne: Klötze oder Polygone (Versuch)'],
  ['B', 'Ferne: Feinheit (Versuch)'],
  ['F3', 'Debug-Anzeige'],
  ['Esc', 'Pause'],
  ['H', 'diese Übersicht ein / aus'],
];

export class KeyHelp {
  private readonly el: HTMLElement | null = typeof document !== 'undefined' ? document.getElementById('keyhelp') : null;

  constructor() {
    if (!this.el) return;
    const table = this.el.querySelector('table')!;
    table.innerHTML = KEY_ROWS.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  }

  toggle(): void {
    if (this.el) this.el.hidden = !this.el.hidden;
  }
}
