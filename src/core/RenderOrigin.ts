import { shortestDelta, WORLD_BLOCKS } from '../world/Torus';

/**
 * Bezugspunkt für die Darstellung („floating origin“). Die Welt-Koordinaten gehen bis 2²², die
 * Gleitkommazahlen der Grafikkarte sind dafür zu ungenau (bei 4 Millionen rund ein halber Block).
 * Deshalb steht die Kamera im Ursprung, und jedes Objekt wird relativ zum Spieler gezeichnet.
 *
 * Der Bezugspunkt wird je Frame gesetzt (Game.frame), bevor Chunks und Objekte ihre Lage setzen.
 */
const origin = { x: 0, z: 0 };

export function setRenderOrigin(x: number, z: number): void {
  origin.x = x;
  origin.z = z;
}

/** Welt-X in Darstellungs-X. Der kürzeste Weg vom Bezugspunkt aus, auch über den Rand des Torus. */
export function localX(wx: number): number {
  return shortestDelta(origin.x, wx, WORLD_BLOCKS);
}

/** Welt-Z in Darstellungs-Z, siehe `localX`. */
export function localZ(wz: number): number {
  return shortestDelta(origin.z, wz, WORLD_BLOCKS);
}
