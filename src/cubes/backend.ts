/** Die Würfelwelt als Untergrund des Spiels. */
import type { Backend } from '../core/Backend';
import { FAR2_BLOCKS } from '../core/Config';
import { instantiateCubes } from '../kern/cube';
import { CubeWorld } from './CubeWorld';
import { Fader } from './fade';
import { CubeFarView, tallReach } from './farView';
import type { WorldShape } from './form';
import { CubePersistence, type CubeSaves } from './store';

export async function cubeBackend(shape: WorldShape): Promise<Backend> {
  const res = await fetch(new URL('kern/elmo_kern.wasm', document.baseURI));
  if (!res.ok) throw new Error(`Weltkern nicht geladen (${res.status})`);
  const wasm = await res.arrayBuffer();
  const kern = await instantiateCubes(wasm);
  const world = new CubeWorld(kern, wasm, shape);
  // Versuch mit hohen Bergen: sehr weite Sicht, dafür Tiefe im Logarithmus, sonst flackert die Ferne
  const sight = shape.tall ? tallReach() : 0;
  return {
    world,
    ...(sight ? { sight } : {}),
    terrain(scene, materials) {
      const fader = new Fader(scene, materials);
      world.show(scene, materials, fader);
      const view = new CubeFarView(scene, materials, world, wasm, fader);
      let height = 64;
      // L: Lampe, um in Höhlen etwas zu sehen
      let lamp = false;
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyL' && !e.repeat && !(e.target instanceof HTMLInputElement)) materials.setLamp((lamp = !lamp) ? 1 : 0);
      });
      const reach = () => world.radius * 32;
      let setting = 0;
      return {
        stats: world.stats,
        nextViewStyle: () => view.nextStyle(),
        nextViewDetail: () => view.nextDetail(),
        covers: (x: number, z: number) => view.covers(x, z),
        get far() { return view.stats; },
        // Würfel sind doppelt so breit wie die Chunks, nach denen die Einstellung zählt
        get viewDistance() { return setting; },
        setViewDistance: (r) => { setting = r; world.radius = Math.max(2, Math.min(10, Math.ceil(r / 2) + 1)); },
        update: (x, y, z) => {
          height = y;
          world.update(x, y, z);
          view.update(x, y, z, y > 24);
          fader.update();
        },
        placeMeshes: () => {
          world.placeMeshes();
          view.place();
        },
        readyAt: (x, y, z) => world.readyAt(x, y, z),
        // Unter Tage endet die Sicht am Rand der Würfel, darüber erst am Rand der Fernsicht
        fog: () => {
          const open = Math.max(0, Math.min(1, (height - 24) / 32));
          const mix = (a: number, b: number) => a + (b - a) * open;
          return [mix(reach() - 48, sight ? sight * 0.3 : reach() * 0.55), mix(reach(), sight ? sight * 1.15 : FAR2_BLOCKS * 0.95)];
        },
        dim: (y) => Math.max(0.04, Math.min(1, 1 + y / 32)),
        setFog: () => {},
      };
    },
    findSpawn: () => (shape.tall ? findTallSpawn(world) : findSpawn(world)),
    startY: (x, z) => Math.max(64, world.height(x, z)) + 4,
    persistence: (store, worldId, identity) => new CubePersistence(world, store as CubeSaves, worldId, identity),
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

/** Start im Versuch mit hohen Bergen: flaches Land, von dem aus möglichst hohe Gipfel zu sehen sind. */
function findTallSpawn(world: CubeWorld): [number, number] {
  let best: [number, number] = [8, 8], score = -1;
  for (let i = 0; i < 300; i++) {
    const x = 8 + ((i * 3889) % world.shape.sizeX), z = 8 + ((i * 10133) % world.shape.sizeZ);
    const h = world.height(x, z);
    if (h < 68 || h > 160) continue;
    // Nicht direkt vor einer Wand
    if ([[400, 0], [-400, 0], [0, 400], [0, -400], [280, 280], [-280, -280]].some(([dx, dz]) => world.height(x + dx, z + dz) > h + 120)) continue;
    let peak = 0;
    for (const [dx, dz] of [[2500, 0], [-2500, 0], [0, 2500], [0, -2500], [0, -1200], [0, -4000]]) peak = Math.max(peak, world.height(x + dx, z + dz));
    if (peak > score) [best, score] = [[x, z], peak];
  }
  return best;
}
