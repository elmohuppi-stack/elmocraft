import { expect, test } from '@playwright/test';

// B10 und B11 im Browser: Gegenstände überstehen das Neuladen, zwei Tabs, Export und Import.

const ready = () => (window as any).game?.ready === true;

test('liegende Gegenstände überstehen das Verlassen der Seite', async ({ page }) => {
  await page.goto('/?alt=1&seed=e2e-items');
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const g = (window as any).game;
    const [x, y, z] = g.player.pos as number[];
    g.drops.spawn({ key: 'voxel:coal', count: 3 }, x + 6, y + 2, z + 6);
  });
  await page.reload();
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  const drops = await page.evaluate(() => (window as any).game.drops.snapshot().map((d: any) => d.stack));
  expect(drops).toEqual([{ key: 'voxel:coal', count: 3 }]);
});

test('Items am Mauszeiger gehen beim Verlassen nicht verloren', async ({ page }) => {
  await page.goto('/?alt=1&seed=e2e-zeiger');
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const g = (window as any).game;
    g.screens.open('inventory');
    g.cursor.stack = { key: 'voxel:coal', count: 2 };
  });
  await page.reload();
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  // Entweder liegt der Stapel beim Spieler oder er ist schon wieder aufgesammelt
  await page.waitForFunction(() => {
    const g = (window as any).game;
    const inInventory = g.inventory.slots.some((s: any) => s?.key === 'voxel:coal' && s.count === 2);
    const onGround = g.drops.snapshot().some((d: any) => d.stack.key === 'voxel:coal' && d.stack.count === 2);
    return inInventory || onGround;
  }, null, { timeout: 30_000 });
});

test('eine Welt lässt sich nicht in zwei Tabs spielen', async ({ context, page }) => {
  await page.goto('/?alt=1&seed=e2e-tabs');
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  const second = await context.newPage();
  await second.goto('/?alt=1&seed=e2e-tabs');
  await expect(second.locator('#loading')).toContainText('anderen Tab', { timeout: 60_000 });
  await expect(second.locator('#play')).toBeDisabled();
});

test('eine Welt lässt sich exportieren und wieder importieren', async ({ page }) => {
  await page.goto('/?alt=1&seed=e2e-export');
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  await page.evaluate(() => (window as any).game.save());
  await page.reload();
  await page.waitForFunction(ready, null, { timeout: 90_000 });

  await page.locator('[data-go="worlds"]').click();
  const download = page.waitForEvent('download');
  await page.locator('#worlds .row', { hasText: 'e2e-export' }).getByRole('button', { name: 'Export' }).click();
  const file = await (await download).path();
  await page.locator('#importfile').setInputFiles(file);
  await expect(page.locator('#worlds')).toContainText('e2e-export (Import)');
});
