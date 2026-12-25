/**
 * Sperre je Welt gegen zwei Tabs (B11): Zwei Spiele auf derselben Welt überschreiben sich gegenseitig.
 * Nutzt die Web Locks API. Fehlt sie, gibt es keine Sperre.
 */
const nameOf = (worldId: string) => `elmocraft-world-${worldId}`;
/** Beim Neuladen gibt die alte Seite ihre Sperre erst kurz danach frei. */
const RETRIES = 10;
const RETRY_MS = 200;

let release: (() => void) | null = null;

function request(worldId: string): Promise<boolean> {
  return new Promise((resolve) => {
    void navigator.locks.request(nameOf(worldId), { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return undefined;
      }
      resolve(true);
      return new Promise<void>((done) => (release = done)); // hält die Sperre
    });
  });
}

/** Belegt die Welt für diesen Tab. false, wenn ein anderer Tab sie offen hat. */
export async function acquireWorldLock(worldId: string): Promise<boolean> {
  if (!navigator.locks) return true;
  for (let i = 0; i < RETRIES; i++) {
    if (await request(worldId)) return true;
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
  return false;
}

export function releaseWorldLock(): void {
  release?.();
  release = null;
}

/** Ist die Welt in irgendeinem Tab geöffnet? */
export async function isWorldOpen(worldId: string): Promise<boolean> {
  if (!navigator.locks) return false;
  const state = await navigator.locks.query();
  return !!state.held?.some((l) => l.name === nameOf(worldId));
}
