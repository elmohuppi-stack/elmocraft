import { instantiateCubes } from '../kern/cube';
import { instantiateView, type Surroundings } from '../kern/view';
import { collectBuffers } from '../meshing/GreedyMesher';
import { configureWorld, Torus } from '../world/Torus';
import { CubeGenerator } from './generate';
import { pack } from './pack';

export type CubeRequest =
  | { type: 'init'; wasm: ArrayBuffer; seed: string; sizeX: number; sizeZ: number }
  | { type: 'gen'; id: number; cx: number; cy: number; cz: number }
  | { type: 'mesh'; id: number; around: Surroundings };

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
    const result = pack(cubes, gen!.cube(m.cx, m.cy, m.cz));
    ctx.postMessage({ id: m.id, cube: result }, [result.data.buffer as ArrayBuffer, result.floor.buffer as ArrayBuffer]);
  } else {
    const mesh = view(m.around);
    ctx.postMessage({ id: m.id, mesh }, collectBuffers(mesh));
  }
};
