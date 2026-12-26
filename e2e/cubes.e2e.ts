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
    const x = Math.floor(c.player.x), z = Math.floor(c.player.z);
    let y = Math.floor(c.player.y);
    while (y > 0 && c.blockAt(x, y, z) === 0) y--;
    const before = c.blockAt(x, y, z);
    c.setBlock(x, y, z, 0);
    const mined = c.blockAt(x, y, z);
    c.setBlock(x, y, z, 19);
    return [before, mined, c.blockAt(x, y, z)];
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

test('Würfelwelt lädt jenseits des Randes einer Kleinschen Flasche', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?cubes=1&rd=2&form=klein&size=8192&x=40&z=-40');
  await page.waitForFunction(() => {
    const s = (window as any).cubes?.state();
    return s && s.wanted > 0 && s.loaded === s.wanted && s.running === 0 && s.meshed > 0;
  }, null, { timeout: 100_000 });
  await expect(page.locator('#hud')).toContainText('gespiegelt');
  expect(errors).toEqual([]);
});

test('Würfelwelt behält Gebautes und die Stelle über ein Neuladen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const settled = () => page.waitForFunction(() => {
    const s = (window as any).cubes?.state();
    return s && s.wanted > 0 && s.loaded === s.wanted && s.running === 0 && s.meshed > 0;
  }, null, { timeout: 100_000 });
  await page.goto('/?cubes=1&rd=2&seed=speichern&form=klein&size=8192');
  await settled();
  // Eine Glassäule in die Luft, über eine Würfelgrenze hinweg, und woanders hinfliegen
  const at = await page.evaluate(() => {
    const c = (window as any).cubes;
    const x = Math.floor(c.player.x) + 2, z = Math.floor(c.player.z), y = Math.floor(c.player.y / 32) * 32;
    for (const dy of [-1, 0]) c.setBlock(x, y + dy, z, 9);
    c.player.x += 40;
    c.player.yaw = 1;
    return { x, y, z, px: c.player.x };
  });
  // Sofort neu laden, ohne Angaben: dieselbe Welt, dieselbe Stelle
  await page.goto('/?cubes=1&rd=2');
  await settled();
  const found = await page.evaluate(({ x, y, z }) => {
    const c = (window as any).cubes;
    return { blocks: [c.blockAt(x, y - 1, z), c.blockAt(x, y, z)], px: c.player.x, yaw: c.player.yaw };
  }, at);
  expect(found).toEqual({ blocks: [9, 9], px: at.px, yaw: 1 });
  // Eine andere Welt hat davon nichts
  await page.goto('/?cubes=1&rd=2&seed=anders&form=klein&size=8192');
  await settled();
  expect(await page.evaluate(({ x, y, z }) => (window as any).cubes.blockAt(x, y, z), at)).not.toBe(9);
  expect(errors).toEqual([]);
});
