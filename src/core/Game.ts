import { setRenderOrigin } from './RenderOrigin';
import { KeyHelp } from '../ui/KeyHelp';
import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { BlockRegistry, dropKeys, TREE_WOOD } from '../blocks/BlockRegistry';
import { BlockType } from '../blocks/BlockTypes';
import { Hints } from '../gameplay/Hints';
import { AUTOSAVE_SECONDS, DEFAULT_VIEW_DISTANCE, FAR2_BLOCKS, GENERATOR_VERSION } from './Config';
import type { Backend, Persistence, Terrain } from './Backend';
import { columnBackend } from './ColumnBackend';
import { parseGameMode, type GameMode } from './GameMode';
import { playSfx } from '../audio/SoundFx';
import { worldRandom } from './Random';
import { TickClock, TICK_S } from './Ticks';
import { Animals, type AnimalKind } from '../entities/Animals';
import { Hostiles, type MonsterKind } from '../entities/Hostiles';
import { bedSpawnPoint, MORNING_TIME, parseBed, sleepBlocker, SLEEP_SAFE_RADIUS, type BedPos } from '../gameplay/Bed';
import { InputManager } from '../engine/InputManager';
import type { MoveInput } from '../player/Player';
import { InteractionSystem, HOTBAR_SIZE } from '../gameplay/InteractionSystem';
import { MAX_HEALTH, MAX_HUNGER, Survival } from '../gameplay/Survival';
import { ItemContainer, type Cursor } from '../inventory/ItemContainer';
import { hasItem, makeStack, type ItemStack } from '../items/Items';
import { armorSlotOf, damageAfterArmor, protectionOf } from '../gameplay/Armor';
import { ItemDrops } from '../entities/ItemDrops';
import { BreakParticles } from '../entities/Particles';
import { tileAverageColor } from '../blocks/TextureAtlas';
import type { LooseState, PlayerSave, SaveStore, WorldMeta } from '../persistence/SaveStore';
import { adjustFlySpeed, Player } from '../player/Player';
import { HUD } from '../ui/HUD';
import { ScreenController, type Pos } from '../ui/ScreenController';
import { createChunkMaterials } from '../world/ChunkMaterials';
import { DayCycle } from '../world/DayCycle';
import { tickBlockEntities, stationFor } from '../world/BlockEntities';
import type { World } from '../world/World';
import { attachStability, type Collapsed } from '../world/Stability';
import { FallingBlocks } from '../entities/FallingBlocks';

/** Hauptinventar (27) plus Hotbar (9). */
const INVENTORY_SIZE = 36;
/** Ab so viel Höhe (in Blöcken) fügt ein Sturz Schaden zu. */
const SAFE_FALL = 3;
/** Wie weit (in Blöcken) rund um den Startpunkt nach einer freien Stelle gesucht wird. */
const SPAWN_SEARCH_RADIUS = 24;

export class Game {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(75, 1, 0.05, 1000);
  readonly world: World;
  readonly player = new Player();
  readonly input: InputManager;
  readonly inventory = new ItemContainer(INVENTORY_SIZE);
  readonly cursor: Cursor = { stack: null };
  readonly interaction: InteractionSystem;
  readonly chunks: Terrain;
  readonly hud = new HUD(HOTBAR_SIZE);
  readonly keyHelp = new KeyHelp();
  readonly screens: ScreenController;
  readonly survival = new Survival();
  readonly day = new DayCycle();
  readonly animals: Animals;
  readonly hostiles: Hostiles;
  /** Friedlich: keine Gegner spawnen, auch im Überlebensmodus (Einstellung). */
  peaceful = false;
  /** Gegenstände in der Welt (abgebaute Blöcke, fallen gelassene Items). */
  readonly drops: ItemDrops;
  /** Eingestürzte Blöcke, die gerade fallen. */
  readonly falling: FallingBlocks;
  /** Bruchstücke beim Abbauen. */
  readonly fx: BreakParticles;
  /** Onboarding-Hinweise, die einmal erscheinen (F16). */
  readonly hints: Hints;
  /** Rüstung: Kopf, Brust, Beine, Füße. */
  readonly armor = new ItemContainer(4);
  /** Faktor auf die Mausbewegung (Einstellung). */
  mouseSensitivity = 1;
  /** Spielmodus der Welt; wird beim Laden festgelegt (siehe `enablePersistence`). */
  gameMode: GameMode = 'survival';
  /** Wird aufgerufen, wenn sich der Zustand von Bildschirm oder Maus-Sperre ändert (Overlay). */
  onUiChange: (() => void) | null = null;
  private materials = createChunkMaterials();
  private skyColor = new Color();
  private ambient = new AmbientLight(0xffffff, 0.5);
  private sun = new DirectionalLight(0xfff4e0, 1);
  private backend: Backend;
  private viewDistance = DEFAULT_VIEW_DISTANCE;
  private fallPeak = 0;
  private airborne = false;
  private spawned = false;
  private last = performance.now();
  /** Feste Ticks der Spiellogik (Phase 1c). */
  private clock = new TickClock();
  /** Bewegungsabsicht dieses Bildes; null, wenn Bewegung gerade nicht möglich ist (Menü, Inventar). */
  private moveIntent: MoveInput | null = null;
  private spawnTarget: [number, number] = [0, 0];
  /** Gespeicherte Stelle, an der das Spiel fortgesetzt wird (nur bis zum ersten Start). */
  private resumeTarget: [number, number] | null = null;
  /** Gespeicherte Stelle samt Höhe; null bei älteren Speicherständen. */
  private resumePos: [number, number, number] | null = null;
  private persistence: Persistence | null = null;
  private saveSoon: ReturnType<typeof setTimeout> | null = null;
  /** Bett, auf dem man nach dem Tod erscheint (null = am Spawnpunkt). */
  private bedSpawn: BedPos | null = null;
  /** Spielerstand, wie er beim letzten Speichern gesichert wurde (für den Autosave). */
  private savedSignature = '';

  /**
   * `worldId` bezeichnet die gespeicherte Welt, `seed` bestimmt das Gelände (siehe D7).
   * Ältere Welten nutzen die Welt-ID als Seed.
   */
  constructor(canvas: HTMLCanvasElement, readonly worldId: string, readonly seed: string, viewDistance = DEFAULT_VIEW_DISTANCE, backend: Backend = columnBackend(seed)) {
    this.backend = backend;
    this.world = backend.world;
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: !!backend.sight });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = this.skyColor;
    this.scene.add(this.ambient, this.sun);
    this.input = new InputManager(canvas);

    this.world.onLocked = () => this.hud.notify('Ein Bereich ist nicht lesbar und gesperrt. Dein Spielstand bleibt erhalten.');
    this.chunks = backend.terrain(this.scene, this.materials);
    this.setViewDistance(viewDistance);
    this.animals = new Animals(this.scene, this.world, (kind) => this.onAnimalKilled(kind));
    this.hostiles = new Hostiles(this.scene, this.world, {
      onHitPlayer: (n) => this.hurtPlayer(n),
      onKill: (kind) => this.onMonsterKilled(kind),
    });
    this.drops = new ItemDrops(this.scene, this.world);
    this.fx = new BreakParticles(this.scene);
    this.falling = new FallingBlocks(
      this.scene, this.world, (id) => tileAverageColor(BlockRegistry.get(id).tiles.side),
      (id, x, y, z) => this.dropDisplaced(id, x, y, z),
    );
    attachStability(this.world, (blocks) => this.onCollapse(blocks));
    this.hints = new Hints((text) => this.hud.notify(text), typeof localStorage !== 'undefined' ? localStorage : null);
    this.world.onCommand((cmd, applied) => {
      if (applied && cmd.kind === 'setBlock' && cmd.id === BlockType.WORKBENCH) this.hints.show('workbench');
    });
    this.interaction = new InteractionSystem(this.world, this.player, this.scene, this.inventory, {
      onSelect: () => {},
      onStation: (id, x, y, z) => this.openStation(id, x, y, z),
      onBed: (x, y, z) => this.onBed(x, y, z),
      onBroken: (x, y, z, id, drops) => this.onBroken(x, y, z, id, drops),
      onEat: (points) => this.eat(points),
      notify: (text) => this.hud.notify(text),
    }, this.animals, this.hostiles);
    this.screens = new ScreenController({
      inventory: this.inventory,
      cursor: this.cursor,
      armor: this.armor,
      onOpenChange: (open) => {
        if (open && document.pointerLockElement) document.exitPointerLock();
        this.onUiChange?.();
      },
      onClose: (pos) => this.onScreenClosed(pos),
      creative: () => this.gameMode === 'creative',
      lock: () => this.input.lock(),
      commit: (pos, changes) => {
        for (const c of changes) this.world.applyCommand({ kind: 'setSlot', x: pos.x, y: pos.y, z: pos.z, slot: c.slot, stack: c.stack });
      },
    });

    this.spawnTarget = backend.findSpawn();
    this.player.pos = [this.spawnTarget[0] + 0.5, backend.startY(...this.spawnTarget), this.spawnTarget[1] + 0.5];
    this.player.snap();
    this.fallPeak = this.player.pos[1];

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.applyAtmosphere();
  }

  /**
   * Schaltet die Speicherung dieser Welt ein: lädt veränderte Chunks, Spielerstand und Tageszeit,
   * danach speichert das Spiel automatisch. Muss vor `start()` aufgerufen werden.
   * `requested` ist der Modus für eine neue Welt; eine gespeicherte Welt behält ihren Modus.
   */
  async enablePersistence(store: SaveStore, requested: GameMode = 'survival', name = this.worldId): Promise<WorldMeta | null> {
    const p = this.backend.persistence(store, this.worldId, { seed: this.seed, name });
    p.looseProvider = () => {
      // Was im Craftingraster oder am Mauszeiger hängt, liegt nach dem Neuladen beim Spieler
      const [x, y, z] = this.player.pos;
      const held = this.screens.heldStacks().map((stack) => ({ stack, x, y: y + 1, z, age: 0 }));
      return { falling: this.falling.snapshot(), drops: [...this.drops.snapshot(), ...held] };
    };
    const meta = await p.load();
    // Erst jetzt: Nach einem fehlgeschlagenen Laden darf nichts gespeichert werden, sonst wäre der Stand weg (B19)
    this.persistence = p;
    this.setGameMode(meta ? parseGameMode(meta.gameMode) : requested);
    if (meta) this.applyMeta(meta);
    else if (p.orphanedLoose) this.restoreLoose(p.orphanedLoose);
    setInterval(() => this.autosaveTick(), AUTOSAVE_SECONDS * 1000);
    const leave = () => {
      // Synchron sichern, bevor die Seite verschwindet; IndexedDB-Schreibvorgänge brechen dabei ab
      if (this.persistence && this.spawned) this.persistence.backupSync(this.playerSnapshot());
      void this.save();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) leave();
    });
    window.addEventListener('pagehide', leave);
    return meta;
  }

  /** Spielerstand, wie er gespeichert wird. */
  private playerSnapshot(): PlayerSave {
    const pl = this.player;
    return {
      x: pl.pos[0],
      y: pl.pos[1],
      z: pl.pos[2],
      yaw: pl.yaw,
      pitch: pl.pitch,
      health: this.survival.health,
      hunger: this.survival.hunger,
      inventory: this.inventory.slots.map((s) => (s ? { ...s } : null)),
      bed: this.bedSpawn,
      armor: this.armor.slots.map((s) => (s ? { ...s } : null)),
    };
  }

  /** Speichert nur, wenn sich seit dem letzten Speichern etwas geändert hat (Welt oder Spielerstand). */
  private autosaveTick(): void {
    if (!this.persistence || !this.spawned) return;
    const player = this.playerSnapshot();
    const signature = this.saveSignature(player);
    if (signature === this.savedSignature && !this.world.hasDirty()) return;
    void this.save();
  }

  /** Ändert sich, sobald Spieler, fallende Blöcke oder Gegenstände sich ändern (ohne deren Alter). */
  private saveSignature(player: PlayerSave): string {
    const drops = this.drops.snapshot().map((d) => [d.stack, d.x, d.y, d.z]);
    return JSON.stringify([player, this.falling.snapshot(), drops]);
  }

  /** Speichert veränderte Chunks, Block-Entities, Inventar und Spielerstand. Fehler werden gemeldet, das Spiel läuft weiter. */
  save(): Promise<void> {
    // Vor dem ersten Spawn ist die Position noch nicht sinnvoll: nichts überschreiben
    if (!this.persistence || !this.spawned) return Promise.resolve();
    const player = this.playerSnapshot();
    this.savedSignature = this.saveSignature(player);
    return this.persistence.save(player, this.day.time, this.gameMode).catch(() => this.hud.notify('Speichern fehlgeschlagen'));
  }

  /** Setzt den Spielmodus und gibt ihn an Überleben und Interaktion weiter. */
  setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    this.survival.creative = mode === 'creative';
    this.interaction.creative = mode === 'creative';
  }

  /** Übernimmt Spielerstand und Tageszeit aus einem Speicherstand. */
  private applyMeta(meta: WorldMeta): void {
    const pl = meta.player;
    if (pl) {
      this.resumeTarget = [Math.floor(pl.x), Math.floor(pl.z)];
      this.resumePos = pl.y === undefined ? null : [pl.x, pl.y, pl.z];
      this.player.pos = [pl.x, pl.y ?? this.backend.startY(pl.x, pl.z), pl.z];
      this.player.snap();
      this.player.yaw = pl.yaw;
      this.player.pitch = pl.pitch;
      this.survival.health = Math.max(0, Math.min(MAX_HEALTH, pl.health));
      this.survival.hunger = Math.max(0, Math.min(MAX_HUNGER, pl.hunger));
      pl.inventory.slice(0, this.inventory.size).forEach((s, i) => {
        if (s && hasItem(s.key)) this.inventory.set(i, { ...s });
      });
      this.fallPeak = this.player.pos[1];
      this.bedSpawn = parseBed(pl.bed);
      pl.armor?.slice(0, this.armor.size).forEach((s, i) => {
        if (s && armorSlotOf(s.key) === i) this.armor.set(i, { ...s });
      });
    }
    this.day.time = meta.dayTime;
    if (meta.loose) this.restoreLoose(meta.loose);
    if (meta.generatorVersion !== GENERATOR_VERSION) {
      this.hud.notify('Welt aus einer älteren Generatorversion: neue Bereiche entstehen mit dem aktuellen Generator');
    }
  }

  private restoreLoose(loose: LooseState): void {
    this.falling.restore(loose.falling);
    this.drops.restore(loose.drops);
  }

  /** Kurz nach der letzten Änderung speichern, ohne auf den nächsten Autosave zu warten. */
  saveShortly(): void {
    if (this.saveSoon) return;
    this.saveSoon = setTimeout(() => {
      this.saveSoon = null;
      void this.save();
    }, 500);
  }

  setViewDistance(r: number) {
    this.viewDistance = r;
    this.chunks.setViewDistance(r);
    this.camera.far = this.backend.sight ? this.backend.sight * 1.5 : FAR2_BLOCKS + 200;
    this.camera.updateProjectionMatrix();
  }

  private openStation(id: number, x: number, y: number, z: number) {
    const kind = stationFor(id);
    if (!kind) return;
    if (kind !== 'workbench') this.world.applyCommand({ kind: 'ensureEntity', x, y, z, entity: kind });
    const entity = kind === 'workbench' ? null : this.world.entityAt(x, y, z) ?? null;
    this.screens.open(kind, entity, { x, y, z });
  }

  private onScreenClosed(pos: Pos | null) {
    // Inhalt kann sich geändert haben: Chunk als verändert markieren, damit er beim Entladen erhalten bleibt
    if (pos) this.world.markEntityChanged(pos.x, pos.y, pos.z);
    this.onUiChange?.();
  }

  /** Rechtsklick mit Essen: stillt den Hunger. false, wenn man schon satt ist. */
  private eat(points: number): boolean {
    if (this.survival.eat(points)) return true;
    this.hud.notify('Du bist satt');
    return false;
  }

  /** Tiere geben rohes Fleisch, je nach Art zusätzlich Wolle, Leder oder Federn. */
  private onAnimalKilled(kind: AnimalKind): void {
    const rnd = (min: number, max: number) => worldRandom.loot.int(min, max);
    const meat: Record<AnimalKind, [number, number]> = { pig: [1, 3], sheep: [1, 3], cow: [2, 4], chicken: [1, 1], rabbit: [1, 1] };
    this.giveDrop('voxel:raw_meat', rnd(...meat[kind]));
    if (kind === 'sheep') this.giveDrop('voxel:wool', rnd(1, 2));
    if (kind === 'cow') this.giveDrop('voxel:leather', rnd(0, 2));
    if (kind === 'rabbit') this.giveDrop('voxel:leather', rnd(0, 1));
    if (kind === 'chicken') this.giveDrop('voxel:feather', rnd(0, 2));
  }

  /** Gegner geben Material: Spinne Faden, Skelett Knochen, Schleim Schleimkugeln. */
  private onMonsterKilled(kind: MonsterKind): void {
    const rnd = (min: number, max: number) => worldRandom.loot.int(min, max);
    if (kind === 'spider') this.giveDrop('voxel:string', rnd(0, 2));
    if (kind === 'skeleton') this.giveDrop('voxel:bone', rnd(0, 2));
    if (kind === 'slime') this.giveDrop('voxel:slime_ball', rnd(0, 2));
  }

  private giveDrop(key: string, count: number): void {
    if (count <= 0) return;
    if (this.inventory.add(makeStack(key, count))) this.hud.notify('Inventar voll');
  }

  /** Abgebauter Block: Bruchstücke fliegen auf, die Items fallen in die Welt. */
  /** Eingestürzte Blöcke fallen als physische Blöcke. Sie sind bereits aus dem Gitter entfernt. */
  private onCollapse(blocks: Collapsed[]): void {
    let bursts = 0;
    for (const b of blocks) {
      this.falling.spawn(b.id, b.x, b.y, b.z);
      if (bursts < 20) {
        this.fx.burst(b.x + 0.5, b.y + 0.5, b.z + 0.5, tileAverageColor(BlockRegistry.get(b.id).tiles.side), 6);
        bursts++;
      }
    }
  }

  /** Ein Block, den ein fallender Block beim Landen ersetzt, fällt als Item in die Welt (Phase 0, B4). */
  private dropDisplaced(id: number, x: number, y: number, z: number): void {
    for (const key of dropKeys(id)) this.drops.spawn(makeStack(key, 1), x + 0.5, y + 0.5, z + 0.5, [0, 1, 0], 0.5);
  }

  private onBroken(x: number, y: number, z: number, id: number, drops: ItemStack[]): void {
    if (TREE_WOOD.has(id)) this.hints.show('wood');
    if (id === BlockType.STONE) this.hints.show('stone');
    if (id === BlockType.IRON_ORE) this.hints.show('iron');
    this.fx.burst(x + 0.5, y + 0.5, z + 0.5, tileAverageColor(BlockRegistry.get(id).tiles.side), 12);
    for (const d of drops) {
      this.drops.spawn(d, x + 0.25 + worldRandom.mining.next() * 0.5, y + 0.3, z + 0.25 + worldRandom.mining.next() * 0.5, [0, 1.5, 0], 0.5);
    }
  }

  /** Q: einen Gegenstand aus der gewählten Hotbar-Zelle fallen lassen, in Blickrichtung. */
  private dropHeld(): void {
    const sel = this.interaction.selected;
    const s = this.inventory.get(sel);
    if (!s) return;
    const p = this.player;
    const cp = Math.cos(p.pitch);
    const dir: [number, number, number] = [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp];
    this.inventory.consume(sel, 1);
    this.drops.spawn({ ...s, count: 1 }, p.pos[0], p.pos[1] + p.eyeHeight - 0.3, p.pos[2],
      [dir[0] * 4, dir[1] * 4 + 1, dir[2] * 4], 1.2);
  }

  /** Schaden für den Spieler: Rüstung mindert ihn, dann Treffer-Geräusch und rotes Aufblinken. */
  private hurtPlayer(amount: number): void {
    const reduced = damageAfterArmor(amount, protectionOf(this.armor.slots));
    if (this.survival.damage(reduced)) {
      playSfx('hurt');
      this.hud.flashHurt();
    }
  }

  /**
   * Rechtsklick auf ein Bett: setzt den Respawnpunkt. Nachts und ohne Gegner in der Nähe wird geschlafen,
   * die Zeit springt dann zum Morgen.
   */
  private onBed(x: number, y: number, z: number): void {
    this.bedSpawn = [x, y, z];
    const p = this.player.pos;
    const blocker = sleepBlocker(this.day.daylight, this.hostiles.nearby(p[0], p[2], SLEEP_SAFE_RADIUS));
    if (blocker) {
      this.hud.notify(`Respawnpunkt gesetzt · ${blocker}`);
    } else {
      this.day.time = MORNING_TIME;
      this.hud.notify('Du hast geschlafen – ein neuer Morgen');
    }
  }

  /**
   * Sucht einen Spawnpunkt rund um (sx, sz): zuerst eine freie Stelle, im zweiten Durchlauf
   * irgendeinen begehbaren Untergrund. Ringe werden von innen nach außen durchsucht. Ist ein
   * Feld noch nicht geladen, wird gewartet, damit nicht eine schlechtere Stelle gewählt wird.
   */
  private findSpawnSpot(p: Player, sx: number, sz: number): boolean {
    for (const strict of [true, false]) {
      for (let r = 0; r <= SPAWN_SEARCH_RADIUS; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            const x = sx + dx, z = sz + dz;
            if (!this.world.isLoadedAt(x, z, p.pos[1])) return false;
            if (p.spawnAt(this.world, x, z, strict)) return true;
          }
        }
      }
    }
    return false;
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

  /** Himmelsfarbe, Nebel, Tageslicht und Sonne nach der Tageszeit. */
  private applyAtmosphere() {
    const [r, g, b] = this.day.skyColor;
    this.skyColor.setRGB(r, g, b, SRGBColorSpace);
    const [near, far] = this.chunks.fog();
    this.skyColor.multiplyScalar(this.chunks.dim(this.player.pos[1]));
    const fogColor: [number, number, number] = [this.skyColor.r, this.skyColor.g, this.skyColor.b];
    this.materials.setFog(fogColor, near, far);
    this.chunks.setFog(fogColor, near, far);
    this.materials.setDaylight(this.day.skyLightFactor);
    const daylight = this.day.daylight;
    this.ambient.intensity = 0.25 + 0.55 * daylight;
    this.sun.intensity = 0.9 * daylight;
    this.sun.position.set(40, Math.max(0.2, this.day.sunHeight) * 90, 25);
  }

  /** Fallschaden: ab vier Blöcken Fallhöhe, ein Herz je Block darüber. */
  private trackFall() {
    const p = this.player;
    if (p.onGround || p.flying || p.inWater) {
      if (this.airborne && p.onGround) {
        const dmg = Math.ceil(this.fallPeak - p.pos[1] - SAFE_FALL);
        if (dmg > 0) this.hurtPlayer(dmg);
      }
      this.airborne = false;
      this.fallPeak = p.pos[1];
    } else {
      this.airborne = true;
      this.fallPeak = Math.max(this.fallPeak, p.pos[1]);
    }
  }

  /** Nach dem Tod: Neustart am Spawnpunkt mit vollen Werten. Das Inventar bleibt. */
  private respawn() {
    // Am Bett, wenn es noch steht und sein Chunk geladen ist
    const bed = bedSpawnPoint(this.bedSpawn, (x, y, z) => this.world.getBlock(x, y, z));
    this.survival.reset();
    this.hostiles.clear();
    this.airborne = false;
    if (bed) {
      this.player.pos = bed;
      this.player.snap();
      this.player.vel = [0, 0, 0];
      this.fallPeak = bed[1];
      this.hud.notify('Du bist gestorben – Neustart am Bett');
      return;
    }
    // Ohne Bett wie beim Spielstart: Spieler über den Spawnpunkt setzen und die Spawn-Suche
    // erneut laufen lassen. Sie setzt ihn auf den Boden. Hier direkt auf Höhe 90 zu stehen
    // würde den Spieler aus der Luft fallen lassen und sofort wieder töten.
    this.player.pos = [this.spawnTarget[0] + 0.5, this.backend.startY(...this.spawnTarget), this.spawnTarget[1] + 0.5];
    this.player.snap();
    this.player.vel = [0, 0, 0];
    this.fallPeak = this.player.pos[1];
    this.spawned = false;
    this.hud.notify('Du bist gestorben – Neustart am Spawnpunkt');
  }

  /** Ein Tick der Spiellogik. Tageszeit, Überleben und fallende Blöcke nur nach dem Spawn, Öfen immer. */
  private simulateTick(): void {
    const p = this.player;
    if (this.spawned) {
      p.beginTick();
      if (this.moveIntent) p.update(TICK_S, this.moveIntent, this.world);
      this.interaction.tick(TICK_S);
      const m = this.moveIntent;
      const sprinting = p.moving && !!m && m.forward > 0 && m.sprint;
      this.day.advance(TICK_S);
      this.survival.tick(TICK_S, p.moving, sprinting);
      if (this.day.daylight < 0.25) this.hints.show('night');
      if (this.survival.hunger < 8) this.hints.show('hunger');
      this.trackFall();
      this.falling.update(TICK_S);
      this.animals.update(TICK_S, this.player.pos[0], this.player.pos[2], this.viewDistance, this.player.pos[1]);
      this.drops.update(TICK_S, this.player.pos[0], this.player.pos[1], this.player.pos[2], this.inventory);
      this.hostiles.update(TICK_S, this.player.pos[0], this.player.pos[1], this.player.pos[2], this.viewDistance, this.day.daylight, this.gameMode === 'survival' && !this.peaceful);
      if (this.survival.dead) this.respawn();
    }
    tickBlockEntities(this.world, TICK_S);
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    const inp = this.input, p = this.player;

    // Spawn erst, wenn der Boden unter dem Spieler geladen ist
    this.chunks.update(p.pos[0], p.pos[1], p.pos[2]);
    const [sx, sz] = this.resumeTarget ?? this.spawnTarget;
    if (!this.spawned && this.chunks.readyAt(sx, p.pos[1], sz)) {
      const resumed = this.resumePos !== null && p.resumeAt(this.world, ...this.resumePos);
      this.resumePos = null;
      if (resumed || this.findSpawnSpot(p, sx, sz)) {
        this.spawned = true;
        this.resumeTarget = null;
        this.fallPeak = p.pos[1];
        document.getElementById('loading')!.textContent = '';
      } else if (this.resumeTarget) {
        this.resumeTarget = null; // gespeicherte Stelle ist nicht begehbar: am Spawnpunkt beginnen
      }
    }

    // Bei geöffnetem Bildschirm stehen Bewegung und Interaktion still
    const active = inp.locked && this.spawned && !this.screens.isOpen;
    this.moveIntent = null;
    if (!active) {
      p.moving = false;
      this.interaction.release();
    }
    if (active) {
      if (inp.wasPressed('KeyE')) {
        this.screens.open('inventory');
      } else {
        if (inp.wasPressed('KeyH')) this.keyHelp.toggle();
        if (inp.wasPressed('KeyV')) { const style = this.chunks.nextViewStyle?.(); if (style) this.hud.notify(style); }
        if (inp.wasPressed('KeyB')) { const detail = this.chunks.nextViewDetail?.(); if (detail) this.hud.notify(detail); }
        const sens = 0.0022 * this.mouseSensitivity;
        p.yaw -= inp.mouseDX * sens;
        p.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, p.pitch - inp.mouseDY * sens));
        if (inp.wasPressed('KeyG')) p.flying = !p.flying;
        // Im Flugmodus steuert das Mausrad die Geschwindigkeit, nicht die Hotbar
        if (p.flying) {
          const w = inp.takeWheel();
          if (w) p.flySpeed = adjustFlySpeed(p.flySpeed, w);
        }
        if (inp.wasPressed('KeyQ')) this.dropHeld();
        // Die Bewegung wird pro Tick ausgeführt (simulateTick); hier nur die Absicht festhalten
        this.moveIntent = {
          forward: (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0),
          strafe: (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0),
          jump: inp.down('Space'),
          sprint: inp.down('ShiftLeft') || inp.down('ShiftRight'),
          sneak: inp.down('KeyC'),
        };
        this.interaction.update(dt, inp);
      }
    }
    inp.endFrame();
    // Bezugspunkt für die Darstellung ist der Spieler: alles, was gezeichnet wird, liegt relativ dazu
    // Darstellung zwischen den Ticks: Kamera und Bezugspunkt folgen der interpolierten Position
    const rp = p.renderPos(this.clock.alpha);
    setRenderOrigin(rp[0], rp[2]);
    this.chunks.placeMeshes();

    // Solange das Menü offen ist (Maus nicht gefangen, kein Inventar), steht die Welt still
    const paused = !inp.locked && !this.screens.isOpen;
    // Spiellogik läuft mit festen Ticks (20 pro Sekunde, siehe Ticks.ts). Körper und Effekte bewegen sich
    // weiterhin pro Bild, bis es Interpolation gibt.
    const ticks = paused ? (this.clock.reset(), 0) : this.clock.advance(dt);
    for (let i = 0; i < ticks; i++) this.simulateTick();
    if (this.spawned && !paused) {
      this.fx.update(dt);
    }
    if (this.spawned) {
      const alpha = this.clock.alpha;
      this.animals.render(alpha);
      this.drops.render(alpha);
      this.hostiles.render(alpha);
    }
    this.applyAtmosphere();
    this.screens.tick();
    this.hud.updateHotbar(this.inventory, this.interaction.selected);
    this.hud.setBreak(this.interaction.breakRatio);
    this.hud.setStats(this.survival.health, this.survival.hunger);

    this.camera.position.set(0, rp[1] + p.eyeHeight, 0);
    this.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
    this.renderer.render(this.scene, this.camera);

    this.hud.tick(dt, () => {
      const s = this.chunks.stats, i = this.renderer.info;
      const mem = (performance as any).memory?.usedJSHeapSize;
      return [
        `XYZ ${p.pos.map((v) => v.toFixed(1)).join(' / ')}${p.flying ? `  [FLUG × ${p.flySpeed.toFixed(2)}]` : ''}`,
        `Chunks · Meshes ${s.meshed} · gen ${s.generating} · mesh ${s.meshing} · Warteschl. ${s.queued}`,
        `Draw Calls ${i.render.calls} · Dreiecke ${i.render.triangles} · Geometrien ${i.memory.geometries}`,
        mem ? `JS-Heap ${(mem / 1048576).toFixed(0)} MB` : '',
        `Tageszeit ${this.day.label} · Tiere ${this.animals.list.length} · Gegner ${this.hostiles.list.length}`,
        `Ziel ${this.interaction.target ? BlockRegistry.get(this.world.getBlock(this.interaction.target.x, this.interaction.target.y, this.interaction.target.z)).name : '-'} · Seed "${this.seed}"`,
      ].filter(Boolean).join('\n');
    });
  }
}
