// Bildzeit-Messung: mehrere Stände (Git-Refs) abwechselnd auf diesem Rechner, mit echter Grafikkarte.
//   npm run messung -- [Runden] [Ref,Ref,...] [Sichtweiten] [60,frei]
//   npm run messung -- 3 Prototyp-01,HEAD 6,10
// Gemessen wird die Würfelwelt; WELT=alt misst die alte Säulenwelt, ADRESSE=fein=2 hängt Angaben an die Adresse.
// Jeder Stand wird aus Git ausgepackt und gebaut. Gemessen wird Stehen, Bauen und Fliegen, je einmal mit
// 60 Hz und ohne Bildratenbegrenzung. Läufe mit mehr als 15 % Fremdlast werden wiederholt.
// Nur Linux (liest /proc), Grafik über ANGLE/EGL.
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const [rounds = '3', versions = 'HEAD', rds = '6,10', takte = '60,frei'] = process.argv.slice(2);
const modes = takte.split(',').map((t) => t === 'frei');
const S = mkdtempSync(join(tmpdir(), 'elmo-messung-'));
const out = 'laeufe.jsonl';
const alt = process.env.WELT === 'alt';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cpu = () => { const v = readFileSync('/proc/stat', 'utf8').split('\n')[0].split(/\s+/).slice(1, 9).map(Number); return [v[3] + v[4], v.reduce((a, b) => a + b)]; };
async function idle() { const a = cpu(); await sleep(2000); const b = cpu(); return (b[0] - a[0]) / (b[1] - a[1]); }
async function waitQuiet() { let v = await idle(); for (let i = 0; i < 30 && v < 0.8; i++) v = await idle(); return +v.toFixed(2); }

// CPU-Ticks aller eigenen Prozesse (Skript, Vite, Browser) samt beendeter Kinder
function own() {
  const procs = [];
  for (const d of readdirSync('/proc')) if (/^\d+$/.test(d)) {
    try { const t = readFileSync(`/proc/${d}/stat`, 'utf8'); const f = t.slice(t.lastIndexOf(')') + 2).split(' '); procs.push({ pid: +d, ppid: +f[1], ticks: +f[11] + +f[12] + +f[13] + +f[14] }); } catch {}
  }
  const mine = new Set([process.pid]);
  for (let grew = true; grew;) { grew = false; for (const p of procs) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; } }
  return procs.filter((p) => mine.has(p.pid)).reduce((a, p) => a + p.ticks, 0);
}
const snapshot = () => ({ cpu: cpu(), own: own() });
/** Anteil der gesamten Rechenzeit, den fremde Programme seit dem Stand a verbraucht haben. */
function foreign(a) {
  const b = snapshot(), total = b.cpu[1] - a.cpu[1];
  return Math.max(0, total - (b.cpu[0] - a.cpu[0]) - (b.own - a.own)) / total;
}
const LIMIT = 0.15;

const names = versions.split(',');
for (const ref of names) {
  const dir = join(S, ref.replaceAll('/', '_'));
  mkdirSync(dir);
  execFileSync('tar', ['-x', '-C', dir], { input: execFileSync('git', ['archive', ref], { cwd: root, maxBuffer: 1 << 28 }) });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  // Testzugriff auf das Spiel auch im Build (je nach Alter des Stands anders formuliert)
  const main = join(dir, 'src/main.ts');
  writeFileSync(main, readFileSync(main, 'utf8')
    .replace('if (import.meta.env.DEV) (window', 'if (true) (window')
    .replace(/^const testAccess = .*$/m, 'const testAccess = true;'));
  // Die Säulenwelt gibt den Stand ihrer Ferne nicht heraus: nur für die Messung nachgerüstet
  const column = join(dir, 'src/core/ColumnBackend.ts');
  if (existsSync(column)) {
    writeFileSync(column, readFileSync(column, 'utf8')
      .replace('stats: chunks.stats,', 'stats: chunks.stats,\n        get far() { return chunks.far; },'));
  }
  execFileSync('node_modules/.bin/vite', ['build', '--logLevel', 'error'], { cwd: dir, stdio: 'inherit' });
}
const servers = names.map((n, i) => spawn('node_modules/.bin/vite', ['preview', '--port', String(4401 + i), '--strictPort'], { cwd: join(S, n.replaceAll('/', '_')), stdio: 'ignore' }));
await sleep(2500);

async function run(name, rd, round, frei) {
  const quiet = await waitQuiet();
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', ...(frei ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
  const page = await browser.newPage({ viewport: { width: 2456, height: 1380 }, deviceScaleFactor: 1.25 });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
  const t0 = Date.now();
  await page.goto(`http://localhost:${4401 + names.indexOf(name)}/?${alt ? 'alt=1&' : ''}seed=messung&mode=creative&rd=${rd}&${process.env.ADRESSE ?? ''}`);
  await page.waitForFunction(() => (window.__game ?? window.game)?.ready === true, null, { timeout: 120000 });
  const readyMs = Date.now() - t0;
  // warten, bis alles fertig geladen ist, in beiden Welten die nahen Stücke und die Ferne
  let last = -1, same = 0;
  while (same < 6 && Date.now() - t0 < 300000) {
    const n = await page.evaluate(() => {
      const g = window.__game ?? window.game;
      const s = g.world.loadState, c = g.chunks;
      const far = c.far?.pending;
      if (far === undefined) throw new Error('Stand der Ferne nicht lesbar');
      const busy = far || c.stats.queued || (s ? s.running : c.stats.generating || c.stats.meshing);
      return busy ? NaN : s ? s.loaded : g.world.chunks.size;
    });
    same = n === last ? same + 1 : 0; last = n; await sleep(500);
  }
  if (same < 6) throw new Error('nach 300 s nicht fertig geladen');
  const loadMs = Date.now() - t0 - 3000;
  const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
  const res = { gpu, frei, round, name, rd, quiet, readyMs, loadMs, chunks: last };
  let worst = 0;
  for (const [scene, seconds] of [['stehen', 5], ['bauen', 6], ['fliegen', 12]]) {
    const mark = snapshot();
    const b0 = await busy();
    const r = await page.evaluate(async ([scene, seconds]) => {
      const g = window.__game ?? window.game;
      const p = g.player, start = [p.pos[0], p.pos[1], p.pos[2]];
      let height = 125;
      if (scene === 'fliegen') {
        p.flying = true;
        // über allem Gelände der Strecke, sonst zeigt die Kamera Fels von innen
        for (let d = 0; d <= 20 * seconds; d += 8) height = Math.max(height, (g.world.height?.(start[0] + d, start[2]) ?? 0) + 20);
      }
      const frames = []; let t0, prev, edit = 0, on = false;
      await new Promise((done) => {
        const tick = (t) => {
          if (t0 === undefined) t0 = t; else frames.push(t - prev);
          prev = t;
          const s = (t - t0) / 1000;
          if (scene === 'fliegen') { p.pos[0] = start[0] + 20 * s; p.pos[1] = height; p.pos[2] = start[2]; }
          if (scene === 'bauen' && s - edit > 0.25) {
            edit = s; on = !on;
            for (let k = 0; k < 3; k++) g.world.setBlock(Math.floor(start[0]) + 4, Math.floor(start[1]) + k, Math.floor(start[2]) + 4, on ? 3 : 0);
          }
          if (s < seconds) requestAnimationFrame(tick); else done();
        };
        requestAnimationFrame(tick);
      });
      const v = [...frames].sort((a, b) => a - b), q = (x) => v[Math.min(v.length - 1, Math.floor(v.length * x))];
      return { frames: v.length, med: q(0.5), p95: q(0.95), max: v.at(-1), slow: frames.filter((f) => f > 33.4).length / v.length, sum: frames.reduce((a, b) => a + b, 0) };
    }, [scene, seconds]);
    r.cpu = ((await busy()) - b0) * 1000 / r.frames;
    res[scene] = r;
    worst = Math.max(worst, foreign(mark));
  }
  res.heapMB = Math.round((await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1e6);
  res.tris = await page.evaluate(() => (window.__game ?? window.game).renderer.info.render.triangles);
  res.errors = errors.slice(0, 3);
  res.foreign = +worst.toFixed(3);
  await browser.close();
  appendFileSync(`${S}/${out}`, JSON.stringify(res) + '\n');
  console.log('fremd', res.foreign, res.foreign > LIMIT ? 'GESTOERT' : 'ok');
  console.log(name, rd, round, frei ? 'frei' : 'vsync', 'ruhe', quiet, 'laden', loadMs, 'heapMB', res.heapMB, 'dreiecke', res.tris, ...['stehen', 'bauen', 'fliegen'].map((k) => `${k} ${res[k].med.toFixed(1)}/${res[k].p95.toFixed(1)}/${res[k].max.toFixed(0)} cpu ${res[k].cpu.toFixed(1)}`), errors[0] ?? '');
  return res.foreign;
}
try {
  for (let round = 1; round <= Number(rounds); round++) {
    const order = round % 2 ? names : [...names].reverse();
    for (const name of order) for (const rd of rds.split(',')) for (const frei of modes) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = await run(name, Number(rd), round, frei).catch((e) => console.log(name, rd, 'FEHLER', e.message.split('\n')[0]));
      if (r !== undefined && r <= LIMIT) break;
      await sleep(30000);
    }
  }
  }
} finally { servers.forEach((s) => s.kill()); }

// Zusammenfassung: Median über die ungestörten Runden
const med = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const all = readFileSync(`${S}/${out}`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.foreign <= LIMIT);
console.log('\nStand | Sichtweite | Takt | Läufe | Laden s | je Szene: Median/p95/Max ms, CPU ms je Bild');
for (const rd of rds.split(',').map(Number)) for (const frei of [false, true]) for (const name of names) {
  const g = all.filter((r) => r.name === name && r.rd === rd && r.frei === frei);
  if (!g.length) continue;
  const scene = (k) => `${k} ${med(g.map((r) => r[k].med)).toFixed(1)}/${med(g.map((r) => r[k].p95)).toFixed(1)}/${med(g.map((r) => r[k].max)).toFixed(0)} cpu ${med(g.map((r) => r[k].cpu)).toFixed(1)}`;
  console.log([name, rd, frei ? 'frei' : '60 Hz', g.length, (med(g.map((r) => r.loadMs)) / 1000).toFixed(1), ...['stehen', 'bauen', 'fliegen'].map(scene)].join(' | '));
}
console.log(`Einzelwerte: ${S}/${out}`);
