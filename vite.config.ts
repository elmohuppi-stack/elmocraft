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
 * Zeitstempel als Zahl, z. B. 2212221856 für 22.12. 18:56 (UTC). Ändert sich mit jedem Build, auch ohne Git.
 * Die Pipeline kann stattdessen BUILD_NUMBER setzen, z. B. die Laufnummer von GitHub.
 */
function buildStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

const builtAt = process.env.BUILD_TIME || new Date().toISOString();
const build = process.env.BUILD_NUMBER || buildStamp(new Date(builtAt));
// Die Versionsnummer wechselt mit jedem Build: 0.1.<Build>. Major und Minor kommen aus package.json.
const [major, minor] = pkg.version.split('.');

const buildInfo = {
  version: `${major}.${minor}.${build}`,
  build,
  builtAt,
  sha: process.env.GIT_SHA?.slice(0, 7) || git('rev-parse --short HEAD'),
};

export default defineConfig(({ command }) => ({
  // relative Pfade: die App läuft unter /games/elmocraft/ (Host-nginx), lokal und im Build gleich
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
  define: { __BUILD_INFO__: JSON.stringify({ ...buildInfo, dev: command === 'serve' }) },
}));
