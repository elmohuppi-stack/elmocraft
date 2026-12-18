export type Vec3 = [number, number, number];

/**
 * Strahl gegen eine achsenparallele Box (Slab-Test). Gibt den Abstand zum Eintritt zurück,
 * null bei einem Fehlschuss oder wenn der Eintritt hinter `maxDist` liegt. Ein Startpunkt in der Box zählt als 0.
 */
export function rayBox(o: Vec3, d: Vec3, min: Vec3, max: Vec3, maxDist: number): number | null {
  let tmin = 0, tmax = maxDist;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return null;
    } else {
      let t1 = (min[i] - o[i]) / d[i], t2 = (max[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}
