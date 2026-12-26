import { instantiateCubes } from '../kern/cube';
import { instantiateLod, instantiateView, type LodTile, type Surroundings } from '../kern/view';
import { collectBuffers } from '../meshing/GreedyMesher';
import { formNumber, type WorldShape } from './form';
import { pack } from './pack';

export type CubeRequest =
  | { type: 'init'; wasm: ArrayBuffer; shape: WorldShape }
  | { type: 'gen'; id: number; cx: number; cy: number; cz: number }
  | { type: 'mesh'; id: number; around: Surroundings }
  | { type: 'lod'; id: number; tile: LodTile };

const ctx = self as unknown as {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<CubeRequest>) => void) | null;
};

let shape: WorldShape;
let kern: Promise<[
  Awaited<ReturnType<typeof instantiateCubes>>, Awaited<ReturnType<typeof instantiateView>>,
  Awaited<ReturnType<typeof instantiateLod>>,
]>;

ctx.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    shape = m.shape;
    kern = Promise.all([instantiateCubes(m.wasm), instantiateView(m.wasm), instantiateLod(m.wasm)]);
    return;
  }
  const [cubes, view, lod] = await kern;
  if (m.type === 'lod') {
    const mesh = lod({ seed: shape.seed, form: formNumber(shape.form), sizeX: shape.sizeX, sizeZ: shape.sizeZ }, m.tile);
    ctx.postMessage({ id: m.id, mesh }, mesh ? collectBuffers({ opaque: mesh, transparent: null }) : []);
    return;
  }
  if (m.type === 'gen') {
    const made = cubes.generate(shape.seed, formNumber(shape.form), shape.sizeX, shape.sizeZ, m.cx, m.cy, m.cz);
    const result = pack(cubes, made.cells());
    made.free();
    ctx.postMessage({ id: m.id, cube: result }, [result.data.buffer as ArrayBuffer, result.floor.buffer as ArrayBuffer]);
  } else {
    const mesh = view(m.around);
    ctx.postMessage({ id: m.id, mesh }, collectBuffers(mesh));
  }
};
