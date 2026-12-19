import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Kurzer Git-Hash, falls ein Git-Repo vorhanden ist (im Docker-Build fehlt .git). */
function gitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

const sha = process.env.GIT_SHA || gitSha() || 'dev';

export default defineConfig({
  // relative Pfade: die App läuft unter /games/elmocraft/ (Host-nginx), lokal und im Build gleich
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
  define: { __APP_VERSION__: JSON.stringify(`v${pkg.version} · ${sha}`) },
});
