import { TerrainGenerator } from '../world/TerrainGenerator';
import { Torus } from '../world/Torus';
import { collectBuffers, meshChunk } from '../meshing/GreedyMesher';
import { loadKern } from '../kern/kern';

export type WorkerRequest =
  | { type: 'gen'; id: number; seed: string; cx: number; cz: number; version: number; sizeX: number; sizeZ: number }
  | { type: 'mesh'; id: number; padded: Uint16Array; light: Uint8Array; states: Uint8Array }
  | { type: 'kern'; id: number; url: string };

const ctx = self as unknown as {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};

let gen: TerrainGenerator | null = null;
let genKey = '';

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'gen') {
    const key = `${m.seed}|${m.version}|${m.sizeX}x${m.sizeZ}`;
    if (!gen || genKey !== key) { gen = new TerrainGenerator(m.seed, m.version, new Torus(m.sizeX, m.sizeZ)); genKey = key; }
    const blocks = gen.generateChunk(m.cx, m.cz);
    ctx.postMessage({ type: 'gen', id: m.id, blocks }, [blocks.buffer]);
  } else if (m.type === 'kern') {
    // Schritt 0 (RICHTUNG): Der Rust-Kern läuft im Worker. Die Antwort ist eine feste Probe,
    // die der Browsertest mit kern/golden.txt vergleicht. Das Weltbild bleibt unverändert.
    loadKern(m.url)
      .then((k) => ctx.postMessage({
        type: 'kern', id: m.id,
        hash: k.hash(0n, 0n, 0n).toString(),
        noise: String(k.noise(0n, 0n, 0n, 16n, 4194304n)),
      }, []))
      .catch((err: unknown) => ctx.postMessage({ type: 'kern', id: m.id, error: String(err) }, []));
  } else {
    const mesh = meshChunk(m.padded, m.light, m.states);
    ctx.postMessage({ type: 'mesh', id: m.id, mesh }, collectBuffers(mesh));
  }
};
