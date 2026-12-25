import { Torus } from '../world/Torus';
import { decodeChunk, encodeChunk, type SavedChunk } from './chunkCodec';
import { fromBase64, readPending, readPendingLoose, readPendingPlayer, toBase64 } from './PendingStore';
import type { GeneratedEntry, SaveStore, StoredChunk, WorldMeta } from './SaveStore';
import { makeWorldId } from './WorldIdentity';

/** Export und Import einer Welt als Datei (B11): die einzige Sicherung außerhalb des Browsers. */
const FORMAT = 'elmocraft-world';
const VERSION = 1;

interface ArchiveChunk {
  cx: number;
  cz: number;
  data: Omit<SavedChunk, 'cells'> & { cells: string };
}

interface Archive {
  format: typeof FORMAT;
  version: number;
  meta: WorldMeta;
  chunks: ArchiveChunk[];
  generated: GeneratedEntry[];
}

export async function exportWorld(store: SaveStore, worldId: string): Promise<string> {
  const meta = await store.readMeta(worldId);
  if (!meta) throw new Error('Welt nicht gefunden');
  const chunks = new Map<string, StoredChunk>();
  for (const c of await store.readChunks(worldId)) chunks.set(`${c.cx},${c.cz}`, c);
  // Zwischenstände vom Verlassen der Seite sind neuer als die Datenbank
  for (const p of readPending(worldId)) {
    chunks.set(`${p.cx},${p.cz}`, { cx: p.cx, cz: p.cz, data: encodeChunk(p.blocks, p.entities, p.placed, p.states) });
  }
  const player = readPendingPlayer(worldId);
  const loose = readPendingLoose(worldId);
  const archive: Archive = {
    format: FORMAT,
    version: VERSION,
    // Ältere Stände ohne Seed: die Welt-ID war der Seed, beim Import bekommt die Welt eine neue ID
    meta: { ...meta, seed: meta.seed ?? worldId, name: meta.name ?? worldId, ...(player && { player }), ...(loose && { loose }) },
    chunks: [...chunks.values()].map((c) => ({
      cx: c.cx,
      cz: c.cz,
      data: { ...c.data, cells: toBase64(new Uint8Array(c.data.cells.buffer, c.data.cells.byteOffset, c.data.cells.byteLength)) },
    })),
    generated: await store.readGenerated(worldId),
  };
  return JSON.stringify(archive);
}

/** Liest eine Exportdatei und legt sie als neue Welt an. Wirft bei allem, was nicht vollständig lesbar ist. */
export async function importWorld(store: SaveStore, text: string): Promise<{ id: string; name: string }> {
  const a = JSON.parse(text) as Archive;
  if (a?.format !== FORMAT || a.version !== VERSION) throw new Error('Keine passende elmocraft-Weltdatei');
  const meta = a.meta;
  if (typeof meta?.seed !== 'string' || typeof meta.name !== 'string' || !Number.isFinite(meta.dayTime)
    || !Number.isFinite(meta.savedAt) || !Array.isArray(a.chunks) || !Array.isArray(a.generated)) {
    throw new Error('Weltdatei unvollständig');
  }
  if (meta.topology) new Torus(meta.topology.sizeX, meta.topology.sizeZ); // wirft bei ungültiger Größe
  const chunks: StoredChunk[] = a.chunks.map((c) => {
    if (!Number.isInteger(c.cx) || !Number.isInteger(c.cz)) throw new Error('Chunk ohne Position');
    const bytes = fromBase64(c.data.cells);
    const data: SavedChunk = { ...c.data, cells: new Uint16Array(bytes.buffer, 0, bytes.byteLength / 2) };
    const decoded = decodeChunk(data);
    if (!decoded || decoded.dropped > 0) throw new Error(`Chunk ${c.cx},${c.cz} ist in dieser Version nicht vollständig lesbar`);
    return { cx: c.cx, cz: c.cz, data };
  });
  const name = `${meta.name} (Import)`.slice(0, 40);
  const id = makeWorldId(meta.name);
  await store.write(id, { ...meta, name }, chunks, a.generated);
  return { id, name };
}
