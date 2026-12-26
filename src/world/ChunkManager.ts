import { BufferAttribute, BufferGeometry, Mesh, Scene, Sphere, Box3, Vector3 } from 'three';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/Config';
import { PADDED_SIZE, paddedIndex, type MeshArrays } from '../meshing/GreedyMesher';
import { WorkerPool } from '../meshing/WorkerPool';
import type { ChunkMaterials } from './ChunkMaterials';
import { Chunk } from './Chunk';
import { FarTerrain, torusSource } from './FarTerrain';
import { computeLight, edgeChanged } from './Lighting';
import { TerrainGenerator } from './TerrainGenerator';
import { GENERATOR_VERSION } from '../core/Config';
import { World } from './World';
import { chunkDeltaX, chunkDeltaZ, chunkKey, wrapChunkX, wrapChunkZ, wrapX, wrapZ, world as topology } from './Torus';
import { localX, localZ } from '../core/RenderOrigin';

const BOUNDS_SPHERE = new Sphere(new Vector3(CHUNK_SIZE / 2, CHUNK_HEIGHT / 2, CHUNK_SIZE / 2), Math.hypot(CHUNK_SIZE / 2, CHUNK_HEIGHT / 2, CHUNK_SIZE / 2) + 1);
const BOUNDS_BOX = new Box3(new Vector3(0, 0, 0), new Vector3(CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_SIZE));
/** Wie viele Chunks pro Frame neu beleuchtet werden (Licht läuft auf dem Hauptthread). */
const LIGHT_PER_FRAME = 3;
/** Wie oft ein Chunk im Worker neu versucht wird, bevor er im Hauptthread erzeugt wird. */
const MAX_WORKER_ATTEMPTS = 2;
/** Höchstens so viele gespeicherte Chunks werden pro Frame gleichzeitig gelesen. */
const MAX_RESTORES_PER_FRAME = 4;
/** Wie oft Meshing neu versucht wird, bevor der Chunk ohne Neubau bleibt. */
const MAX_MESH_ATTEMPTS = 3;
/** Anzahl der Chunks je Richtung auf dem Torus. */

/** Streaming: Chunks um den Spieler generieren (Worker), beleuchten, meshen (Worker), in die Szene hängen, entladen. */
export class ChunkManager {
  private genQueue: { cx: number; cz: number }[] = [];
  /** Chunks, die gerade vom Datenträger gelesen werden. */
  private restoring = 0;
  private lastPcx = NaN;
  private lastPcz = NaN;
  private lastRadius = -1;
  stats = { generating: 0, meshing: 0, meshed: 0, queued: 0 };
  /** Fernsicht: Höhenflächen außerhalb der geladenen Chunks. */
  readonly far: FarTerrain;

  constructor(
    readonly world: World,
    private scene: Scene,
    private pool: WorkerPool,
    private materials: ChunkMaterials,
    private seed: string,
    public viewDistance: number,
  ) {
    this.far = new FarTerrain(scene, torusSource(seed));
  }

  update(px: number, pz: number): void {
    px = wrapX(px); pz = wrapZ(pz);
    const pcx = Math.floor(px / CHUNK_SIZE), pcz = Math.floor(pz / CHUNK_SIZE);
    const R = this.viewDistance;
    if (pcx !== this.lastPcx || pcz !== this.lastPcz || R !== this.lastRadius) {
      this.lastPcx = pcx; this.lastPcz = pcz; this.lastRadius = R;
      this.unloadFar(pcx, pcz, R + 2);
      this.rebuildGenQueue(pcx, pcz, R + 1);
    }
    this.submitGenJobs();
    this.processLight(pcx, pcz);
    this.submitMeshJobs(pcx, pcz, R);
    this.far.update(pcx, pcz);
    this.stats.queued = this.genQueue.length;
  }

  private rebuildGenQueue(pcx: number, pcz: number, r: number) {
    const q: { cx: number; cz: number; d: number }[] = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = wrapChunkX(pcx + dx), cz = wrapChunkZ(pcz + dz);
        if (!this.world.chunks.has(chunkKey(cx, cz))) q.push({ cx, cz, d: dx * dx + dz * dz });
      }
    }
    q.sort((a, b) => a.d - b.d);
    this.genQueue = q;
  }

  private submitGenJobs() {
    while (this.genQueue.length > 0) {
      const { cx, cz } = this.genQueue[0];
      const key = chunkKey(cx, cz);
      if (this.world.chunks.has(key)) {
        this.genQueue.shift();
        continue;
      }
      // Gespeicherte Chunks werden gelesen (begrenzt pro Frame), neue erzeugt der Worker
      const stored = this.world.hasStored(cx, cz);
      if (stored ? this.restoring >= MAX_RESTORES_PER_FRAME : this.pool.freeSlots() <= 0) break;
      this.genQueue.shift();
      const chunk = new Chunk(cx, cz);
      this.world.chunks.set(key, chunk);
      if (stored) {
        this.restoring++;
        this.world.restoreStored(chunk).then((ok) => {
          this.restoring--;
          if (this.world.chunks.get(key) !== chunk) return; // inzwischen entladen
          if (!ok) this.generate(chunk); // nichts gelesen: Gelände erzeugen (ggf. gesperrt, B9)
        });
        continue;
      }
      this.generate(chunk);
    }
  }

  /** Erzeugt einen Chunk im Worker. Ein bekannter Chunk bleibt bei der Version, mit der er entstanden ist (D4). */
  private generate(chunk: Chunk) {
    const { cx, cz } = chunk;
    const key = chunkKey(cx, cz);
    const version = this.world.generatedVersion(cx, cz) ?? GENERATOR_VERSION;
    chunk.genVersion = version;
    this.stats.generating++;
    const { sizeX, sizeZ } = topology();
    this.pool.submit({ type: 'gen', seed: this.seed, cx, cz, version, sizeX, sizeZ }, [], (data) => {
      this.stats.generating--;
      if (this.world.chunks.get(key) !== chunk) return; // inzwischen entladen
      if (data.error) {
        this.retryGen(chunk);
        return;
      }
      chunk.blocks = data.blocks;
      chunk.state = 'ready';
      chunk.dirty = true;
      chunk.lightDirty = true;
      this.world.markGenerated(cx, cz, version);
    });
  }

  /**
   * Fehlgeschlagener Chunk: erneut in die Warteschlange. Nach mehreren Fehlschlägen erzeugt der
   * Hauptthread ihn selbst, damit das Spiel nicht an einem Chunk hängen bleibt.
   */
  private retryGen(c: Chunk) {
    c.genAttempts++;
    if (c.genAttempts <= MAX_WORKER_ATTEMPTS) {
      this.world.chunks.delete(chunkKey(c.cx, c.cz));
      this.genQueue.push({ cx: c.cx, cz: c.cz });
      return;
    }
    console.error(`Chunk ${c.cx},${c.cz}: Worker-Erzeugung fehlgeschlagen, Erzeugung im Hauptthread`);
    c.blocks = new TerrainGenerator(this.seed, c.genVersion).generateChunk(c.cx, c.cz);
    this.world.markGenerated(c.cx, c.cz, c.genVersion);
    c.state = 'ready';
    c.dirty = true;
    c.lightDirty = true;
  }

  /**
   * Licht berechnen: die nächsten Chunks mit veraltetem Licht, begrenzt pro Frame.
   * Ändert sich die Lichtkante eines Chunks, werden seine Nachbarn ebenfalls neu berechnet.
   */
  private processLight(pcx: number, pcz: number) {
    const cand: { c: Chunk; score: number }[] = [];
    for (const c of this.world.chunks.values()) {
      if (c.state !== 'ready' || !c.lightDirty || c.busy) continue;
      const dx = chunkDeltaX(pcx, c.cx), dz = chunkDeltaZ(pcz, c.cz);
      cand.push({ c, score: dx * dx + dz * dz });
    }
    if (cand.length === 0) return;
    cand.sort((a, b) => a.score - b.score);
    for (let i = 0; i < Math.min(LIGHT_PER_FRAME, cand.length); i++) this.relight(cand[i].c);
  }

  private relight(c: Chunk) {
    const w = this.world;
    const lightOf = (cx: number, cz: number) => w.getChunk(cx, cz)?.light ?? null;
    const prev = c.light;
    const next = computeLight(c.blocks!, {
      west: lightOf(c.cx - 1, c.cz),
      east: lightOf(c.cx + 1, c.cz),
      north: lightOf(c.cx, c.cz - 1),
      south: lightOf(c.cx, c.cz + 1),
    });
    c.light = next;
    c.lightDirty = false;
    c.dirty = true;
    if (edgeChanged(prev, next)) {
      for (const [nx, nz] of [[c.cx - 1, c.cz], [c.cx + 1, c.cz], [c.cx, c.cz - 1], [c.cx, c.cz + 1]]) {
        const n = w.getChunk(nx, nz);
        if (n && n.state === 'ready') {
          n.lightDirty = true;
          n.dirty = true;
        }
      }
    }
  }

  /** Chunk hat gültiges Licht und alle Nachbarn ebenfalls: erst dann darf gemeshed werden. */
  private lightReady(cx: number, cz: number): boolean {
    const n = this.world.getChunk(cx, cz);
    return !!n && n.state === 'ready' && n.light !== null && !n.lightDirty;
  }

  private neighborsReady(cx: number, cz: number): boolean {
    return this.lightReady(cx - 1, cz) && this.lightReady(cx + 1, cz)
      && this.lightReady(cx, cz - 1) && this.lightReady(cx, cz + 1);
  }

  private submitMeshJobs(pcx: number, pcz: number, R: number) {
    if (this.pool.freeSlots() <= 0) return;
    const cand: { c: Chunk; score: number }[] = [];
    for (const c of this.world.chunks.values()) {
      if (c.state !== 'ready' || !c.dirty || c.busy) continue;
      const dx = chunkDeltaX(pcx, c.cx), dz = chunkDeltaZ(pcz, c.cz);
      if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      if (!this.lightReady(c.cx, c.cz) || !this.neighborsReady(c.cx, c.cz)) continue;
      cand.push({ c, score: dx * dx + dz * dz - (c.urgent ? 1e6 : 0) });
    }
    if (cand.length === 0) return;
    cand.sort((a, b) => a.score - b.score);
    for (const { c } of cand) {
      if (this.pool.freeSlots() <= 0) break;
      const { blocks, light, states } = this.buildPadded(c);
      c.dirty = false;
      c.urgent = false;
      c.busy = true;
      this.stats.meshing++;
      this.pool.submit({ type: 'mesh', padded: blocks, light, states }, [blocks.buffer, light.buffer, states.buffer], (data) => {
        this.stats.meshing--;
        c.busy = false;
        if (this.world.chunks.get(chunkKey(c.cx, c.cz)) !== c) return;
        if (data.error) {
          // Nächster Versuch im nächsten Frame; danach bleibt der Chunk ohne Neubau
          c.meshAttempts++;
          c.dirty = c.meshAttempts < MAX_MESH_ATTEMPTS;
          if (!c.dirty) console.error(`Chunk ${c.cx},${c.cz}: Meshing fehlgeschlagen`);
          return;
        }
        c.meshAttempts = 0;
        this.applyMesh(c, data.mesh.opaque, data.mesh.transparent);
      });
    }
  }

  /** Gepolsterte Block- und Lichtdaten: der Rand kommt aus den Nachbar-Chunks. */
  private buildPadded(c: Chunk): { blocks: Uint16Array; light: Uint8Array; states: Uint8Array } {
    const out = new Uint16Array(PADDED_SIZE);
    const lo = new Uint8Array(PADDED_SIZE);
    const st = new Uint8Array(PADDED_SIZE);
    const w = this.world;
    const S = CHUNK_SIZE;
    const own = c.blocks!, ownL = c.light!;
    const west = w.getChunk(c.cx - 1, c.cz)!, east = w.getChunk(c.cx + 1, c.cz)!;
    const north = w.getChunk(c.cx, c.cz - 1)!, south = w.getChunk(c.cx, c.cz + 1)!;
    const nW = west.blocks!, nE = east.blocks!, nN = north.blocks!, nS = south.blocks!;
    const lW = west.light!, lE = east.light!, lN = north.light!, lS = south.light!;
    // Zustandsbytes: fehlen sie (null), gilt überall 0
    const ownS = c.cellStates, sW = west.cellStates, sE = east.cellStates, sN = north.cellStates, sS = south.cellStates;
    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let z = 0; z < S; z++) {
        const row = (y * S + z) * S;
        const o = paddedIndex(0, y, z);
        out.set(own.subarray(row, row + S), o);
        lo.set(ownL.subarray(row, row + S), o);
        if (ownS) st.set(ownS.subarray(row, row + S), o);
        out[o - 1] = nW[row + S - 1];
        lo[o - 1] = lW[row + S - 1];
        if (sW) st[o - 1] = sW[row + S - 1];
        out[o + S] = nE[row];
        lo[o + S] = lE[row];
        if (sE) st[o + S] = sE[row];
      }
      for (let x = 0; x < S; x++) {
        out[paddedIndex(x, y, -1)] = nN[(y * S + S - 1) * S + x];
        lo[paddedIndex(x, y, -1)] = lN[(y * S + S - 1) * S + x];
        if (sN) st[paddedIndex(x, y, -1)] = sN[(y * S + S - 1) * S + x];
        out[paddedIndex(x, y, S)] = nS[(y * S) * S + x];
        lo[paddedIndex(x, y, S)] = lS[(y * S) * S + x];
        if (sS) st[paddedIndex(x, y, S)] = sS[(y * S) * S + x];
      }
    }
    return { blocks: out, light: lo, states: st };
  }

  private makeMesh(c: Chunk, a: MeshArrays, transparent: boolean): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(a.position, 3));
    g.setAttribute('uv', new BufferAttribute(a.uv, 2));
    g.setAttribute('layer', new BufferAttribute(a.layer, 1));
    g.setAttribute('shade', new BufferAttribute(a.shade, 1));
    g.setAttribute('light', new BufferAttribute(a.light, 1));
    g.setIndex(new BufferAttribute(a.index, 1));
    g.boundingSphere = BOUNDS_SPHERE.clone();
    g.boundingBox = BOUNDS_BOX.clone();
    const m = new Mesh(g, transparent ? this.materials.transparent : this.materials.opaque);
    m.position.set(localX(c.cx * CHUNK_SIZE), 0, localZ(c.cz * CHUNK_SIZE));
    if (transparent) m.renderOrder = 1;
    return m;
  }

  private applyMesh(c: Chunk, opaque: MeshArrays | null, transparent: MeshArrays | null) {
    this.replace(c, 'opaque', opaque ? this.makeMesh(c, opaque, false) : null);
    this.replace(c, 'transparent', transparent ? this.makeMesh(c, transparent, true) : null);
    this.far.setMeshed(c.cx, c.cz, !!(c.opaque || c.transparent));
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

  /** Nach jedem Setzen des Bezugspunkts aufrufen: Chunks und Fernsicht liegen dann relativ zu ihm. */
  placeMeshes(): void {
    for (const c of this.world.chunks.values()) {
      const x = localX(c.cx * CHUNK_SIZE), z = localZ(c.cz * CHUNK_SIZE);
      if (c.opaque) c.opaque.position.set(x, 0, z);
      if (c.transparent) c.transparent.position.set(x, 0, z);
    }
    this.far.place();
  }

  private countMeshed(): number {
    let n = 0;
    for (const c of this.world.chunks.values()) if (c.opaque || c.transparent) n++;
    return n;
  }

  private unloadFar(pcx: number, pcz: number, r: number) {
    for (const c of [...this.world.chunks.values()]) {
      if (Math.abs(chunkDeltaX(pcx, c.cx)) > r || Math.abs(chunkDeltaZ(pcz, c.cz)) > r) {
        this.replace(c, 'opaque', null);
        this.replace(c, 'transparent', null);
        this.far.setMeshed(c.cx, c.cz, false);
        this.world.removeChunk(c);
        c.blocks = null;
        c.light = null;
      }
    }
    this.stats.meshed = this.countMeshed();
  }

  /** Alle Chunk-Ressourcen freigeben. */
  dispose() {
    this.unloadFar(1e9, 1e9, -1);
  }
}
