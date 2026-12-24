import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Schritt 0 (RICHTUNG): Der Rust-Kern läuft im Browser im Worker und liefert die Werte aus kern/golden.txt.
const golden = readFileSync(new URL('../kern/golden.txt', import.meta.url), 'utf8').split('\n');
const hashLine = golden.find((l) => l.startsWith('hash 0 0 0 '))!;
const noiseLine = golden.find((l) => l.startsWith('noise 0 0 0 16 4194304 '))!;

test('Rust-Kern im Worker liefert die Referenzwerte', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => (window as any).kernCheck !== undefined, null, { timeout: 60_000 });
  const probe = await page.evaluate(() => (window as any).kernCheck);
  expect(probe.error).toBeUndefined();
  expect(probe.hash).toBe(hashLine.split(' ')[4]);
  expect(probe.noise).toBe(noiseLine.split(' ')[6]);
});
