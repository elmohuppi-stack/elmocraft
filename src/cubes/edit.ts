/**
 * Welche Würfel nach einer Änderung neu berechnet werden müssen. Ein Würfel rechnet mit 16 Blöcken Rand
 * (siehe kern/src/view.rs), sieht den ganzen Würfel über sich und von den beiden Ebenen darüber nur die
 * unterste undurchsichtige Schicht.
 */
export function affectedBy(lx: number, ly: number, lz: number, floorChanged: boolean): [number, number, number][] {
  const xs = [0, lx < 16 ? -1 : 1], zs = [0, lz < 16 ? -1 : 1];
  // 0: der Würfel selbst, −1: der darunter, +1: der darüber (nur wenn der Block in dessen Rand liegt)
  const ys = [0, -1];
  if (ly >= 16) ys.push(1);
  if (floorChanged) ys.push(-2, -3);
  const out: [number, number, number][] = [];
  for (const dy of new Set(ys)) for (const dz of zs) for (const dx of xs) out.push([dx, dy, dz]);
  return out;
}
