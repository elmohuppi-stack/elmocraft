import { TerrainGenerator } from '../world/TerrainGenerator';
import { collectBuffers, meshChunk } from '../meshing/GreedyMesher';

export type WorkerRequest =
  | { type: 'gen'; id: number; seed: string; cx: number; cz: number }
  | { type: 'mesh'; id: number; padded: Uint16Array; light: Uint8Array };

const ctx = self as unknown as {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};

let gen: TerrainGenerator | null = null;
let genSeed = '';

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'gen') {
    if (!gen || genSeed !== m.seed) { gen = new TerrainGenerator(m.seed); genSeed = m.seed; }
    const blocks = gen.generateChunk(m.cx, m.cz);
    ctx.postMessage({ type: 'gen', id: m.id, blocks }, [blocks.buffer]);
  } else {
    const mesh = meshChunk(m.padded, m.light);
    ctx.postMessage({ type: 'mesh', id: m.id, mesh }, collectBuffers(mesh));
  }
};
