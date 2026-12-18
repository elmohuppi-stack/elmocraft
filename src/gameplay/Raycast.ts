export interface RayHit {
  x: number; y: number; z: number; // getroffener Block
  nx: number; ny: number; nz: number; // Normale der getroffenen Fläche (Platzierungsrichtung)
  dist: number;
}

/** Voxel-Traversal nach Amanatides & Woo (DDA). Richtung muss normalisiert sein. */
export function raycast(
  isTarget: (x: number, y: number, z: number) => boolean,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxDist: number,
): RayHit | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx === 0 ? Infinity : Math.abs(1 / dx);
  const tdy = dy === 0 ? Infinity : Math.abs(1 / dy);
  const tdz = dz === 0 ? Infinity : Math.abs(1 / dz);
  let tmx = dx === 0 ? Infinity : (dx > 0 ? x + 1 - ox : ox - x) * tdx;
  let tmy = dy === 0 ? Infinity : (dy > 0 ? y + 1 - oy : oy - y) * tdy;
  let tmz = dz === 0 ? Infinity : (dz > 0 ? z + 1 - oz : oz - z) * tdz;
  let nx = 0, ny = 0, nz = 0, t = 0;

  for (;;) {
    if (isTarget(x, y, z)) return { x, y, z, nx, ny, nz, dist: t };
    if (tmx < tmy && tmx < tmz) {
      t = tmx; if (t > maxDist) return null;
      x += sx; tmx += tdx; nx = -sx; ny = 0; nz = 0;
    } else if (tmy < tmz) {
      t = tmy; if (t > maxDist) return null;
      y += sy; tmy += tdy; nx = 0; ny = -sy; nz = 0;
    } else {
      t = tmz; if (t > maxDist) return null;
      z += sz; tmz += tdz; nx = 0; ny = 0; nz = -sz;
    }
  }
}
