import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Git-Befehl ausführen; leer, wenn kein Git-Repo da ist (im Docker-Build fehlt .git). */
function git(args: string): string {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

/**
 * Build-Angaben für die Versionsanzeige (src/core/Version.ts). Die Deploy-Pipeline kann GIT_SHA und
 * BUILD_NUMBER mitgeben; sonst kommen sie aus Git, falls vorhanden. Der Zeitpunkt gibt es immer,
 * so ändert sich die Anzeige mit jedem Update.
 */
const buildInfo = {
  version: pkg.version,
  build: process.env.BUILD_NUMBER || git('rev-list --count HEAD'),
  builtAt: process.env.BUILD_TIME || new Date().toISOString(),
  sha: process.env.GIT_SHA?.slice(0, 7) || git('rev-parse --short HEAD'),
};

export default defineConfig(({ command }) => ({
  // relative Pfade: die App läuft unter /games/elmocraft/ (Host-nginx), lokal und im Build gleich
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
  define: { __BUILD_INFO__: JSON.stringify({ ...buildInfo, dev: command === 'serve' }) },
}));
