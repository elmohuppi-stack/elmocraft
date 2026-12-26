//! Form und Größe der Welt und ein Rauschen, das sich an jedem Rand passend fortsetzt.
//!
//! Die Welt ist ein Rechteck, dessen Ränder verklebt sind. In der Darstellung läuft man einfach weiter;
//! dahinter liegt wieder die Welt, je nach Form gespiegelt:
//!
//! - Torus: (x + Lx, z) und (x, z + Lz) sind dieselbe Stelle.
//! - Kleinsche Flasche: (x + Lx, z) ebenso, aber (x, z + Lz) entspricht (Lx − x, z).
//! - Projektive Ebene: (x + Lx, z) entspricht (x, Lz − z), und (x, z + Lz) entspricht (Lx − x, z).
//!
//! Das Rauschen gibt Gitterpunkten, die dieselbe Stelle sind, denselben (mitgespiegelten) Gradienten.
//! Dadurch gibt es an keinem Rand eine Kante.

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Form {
    Torus,
    Klein,
    Projective,
}

#[derive(Clone, Copy)]
pub struct World {
    pub seed: u64,
    pub form: Form,
    /** Versuch: Berge bis etwa 3000 m (terrain.rs). */
    pub tall: bool,
    /** Umfang in Blöcken, Vielfaches von 4096. */
    pub lx: i64,
    pub lz: i64,
}

/** 16 Richtungen, als Zahlen ausgeschrieben, damit nativ und WebAssembly gleich rechnen. */
const DIRS: [(f64, f64); 16] = [
    (1.0, 0.0), (0.923879532511, 0.382683432365), (0.707106781187, 0.707106781187), (0.382683432365, 0.923879532511),
    (0.0, 1.0), (-0.382683432365, 0.923879532511), (-0.707106781187, 0.707106781187), (-0.923879532511, 0.382683432365),
    (-1.0, 0.0), (-0.923879532511, -0.382683432365), (-0.707106781187, -0.707106781187), (-0.382683432365, -0.923879532511),
    (0.0, -1.0), (0.382683432365, -0.923879532511), (0.707106781187, -0.707106781187), (0.923879532511, -0.382683432365),
];
const EDGES: [(f64, f64, f64); 12] = [
    (1.0, 1.0, 0.0), (-1.0, 1.0, 0.0), (1.0, -1.0, 0.0), (-1.0, -1.0, 0.0), (1.0, 0.0, 1.0), (-1.0, 0.0, 1.0),
    (1.0, 0.0, -1.0), (-1.0, 0.0, -1.0), (0.0, 1.0, 1.0), (0.0, -1.0, 1.0), (0.0, 1.0, -1.0), (0.0, -1.0, -1.0),
];

fn fade(t: f64) -> f64 {
    t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
}
fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}

impl World {
    /// Stellvertreter des Gitterpunkts (px, pz) und die Vorzeichen, mit denen sein Gradient hier gilt.
    /// An den zwei Drehpunkten der projektiven Ebene heben sich Gradienten auf (Vorzeichen 0).
    /// `s` = 1: das Gitter ist um eine halbe Zelle versetzt, beim Spiegeln tauschen dann andere Punkte.
    fn lattice(&self, px: i64, pz: i64, cell: i64, s: i64) -> (i64, i64, f64, f64) {
        debug_assert!(self.lx % cell == 0 && self.lz % cell == 0, "Zelle {cell} teilt die Welt nicht");
        let (nx, nz) = (self.lx / cell, self.lz / cell);
        match self.form {
            Form::Torus => (px.rem_euclid(nx), pz.rem_euclid(nz), 1.0, 1.0),
            Form::Klein => {
                let a = (px.rem_euclid(nx), pz.rem_euclid(2 * nz));
                let b = ((nx - px - s).rem_euclid(nx), (pz + nz).rem_euclid(2 * nz));
                if a <= b { (a.0, a.1, 1.0, 1.0) } else { (b.0, b.1, -1.0, 1.0) }
            }
            Form::Projective => {
                let wrap = |x: i64, z: i64| (x.rem_euclid(2 * nx), z.rem_euclid(2 * nz));
                let images = [
                    (wrap(px, pz), 1.0, 1.0),
                    (wrap(px + nx, nz - pz - s), 1.0, -1.0),
                    (wrap(nx - px - s, pz + nz), -1.0, 1.0),
                    (wrap(-px - s, -pz - s), -1.0, -1.0),
                ];
                let best = images.iter().map(|i| i.0).min().unwrap();
                let (mut sx, mut sz) = (None, None);
                for &(at, x, z) in &images {
                    if at != best {
                        continue;
                    }
                    sx = Some(if sx.is_some_and(|s| s != x) { 0.0 } else { x });
                    sz = Some(if sz.is_some_and(|s| s != z) { 0.0 } else { z });
                }
                (best.0, best.1, sx.unwrap(), sz.unwrap())
            }
        }
    }

    fn pick(&self, salt: u64, x: i64, y: i64, z: i64) -> u64 {
        crate::hash(self.seed ^ salt.wrapping_mul(0x9E37_79B9_7F4A_7C15), x ^ (y << 40), z)
    }

    /// Gradientenrauschen in der Ebene, etwa −1 bis 1. `cell` ist eine Zweierpotenz, höchstens der Umfang.
    pub fn noise2(&self, x: f64, z: f64, cell: i64, salt: u64) -> f64 {
        // Jedes zweite Feld ist versetzt, sonst lägen alle Nullstellen aufeinander
        let s = (salt & 1) as i64;
        let (u, v) = (x / cell as f64 - s as f64 * 0.5, z / cell as f64 - s as f64 * 0.5);
        let (px, pz) = (u.floor() as i64, v.floor() as i64);
        let (fx, fz) = (u - px as f64, v - pz as f64);
        let corner = |i: i64, j: i64| {
            let (qx, qz, sx, sz) = self.lattice(px + i, pz + j, cell, s);
            let (gx, gz) = DIRS[(self.pick(salt, qx, 0, qz) >> 60) as usize];
            sx * gx * (fx - i as f64) + sz * gz * (fz - j as f64)
        };
        let (sx, sz) = (fade(fx), fade(fz));
        1.41 * lerp(lerp(corner(0, 0), corner(1, 0), sx), lerp(corner(0, 1), corner(1, 1), sx), sz)
    }

    /// Gradientenrauschen im Raum, etwa −1 bis 1; `cy` ist die Zellhöhe. Nach oben und unten offen.
    pub fn noise3(&self, x: f64, y: f64, z: f64, cell: i64, cy: i64, salt: u64) -> f64 {
        let s = (salt & 1) as i64;
        let (u, t, v) = (x / cell as f64 - s as f64 * 0.5, y / cy as f64, z / cell as f64 - s as f64 * 0.5);
        let (px, py, pz) = (u.floor() as i64, t.floor() as i64, v.floor() as i64);
        let (fx, fy, fz) = (u - px as f64, t - py as f64, v - pz as f64);
        let corner = |i: i64, k: i64, j: i64| {
            let (qx, qz, sx, sz) = self.lattice(px + i, pz + j, cell, s);
            let (gx, gy, gz) = EDGES[((self.pick(salt, qx, py + k, qz) >> 32) % 12) as usize];
            sx * gx * (fx - i as f64) + gy * (fy - k as f64) + sz * gz * (fz - j as f64)
        };
        let (sx, sy, sz) = (fade(fx), fade(fy), fade(fz));
        let layer = |k: i64| lerp(lerp(corner(0, k, 0), corner(1, k, 0), sx), lerp(corner(0, k, 1), corner(1, k, 1), sx), sz);
        lerp(layer(0), layer(1), sy)
    }

    /// Stelle im Grundrechteck zu einer beliebigen Spalte, dazu ob x bzw. z dort gespiegelt ist.
    /// `n` ist der Umfang in derselben Einheit (Blöcke oder Würfel).
    pub fn canonical(&self, x: i64, z: i64, nx: i64, nz: i64) -> (i64, i64, bool, bool) {
        let (kx, kz) = (x.div_euclid(nx), z.div_euclid(nz));
        let mirror_x = self.form != Form::Torus && kz & 1 != 0;
        let mirror_z = self.form == Form::Projective && kx & 1 != 0;
        let (rx, rz) = (x.rem_euclid(nx), z.rem_euclid(nz));
        (if mirror_x { nx - 1 - rx } else { rx }, if mirror_z { nz - 1 - rz } else { rz }, mirror_x, mirror_z)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FORMS: [Form; 3] = [Form::Torus, Form::Klein, Form::Projective];

    #[test]
    fn noise_repeats_the_way_the_form_says() {
        for form in FORMS {
            let w = World { seed: 3, form, lx: 8192, lz: 4096, tall: false };
            let (lx, lz) = (w.lx as f64, w.lz as f64);
            for i in 0..200 {
                let (x, z) = (i as f64 * 41.3 - 900.0, i as f64 * 29.7 - 500.0);
                let here = w.noise2(x, z, 512, 1);
                let across_x = if form == Form::Projective { (x + lx, lz - z) } else { (x + lx, z) };
                let across_z = if form == Form::Torus { (x, z + lz) } else { (lx - x, z + lz) };
                for (a, b) in [across_x, across_z] {
                    assert!((w.noise2(a, b, 512, 1) - here).abs() < 1e-9, "{form:?} bei {x} {z}");
                    assert!((w.noise2(a, b, 512, 2) - w.noise2(x, z, 512, 2)).abs() < 1e-9, "{form:?} bei {x} {z}");
                    assert!((w.noise3(a, 7.0, b, 64, 32, 2) - w.noise3(x, 7.0, z, 64, 32, 2)).abs() < 1e-9, "{form:?}");
                }
            }
        }
    }

    #[test]
    fn noise_has_no_step_at_any_edge() {
        for form in FORMS {
            let w = World { seed: 5, form, lx: 4096, lz: 4096, tall: false };
            for i in 0..4096 {
                let t = i as f64 + 0.5;
                for (cell, salt) in [(64, 1), (1024, 1), (64, 2), (1024, 2)] {
                    for edge in [0.0, 2048.0, 4096.0] {
                        assert!((w.noise2(edge - 0.5, t, cell, salt) - w.noise2(edge + 0.5, t, cell, salt)).abs() < 0.06);
                        assert!((w.noise2(t, edge - 0.5, cell, salt) - w.noise2(t, edge + 0.5, cell, salt)).abs() < 0.06);
                    }
                }
            }
        }
    }

    #[test]
    fn canonical_columns_stay_inside_and_match_across_edges() {
        let w = World { seed: 1, form: Form::Projective, lx: 4096, lz: 4096, tall: false };
        assert_eq!(w.canonical(5, 7, 100, 100), (5, 7, false, false));
        assert_eq!(w.canonical(105, 7, 100, 100), (5, 92, false, true));
        assert_eq!(w.canonical(5, -1, 100, 100), (94, 99, true, false));
    }
}
