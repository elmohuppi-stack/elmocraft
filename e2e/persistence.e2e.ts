import { expect, test, type Page } from '@playwright/test';
import { WORLD_BLOCKS } from '../src/world/Torus';

// Ein Browserkontext je Test: IndexedDB und localStorage sind dort frisch.

const STONE = 3;
const AIR = 0;

/** Lädt eine Welt und wartet, bis der Spieler gespawnt ist. */
async function openWorld(page: Page, seed: string): Promise<void> {
  await page.goto(`/?alt=1&seed=${encodeURIComponent(seed)}`);
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 90_000 });
}

/** Ein Block direkt unter dem Spieler, leicht seitlich versetzt. */
async function probe(page: Page): Promise<{ x: number; y: number; z: number; before: number }> {
  return page.evaluate(() => {
    const g = (window as any).game;
    const [px, py, pz] = g.player.pos as number[];
    const x = Math.floor(px) + 2;
    const y = Math.floor(py) - 1;
    const z = Math.floor(pz);
    return { x, y, z, before: g.world.getBlock(x, y, z) as number };
  });
}

test('Startseite lädt ohne Fehler und zeigt das Menü', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });

  await page.goto('/?alt=1');
  await expect(page.locator('#play')).toBeVisible();
  await expect(page.locator('#worlds')).toContainText('Noch keine gespeicherte Welt');
  expect(errors).toEqual([]);
});

test('veränderte Blöcke und der Spielerstand überleben einen Neustart', async ({ page }) => {
  const seed = 'e2e-neustart';
  await openWorld(page, seed);

  const { x, y, z, before } = await probe(page);
  const target = before === STONE ? AIR : STONE;
  await page.evaluate(({ x, y, z, target }) => {
    const g = (window as any).game;
    g.world.setBlock(x, y, z, target);
    g.player.pos[0] += 5; // Spielerstand verändern, damit er gespeichert werden muss
  }, { x, y, z, target });
  const movedX = await page.evaluate(() => (window as any).game.player.pos[0] as number);

  await page.evaluate(() => (window as any).game.save());
  await page.reload();
  await openWorld(page, seed);

  const after = await page.evaluate(({ x, y, z }) => (window as any).game.world.getBlock(x, y, z), { x, y, z });
  expect(after).toBe(target);

  // Die Position liegt auf dem Torus (modulo Weltumfang). Beim Laden wird der Spieler auf die
  // Blockmitte gesetzt und, falls die Zelle nicht frei ist, auf eine Nachbarzelle (findSpawnSpot).
  // Deshalb genügt eine Abweichung von höchstens einem Block.
  const restoredX = await page.evaluate(() => (window as any).game.player.pos[0] as number);
  const S = WORLD_BLOCKS;
  const delta = ((restoredX - movedX) % S + S + S / 2) % S - S / 2;
  expect(Math.abs(delta)).toBeLessThanOrEqual(1);
});

test('die Welt steht im Menü und ist als aktiv markiert', async ({ page }) => {
  const seed = 'e2e-liste';
  await openWorld(page, seed);
  await page.evaluate(() => (window as any).game.save());
  await page.reload();
  await openWorld(page, seed);

  const row = page.locator('#worlds .row', { hasText: seed });
  await expect(row).toContainText('(aktiv)');
  // Über den Text statt über die Rolle: Playwright findet den deaktivierten Button per Rolle nicht (geprüft im DOM: vorhanden, disabled)
  await expect(row.locator('button', { hasText: 'Löschen' })).toBeDisabled();
});

test('Autosave speichert ohne manuelles Speichern (Prüfung alle 2 s)', async ({ page }) => {
  test.setTimeout(120_000);
  const seed = 'e2e-autosave';
  await openWorld(page, seed);

  const { x, y, z, before } = await probe(page);
  const target = before === STONE ? AIR : STONE;
  await page.evaluate(({ x, y, z, target }) => (window as any).game.world.setBlock(x, y, z, target), { x, y, z, target });

  // Nichts speichern, nur warten: der Autosave prüft alle 2 Sekunden und speichert bei Änderungen
  await page.waitForTimeout(4_000);
  await page.reload();
  await openWorld(page, seed);

  const after = await page.evaluate(({ x, y, z }) => (window as any).game.world.getBlock(x, y, z), { x, y, z });
  expect(after).toBe(target);
});

// Beim Verlassen der Seite werden veränderte Chunks zusätzlich synchron im localStorage gesichert
// (Phase 0, B5), weil IndexedDB-Schreibvorgänge beim Entladen abgebrochen werden.
test('Verlassen der Seite speichert Änderungen seit dem letzten Autosave', async ({ page }) => {
  const seed = 'e2e-verlassen';
  await openWorld(page, seed);

  const { x, y, z, before } = await probe(page);
  const target = before === STONE ? AIR : STONE;
  await page.evaluate(({ x, y, z, target }) => (window as any).game.world.setBlock(x, y, z, target), { x, y, z, target });

  // Kein manuelles Speichern: die Seite wird nur verlassen
  await page.goto('about:blank');
  await page.waitForTimeout(1500);
  await openWorld(page, seed);

  const after = await page.evaluate(({ x, y, z }) => (window as any).game.world.getBlock(x, y, z), { x, y, z });
  expect(after).toBe(target);
});

test('eine gespeicherte Welt lässt sich aus dem Menü öffnen und löschen', async ({ page }) => {
  const other = 'e2e-andere';
  const active = 'e2e-aktiv';

  await openWorld(page, other);
  await page.evaluate(() => (window as any).game.save());

  await openWorld(page, active);
  await page.evaluate(() => (window as any).game.save());
  await page.reload();
  await openWorld(page, active);

  // Die andere Welt öffnet sich über die Liste
  await page.locator('[data-go="worlds"]').click();
  await page.locator('#worlds .row', { hasText: other }).getByRole('button', { name: 'Spielen' }).click();
  await page.waitForURL(new RegExp(`seed=${other}`));
  await openWorld(page, other);

  // Zurück zur aktiven Welt und die andere löschen
  await openWorld(page, active);
  await page.locator('[data-go="worlds"]').click();
  page.once('dialog', (d) => d.accept());
  await page.locator('#worlds .row', { hasText: other }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.locator('#worlds')).not.toContainText(other);
  await expect(page.locator('#worlds')).toContainText(active);
});

test('ein neuer Seed im Formular startet die passende Welt', async ({ page }) => {
  await page.goto('/?alt=1');
  await page.locator('[data-go="new"]').click();
  await page.locator('#seedinput').fill('e2e-formular');
  await page.locator('#newworld button[type="submit"]').click();
  await page.waitForURL(/seed=e2e-formular/);
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 90_000 });
  expect(await page.evaluate(() => (window as any).game.seed)).toBe('e2e-formular');
});

test('die Sichtweite aus den Einstellungen wirkt sofort und bleibt erhalten', async ({ page }) => {
  await page.goto('/?alt=1&seed=e2e-einstellungen');
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 90_000 });

  await page.locator('[data-go="options"]').click();
  await page.locator('#set-view').fill('4');
  await page.locator('#set-view').dispatchEvent('input');
  expect(await page.evaluate(() => (window as any).game.chunks.viewDistance)).toBe(4);

  await page.reload();
  await page.waitForFunction(() => (window as any).game?.ready === true, null, { timeout: 90_000 });
  expect(await page.evaluate(() => (window as any).game.chunks.viewDistance)).toBe(4);
});
