import { expect, test } from '@playwright/test';

test('Versuch hohe Berge: weite Ferne, gespeicherte Welten bleiben unberührt', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=berge&berge=1&weit=8&rd=2');
  await page.waitForFunction(() => (window as any).game?.ready, null, { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).game.chunks.far.shown > 50, null, { timeout: 90_000 });
  const state = await page.evaluate(async () => {
    const g = (window as any).game;
    await g.save();
    return { mode: g.gameMode, sight: g.camera.far, last: localStorage.getItem('elmo.cubes.last'), dbs: (await indexedDB.databases()).map((d) => d.name) };
  });
  expect(state.mode).toBe('creative');
  expect(state.sight).toBeGreaterThan(8000);
  expect(state.last).toBeNull();
  expect(state.dbs).toEqual([]);
  expect(errors).toEqual([]);
});
