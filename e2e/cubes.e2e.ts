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
  await page.evaluate(() => { Object.assign((window as any).cubes.player, { flying: true, y: -500 }); });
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
  // Zwei Blöcke auf den Boden (in der Luft würden sie einstürzen), dann woanders hinfliegen
  const at = await page.evaluate(() => {
    const c = (window as any).cubes;
    c.player.flying = true;
    const x = Math.floor(c.player.x) + 2, z = Math.floor(c.player.z);
    let y = Math.floor(c.player.y) + 8;
    while (c.blockAt(x, y, z) === 0) y--;
    y += 2;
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

test('Würfelwelt: man läuft auf dem Boden, und Ungestütztes stürzt ein', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?cubes=1&rd=2');
  await page.waitForFunction(() => {
    const s = (window as any).cubes?.state();
    return s && s.wanted > 0 && s.loaded === s.wanted && s.running === 0 && s.meshed > 0;
  }, null, { timeout: 100_000 });
  const height = () => page.evaluate(() => (window as any).cubes.player.y as number);
  // Nach dem Fallen steht man still
  await expect.poll(async () => { const y = await height(); await page.waitForTimeout(300); return (await height()) === y; }, { timeout: 30_000 }).toBe(true);
  const start = await page.evaluate(() => ({ x: (window as any).cubes.player.x, z: (window as any).cubes.player.z }));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  const walked = await page.evaluate(({ x, z }) => Math.hypot((window as any).cubes.player.x - x, (window as any).cubes.player.z - z), start);
  expect(walked).toBeGreaterThan(0.5);
  // Ein Sandblock in der Luft fällt und liegt danach darunter auf dem Boden
  const at = await page.evaluate(() => {
    const c = (window as any).cubes;
    const x = Math.floor(c.player.x) + 3, z = Math.floor(c.player.z), y = Math.floor(c.player.y) + 6;
    c.setBlock(x, y, z, 4);
    return { x, y, z, now: c.blockAt(x, y, z), falling: c.falling() };
  });
  expect([at.now, at.falling]).toEqual([0, 1]);
  await expect.poll(() => page.evaluate(() => (window as any).cubes.falling()), { timeout: 30_000 }).toBe(0);
  const landed = await page.evaluate(({ x, y, z }) => {
    for (let h = y - 1; h > y - 60; h--) if ((window as any).cubes.blockAt(x, h, z) === 4) return h;
    return null;
  }, at);
  expect(landed).not.toBeNull();
  expect(errors).toEqual([]);
});
