import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { BlockRegistry } from '../blocks/BlockRegistry';
import { DEFAULT_VIEW_DISTANCE, CHUNK_SIZE } from './Config';
import { InputManager } from '../engine/InputManager';
import { InteractionSystem, HOTBAR_SIZE } from '../gameplay/InteractionSystem';
import { ItemContainer, type Cursor } from '../inventory/ItemContainer';
import { WorkerPool } from '../meshing/WorkerPool';
import { Player } from '../player/Player';
import { HUD } from '../ui/HUD';
import { ScreenController, type Pos } from '../ui/ScreenController';
import { ChunkManager } from '../world/ChunkManager';
import { createChunkMaterials } from '../world/ChunkMaterials';
import { tickBlockEntities, stationFor } from '../world/BlockEntities';
import { TerrainGenerator, Biome } from '../world/TerrainGenerator';
import { World } from '../world/World';

const SKY = new Color(0x9fc8f0);
/** Hauptinventar (27) plus Hotbar (9). */
const INVENTORY_SIZE = 36;

export class Game {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(75, 1, 0.05, 1000);
  readonly world = new World();
  readonly player = new Player();
  readonly input: InputManager;
  readonly inventory = new ItemContainer(INVENTORY_SIZE);
  readonly cursor: Cursor = { stack: null };
  readonly interaction: InteractionSystem;
  readonly chunks: ChunkManager;
  readonly hud = new HUD(HOTBAR_SIZE);
  readonly screens: ScreenController;
  /** Wird aufgerufen, wenn sich der Zustand von Bildschirm oder Maus-Sperre ändert (Overlay). */
  onUiChange: (() => void) | null = null;
  private pool: WorkerPool;
  private materials = createChunkMaterials();
  private spawned = false;
  private last = performance.now();
  private spawnTarget: [number, number] = [0, 0];

  constructor(canvas: HTMLCanvasElement, readonly seed: string, viewDistance = DEFAULT_VIEW_DISTANCE) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = SKY;
    this.input = new InputManager(canvas);

    const workers = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    this.pool = new WorkerPool(workers);
    this.chunks = new ChunkManager(this.world, this.scene, this.pool, this.materials, seed, viewDistance);
    this.setViewDistance(viewDistance);
    this.interaction = new InteractionSystem(this.world, this.player, this.scene, this.inventory, {
      onSelect: () => {},
      onStation: (id, x, y, z) => this.openStation(id, x, y, z),
      notify: (text) => this.hud.notify(text),
    });
    this.screens = new ScreenController({
      inventory: this.inventory,
      cursor: this.cursor,
      onOpenChange: (open) => {
        if (open && document.pointerLockElement) document.exitPointerLock();
        this.onUiChange?.();
      },
      onClose: (pos) => this.onScreenClosed(pos),
      lock: () => this.input.lock(),
    });

    this.spawnTarget = this.findLandNear();
    this.player.pos = [this.spawnTarget[0] + 0.5, 90, this.spawnTarget[1] + 0.5];

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setViewDistance(r: number) {
    this.chunks.viewDistance = r;
    const dist = r * CHUNK_SIZE;
    this.materials.setFog([SKY.r, SKY.g, SKY.b], dist * 0.55, dist * 0.95);
    this.camera.far = dist * 2 + 200;
    this.camera.updateProjectionMatrix();
  }

  private openStation(id: number, x: number, y: number, z: number) {
    const kind = stationFor(id);
    if (!kind) return;
    const entity = kind === 'workbench' ? null : this.world.ensureEntity(x, y, z, kind) ?? null;
    this.screens.open(kind, entity, { x, y, z });
  }

  private onScreenClosed(pos: Pos | null) {
    // Inhalt kann sich geändert haben: Chunk als verändert markieren, damit er beim Entladen erhalten bleibt
    if (pos) this.world.markEntityChanged(pos.x, pos.y, pos.z);
    this.onUiChange?.();
  }

  /** Spiralförmig nach einem Landpunkt (Gras/Sand über Meer) suchen. */
  private findLandNear(): [number, number] {
    const t = new TerrainGenerator(this.seed);
    for (let r = 0; r < 400; r += 6) {
      for (let a = 0; a < Math.max(1, r / 3); a++) {
        const ang = (a / Math.max(1, r / 3)) * Math.PI * 2;
        const x = Math.round(Math.cos(ang) * r), z = Math.round(Math.sin(ang) * r);
        const c = t.columnInfo(x, z);
        if (c.height >= 45 && c.height < 70 && c.biome !== Biome.MOUNTAINS) return [x, z];
      }
    }
    return [0, 0];
  }

  private resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  start() {
    this.renderer.setAnimationLoop(() => this.frame());
  }

  get ready(): boolean { return this.spawned; }

  private frame() {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    const inp = this.input, p = this.player;

    // Spawn erst, wenn der Boden unter dem Spieler geladen ist
    this.chunks.update(p.pos[0], p.pos[2]);
    if (!this.spawned && this.world.isLoadedAt(this.spawnTarget[0], this.spawnTarget[1])
        && this.world.getChunk(Math.floor(this.spawnTarget[0] / 16), Math.floor(this.spawnTarget[1] / 16))!.opaque) {
      if (p.spawnAt(this.world, this.spawnTarget[0], this.spawnTarget[1])) {
        this.spawned = true;
        document.getElementById('loading')!.textContent = '';
      }
    }

    // Bei geöffnetem Bildschirm stehen Bewegung und Interaktion still
    if (inp.locked && this.spawned && !this.screens.isOpen) {
      if (inp.wasPressed('KeyE')) {
        this.screens.open('inventory');
      } else {
        p.yaw -= inp.mouseDX * 0.0022;
        p.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, p.pitch - inp.mouseDY * 0.0022));
        if (inp.wasPressed('KeyG')) p.flying = !p.flying;
        p.update(dt, {
          forward: (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0),
          strafe: (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0),
          jump: inp.down('Space'),
          sprint: inp.down('ShiftLeft') || inp.down('ShiftRight'),
          sneak: inp.down('KeyC'),
        }, this.world);
        this.interaction.update(dt, inp);
      }
    }
    inp.endFrame();

    tickBlockEntities(this.world, dt);
    this.screens.tick();
    this.hud.updateHotbar(this.inventory, this.interaction.selected);
    this.hud.setBreak(this.interaction.breakRatio);

    this.camera.position.set(p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]);
    this.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
    this.renderer.render(this.scene, this.camera);

    this.hud.tick(dt, () => {
      const s = this.chunks.stats, i = this.renderer.info;
      const mem = (performance as any).memory?.usedJSHeapSize;
      return [
        `XYZ ${p.pos.map((v) => v.toFixed(1)).join(' / ')}${p.flying ? '  [FLUG]' : ''}`,
        `Chunks geladen ${this.world.chunks.size} · Meshes ${s.meshed} · gen ${s.generating} · mesh ${s.meshing} · Warteschl. ${s.queued}`,
        `Draw Calls ${i.render.calls} · Dreiecke ${i.render.triangles} · Geometrien ${i.memory.geometries}`,
        mem ? `JS-Heap ${(mem / 1048576).toFixed(0)} MB` : '',
        `Ziel ${this.interaction.target ? BlockRegistry.get(this.world.getBlock(this.interaction.target.x, this.interaction.target.y, this.interaction.target.z)).name : '-'} · Seed "${this.seed}"`,
      ].filter(Boolean).join('\n');
    });
  }
}
