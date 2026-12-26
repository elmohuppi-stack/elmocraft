import { expect, test, type Page } from '@playwright/test';

// Die Schutztests der alten Welt (persistence, datenschutz) für die Würfelwelt (K29).

const STONE = 3;
const AIR = 0;
const ready = (page: Page) => page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 100_000 });

async function open(page: Page, seed: string): Promise<void> {
  await page.goto(`/?rd=3&seed=${seed}`);
  await ready(page);
}

/** Ändert einen Block unter dem Spieler und gibt Stelle und neuen Wert zurück. */
const change = (page: Page) => page.evaluate(([stone, air]) => {
  const g = (window as any).game;
  const [x, y, z] = g.player.pos.map(Math.floor);
  const at = { x: x + 2, y: y - 1, z };
  const target = g.world.getBlock(at.x, at.y, at.z) === stone ? air : stone;
  if (!g.world.setBlock(at.x, at.y, at.z, target)) throw new Error('nicht gesetzt');
  return { ...at, target: target as number };
}, [STONE, AIR]);

const blockAt = (page: Page, at: { x: number; y: number; z: number }) =>
  page.evaluate((a) => (window as any).game.world.getBlock(a.x, a.y, a.z) as number, at);

test('Blöcke, Spieler und liegende Gegenstände überstehen einen Neustart', async ({ page }) => {
  await open(page, 'w-neustart');
  const at = await change(page);
  const x = await page.evaluate(() => {
    const g = (window as any).game;
    const [px, py, pz] = g.player.pos as number[];
    g.drops.spawn({ key: 'voxel:coal', count: 3 }, px + 6, py + 2, pz + 6);
    g.player.pos[0] += 5;
    g.player.pos[1] += 12; // im Freien, sonst sucht das Laden eine freie Nachbarstelle
    return g.player.pos[0] as number;
  });
  await page.evaluate(() => (window as any).game.save());
  await page.reload();
  await ready(page);
  expect(await blockAt(page, at)).toBe(at.target);
  expect(Math.abs((await page.evaluate(() => (window as any).game.player.pos[0] as number)) - x)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => (window as any).game.drops.snapshot().map((d: any) => d.stack))).toEqual([{ key: 'voxel:coal', count: 3 }]);
});

test('Autosave speichert ohne manuelles Speichern', async ({ page }) => {
  await open(page, 'w-autosave');
  const at = await change(page);
  await page.waitForTimeout(4_000);
  await page.reload();
  await ready(page);
  expect(await blockAt(page, at)).toBe(at.target);
});

test('Verlassen der Seite direkt nach einer Änderung verliert nichts', async ({ page }) => {
  await open(page, 'w-verlassen');
  const at = await change(page);
  await page.goto('about:blank');
  await page.waitForTimeout(1500);
  await open(page, 'w-verlassen');
  expect(await blockAt(page, at)).toBe(at.target);
});

test('eine Welt lässt sich nicht in zwei Tabs spielen', async ({ context, page }) => {
  await open(page, 'w-tabs');
  const second = await context.newPage();
  await second.goto('/?rd=3&seed=w-tabs');
  await expect(second.locator('#loading')).toContainText('anderen Tab', { timeout: 60_000 });
  await expect(second.locator('#play')).toBeDisabled();
});

test('eine gespeicherte Welt lässt sich aus dem Menü löschen', async ({ page }) => {
  await open(page, 'w-weg');
  await change(page);
  await page.evaluate(() => (window as any).game.save());
  await open(page, 'w-bleibt');
  await page.evaluate(() => (window as any).game.save());
  await page.locator('[data-go="worlds"]').click();
  page.once('dialog', (d) => d.accept());
  await page.locator('#worlds .row', { hasText: 'w-weg' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.locator('#worlds')).not.toContainText('w-weg');
  await expect(page.locator('#worlds')).toContainText('w-bleibt');
});
