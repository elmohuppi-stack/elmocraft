import { collectBuffers } from '../meshing/GreedyMesher';
import { configureWorld, Torus } from '../world/Torus';
import { CubeGenerator } from './generate';
import { meshCube } from './mesher';

export type CubeRequest =
  | { type: 'init'; seed: string; sizeX: number; sizeZ: number }
  | { type: 'gen'; id: number; cx: number; cy: number; cz: number }
  | { type: 'mesh'; id: number; padded: Uint16Array };

const ctx = self as unknown as {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<CubeRequest>) => void) | null;
};

let gen: CubeGenerator | null = null;

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    configureWorld(new Torus(m.sizeX, m.sizeZ));
    gen = new CubeGenerator(m.seed);
  } else if (m.type === 'gen') {
    const cells = gen!.cube(m.cx, m.cy, m.cz);
    ctx.postMessage({ id: m.id, cells }, [cells.buffer]);
  } else {
    const mesh = meshCube(m.padded);
    ctx.postMessage({ id: m.id, mesh }, collectBuffers(mesh));
  }
};
