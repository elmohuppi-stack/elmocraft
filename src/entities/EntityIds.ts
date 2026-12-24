/**
 * Stabile IDs für bewegliche Objekte (Tiere, Gegner, Items in der Welt, fallende Blöcke), Phase 1c.
 * Eine ID wird beim Erzeugen vergeben und nie wiederverwendet. Sie dient zum Verweisen, z. B. für Koop.
 */
let last = 0;

export function nextEntityId(): number {
  last += 1;
  return last;
}
