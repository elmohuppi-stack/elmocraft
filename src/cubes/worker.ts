import { instantiateCubes } from '../kern/cube';
import { floorOf, instantiateView, type Surroundings } from '../kern/view';
import { collectBuffers } from '../meshing/GreedyMesher';
import { configureWorld, Torus } from '../world/Torus';
import { CubeGenerator } from './generate';
import { IS_OPAQUE } from '../blocks/BlockRegistry';

export type CubeRequest =
  | { type: 'init'; wasm: ArrayBuffer; seed: string; sizeX: number; sizeZ: number }
  | { type: 'gen'; id: number; cx: number; cy: number; cz: number }
  | { type: 'mesh'; id: number; around: Surroundings };

/** Ein fertig erzeugter Würfel: kodiert, dazu was man zum Licht und zum Auslassen wissen muss. */
export interface Generated {
  data: Uint8Array;
  floor: Uint8Array;
  empty: boolean;
  solid: boolean;
}

const ctx = self as unknown as {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<CubeRequest>) => void) | null;
};

let gen: CubeGenerator | null = null;
let kern: Promise<[Awaited<ReturnType<typeof instantiateCubes>>, Awaited<ReturnType<typeof instantiateView>>]>;

ctx.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    configureWorld(new Torus(m.sizeX, m.sizeZ));
    gen = new CubeGenerator(m.seed);
    kern = Promise.all([instantiateCubes(m.wasm), instantiateView(m.wasm)]);
    return;
  }
  const [cubes, view] = await kern;
  if (m.type === 'gen') {
    const cells = gen!.cube(m.cx, m.cy, m.cz);
    const uniform = cells.every((v) => v === cells[0]);
    const cube = cubes.fromCells(cells);
    const result: Generated = {
      data: cube.encode(),
      floor: floorOf(cells),
      empty: uniform && cells[0] === 0,
      solid: uniform && IS_OPAQUE[cells[0] & 0xffff] === 1,
    };
    cube.free();
    ctx.postMessage({ id: m.id, cube: result }, [result.data.buffer as ArrayBuffer, result.floor.buffer as ArrayBuffer]);
  } else {
    const mesh = view(m.around);
    ctx.postMessage({ id: m.id, mesh }, collectBuffers(mesh));
  }
};
