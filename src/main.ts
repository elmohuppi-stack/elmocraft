import { Game } from './core/Game';
import { DEFAULT_VIEW_DISTANCE } from './core/Config';
import { parseGameMode, type GameMode } from './core/GameMode';
import { loadSettings, saveSettings, SETTINGS_LIMITS, type Settings } from './core/Settings';
import { AmbientMusic } from './audio/AmbientMusic';
import { resumeAudio } from './audio/audioContext';
import { setSfxEnabled } from './audio/SoundFx';
import { createSaveStore } from './persistence/IndexedDbStore';
import { cubeBackend } from './cubes/backend';
import { CubeWorld } from './cubes/CubeWorld';
import { exportCubeWorld, importCubeWorld } from './cubes/archive';
import { DEFAULT_SIZE, FORMER_DEFAULT_SIZE, FORMS, parseShape, SIZES } from './cubes/form';
import { readLast, shapeOfId, worldId as cubeWorldId, writeLast } from './cubes/save';
import { createCubeStore, MemoryCubeStore, type CubeSaves } from './cubes/store';
import type { WorldShape } from './cubes/form';
import { seedToNumber } from './world/WorldSeed';
import type { SaveStore, WorldSummary } from './persistence/SaveStore';
import { configureWorld, Torus, Unbounded, WORLD_BLOCKS } from './world/Torus';
import { parseWorldSize, WORLD_SIZE_PRESETS } from './world/WorldSize';
import { makeWorldId } from './persistence/WorldIdentity';
import { exportWorld, importWorld } from './persistence/WorldArchive';
import { acquireWorldLock, isWorldOpen, releaseWorldLock } from './persistence/WorldLock';
import { runKernCheck } from './kern/kernCheck';

const params = new URLSearchParams(location.search);
/**
 * Das Spiel läuft auf der Würfelwelt (cubes/); eine Welt ist dort Seed, Form und Größe. Die frühere flache Welt
 * bleibt mit `?alt=1` erreichbar, auch über alte Links mit `?world=…`.
 */
const linked = params.get('world');
const cubes = params.get('alt') !== '1' && !(linked && !shapeOfId(linked) && params.get('cubes') !== '1');
// Ohne Angaben öffnet sich die zuletzt besuchte Würfelwelt
const last = cubes && !['seed', 'form', 'size'].some((n) => params.has(n)) ? readLast() : null;
// Versuch „hohe Berge“: eigene Welt nur im Arbeitsspeicher, damit gespeicherte Welten unberührt bleiben
const tall = cubes && params.get('berge') === '1';
const cubeStore = !cubes ? null : tall ? { store: new MemoryCubeStore(), persistent: false } : await createCubeStore();

/** Welche Würfelwelt gemeint ist: aus der Welt-ID, sonst aus Seed, Form und Größe (D7). */
async function pickCubeWorld(store: CubeSaves) {
  const given = [linked, last?.id].find((id) => id && shapeOfId(id));
  if (given) {
    const id = shapeOfId(given)!;
    const meta = await store.readMeta(given).catch(() => null);
    // Seed und Name der gespeicherten Welt gehen vor, damit sie nach dem Öffnen so heißt wie vorher (B15)
    const seed = meta?.seed ?? params.get('seed') ?? last?.seed ?? 'voxel';
    return { worldId: given, seed, name: meta?.name ?? params.get('name') ?? seed, shape: { ...parseShape(id.form, id.size), seed: id.seed } };
  }
  const seed = params.get('seed') ?? last?.seed ?? params.get('world') ?? 'voxel';
  const form = params.get('form') ?? last?.form ?? null;
  const size = params.get('size') ?? last?.size ?? null;
  let shape = { ...parseShape(form, size), seed: BigInt(seedToNumber(seed)) };
  // Ein Link ohne Größe meint weiter die Welt, die unter der früheren Standardgröße gespeichert wurde
  if (!size) {
    const former = { ...shape, sizeX: FORMER_DEFAULT_SIZE, sizeZ: FORMER_DEFAULT_SIZE };
    if (await store.readMeta(cubeWorldId(former)).catch(() => null)) shape = former;
  }
  const meta = await store.readMeta(cubeWorldId(shape)).catch(() => null);
  return { worldId: cubeWorldId(shape), seed, name: meta?.name ?? params.get('name') ?? seed, shape };
}

const picked: { worldId: string; seed: string; name: string; shape: WorldShape } | null = cubeStore ? await pickCubeWorld(cubeStore.store) : null;
if (tall && picked) {
  picked.shape = { ...picked.shape, tall: true };
  picked.worldId = cubeWorldId(picked.shape, 'berge');
  picked.name = 'Versuch hohe Berge';
}
// Welt-ID und Seed sind getrennt (D7). Ältere Links mit ?seed=… meinen Welt-ID und Seed zugleich.
const seed = picked?.seed ?? params.get('seed') ?? params.get('world') ?? 'voxel';
const shape = picked?.shape ?? null;
const worldId = picked?.worldId ?? params.get('world') ?? params.get('seed') ?? 'voxel';
const worldName = picked?.name ?? params.get('name') ?? worldId;
if (shape && !tall) writeLast({ seed, form: shape.form, size: `${shape.sizeX}x${shape.sizeZ}`, id: worldId });
/** Modus für eine neue Welt (?mode=creative); eine gespeicherte Welt behält ihren Modus. */
const requestedMode = parseGameMode(params.get('mode') ?? (tall ? 'creative' : null));
const urlRd = Number(params.get('rd')) || 0;
const settings: Settings = loadSettings();
const rd = urlRd
  ? Math.max(SETTINGS_LIMITS.viewDistance.min, Math.min(SETTINGS_LIMITS.viewDistance.max, urlRd))
  : settings.viewDistance || DEFAULT_VIEW_DISTANCE;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const overlay = $('overlay');
const menu = $('menu');
// Größe einer neuen Welt aus der URL; eine gespeicherte Welt behält ihren Umfang
const newSize = cubes ? null : parseWorldSize(params.get('size'));
if (newSize) configureWorld(new Torus(newSize.sizeX, newSize.sizeZ));
if (cubes) configureWorld(new Unbounded());
const game = shape
  ? new Game(canvas, worldId, seed, rd, await cubeBackend(shape))
  : new Game(canvas, worldId, seed, rd);
if (game.world instanceof CubeWorld) game.world.onChanged = () => game.saveShortly();
// Nur im Entwicklungsserver und im Test-Build (`vite build --mode e2e`): Zugriff zum Testen, nie im ausgelieferten Build
const testAccess = import.meta.env.DEV || import.meta.env.MODE === 'e2e';
if (testAccess) (window as unknown as { game: Game }).game = game;
// Schritt 0 (RICHTUNG): Probe des Rust-Kerns im Worker, nur für Tests (siehe e2e/kern.e2e.ts).
if (testAccess) {
  runKernCheck()
    .then((r) => { (window as unknown as { kernCheck: unknown }).kernCheck = r; })
    .catch((err) => { (window as unknown as { kernCheck: unknown }).kernCheck = { error: String(err) }; });
}

// Das Menü erscheint, wenn weder die Maus gefangen ist noch ein Bildschirm offen ist
// Untermenüs: Hauptansicht mit Kacheln, jede Kachel öffnet eine eigene Ansicht
const showView = (name: string) => {
  document.querySelectorAll<HTMLElement>('#menu .view').forEach((v) => v.classList.toggle('on', v.dataset.view === name));
};
document.querySelectorAll<HTMLElement>('#menu [data-go]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.go!)));
const syncOverlay = () => {
  const hidden = game.input.locked || game.screens.isOpen;
  overlay.style.display = hidden ? 'none' : 'flex';
  if (hidden) showView('main'); // beim nächsten Öffnen beginnt das Menü wieder oben
};
/** Die Welt ist in einem anderen Tab offen: hier wird nicht gespielt (B11). */
let blocked = false;
let storagePersistRequested = false;
const play = () => {
  if (blocked) return;
  // Bittet den Browser, den Speicher nicht von sich aus zu löschen; einmal, bei einer Eingabe
  if (!storagePersistRequested) {
    storagePersistRequested = true;
    void navigator.storage?.persist?.();
  }
  game.input.lock();
};
overlay.addEventListener('click', play); // Klick außerhalb des Menüs startet das Spiel
menu.addEventListener('click', (e) => e.stopPropagation()); // Klicks im Menü nicht
game.input.onLockChange = syncOverlay;
game.onUiChange = syncOverlay;
$('play').addEventListener('click', play);
const MODE_LABEL: Record<GameMode, string> = { survival: 'Überleben', creative: 'Kreativ' };
/** false ohne IndexedDB: Das steht dauerhaft im Menü, der Hinweis beim Start ist längst weg (B16). */
let keeps = true;
const showWorldLabel = () => { $('curworld').textContent = `„${worldName}“ · ${MODE_LABEL[game.gameMode]}${keeps ? '' : ' · wird nicht gespeichert!'}`; };
showWorldLabel();

// Hintergrundmusik: M schaltet, der Schalter im Menü ebenso
const music = new AmbientMusic();
const musicBtn = $<HTMLButtonElement>('musicbtn');
const syncMusic = (on: boolean) => { musicBtn.textContent = `Musik: ${on ? 'an' : 'aus'}`; };
music.onChange = (on) => {
  syncMusic(on);
  game.hud.notify(`Musik ${on ? 'an' : 'aus'}`);
};
syncMusic(music.enabled);
musicBtn.addEventListener('click', () => music.toggle());
window.addEventListener('keydown', (e) => {
  if (isTyping(e) || e.repeat) return;
  if (e.code === 'KeyM') music.toggle();
  if (e.code === 'F3') {
    e.preventDefault();
    settings.debug = !settings.debug;
    debugInput.checked = settings.debug;
    apply();
  }
  if (e.code === 'Escape' && overlay.style.display !== 'none') showView('main');
});

// Browser erlauben Ton erst nach einer Eingabe; die Musik startet bei der ersten Eingabe.
const unlockAudio = () => {
  resumeAudio();
  music.unlock();
};
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

/** Eingabe in einem Textfeld soll keine Spielaktionen auslösen. */
function isTyping(e: KeyboardEvent): boolean {
  return e.target instanceof HTMLInputElement;
}

/** Lädt die Seite mit einem anderen Seed; die Sichtweite aus der URL bleibt erhalten. */
interface WorldTarget {
  id: string;
  seed: string;
  name: string;
}

function openWorld(target: WorldTarget, mode: GameMode = 'survival', size?: string): void {
  if (target.id === worldId) return play();
  const u = new URL(location.href);
  if (cubes) {
    // Form und Größe stecken in der Welt-ID
    const known = shapeOfId(target.id)!;
    u.searchParams.set('form', known.form);
    size = known.size;
  }
  u.searchParams.set('world', target.id);
  u.searchParams.set('seed', target.seed);
  u.searchParams.set('name', target.name);
  if (mode === 'creative') u.searchParams.set('mode', 'creative');
  else u.searchParams.delete('mode');
  if (size) u.searchParams.set('size', size);
  else u.searchParams.delete('size');
  location.href = u.toString();
}

// Presets: feste Vorschläge für Welten
document.querySelectorAll<HTMLButtonElement>('#seeds button').forEach((b) => {
  const s = b.dataset.seed!;
  b.classList.toggle('cur', s === (cubes ? seed : worldId));
  b.addEventListener('click', () => openWorld({ id: s, seed: s, name: s }));
});

// Neue Welt: Name (Anzeige) und Seed (Gelände) getrennt; leer = Zufall
const nameInput = $<HTMLInputElement>('nameinput');
const seedInput = $<HTMLInputElement>('seedinput');
const randomSeed = () => `welt-${Math.random().toString(36).slice(2, 8)}`;
const creativeInput = $<HTMLInputElement>('newcreative');
creativeInput.checked = requestedMode === 'creative';
const sizeSelect = $<HTMLSelectElement>('newsize');
let formSelect: HTMLSelectElement | null = null;
if (shape) {
  sizeSelect.innerHTML = SIZES.map((n) => `<option value="${n}x${n}">${n.toLocaleString('de')} Blöcke</option>`).join('');
  sizeSelect.value = `${DEFAULT_SIZE}x${DEFAULT_SIZE}`;
  // Die Vorschläge beschreiben das Gelände der alten flachen Welten
  for (const el of [$('seeds'), $('seeds').previousElementSibling as HTMLElement]) el.hidden = true;
  const label = document.createElement('label');
  label.className = 'set';
  label.append('Form ');
  formSelect = document.createElement('select');
  formSelect.id = 'newform';
  for (const f of FORMS) formSelect.add(new Option(f.label, f.id, false, f.id === shape.form));
  label.append(formSelect);
  sizeSelect.closest('label')!.before(label);
} else {
  sizeSelect.innerHTML = WORLD_SIZE_PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
  sizeSelect.value = parseWorldSize(params.get('size'))
    ? `${newSize!.sizeX}x${newSize!.sizeZ}` : `${WORLD_BLOCKS}x${WORLD_BLOCKS}`;
}
$('randseed').addEventListener('click', () => { seedInput.value = randomSeed(); });
$('newworld').addEventListener('submit', (e) => {
  e.preventDefault();
  const seedValue = seedInput.value.trim().slice(0, 32) || randomSeed();
  const name = nameInput.value.trim().slice(0, 32) || seedValue;
  // Jede neue Welt bekommt eine eigene ID, auch bei gleichem Seed (B14)
  const id = cubes
    ? cubeWorldId({ seed: BigInt(seedToNumber(seedValue)), ...parseShape(formSelect!.value, sizeSelect.value) }, makeWorldId(name))
    : makeWorldId(name);
  openWorld({ id, seed: seedValue, name }, creativeInput.checked ? 'creative' : 'survival', sizeSelect.value);
});

// Einstellungen: Sichtweite und Maus wirken sofort, Ton und Musik ebenso
const viewInput = $<HTMLInputElement>('set-view');
const sensInput = $<HTMLInputElement>('set-sens');
const soundInput = $<HTMLInputElement>('set-sound');
const debugInput = $<HTMLInputElement>('set-debug');
const peacefulInput = $<HTMLInputElement>('set-peaceful');
const hasUrlRd = urlRd > 0;
const apply = () => {
  saveSettings(settings);
  game.mouseSensitivity = settings.mouseSensitivity;
  setSfxEnabled(settings.sound);
  game.hud.setDebugVisible(settings.debug);
  game.peaceful = settings.peaceful;
  $('set-view-v').textContent = hasUrlRd ? `${rd} (URL)` : `${settings.viewDistance} Chunks`;
  $('set-sens-v').textContent = settings.mouseSensitivity.toFixed(1);
};
viewInput.min = String(SETTINGS_LIMITS.viewDistance.min);
viewInput.max = String(SETTINGS_LIMITS.viewDistance.max);
viewInput.value = String(settings.viewDistance);
sensInput.min = String(SETTINGS_LIMITS.mouseSensitivity.min);
sensInput.max = String(SETTINGS_LIMITS.mouseSensitivity.max);
sensInput.value = String(settings.mouseSensitivity);
soundInput.checked = settings.sound;
debugInput.checked = settings.debug;
peacefulInput.checked = settings.peaceful;
viewInput.addEventListener('input', () => {
  settings.viewDistance = Number(viewInput.value);
  if (!hasUrlRd) game.setViewDistance(settings.viewDistance);
  apply();
});
sensInput.addEventListener('input', () => {
  settings.mouseSensitivity = Number(sensInput.value);
  apply();
});
soundInput.addEventListener('change', () => {
  settings.sound = soundInput.checked;
  apply();
});
debugInput.addEventListener('change', () => {
  settings.debug = debugInput.checked;
  apply();
});
peacefulInput.addEventListener('change', () => {
  settings.peaceful = peacefulInput.checked;
  apply();
});
apply();

function download(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Gespeicherte Welten als Liste im Menü. Die aktive Welt lässt sich nicht löschen. */
async function renderWorlds(store: SaveStore): Promise<void> {
  const box = $('worlds');
  box.replaceChildren();
  let list: WorldSummary[] = [];
  try {
    list = await store.listWorlds();
  } catch (e) {
    console.warn('Weltliste nicht lesbar', e);
  }
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'meta';
    empty.textContent = 'Noch keine gespeicherte Welt.';
    box.append(empty);
    return;
  }
  for (const w of list) {
    const row = document.createElement('div');
    row.className = 'row';
    const info = document.createElement('div');
    const name = document.createElement('div');
    name.textContent = w.name + (w.id === worldId ? '  (aktiv)' : '');
    name.style.fontWeight = w.id === worldId ? 'bold' : 'normal';
    const when = document.createElement('div');
    when.className = 'meta';
    when.textContent = `gespeichert ${new Date(w.savedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} · ${MODE_LABEL[w.gameMode]}`;
    info.append(name, when);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn';
    open.textContent = 'Spielen';
    open.addEventListener('click', () => openWorld({ id: w.id, seed: w.seed, name: w.name }));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn danger quiet';
    del.textContent = 'Löschen';
    del.disabled = w.id === worldId;
    del.title = w.id === worldId ? 'Die aktive Welt kann nicht gelöscht werden' : '';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn quiet';
    save.textContent = 'Export';
    save.addEventListener('click', async () => {
      try {
        if (w.id === worldId) await game.save();
        const text = cubes ? await exportCubeWorld(store as CubeSaves, w.id) : await exportWorld(store, w.id);
        download(text, `elmocraft-${w.name.replace(/[^\p{L}\p{N}-]+/gu, '-')}.json`);
      } catch (e) {
        console.error('Export fehlgeschlagen', e);
        game.hud.notify('Export fehlgeschlagen');
      }
    });
    del.addEventListener('click', async () => {
      if (await isWorldOpen(w.id)) return game.hud.notify('Diese Welt ist in einem anderen Tab offen');
      if (!confirm(`Welt "${w.name}" wirklich löschen? Das lässt sich nicht rückgängig machen.`)) return;
      try {
        await store.deleteWorld(w.id);
        game.hud.notify(`Welt "${w.name}" gelöscht`);
      } catch (e) {
        console.error('Löschen fehlgeschlagen', e);
        game.hud.notify('Löschen fehlgeschlagen');
      }
      await renderWorlds(store);
    });
    actions.append(open, save, del);
    row.append(info, actions);
    box.append(row);
  }
}

// Zwischen der Würfelwelt und den Welten von früher wechseln
const otherWorlds = $<HTMLAnchorElement>('otherworlds');
otherWorlds.textContent = cubes ? 'Alte flache Welten' : 'Zurück zur Würfelwelt';
otherWorlds.href = cubes ? '?alt=1' : location.pathname;

// Speicherstand laden, bevor die Schleife startet: sonst entstehen Chunks ohne gespeicherte Änderungen
const { store, persistent } = cubeStore ?? await createSaveStore();
const importFile = $<HTMLInputElement>('importfile');
$('importworld').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const { name } = game.world instanceof CubeWorld
      ? await importCubeWorld(store as CubeSaves, game.world.kern, text)
      : await importWorld(store, text);
    game.hud.notify(`Welt "${name}" importiert`);
  } catch (e) {
    console.error('Import fehlgeschlagen', e);
    game.hud.notify('Import fehlgeschlagen: Datei nicht lesbar');
  }
  importFile.value = '';
  await renderWorlds(store);
});

if (await acquireWorldLock(worldId)) {
  // Aus dem Zurück-Cache wiederhergestellte Seiten haben die Sperre abgegeben: neu laden
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
  let failed: string | null = null;
  try {
    const meta = await game.enablePersistence(store, requestedMode, worldName);
    game.hud.notify(meta ? 'Spielstand geladen' : 'Neue Welt');
  } catch (e) {
    console.error('Spielstand konnte nicht geladen werden', e);
    failed = `Spielstand konnte nicht geladen werden. ${e instanceof Error ? e.message : ''}`.trim();
  }
  // Erst nach dem Speichern beim Verlassen (in enablePersistence angemeldet) freigeben
  window.addEventListener('pagehide', releaseWorldLock);
  keeps = persistent;
  showWorldLabel();
  if (!persistent) game.hud.notify('Kein dauerhafter Speicher: Fortschritt geht beim Neuladen verloren');
  await renderWorlds(store);
  // Ohne geladenen Stand wird nicht gespielt: Was entstünde, ginge verloren (B19)
  if (failed) block(failed);
  else game.start();
} else {
  block('Diese Welt ist in einem anderen Tab geöffnet. Schließe ihn und lade neu.');
  await renderWorlds(store);
}

function block(reason: string): void {
  blocked = true;
  $('loading').textContent = reason;
  $<HTMLButtonElement>('play').disabled = true;
}
