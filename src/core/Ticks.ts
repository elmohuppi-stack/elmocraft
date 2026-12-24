/**
 * Feste Ticks (Phase 1c, A3): Spiellogik läuft mit 20 Ticks pro Sekunde, unabhängig von der Bildrate.
 * Das Rendern läuft pro Bild. Ein Bild darf höchstens MAX_TICKS_PER_FRAME Ticks nachholen; mehr Zeit
 * wird verworfen, sonst läuft die Simulation bei einem hängenden Bild in eine Spirale.
 */
export const TICKS_PER_SECOND = 20;
export const TICK_S = 1 / TICKS_PER_SECOND;
export const MAX_TICKS_PER_FRAME = 5;

export class TickClock {
  private acc = 0;

  /** Gibt zurück, wie viele Ticks dieses Bild ausführen soll. */
  advance(dt: number): number {
    this.acc += dt;
    let n = 0;
    while (this.acc >= TICK_S && n < MAX_TICKS_PER_FRAME) {
      this.acc -= TICK_S;
      n++;
    }
    if (this.acc >= TICK_S) this.acc = 0; // Obergrenze erreicht: den Rückstand ganz verwerfen (siehe oben)
    return n;
  }

  /** Fortschritt zum nächsten Tick, 0 bis 1 (für die Darstellung zwischen den Ticks). */
  get alpha(): number {
    return Math.min(1, this.acc / TICK_S);
  }

  /** Beim Pausieren verwerfen, damit nach dem Weiterspielen kein Stoß kommt. */
  reset(): void {
    this.acc = 0;
  }
}
