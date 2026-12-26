/** Export und Import einer Würfelwelt als Datei: die einzige Sicherung außerhalb des Browsers (B17). */
import type { CubeFactory } from '../kern/cube';
import type { SavedCube } from '../persistence/cubeStorage';
import { fromBase64, readPendingLoose, readPendingPlayer, toBase64 } from '../persistence/PendingStore';
import type { WorldMeta } from '../persistence/SaveStore';
import { makeWorldId } from '../persistence/WorldIdentity';
import { FORMS, validSize, type FormId } from './form';
import { CUBE_GENERATOR, fromSaved, shapeOfId, worldId } from './save';
import type { CubeSaves } from './store';

export const CUBE_ARCHIVE = 'elmocraft-cube-world';
const VERSION = 1;

type ArchiveCube = Omit<SavedCube, 'data'> & { data: string };

interface Archive {
  format: typeof CUBE_ARCHIVE;
  version: number;
  shape: { seed: string; form: FormId; sizeX: number; sizeZ: number };
  meta: WorldMeta;
  cubes: [key: string, cube: ArchiveCube][];
}

export async function exportCubeWorld(store: CubeSaves, id: string): Promise<string> {
  const meta = await store.readMeta(id);
  const shape = shapeOfId(id);
  if (!meta || !shape) throw new Error('Welt nicht gefunden');
  const [sizeX, sizeZ] = shape.size.split('x').map(Number);
  // Zwischenstände vom Verlassen der Seite sind neuer als die Datenbank
  const player = readPendingPlayer(id);
  const loose = readPendingLoose(id);
  const archive: Archive = {
    format: CUBE_ARCHIVE,
    version: VERSION,
    shape: { seed: String(shape.seed), form: shape.form as FormId, sizeX, sizeZ },
    meta: { ...meta, cubeGenerator: meta.cubeGenerator ?? CUBE_GENERATOR, ...(player && { player }), ...(loose && { loose }) },
    cubes: [...(await store.readCubes(id))].map(([key, c]) => [key, { ...c, data: toBase64(c.data) }]),
  };
  return JSON.stringify(archive);
}

/** Legt die Datei als neue Welt an. Wirft bei allem, was nicht vollständig lesbar ist, und schreibt dann nichts. */
export async function importCubeWorld(store: CubeSaves, kern: CubeFactory, text: string): Promise<{ id: string; name: string }> {
  const a = JSON.parse(text) as Archive;
  if (a?.format !== CUBE_ARCHIVE || a.version !== VERSION) throw new Error('Keine passende Datei einer Würfelwelt');
  const { shape, meta } = a;
  if (!/^\d+$/.test(shape?.seed) || !FORMS.some((f) => f.id === shape.form) || !validSize(shape.sizeX) || !validSize(shape.sizeZ)) {
    throw new Error('Form oder Größe der Welt ungültig');
  }
  if (typeof meta?.seed !== 'string' || typeof meta.name !== 'string' || !Number.isFinite(meta.dayTime)
    || !Number.isFinite(meta.savedAt) || !Array.isArray(a.cubes)) {
    throw new Error('Weltdatei unvollständig');
  }
  if (meta.cubeGenerator !== CUBE_GENERATOR) throw new Error(`Welt aus Geländeversion ${meta.cubeGenerator}`);
  const cubes = a.cubes.map(([key, c]): [string, SavedCube] => {
    if (!/^-?\d+,-?\d+,-?\d+$/.test(key)) throw new Error('Würfel ohne Position');
    const cube: SavedCube = { ...c, data: fromBase64(c.data) };
    fromSaved(kern, cube); // wirft bei Unlesbarem
    return [key, cube];
  });
  const name = `${meta.name} (Import)`.slice(0, 40);
  const id = worldId({ ...shape, seed: BigInt(shape.seed) }, makeWorldId(meta.name));
  await store.writeWorld(id, { ...meta, name }, cubes);
  return { id, name };
}
