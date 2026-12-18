import type { WorkerRequest } from '../workers/WorldWorker';

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;

interface Slot {
  worker: Worker;
  inflight: number;
}

/** Kleiner Worker-Pool mit begrenzter Parallelität pro Worker. */
export class WorkerPool {
  private slots: Slot[] = [];
  private callbacks = new Map<number, (data: any) => void>();
  private nextId = 1;

  constructor(size: number, private perWorker = 2) {
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('../workers/WorldWorker.ts', import.meta.url), { type: 'module' });
      const slot: Slot = { worker, inflight: 0 };
      worker.onmessage = (e) => {
        slot.inflight--;
        const cb = this.callbacks.get(e.data.id);
        this.callbacks.delete(e.data.id);
        cb?.(e.data);
      };
      this.slots.push(slot);
    }
  }

  get size() { return this.slots.length; }

  freeSlots(): number {
    let n = 0;
    for (const s of this.slots) n += this.perWorker - s.inflight;
    return n;
  }

  submit(req: DistributiveOmit<WorkerRequest, 'id'>, transfer: Transferable[], cb: (data: any) => void): boolean {
    let best: Slot | null = null;
    for (const s of this.slots) if (s.inflight < this.perWorker && (!best || s.inflight < best.inflight)) best = s;
    if (!best) return false;
    const id = this.nextId++;
    this.callbacks.set(id, cb);
    best.inflight++;
    best.worker.postMessage({ ...req, id }, transfer);
    return true;
  }

  dispose() {
    for (const s of this.slots) s.worker.terminate();
  }
}
