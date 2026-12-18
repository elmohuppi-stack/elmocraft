import { BufferAttribute, BufferGeometry, Mesh, Scene, Sphere, Box3, Vector3 } from 'three';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { PAD, PADDED_SIZE, paddedIndex, type MeshArrays } from '../meshing/GreedyMesher';
import { WorkerPool } from '../meshing/WorkerPool';
import type { ChunkMaterials } from './ChunkMaterials';
import { Chunk } from './Chunk';
import { chunkKey, World } from './World';

const BOUNDS_SPHERE = new Sphere(new Vector3(CHUNK_SIZE / 2, CHUNK_HEIGHT / 2, CHUNK_SIZE / 2), Math.hypot(CHUNK_SIZE / 2, CHUNK_HEIGHT / 2, CHUNK_SIZE / 2) + 1);
const BOUNDS_BOX = new Box3(new Vector3(0, 0, 0), new Vector3(CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_SIZE));

/** Streaming: Chunks um den Spieler generieren (Worker), meshen (Worker), in die Szene hängen, entladen. */
export class ChunkManager {
  private genQueue: { cx: number; cz: number }[] = [];
  private lastPcx = NaN;
  private lastPcz = NaN;
  private lastRadius = -1;
  stats = { generating: 0, meshing: 0, meshed: 0, queued: 0 };

  constructor(
    readonly world: World,
    private scene: Scene,
    private pool: WorkerPool,
    private materials: ChunkMaterials,
    private seed: string,
    public viewDistance: number,
  ) {}

  update(px: number, pz: number): void {
    const pcx = Math.floor(px / CHUNK_SIZE), pcz = Math.floor(pz / CHUNK_SIZE);
    const R = this.viewDistance;
    if (pcx !== this.lastPcx || pcz !== this.lastPcz || R !== this.lastRadius) {
      this.lastPcx = pcx; this.lastPcz = pcz; this.lastRadius = R;
      this.unloadFar(pcx, pcz, R + 2);
      this.rebuildGenQueue(pcx, pcz, R + 1);
    }
    this.submitMeshJobs(pcx, pcz, R);
    this.submitGenJobs();
    this.stats.queued = this.genQueue.length;
  }

  private rebuildGenQueue(pcx: number, pcz: number, r: number) {
    const q: { cx: number; cz: number; d: number }[] = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = pcx + dx, cz = pcz + dz;
        if (!this.world.chunks.has(chunkKey(cx, cz))) q.push({ cx, cz, d: dx * dx + dz * dz });
      }
    }
    q.sort((a, b) => a.d - b.d);
    this.genQueue = q;
  }

  private submitGenJobs() {
    while (this.genQueue.length > 0 && this.pool.freeSlots() > 0) {
      const { cx, cz } = this.genQueue.shift()!;
      const key = chunkKey(cx, cz);
      if (this.world.chunks.has(key)) continue;
      const chunk = new Chunk(cx, cz);
      this.world.chunks.set(key, chunk);
      const saved = this.world.takeSaved(cx, cz);
      if (saved) { // früher veränderter Chunk: nicht neu generieren
        chunk.blocks = saved;
        chunk.entities = this.world.takeSavedEntities(cx, cz) ?? new Map();
        chunk.state = 'ready';
        chunk.modified = true;
        continue;
      }
      this.stats.generating++;
      this.pool.submit({ type: 'gen', seed: this.seed, cx, cz }, [], (data) => {
        this.stats.generating--;
        if (this.world.chunks.get(key) !== chunk) return; // inzwischen entladen
        chunk.blocks = data.blocks;
        chunk.state = 'ready';
        chunk.dirty = true;
      });
    }
  }

  private neighborsReady(cx: number, cz: number): boolean {
    const w = this.world;
    const ok = (x: number, z: number) => w.getChunk(x, z)?.state === 'ready';
    return ok(cx - 1, cz) && ok(cx + 1, cz) && ok(cx, cz - 1) && ok(cx, cz + 1);
  }

  private submitMeshJobs(pcx: number, pcz: number, R: number) {
    if (this.pool.freeSlots() <= 0) return;
    const cand: { c: Chunk; score: number }[] = [];
    for (const c of this.world.chunks.values()) {
      if (c.state !== 'ready' || !c.dirty || c.busy) continue;
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      if (!this.neighborsReady(c.cx, c.cz)) continue;
      cand.push({ c, score: dx * dx + dz * dz - (c.urgent ? 1e6 : 0) });
    }
    if (cand.length === 0) return;
    cand.sort((a, b) => a.score - b.score);
    for (const { c } of cand) {
      if (this.pool.freeSlots() <= 0) break;
      const padded = this.buildPadded(c);
      c.dirty = false;
      c.urgent = false;
      c.busy = true;
      this.stats.meshing++;
      this.pool.submit({ type: 'mesh', padded }, [padded.buffer], (data) => {
        this.stats.meshing--;
        c.busy = false;
        if (this.world.chunks.get(chunkKey(c.cx, c.cz)) !== c) return;
        this.applyMesh(c, data.mesh.opaque, data.mesh.transparent);
      });
    }
  }

  private buildPadded(c: Chunk): Uint16Array {
    const out = new Uint16Array(PADDED_SIZE);
    const w = this.world;
    const S = CHUNK_SIZE;
    const own = c.blocks!;
    const nW = w.getChunk(c.cx - 1, c.cz)!.blocks!, nE = w.getChunk(c.cx + 1, c.cz)!.blocks!;
    const nN = w.getChunk(c.cx, c.cz - 1)!.blocks!, nS = w.getChunk(c.cx, c.cz + 1)!.blocks!;
    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let z = 0; z < S; z++) {
        const row = (y * S + z) * S;
        const o = paddedIndex(0, y, z);
        out.set(own.subarray(row, row + S), o);
        out[o - 1] = nW[row + S - 1];
        out[o + S] = nE[row];
      }
      for (let x = 0; x < S; x++) {
        out[paddedIndex(x, y, -1)] = nN[(y * S + S - 1) * S + x];
        out[paddedIndex(x, y, S)] = nS[(y * S) * S + x];
      }
    }
    void PAD;
    return out;
  }

  private makeMesh(c: Chunk, a: MeshArrays, transparent: boolean): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(a.position, 3));
    g.setAttribute('uv', new BufferAttribute(a.uv, 2));
    g.setAttribute('layer', new BufferAttribute(a.layer, 1));
    g.setAttribute('shade', new BufferAttribute(a.shade, 1));
    g.setIndex(new BufferAttribute(a.index, 1));
    g.boundingSphere = BOUNDS_SPHERE.clone();
    g.boundingBox = BOUNDS_BOX.clone();
    const m = new Mesh(g, transparent ? this.materials.transparent : this.materials.opaque);
    m.position.set(c.cx * CHUNK_SIZE, 0, c.cz * CHUNK_SIZE);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    if (transparent) m.renderOrder = 1;
    return m;
  }

  private applyMesh(c: Chunk, opaque: MeshArrays | null, transparent: MeshArrays | null) {
    this.replace(c, 'opaque', opaque ? this.makeMesh(c, opaque, false) : null);
    this.replace(c, 'transparent', transparent ? this.makeMesh(c, transparent, true) : null);
    this.stats.meshed = this.countMeshed();
  }

  private replace(c: Chunk, slot: 'opaque' | 'transparent', mesh: Mesh | null) {
    const old = c[slot];
    if (old) {
      this.scene.remove(old);
      old.geometry.dispose();
    }
    c[slot] = mesh;
    if (mesh) this.scene.add(mesh);
  }

  private countMeshed(): number {
    let n = 0;
    for (const c of this.world.chunks.values()) if (c.opaque || c.transparent) n++;
    return n;
  }

  private unloadFar(pcx: number, pcz: number, r: number) {
    for (const c of [...this.world.chunks.values()]) {
      if (Math.abs(c.cx - pcx) > r || Math.abs(c.cz - pcz) > r) {
        this.replace(c, 'opaque', null);
        this.replace(c, 'transparent', null);
        this.world.removeChunk(c);
        c.blocks = null;
      }
    }
    this.stats.meshed = this.countMeshed();
  }

  /** Alle Chunk-Ressourcen freigeben. */
  dispose() {
    this.unloadFar(1e9, 1e9, -1);
  }
}
