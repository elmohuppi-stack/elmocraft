// Messung zu R5 (Chunk-Größe), siehe scripts/r5/main.ts.
//   npm run r5 -- [Runden] [Seitenlängen in Blöcken, Vielfache von 32]
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const [rounds = '3', sides = '192,320'] = process.argv.slice(2);
const kinds = ['saeule', '16', '32'];
const server = await createServer({ server: { port: 4411, strictPort: true }, logLevel: 'error' });
await server.listen();
const results = [];
try {
  for (let round = 1; round <= Number(rounds); round++) {
    for (const side of sides.split(',').map(Number)) {
      for (const kind of round % 2 ? kinds : [...kinds].reverse()) {
        const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
        const page = await browser.newPage({ viewport: { width: 2456, height: 1380 }, deviceScaleFactor: 1.25 });
        page.on('pageerror', (e) => console.log('FEHLER', e.message));
        await page.goto('http://localhost:4411/scripts/r5/index.html');
        await page.waitForFunction(() => window.r5);
        const r = await page.evaluate(([k, s]) => window.r5(k, s), [kind, side]);
        if (process.env.R5_BILDER) await page.screenshot({ path: `${process.env.R5_BILDER}/r5-${kind}-${side}.png` });
        await browser.close();
        results.push({ kind, side, ...r });
        console.log(round, side, kind, Object.entries(r).map(([k, v]) => `${k} ${typeof v === 'number' ? +v.toFixed(2) : v}`).join(' · '));
      }
    }
  }
} finally { await server.close(); }

const med = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
console.log('\nMedian über die Runden');
for (const side of sides.split(',').map(Number)) for (const kind of kinds) {
  const g = results.filter((r) => r.side === side && r.kind === kind);
  console.log(side, kind, Object.keys(g[0]).filter((k) => typeof g[0][k] === 'number' && k !== 'side').map((k) => `${k} ${+med(g.map((r) => r[k])).toFixed(2)}`).join(' · '));
}
