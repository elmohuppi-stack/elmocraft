import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Langzeittest: Der Spieler fliegt ständig im Kreis, dadurch laden und entladen sich Chunks
// fortlaufend. Gemessen werden JS-Heap, GPU-Geometrien und Chunk-Anzahl. Ein Leck zeigt sich als
// Wachstum über die Zeit. Dauer per Umgebungsvariable: LONGRUN_MIN=2 (Standard, Stunden-Läufe nicht vorgesehen).

type Sample = {
  t: number; // Sekunden seit Start
  heapMB: number | null; // JS-Heap nach GC (ohne Typed-Array-Speicher)
  backingMB: number | null; // Speicher hinter Typed Arrays (Chunk- und Geometriedaten)
  totalMB: number | null; // heapMB + backingMB: der eigentliche Verbrauch
  chunks: number;
  meshed: number;
  geometries: number;
  textures: number;
  frames: number;
};

const MINUTES = Number(process.env.LONGRUN_MIN ?? 2);
const SAMPLE_EVERY_S = 10;
const STEP_MS = 1000;
const RADIUS = 300; // Blöcke um den Spawn
const STEP_LEN = 20; // Blöcke je Schritt

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
}

test(`Speicherverbrauch bleibt über ${MINUTES} Minuten stabil`, async ({ page }) => {
  test.setTimeout((MINUTES * 60 + 180) * 1000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?alt=1&seed=langzeit');
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 120_000 });

  const cdp = await page.context().newCDPSession(page);
  const MB = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;
  const readMemory = async (): Promise<{ heapMB: number; backingMB: number; totalMB: number }> => {
    await cdp.send('HeapProfiler.collectGarbage');
    const u = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number; backingStorageSize?: number };
    const heapMB = MB(u.usedSize);
    const backingMB = MB(u.backingStorageSize ?? 0);
    return { heapMB, backingMB, totalMB: Math.round((heapMB + backingMB) * 10) / 10 };
  };

  // Spieler fliegen lassen, damit er nicht an der Physik über ungeladenen Chunks hängen bleibt
  await page.evaluate(() => { (window as any).game.player.flying = true; });

  const samples: Sample[] = [];
  const start = Date.now();
  const total = MINUTES * 60 * 1000;
  let angle = 0;
  let nextSample = 0;

  while (Date.now() - start < total) {
    angle += STEP_LEN / RADIUS;
    const x = Math.cos(angle) * RADIUS;
    const z = Math.sin(angle) * RADIUS;
    await page.evaluate(({ x, z }) => {
      const p = (window as any).game.player;
      p.pos[0] = x;
      p.pos[1] = 125; // über dem Gelände, Flug statt Fall
      p.pos[2] = z;
    }, { x, z });
    await page.waitForTimeout(STEP_MS);

    const elapsed = (Date.now() - start) / 1000;
    if (elapsed >= nextSample) {
      nextSample += SAMPLE_EVERY_S;
      const s = await page.evaluate(() => {
        const g = (window as any).game;
        return {
          chunks: g.world.chunks.size as number,
          meshed: g.chunks.stats.meshed as number,
          geometries: g.renderer.info.memory.geometries as number,
          textures: g.renderer.info.memory.textures as number,
          frames: g.renderer.info.render.frame as number,
        };
      });
      const m = await readMemory();
      samples.push({ t: Math.round(elapsed), ...m, ...s });
    }
  }

  // Ergebnis speichern, damit man den Verlauf nachsehen kann
  const out = join(process.cwd(), 'test-results', 'longrun.json');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ minutes: MINUTES, samples }, null, 2));

  // Die ersten 20 % gelten als Aufwärmphase (Generierung, Cache füllt sich)
  const warm = Math.floor(samples.length * 0.2);
  const body = samples.slice(warm);
  const half = Math.floor(body.length / 2);
  const first = body.slice(0, half);
  const second = body.slice(half);

  const heapFirst = median(first.map((s) => s.totalMB ?? NaN));
  const heapSecond = median(second.map((s) => s.totalMB ?? NaN));
  const geoFirst = Math.max(...first.map((s) => s.geometries));
  const geoSecond = Math.max(...second.map((s) => s.geometries));
  const chunksFirst = Math.max(...first.map((s) => s.chunks));
  const chunksSecond = Math.max(...second.map((s) => s.chunks));
  const framesDelta = samples[samples.length - 1].frames - samples[0].frames;

  console.log(`Samples: ${samples.length} · Speicher Median erste Hälfte ${heapFirst} MB, zweite ${heapSecond} MB (JS-Heap + Typed-Array-Speicher)`);
  console.log(`Geometrien max ${geoFirst} → ${geoSecond} · Chunks max ${chunksFirst} → ${chunksSecond}`);
  console.log(`Frames in der Messzeit: ${framesDelta} (≈ ${(framesDelta / (MINUTES * 60)).toFixed(1)} pro Sekunde)`);

  expect(errors, 'keine Seitenfehler während des Laufs').toEqual([]);
  expect(samples.length).toBeGreaterThan(5);
  // Heap: zweite Hälfte höchstens 25 % über der ersten (GC-Schwankungen bleiben im Rahmen)
  expect(heapSecond).toBeLessThanOrEqual(heapFirst * 1.25);
  // Geometrien und Chunks: keine Dauerzunahme trotz ständigem Laden und Entladen
  expect(geoSecond).toBeLessThanOrEqual(geoFirst * 1.2 + 10);
  expect(chunksSecond).toBeLessThanOrEqual(chunksFirst * 1.2 + 10);
});
