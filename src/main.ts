import { Game } from './core/Game';
import { DEFAULT_VIEW_DISTANCE } from './core/Config';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? 'voxel';
const rd = Math.max(2, Math.min(12, Number(params.get('rd')) || DEFAULT_VIEW_DISTANCE));

const canvas = document.getElementById('game') as HTMLCanvasElement;
const overlay = document.getElementById('overlay')!;
const game = new Game(canvas, seed, rd);
(window as any).__game = game;

overlay.addEventListener('click', () => game.input.lock());
game.input.onLockChange = (locked) => { overlay.style.display = locked ? 'none' : 'flex'; };
game.start();
