import type { Mesh } from 'three';

export class Chunk {
  blocks: Uint16Array | null = null;
  state: 'generating' | 'ready' = 'generating';
  /** Mesh ist veraltet / fehlt. */
  dirty = true;
  /** Meshing-Job läuft gerade. */
  busy = false;
  /** Vom Spieler verändert -> bevorzugt neu meshen. */
  urgent = false;
  /** Gegenüber dem generierten Zustand verändert -> darf nicht verworfen werden. */
  modified = false;
  opaque: Mesh | null = null;
  transparent: Mesh | null = null;
  constructor(readonly cx: number, readonly cz: number) {}
}
