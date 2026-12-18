import { Game } from './core/Game';
import { DEFAULT_VIEW_DISTANCE } from './core/Config';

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
game.start();
