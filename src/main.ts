import { Game } from './core/Game';
import { DEFAULT_VIEW_DISTANCE } from './core/Config';
import { AmbientMusic } from './audio/AmbientMusic';
import { resumeAudio } from './audio/audioContext';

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
// Browser erlauben Ton erst nach einer Eingabe; die Musik startet bei der ersten Eingabe.
const unlockAudio = () => {
  resumeAudio();
  music.unlock();
};
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

game.start();
