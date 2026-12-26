/** Der bisherige Untergrund des Spiels: Säulen von 16 × 16 × 256 auf dem Torus. */
import { WorkerPool } from '../meshing/WorkerPool';
import { WorldPersistence } from '../persistence/WorldPersistence';
import { ChunkManager } from '../world/ChunkManager';
import { TerrainGenerator, Biome } from '../world/TerrainGenerator';
import { World } from '../world/World';
import type { Backend } from './Backend';
import { CHUNK_SIZE, DEFAULT_VIEW_DISTANCE, FAR2_BLOCKS, GENERATOR_VERSION } from './Config';

export function columnBackend(seed: string): Backend {
  const world = new World();
  return {
    world,
    terrain(scene, materials) {
      const pool = new WorkerPool(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)));
      const chunks = new ChunkManager(world, scene, pool, materials, seed, DEFAULT_VIEW_DISTANCE);
      return {
        stats: chunks.stats,
        get viewDistance() { return chunks.viewDistance; },
        setViewDistance: (r) => { chunks.viewDistance = r; },
        update: (x, _y, z) => chunks.update(x, z),
        placeMeshes: () => chunks.placeMeshes(),
        readyAt: (x, _y, z) => world.isLoadedAt(x, z) && !!world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE))!.opaque,
        fog: () => [chunks.viewDistance * CHUNK_SIZE * 0.55, FAR2_BLOCKS * 0.95],
        dim: () => 1,
        setFog: (color, near, far) => chunks.far.setFog(color, near, far),
      };
    },
    findSpawn: () => findLandNear(seed),
    startY: () => 90,
    persistence: (store, worldId, identity) => new WorldPersistence(world, store, worldId, GENERATOR_VERSION, identity),
  };
}

/** Spiralförmig nach einem Landpunkt (Gras/Sand über Meer) suchen. */
function findLandNear(seed: string): [number, number] {
  const t = new TerrainGenerator(seed);
  for (let r = 0; r < 400; r += 6) {
    for (let a = 0; a < Math.max(1, r / 3); a++) {
      const ang = (a / Math.max(1, r / 3)) * Math.PI * 2;
      const x = Math.round(Math.cos(ang) * r), z = Math.round(Math.sin(ang) * r);
      const c = t.columnInfo(x, z);
      if (c.height >= 45 && c.height < 70 && c.biome !== Biome.MOUNTAINS) return [x, z];
    }
  }
  return [0, 0];
}
