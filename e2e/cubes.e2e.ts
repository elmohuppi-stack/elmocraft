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
  // Den Boden unter dem Start abbauen und wieder etwas hinsetzen
  const [before, mined, placed] = await page.evaluate(() => {
    const c = (window as any).cubes;
    let y = 200;
    while (y > 0 && c.blockAt(8, y, 8) === 0) y--;
    const before = c.blockAt(8, y, 8);
    c.setBlock(8, y, 8, 0);
    const mined = c.blockAt(8, y, 8);
    c.setBlock(8, y, 8, 19);
    return [before, mined, c.blockAt(8, y, 8)];
  });
  expect(before).not.toBe(0);
  expect(mined).toBe(0);
  expect(placed).toBe(19);
  await settled();
  await page.evaluate(() => { (window as any).cubes.player.y = -500; });
  await page.waitForTimeout(500);
  await settled();
  expect(errors).toEqual([]);
});
