// Karten des 2D-Prototyps als Bilder schreiben (karte-bilder/):
//   npm run karte -- [Seed,Seed,...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { createServer } from 'vite';

const seeds = (process.argv[2] ?? 'eins,zwei,drei').split(',');

function png(n, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc(n * (n * 3 + 1));
  for (let y = 0; y < n; y++) Buffer.from(rgb.buffer, y * n * 3, n * 3).copy(rows, y * (n * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'error' });
try {
  const { generate } = await server.ssrLoadModule('/karte/generator.ts');
  const { renderMap, RIVER } = await server.ssrLoadModule('/karte/bild.ts');
  mkdirSync('karte-bilder', { recursive: true });
  for (const seed of seeds) {
    const t = Date.now();
    const m = generate(seed);
    writeFileSync(`karte-bilder/${seed}.png`, png(m.n, renderMap(m)));
    writeFileSync(`karte-bilder/${seed}-regen.png`, png(m.n, renderMap(m, 'regen')));
    let land = 0, lake = 0, river = 0, max = 0;
    for (let i = 0; i < m.height.length; i++) {
      if (m.height[i] <= 0) continue;
      land++;
      if (m.level[i] - m.height[i] > 8) lake++;
      else if (m.discharge[i] > RIVER) river++;
      max = Math.max(max, m.height[i]);
    }
    const pct = (v) => `${((v / land) * 100).toFixed(1)} %`;
    console.log(`${seed}: ${Date.now() - t} ms · Land ${((land / m.height.length) * 100).toFixed(0)} % · Seen ${pct(lake)} · Flüsse ${pct(river)} · höchster Berg ${max.toFixed(0)} m`);
  }
} finally { await server.close(); }
