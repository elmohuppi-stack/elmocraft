/**
 * Die Spielfigur in der Würfelwelt: dieselbe Bewegung wie im Spiel (player/Player.ts), aber ohne Umbruch an den
 * Rändern und ohne Höhengrenze.
 */
import { Player } from '../player/Player';

export class CubePlayer extends Player {
  protected override voidFloor = -Infinity;
  protected override wrap(): void {}
}
