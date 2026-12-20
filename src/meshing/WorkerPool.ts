import type { WorkerRequest } from '../workers/WorldWorker';

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;

type Callback = (data: any) => void;

interface Slot {
  worker: Worker;
  inflight: number;
  /** Aufträge, die dieser Worker noch beantworten muss. */
  ids: Set<number>;
}

/** Erzeugt einen Worker. Tests setzen eine Fabrik ein, die keinen echten Worker startet. */
export type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () => new Worker(new URL('../workers/WorldWorker.ts', import.meta.url), { type: 'module' });

/**
 * Kleiner Worker-Pool mit begrenzter Parallelität pro Worker.
 * Wirft ein Worker einen Fehler, bekommen alle seine offenen Aufträge eine Antwort mit `error`, damit
 * kein Chunk für immer im Zustand „im Aufbau“ hängen bleibt (Phase 0, B6).
 */
export class WorkerPool {
  private slots: Slot[] = [];
  private callbacks = new Map<number, Callback>();
  private nextId = 1;

  constructor(size: number, private perWorker = 2, factory: WorkerFactory = defaultFactory) {
    for (let i = 0; i < size; i++) {
      const slot: Slot = { worker: factory(), inflight: 0, ids: new Set() };
      slot.worker.onmessage = (e: MessageEvent) => this.finish(slot, e.data.id, e.data);
      slot.worker.onerror = (e: ErrorEvent) => this.failAll(slot, e.message || 'Worker-Fehler');
      this.slots.push(slot);
    }
  }

  get size() { return this.slots.length; }

  freeSlots(): number {
    let n = 0;
    for (const s of this.slots) n += this.perWorker - s.inflight;
    return n;
  }

  submit(req: DistributiveOmit<WorkerRequest, 'id'>, transfer: Transferable[], cb: Callback): boolean {
    let best: Slot | null = null;
    for (const s of this.slots) if (s.inflight < this.perWorker && (!best || s.inflight < best.inflight)) best = s;
    if (!best) return false;
    const id = this.nextId++;
    this.callbacks.set(id, cb);
    best.inflight++;
    best.ids.add(id);
    best.worker.postMessage({ ...req, id }, transfer);
    return true;
  }

  private finish(slot: Slot, id: number, data: unknown): void {
    if (!slot.ids.delete(id)) return; // schon beantwortet
    slot.inflight--;
    const cb = this.callbacks.get(id);
    this.callbacks.delete(id);
    cb?.(data);
  }

  private failAll(slot: Slot, message: string): void {
    console.error('Worker-Fehler:', message);
    for (const id of [...slot.ids]) this.finish(slot, id, { id, error: message });
  }

  dispose() {
    for (const s of this.slots) s.worker.terminate();
  }
}
