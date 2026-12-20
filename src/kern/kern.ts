/**
 * Ganzzahlige Weltfunktionen aus dem Rust-Kern (Ordner `kern/`, siehe docs/RICHTUNG.md).
 * Gleiche Eingaben ergeben dieselben Werte wie nativ; `kern/golden.txt` hält die Referenz.
 *
 * Die Werte sind 64-Bit-Ganzzahlen und werden deshalb als BigInt übergeben.
 */
export interface Kern {
  /** Zufallswert aus Seed und Gitterkoordinaten (64 Bit). */
  hash(seed: bigint, x: bigint, z: bigint): bigint;
  /** Wertrauschen auf dem Torus, 0 bis 65535. `cell` und `world` in Blöcken, Zweierpotenzen. */
  noise(seed: bigint, x: bigint, z: bigint, cell: bigint, world: bigint): number;
}

interface KernExports {
  kern_hash(seed: bigint, x: bigint, z: bigint): bigint;
  kern_noise(seed: bigint, x: bigint, z: bigint, cell: bigint, world: bigint): number;
}

/** Startet den Kern aus den Bytes einer WebAssembly-Datei. */
export async function instantiateKern(bytes: BufferSource): Promise<Kern> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports as unknown as KernExports;
  // WebAssembly kennt nur vorzeichenbehaftete 64-Bit-Werte. Die Seeds und Hashes sind vorzeichenlos
  // (u64), deshalb wird am Rand umgerechnet: Eingabe als i64, Ausgabe als u64.
  return {
    hash: (seed, x, z) => BigInt.asUintN(64, e.kern_hash(BigInt.asIntN(64, seed), BigInt.asIntN(64, x), BigInt.asIntN(64, z))),
    noise: (seed, x, z, cell, world) =>
      e.kern_noise(BigInt.asIntN(64, seed), BigInt.asIntN(64, x), BigInt.asIntN(64, z), BigInt.asIntN(64, cell), BigInt.asIntN(64, world)),
  };
}

/** Lädt den Kern über eine URL (im Browser). */
export async function loadKern(url: string): Promise<Kern> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weltkern nicht geladen: ${url} (${res.status})`);
  return instantiateKern(await res.arrayBuffer());
}
