/** Gesundheit und Hunger, je 20 Punkte (10 Herzen, 10 Keulen). Reine Logik, ohne DOM. */
export const MAX_HEALTH = 20;
export const MAX_HUNGER = 20;
/** Hunger ab diesem Wert heilt der Spieler langsam. */
const REGEN_HUNGER = 18;
/** Sekunden für einen Punkt Heilung bzw. Verhungern. */
const HEAL_SECONDS = 4;
/** Sekunden Unverwundbarkeit nach einem Treffer. */
const INVULNERABLE_SECONDS = 0.5;

export class Survival {
  health = MAX_HEALTH;
  hunger = MAX_HUNGER;
  private invulnerable = 0;
  /** Im Kreativmodus bleiben Gesundheit und Hunger voll, Schaden verpufft. */
  creative = false;

  /** Hunger sinkt im Stehen langsam, beim Gehen und Rennen schneller. */
  tick(dt: number, moving: boolean, sprinting: boolean): void {
    this.invulnerable -= dt;
    if (this.creative) {
      this.health = MAX_HEALTH;
      this.hunger = MAX_HUNGER;
      return;
    }
    let rate = 1 / 90; // Punkte pro Sekunde im Stehen
    if (moving) rate += 1 / 150;
    if (sprinting) rate += 1 / 60;
    this.hunger = Math.max(0, this.hunger - rate * dt);

    if (this.hunger >= REGEN_HUNGER && this.health < MAX_HEALTH) {
      this.health = Math.min(MAX_HEALTH, this.health + dt / HEAL_SECONDS);
    } else if (this.hunger <= 0) {
      this.health = Math.max(0, this.health - dt / HEAL_SECONDS);
    }
  }

  /** Fügt Schaden zu; gibt false zurück, wenn der Treffer in der Schutzzeit verpufft. */
  damage(amount: number): boolean {
    if (this.creative || amount <= 0 || this.invulnerable > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnerable = INVULNERABLE_SECONDS;
    return true;
  }

  /** Nahrung stillt Hunger; gibt false zurück, wenn man schon satt ist. */
  eat(points: number): boolean {
    if (this.hunger >= MAX_HUNGER) return false;
    this.hunger = Math.min(MAX_HUNGER, this.hunger + points);
    return true;
  }

  get dead(): boolean {
    return this.health <= 0;
  }

  reset(): void {
    this.health = MAX_HEALTH;
    this.hunger = MAX_HUNGER;
    this.invulnerable = 0;
  }
}
