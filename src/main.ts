import { Game } from './core/Game';
import { DEFAULT_VIEW_DISTANCE } from './core/Config';
import { AmbientMusic } from './audio/AmbientMusic';
import { resumeAudio } from './audio/audioContext';
import { createSaveStore } from './persistence/IndexedDbStore';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? 'voxel';
const rd = Math.max(2, Math.min(12, Number(params.get('rd')) || DEFAULT_VIEW_DISTANCE));

const canvas = document.getElementById('game') as HTMLCanvasElement;
const overlay = document.getElementById('overlay')!;
const game = new Game(canvas, seed, rd);
(window as any).__game = game;

// Das Startmenü erscheint nur, wenn weder die Maus gefangen ist noch ein Bildschirm offen ist
const syncOverlay = () => { overlay.style.display = game.input.locked || game.screens.isOpen ? 'none' : 'flex'; };
overlay.addEventListener('click', () => game.input.lock());
game.input.onLockChange = syncOverlay;
game.onUiChange = syncOverlay;

// Hintergrundmusik: M schaltet, der Schalter im Startmenü ebenso
const music = new AmbientMusic();
const musicBtn = document.getElementById('musicbtn') as HTMLButtonElement;
const syncMusic = (on: boolean) => { musicBtn.textContent = `Musik: ${on ? 'an' : 'aus'} (M)`; };
music.onChange = (on) => {
  syncMusic(on);
  game.hud.notify(`Musik ${on ? 'an' : 'aus'}`);
};
syncMusic(music.enabled);
musicBtn.addEventListener('click', (e) => {
  e.stopPropagation(); // Klick auf den Schalter soll das Spiel nicht starten
  music.toggle();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) music.toggle();
});
// Welt-Auswahl: jeder Eintrag lädt die Seite mit dem zugehörigen Seed neu (rd bleibt erhalten)
document.querySelectorAll<HTMLButtonElement>('#seeds button').forEach((b) => {
  const s = b.dataset.seed!;
  b.classList.toggle('cur', s === seed);
  b.addEventListener('click', (e) => {
    e.stopPropagation(); // Klick auf die Auswahl soll das Spiel nicht starten
    if (s === seed) return;
    const u = new URL(location.href);
    u.searchParams.set('seed', s);
    location.href = u.toString();
  });
});
// Browser erlauben Ton erst nach einer Eingabe; die Musik startet bei der ersten Eingabe.
const unlockAudio = () => {
  resumeAudio();
  music.unlock();
};
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// Speicherstand laden, bevor die Schleife startet: sonst entstehen Chunks ohne gespeicherte Änderungen
const { store, persistent } = await createSaveStore();
try {
  const meta = await game.enablePersistence(store);
  game.hud.notify(meta ? 'Spielstand geladen' : 'Neue Welt');
} catch (e) {
  console.error('Spielstand konnte nicht geladen werden', e);
  game.hud.notify('Spielstand konnte nicht geladen werden');
}
if (!persistent) game.hud.notify('Kein dauerhafter Speicher: Fortschritt geht beim Neuladen verloren');

game.start();
