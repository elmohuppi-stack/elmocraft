import { expect, test } from '@playwright/test';

// Beim Fliegen darf keine Landschaft verschwinden, während eine andere Stufe noch berechnet wird.

for (const [form, fein] of [[0, 1], [2, 0]]) test(`im Flug bleibt jede Stelle zu sehen, bis ihr Ersatz da ist (Form ${form}, Feinheit ${fein})`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(`/?seed=flug&mode=creative&rd=4&form=${form}&fein=${fein}`);
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 100_000 });
  const settled = () => page.waitForFunction(() => {
    const g = (window as any).game;
    return !g.chunks.far.pending && !g.chunks.stats.queued && !g.world.loadState.running;
  }, null, { timeout: 150_000 });
  await page.evaluate(() => {
    const g = (window as any).game;
    Object.defineProperty(g.input, 'locked', { get: () => true });
    g.player.flying = true;
    g.player.pos[1] = 200;
    g.player.snap();
  });
  await page.waitForTimeout(1000);
  await settled();
  await page.waitForTimeout(1000);
  const gaps = await page.evaluate(async () => {
    const g = (window as any).game;
    const [x0, , z0] = g.player.pos as number[];
    const points: [number, number][] = [];
    for (let dx = -300; dx <= 900; dx += 40) for (let dz = -200; dz <= 200; dz += 40) points.push([x0 + dx + 5, z0 + dz + 5]);
    const missing = () => points.filter(([x, z]) => !g.chunks.covers(x, z)).length;
    const before = missing();
    let worst = 0, step = 0;
    await new Promise<void>((done) => {
      const t0 = performance.now();
      const tick = () => {
        const s = (performance.now() - t0) / 1000;
        if (s < 6) g.player.pos = [x0 + 100 * s, 200, z0];
        g.player.snap();
        worst = Math.max(worst, missing());
        if (++step, s < 9) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    return { before, worst };
  });
  expect(gaps.before).toBe(0);
  expect(gaps.worst).toBe(0);
  // Und nichts Altes bleibt für immer stehen
  await settled();
  await expect.poll(() => page.evaluate(() => (window as any).game.world.lingering)).toBe(0);
});
