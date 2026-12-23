import { describe, expect, it, vi } from 'vitest';
import { WorkerPool } from '../../src/meshing/WorkerPool';

/** Fake-Worker: protokolliert Aufträge, lässt sie die Tests selbst beantworten oder Fehler melden. */
class FakeWorker {
  posted: { id: number }[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  postMessage(msg: { id: number }) { this.posted.push(msg); }
  terminate() {}
  reply(id: number, data: object = {}) { this.onmessage?.({ data: { id, ...data } } as MessageEvent); }
  fail(message: string) { this.onerror?.({ message } as ErrorEvent); }
}

function makePool(size = 1) {
  const workers: FakeWorker[] = [];
  const pool = new WorkerPool(size, 2, () => { const w = new FakeWorker(); workers.push(w); return w as unknown as Worker; });
  return { pool, workers };
}

const gen = (cx: number) => ({ type: 'gen' as const, seed: 's', cx, cz: 0, version: 5, sizeX: 2048, sizeZ: 2048 });

describe('WorkerPool', () => {
  it('liefert Antworten an den richtigen Auftrag', () => {
    const { pool, workers } = makePool();
    const got: unknown[] = [];
    pool.submit(gen(1), [], (d) => got.push(d));
    pool.submit(gen(2), [], (d) => got.push(d));
    workers[0].reply(workers[0].posted[1].id, { blocks: 'b' });
    expect(got).toEqual([{ id: workers[0].posted[1].id, blocks: 'b' }]);
  });

  it('meldet einen Worker-Fehler allen offenen Aufträgen, damit nichts hängen bleibt', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { pool, workers } = makePool();
    const cb = vi.fn();
    pool.submit(gen(1), [], cb);
    pool.submit(gen(2), [], cb);
    workers[0].fail('boom');
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb.mock.calls[0][0].error).toBe('boom');
    expect(pool.freeSlots()).toBe(2); // Plätze sind wieder frei
  });

  it('eine spätere Antwort auf einen schon gemeldeten Auftrag wird ignoriert', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { pool, workers } = makePool();
    const cb = vi.fn();
    pool.submit(gen(1), [], cb);
    const id = workers[0].posted[0].id;
    workers[0].fail('boom');
    workers[0].reply(id, { blocks: 'spät' });
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
