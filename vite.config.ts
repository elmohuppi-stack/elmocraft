import { defineConfig } from 'vite';

export default defineConfig({
  // relative Pfade: die App läuft unter /games/elmocraft/ (Host-nginx), lokal und im Build gleich
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
