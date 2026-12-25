import { expect, test } from '@playwright/test';

// Würfelwelt Stufe 1 (`?cubes=1`): lädt ohne Fehler, zeigt Gelände und kommt ohne Höhengrenze aus.
test('Würfelwelt zeigt Gelände, auch weit unter null', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?cubes=1&rd=2');
  const settled = () => page.waitForFunction(() => {
    const s = (window as any).cubes?.state();
    return s && s.wanted > 0 && s.loaded === s.wanted && s.running === 0 && s.meshed > 0;
  }, null, { timeout: 100_000 });
  await settled();
  await page.evaluate(() => { (window as any).cubes.player.y = -500; });
  await page.waitForTimeout(500);
  await settled();
  expect(errors).toEqual([]);
});
