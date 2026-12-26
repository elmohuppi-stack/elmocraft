/**
 * Was unter dem Spiel liegt: die Welt selbst, wie sie gezeichnet wird und wie sie gespeichert wird. Das Spiel
 * läuft damit auf der Säulenwelt und auf der Würfelwelt (cubes/) gleich.
 */
import type { Scene } from 'three';
import type { GameMode } from './GameMode';
import type { LooseState, PlayerSave, SaveStore, WorldMeta } from '../persistence/SaveStore';
import type { ChunkMaterials } from '../world/ChunkMaterials';
import type { World } from '../world/World';

/** Lädt und zeichnet die Welt um den Spieler. */
export interface Terrain {
  /** Schaltet die Darstellung der Ferne um und nennt die neue (nur in der Würfelwelt). */
  nextViewStyle?(): string;
  nextViewDetail?(): string;
  /** Nur für Tests: Ist in der Säule (x, z) etwas zu sehen? */
  covers?(x: number, z: number): boolean;
  /** Sichtweite in Chunks zu 16 Blöcken, wie in den Einstellungen. */
  setViewDistance(chunks: number): void;
  readonly viewDistance: number;
  update(x: number, y: number, z: number): void;
  placeMeshes(): void;
  /** Darf der Spieler an dieser Stelle losgelassen werden? */
  readyAt(x: number, y: number, z: number): boolean;
  /** Nebel von `near` bis `far`, und wie hell es in dieser Höhe höchstens ist (1 = voll). */
  fog(): [near: number, far: number];
  dim(y: number): number;
  setFog(color: [number, number, number], near: number, far: number): void;
  readonly stats: { meshed: number; generating: number; meshing: number; queued: number };
}

export interface Persistence {
  looseProvider: (() => LooseState) | null;
  orphanedLoose: LooseState | null;
  load(): Promise<WorldMeta | null>;
  backupSync(player: PlayerSave | null): void;
  save(player: PlayerSave | null, dayTime: number, gameMode?: GameMode): Promise<void>;
}

export interface Backend {
  world: World;
  /** Sehr weite Sicht in Blöcken (Versuch mit hohen Bergen); dann rechnet der Renderer die Tiefe im Logarithmus. */
  sight?: number;
  terrain(scene: Scene, materials: ChunkMaterials): Terrain;
  /** Spalte, an der eine neue Welt beginnt. */
  findSpawn(): [x: number, z: number];
  /** Höhe, in die der Spieler gesetzt wird, bevor er auf den Boden kommt. */
  startY(x: number, z: number): number;
  persistence(store: SaveStore, worldId: string, identity: { seed: string; name: string }): Persistence;
}
