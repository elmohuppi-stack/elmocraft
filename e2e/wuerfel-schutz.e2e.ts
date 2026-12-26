import { expect, test, type Page } from '@playwright/test';

// Schutz der Spielstände in der Würfelwelt (B13 bis B17, B19).

const ready = (page: Page) => page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 100_000 });
const save = (page: Page) => page.evaluate(() => (window as any).game.save());
const worlds = (page: Page) => page.evaluate(() => (window as any).game.persistence.store.listWorlds() as Promise<{ id: string; name: string; gameMode: string }[]>);

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?rd=3${query}`);
  await ready(page);
}

/** Legt über das Menü eine neue Welt an. */
async function create(page: Page, name: string, seed: string, creative = false): Promise<void> {
  await page.click('#menu [data-go="new"]');
  await page.fill('#nameinput', name);
  await page.fill('#seedinput', seed);
  if (creative) await page.check('#newcreative');
  await page.click('#newworld [type="submit"]');
  await page.waitForURL(new RegExp(`name=${name}`));
  await ready(page);
}

test('Öfen arbeiten auch jenseits eines Randes (B13)', async ({ page }) => {
  await open(page, '&seed=rand&size=8192');
  await page.evaluate(() => {
    const g = (window as any).game;
    Object.defineProperty(g.input, 'locked', { get: () => true });
    g.player.flying = true;
    g.player.pos = [-300, 200, g.player.pos[2]];
    g.player.snap();
  });
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return g.world.isKnown(-300, 198, Math.floor(g.player.pos[2]));
  }, null, { timeout: 60_000 });
  const z = await page.evaluate(() => {
    const g = (window as any).game, w = g.world, z = Math.floor(g.player.pos[2]);
    // Ohne Command: ein gebauter Ofen mitten in der Luft stürzte ein
    w.setBlock(-300, 198, z, 17);
    w.ensureEntity(-300, 198, z, 'furnace');
    w.applyCommand({ kind: 'setSlot', x: -300, y: 198, z, slot: 0, stack: { key: 'voxel:sand', count: 1 } });
    w.applyCommand({ kind: 'setSlot', x: -300, y: 198, z, slot: 1, stack: { key: 'voxel:coal', count: 1 } });
    return z as number;
  });
  await expect.poll(() => page.evaluate((z) => (window as any).game.world.entityAt(-300, 198, z)?.inv.get(2)?.key, z), { timeout: 90_000 }).toBe('voxel:glass');
});

test('gleicher Seed ergibt eine neue Welt, und Namen bleiben (B14, B15)', async ({ page }) => {
  await open(page, '&seed=gleich&name=Eins');
  await save(page);
  await page.reload();
  await ready(page);
  await create(page, 'Zwei', 'gleich', true);
  await save(page);
  expect(await page.evaluate(() => (window as any).game.gameMode)).toBe('creative');
  expect((await worlds(page)).map((w) => [w.name, w.gameMode]).sort()).toEqual([['Eins', 'survival'], ['Zwei', 'creative']]);
  // Ohne Angaben in der Adresse öffnet sich dieselbe Welt unter demselben Namen
  await open(page, '');
  await save(page);
  await expect(page.locator('#curworld')).toContainText('Zwei');
  expect((await worlds(page)).map((w) => w.name).sort()).toEqual(['Eins', 'Zwei']);
});

test('ohne IndexedDB läuft das Spiel und sagt Bescheid (B16)', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new DOMException('gesperrt', 'SecurityError'); };
  });
  await open(page, '');
  await expect(page.locator('#curworld')).toContainText('wird nicht gespeichert');
});

test('eine Würfelwelt lässt sich exportieren und wieder importieren (B17)', async ({ page }) => {
  await open(page, '&seed=export&name=Sicherung');
  await save(page);
  await page.reload();
  await ready(page);
  await page.click('#menu [data-go="worlds"]');
  const download = page.waitForEvent('download');
  await page.locator('#worlds .row', { hasText: 'Sicherung' }).getByRole('button', { name: 'Export' }).click();
  const file = await (await download).path();
  await page.locator('#importfile').setInputFiles(file);
  await expect(page.locator('#worlds')).toContainText('Sicherung (Import)');
});

test('veränderte Würfel weit weg verlassen den Arbeitsspeicher und kommen zurück (K28)', async ({ page }) => {
  await open(page, '&seed=weit&mode=creative');
  await page.waitForFunction(() => {
    const g = (window as any).game, [x, , z] = g.player.pos.map(Math.floor);
    return g.world.isKnown(x + 3, 200, z);
  }, null, { timeout: 60_000 });
  const at = await page.evaluate(() => {
    const g = (window as any).game;
    Object.defineProperty(g.input, 'locked', { get: () => true });
    g.player.flying = true;
    const [x, , z] = g.player.pos.map(Math.floor);
    g.world.setBlock(x + 3, 200, z, 3);
    g.world.markPlaced(x + 3, 200, z, true);
    return { x: x + 3, z };
  });
  await save(page);
  const fly = (x: number) => page.evaluate((x) => {
    const g = (window as any).game;
    g.player.pos = [x, 200, g.player.pos[2]];
    g.player.snap();
  }, x);
  const held = () => page.evaluate(() => (window as any).game.world.held);
  const block = () => page.evaluate((a) => (window as any).game.world.getBlock(a.x, 200, a.z), at);
  await fly(at.x + 8000);
  await expect.poll(held).toEqual({ known: 1, packed: 0, open: 0 });
  await fly(at.x);
  await expect.poll(block, { timeout: 60_000 }).toBe(3);
  // Nach dem Neuladen weit weg: nur der Schlüssel ist bekannt
  await fly(at.x + 8000);
  await save(page);
  await page.reload();
  await ready(page);
  expect(await held()).toEqual({ known: 1, packed: 0, open: 0 });
});

test('ein nicht ladbarer Stand wird weder gespielt noch überschrieben (B19)', async ({ page }) => {
  await open(page, '&seed=fremd');
  await save(page);
  // Die gespeicherte Welt so ändern, als stamme sie von einem neueren Gelände
  const read = () => page.evaluate(() => new Promise<any>((resolve) => {
    const r = indexedDB.open('voxel-cubes');
    r.onsuccess = () => {
      const all = r.result.transaction('meta').objectStore('meta').getAll();
      all.onsuccess = () => resolve(all.result[0]);
    };
  }));
  await page.goto('/?alt=1');
  const stored = await read();
  await page.evaluate((rec) => new Promise<void>((resolve) => {
    const r = indexedDB.open('voxel-cubes');
    r.onsuccess = () => {
      const tx = r.result.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ ...rec, meta: { ...rec.meta, cubeGenerator: 99 } });
      tx.oncomplete = () => resolve();
    };
  }), stored);
  await page.goto('/?rd=3&seed=fremd');
  await expect(page.locator('#loading')).toContainText('Geländeversion 99', { timeout: 60_000 });
  await expect(page.locator('#play')).toBeDisabled();
  await page.evaluate(() => (window as any).game.save());
  await page.goto('/?alt=1');
  expect(await read()).toEqual({ ...stored, meta: { ...stored.meta, cubeGenerator: 99 } });
});
