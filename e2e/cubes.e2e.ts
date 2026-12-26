import { expect, test, type Page } from '@playwright/test';

// Die Würfelwelt als Untergrund des Spiels (der normale Weg).

/** Wartet, bis der Spieler steht, und tut so, als wäre die Maus gefangen, damit die Spiellogik läuft. */
async function play(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?rd=3${query}`);
  await page.waitForFunction(() => (window as any).game?.ready, null, { timeout: 100_000 });
  await page.evaluate(() => Object.defineProperty((window as any).game.input, 'locked', { get: () => true }));
  return errors;
}

/** Freie Stelle neben dem Spieler: Höhe des obersten festen Blocks. */
const ground = (page: Page, dx: number) => page.evaluate((dx) => {
  const g = (window as any).game;
  const x = Math.floor(g.player.pos[0]) + dx, z = Math.floor(g.player.pos[2]);
  let y = Math.floor(g.player.pos[1]) + 8;
  while (g.world.getBlock(x, y, z) === 0) y--;
  return { x, y, z };
}, dx);

test('Würfelwelt: Spiel läuft mit Anzeigen, man steht auf dem Boden und geht', async ({ page }) => {
  const errors = await play(page, '');
  await expect(page.locator('#hotbar .slot')).toHaveCount(9);
  const height = () => page.evaluate(() => (window as any).game.player.pos[1] as number);
  await expect.poll(async () => { const y = await height(); await page.waitForTimeout(300); return (await height()) === y; }, { timeout: 30_000 }).toBe(true);
  const start = await page.evaluate(() => [...(window as any).game.player.pos]);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  const end = await page.evaluate(() => [...(window as any).game.player.pos]);
  expect(Math.hypot(end[0] - start[0], end[2] - start[2])).toBeGreaterThan(0.5);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#screen')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Würfelwelt: Ungestütztes stürzt ein, Öfen arbeiten', async ({ page }) => {
  const errors = await play(page, '&seed=ofen');
  const at = await ground(page, 3);
  // Sand in der Luft fällt und liegt danach auf dem Boden
  await page.evaluate(({ x, y, z }) => (window as any).game.world.applyCommand({ kind: 'setBlock', x, y: y + 5, z, id: 4 }), at);
  await expect.poll(() => page.evaluate(({ x, y, z }) => (window as any).game.world.getBlock(x, y + 1, z), at), { timeout: 30_000 }).toBe(4);
  // Ofen mit Sand und Kohle liefert Glas
  const furnace = await ground(page, -3);
  await page.evaluate(({ x, y, z }) => {
    const w = (window as any).game.world;
    w.applyCommand({ kind: 'setBlock', x, y: y + 1, z, id: 17, entity: 'furnace' });
    w.applyCommand({ kind: 'setSlot', x, y: y + 1, z, slot: 0, stack: { key: 'voxel:sand', count: 1 } });
    w.applyCommand({ kind: 'setSlot', x, y: y + 1, z, slot: 1, stack: { key: 'voxel:coal', count: 1 } });
  }, furnace);
  await expect.poll(() => page.evaluate(({ x, y, z }) => (window as any).game.world.entityAt(x, y + 1, z)?.inv.get(2)?.key, furnace), { timeout: 60_000 }).toBe('voxel:glass');
  expect(errors).toEqual([]);
});

test('Würfelwelt behält Gebautes, Truhe, Inventar und Stelle über ein Neuladen', async ({ page }) => {
  const errors = await play(page, '&seed=speichern&form=klein&size=8192');
  const at = await ground(page, 3);
  await page.evaluate(({ x, y, z }) => {
    const g = (window as any).game, w = g.world;
    w.applyCommand({ kind: 'setBlock', x, y: y + 1, z, id: 18, entity: 'chest' });
    w.applyCommand({ kind: 'setSlot', x, y: y + 1, z, slot: 5, stack: { key: 'voxel:wool', count: 7 } });
    g.inventory.set(0, { key: 'voxel:stick', count: 3 });
    g.player.pos[0] += 2;
    return g.save();
  }, at);
  const before = await page.evaluate(() => [...(window as any).game.player.pos]);
  // Ohne Angaben: dieselbe Welt
  await play(page, '');
  const found = await page.evaluate(({ x, y, z }) => {
    const g = (window as any).game;
    return {
      block: g.world.getBlock(x, y + 1, z), chest: g.world.entityAt(x, y + 1, z)?.inv.get(5)?.count,
      held: g.inventory.get(0)?.count, x: g.player.pos[0],
    };
  }, at);
  expect(found).toMatchObject({ block: 18, chest: 7, held: 3 });
  expect(found.x).toBeCloseTo(before[0], 0);
  expect(errors).toEqual([]);
});

test('Würfelwelt: neue Welt und Weltliste im Menü', async ({ page }) => {
  const errors = await play(page, '&seed=erste');
  await page.evaluate(() => (window as any).game.save());
  await page.reload();
  await page.click('#menu [data-go="new"]');
  await page.fill('#seedinput', 'zweite');
  await page.selectOption('#newform', 'projective');
  await page.selectOption('#newsize', '65536x65536');
  await page.click('#newworld [type="submit"]');
  await page.waitForURL(/seed=zweite/);
  await page.waitForFunction(() => (window as any).game?.ready, null, { timeout: 100_000 });
  expect(await page.evaluate(() => (window as any).game.world.shape.form)).toBe('projective');
  await page.click('#menu [data-go="worlds"]');
  await expect(page.locator('#worlds .row', { hasText: 'erste' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Würfelwelt: Fernsicht aus groben Würfeln, die Gebautes zeigt', async ({ page }) => {
  const errors = await play(page, '&seed=weit');
  const far = () => page.evaluate(() => (window as any).game.chunks.far as { shown: number; pending: number });
  await expect.poll(async () => (await far()).shown, { timeout: 90_000 }).toBeGreaterThan(50);
  await expect.poll(async () => (await far()).pending, { timeout: 90_000 }).toBe(0);
  // Ein Block hoch über der Welt, dann so weit weg, dass nur noch die Fernsicht ihn zeigt
  const before = await page.evaluate(() => {
    const g = (window as any).game;
    const x = Math.floor(g.player.pos[0]), z = Math.floor(g.player.pos[2]), y = Math.floor(g.player.pos[1]) + 20;
    for (let dx = 0; dx < 8; dx++) for (let dy = 0; dy < 8; dy++) for (let dz = 0; dz < 8; dz++) g.world.setBlock(x + dx, y + dy, z + dz, 3);
    g.player.flying = true;
    g.player.pos = [x + 700, y, z];
    g.player.snap();
    return { x, y, z };
  });
  await page.waitForTimeout(1000);
  await expect.poll(async () => (await far()).pending, { timeout: 90_000 }).toBe(0);
  const seen = await page.evaluate(({ x, y, z }) => {
    const g = (window as any).game;
    // Die Meshes liegen relativ zum Bezugspunkt, die Kamera auch
    const ox = g.player.pos[0] - g.camera.position.x, oz = g.player.pos[2] - g.camera.position.z;
    return g.scene.children.some((m: any) => {
      if (!m.visible || !(m.scale.x >= 2) || !m.geometry) return false;
      const p = m.geometry.attributes.position.array, s = m.scale.x;
      for (let i = 0; i < p.length; i += 3) {
        const vx = m.position.x + p[i] * s + ox, vy = m.position.y + p[i + 1] * s, vz = m.position.z + p[i + 2] * s + oz;
        if (vx >= x - s && vx <= x + 8 + s && vz >= z - s && vz <= z + 8 + s && vy >= y + 4 && vy <= y + 8 + s) return true;
      }
      return false;
    });
  }, before);
  expect(seen).toBe(true);
  expect(errors).toEqual([]);
  // V zweimal: dieselbe Ferne als freie Polygone
  for (let i = 0; i < 2; i++) await page.evaluate(() => (window as any).game.chunks.nextViewStyle());
  // Dreiecke ohne gemeinsame Ecken: so viele Indizes wie Ecken
  await expect.poll(() => page.evaluate(() => (window as any).game.scene.children.some(
    (m: any) => m.visible && m.scale.x >= 2 && m.geometry?.index?.count === m.geometry.attributes.position.count)), { timeout: 90_000 }).toBe(true);
  await expect.poll(async () => (await far()).pending, { timeout: 90_000 }).toBe(0);
  expect((await far()).shown).toBeGreaterThan(50);
});

test('Ohne Angaben startet die Würfelwelt; die alten Welten bleiben erreichbar', async ({ page }) => {
  await play(page, '');
  expect(await page.evaluate(() => (window as any).game.world.shape?.form)).toBeTruthy();
  await page.reload();
  await page.click('#menu [data-go="worlds"]');
  await page.click('#otherworlds');
  await page.waitForURL(/alt=1/);
  await page.waitForFunction(() => (window as any).game?.ready, null, { timeout: 100_000 });
  expect(await page.evaluate(() => (window as any).game.world.shape)).toBeUndefined();
  // Ein alter Link mit Welt-ID führt ebenfalls dorthin
  await page.goto('/?world=alte-welt&seed=alte-welt');
  await page.waitForFunction(() => (window as any).game?.ready, null, { timeout: 100_000 });
  expect(await page.evaluate(() => (window as any).game.world.shape)).toBeUndefined();
});
