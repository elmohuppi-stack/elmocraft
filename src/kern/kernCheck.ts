/**
 * Prüft im Browser, dass der Rust-Kern im Worker dieselben Werte liefert wie nativ (kern/golden.txt).
 * Startet einen eigenen Worker, holt die Probe und beendet ihn wieder.
 */
export interface KernProbe {
  hash: string;
  noise: string;
}

export function runKernCheck(): Promise<KernProbe> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/WorldWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ hash?: string; noise?: string; error?: string }>) => {
      worker.terminate();
      if (e.data.error || e.data.hash === undefined || e.data.noise === undefined) {
        reject(new Error(e.data.error ?? 'Kern-Probe unvollständig'));
      } else {
        resolve({ hash: e.data.hash, noise: e.data.noise });
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || 'Worker-Fehler'));
    };
    worker.postMessage({ type: 'kern', id: 1, url: new URL('kern/elmo_kern.wasm', document.baseURI).href });
  });
}
