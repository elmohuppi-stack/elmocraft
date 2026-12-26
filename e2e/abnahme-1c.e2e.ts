import { expect, test } from '@playwright/test';

// Abnahme Schritt 1c im Browser, 60 Sekunden. Der Spieler fliegt im Kreis, verändert alle halbe Sekunde
// einen Block und speichert alle 10 Sekunden. Geprüft werden: keine Seitenfehler, nach jedem Speichern
// hält die Welt keine Chunks mehr im Speicher, die schon auf dem Datenträger liegen, und die
// Bildzeiten (p95, Max) werden gemessen. Die 33-ms-Grenze der Abnahme gilt nur auf Referenzhardware.

const SECONDS = Number(process.env.ABNAHME_S ?? 60);

test(`Abnahme 1c: Speicher bleibt begrenzt, ${SECONDS} Sekunden Betrieb`, async ({ page }) => {
  test.setTimeout((SECONDS + 120) * 1000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?alt=1&seed=abnahme-1c');
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 120_000 });
  await page.evaluate(() => { (window as any).game.player.flying = true; });

  const result = await page.evaluate(async (seconds: number) => {
    const g = (window as any).game;
    const frames: number[] = [];
    let last = performance.now();
    let running = true;
    const frame = (t: number) => {
      frames.push(t - last);
      last = t;
      if (running) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    const inMemory: number[] = [];
    let angle = 0;
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = setInterval(() => {
        angle += 10 / 300;
        const x = Math.cos(angle) * 300, z = Math.sin(angle) * 300;
        g.player.pos[0] = x; g.player.pos[1] = 125; g.player.pos[2] = z;
        g.world.applyCommand({ kind: 'setBlock', x: Math.floor(x), y: 70, z: Math.floor(z), id: 3 });
        if (performance.now() - started >= seconds * 1000) {
          clearInterval(step);
          clearInterval(saver);
          resolve();
        }
      }, 500);
      const saver = setInterval(async () => {
        await g.save();
        inMemory.push(g.world.savedCount);
      }, 10_000);
    });
    running = false;
    const sorted = [...frames].sort((a, b) => a - b);
    const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
    return { inMemory, frames: frames.length, p95: pick(0.95), max: sorted[sorted.length - 1], chunks: g.world.chunks.size };
  }, SECONDS);

  console.log(`Abnahme 1c: Bilder ${result.frames}, Bildzeit p95 ${result.p95.toFixed(1)} ms, max ${result.max.toFixed(1)} ms, Chunks in der Welt ${result.chunks}, im Speicher je Speichern ${result.inMemory.join(' / ')}`);
  expect(errors, 'keine Seitenfehler').toEqual([]);
  expect(result.inMemory.length).toBeGreaterThan(0);
  expect(Math.max(...result.inMemory), 'nach dem Speichern hält die Welt keine gesicherten Chunks').toBe(0);
});
