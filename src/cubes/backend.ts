/** Die Würfelwelt als Untergrund des Spiels. */
import type { Backend } from '../core/Backend';
import { instantiateCubes } from '../kern/cube';
import { CubeWorld } from './CubeWorld';
import type { WorldShape } from './form';
import { CubePersistence, CubeStore } from './store';

export async function cubeBackend(shape: WorldShape): Promise<Backend> {
  const res = await fetch(new URL('kern/elmo_kern.wasm', document.baseURI));
  if (!res.ok) throw new Error(`Weltkern nicht geladen (${res.status})`);
  const wasm = await res.arrayBuffer();
  const world = new CubeWorld(await instantiateCubes(wasm), wasm, shape);
  return {
    world,
    terrain(scene, materials) {
      world.show(scene, materials);
      // L: Lampe, um in Höhlen etwas zu sehen
      let lamp = false;
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyL' && !e.repeat && !(e.target instanceof HTMLInputElement)) materials.setLamp((lamp = !lamp) ? 1 : 0);
      });
      const reach = () => world.radius * 32;
      let setting = 0;
      return {
        stats: world.stats,
        // Würfel sind doppelt so breit wie die Chunks, nach denen die Einstellung zählt
        get viewDistance() { return setting; },
        setViewDistance: (r) => { setting = r; world.radius = Math.max(2, Math.min(10, Math.ceil(r / 2) + 1)); },
        update: (x, y, z) => world.update(x, y, z),
        placeMeshes: () => world.placeMeshes(),
        readyAt: (x, y, z) => world.readyAt(x, y, z),
        fog: () => [reach() - 48, reach()],
        dim: (y) => Math.max(0.04, Math.min(1, 1 + y / 32)),
        setFog: () => {},
      };
    },
    findSpawn: () => findSpawn(world),
    startY: (x, z) => Math.max(64, world.height(x, z)) + 4,
    persistence: (store, worldId, identity) => new CubePersistence(world, store as CubeStore, worldId, identity),
  };
}

/** Ein Startplatz an Land mit etwas Abwechslung in der Nähe: der beste von ein paar Dutzend. */
function findSpawn(world: CubeWorld): [number, number] {
  let best: [number, number] = [8, 8], score = -1;
  for (let i = 0; i < 80; i++) {
    const x = 8 + ((i * 389) % 4096), z = 8 + ((i * 1013) % 4096);
    const h = world.height(x, z);
    if (h < 68 || h > 100) continue;
    const near = [[150, 0], [-150, 0], [0, 150], [0, -150], [0, -300]].map(([dx, dz]) => world.height(x + dx, z + dz));
    const spread = Math.min(80, Math.max(...near) - Math.min(...near));
    if (spread > score) [best, score] = [[x, z], spread];
  }
  return best;
}
