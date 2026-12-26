//! Freie Polygone für die Fernsicht: eine Haut, die der wahren Geländeform folgt (Surface Nets).
//!
//! An jeder Zellmitte steht, wie tief sie im Fels liegt (`density`, in Blöcken, über 0 = fest). Zwischen acht
//! Zellmitten, von denen manche fest sind und manche nicht, liegt eine Ecke, und zwar im Mittel der Stellen,
//! an denen die Kanten die Oberfläche schneiden. Das Gelände ist in der Höhe linear, seine Höhe stimmt deshalb.
//!
//! Je Ecke vier Bytes: x, y, z in Achtelzellen (um `OFFSET` Zellen verschoben) und die Kachel; je drei Ecken
//! ein Dreieck. Wasser ist eine ebene Fläche auf Meereshöhe.

use super::lod::{at, T};
use super::*;
use crate::view::Blocks;

/** Damit auch Ecken und Schürzen außerhalb des Würfels als Byte passen. */
pub const OFFSET: f64 = 4.0;
pub const SCALE: f64 = 8.0;

type V = [f64; 3];

fn push(out: &mut Vec<u8>, tri: [V; 3], tile: u8) {
    for p in tri {
        let byte = |v: f64| ((v + OFFSET) * SCALE).round().clamp(0.0, 255.0) as u8;
        out.extend_from_slice(&[byte(p[0]), byte(p[1]), byte(p[2]), tile]);
    }
}

fn normal(a: V, b: V, c: V) -> V {
    let (u, v) = ([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
}

/** Die Ecke im Würfel zwischen den Zellmitten `c` und `c + 1`, in Zellen. */
fn vertex(density: &[f32], c: [i64; 3]) -> V {
    let value = |i: usize| density[at(c[0] + (i & 1) as i64, c[1] + (i >> 1 & 1) as i64, c[2] + (i >> 2) as i64)] as f64;
    let (mut sum, mut n) = ([0.0; 3], 0.0);
    for i in 0..8 {
        for axis in [1, 2, 4] {
            let j = i | axis;
            let (a, b) = (value(i), value(j));
            if i & axis != 0 || (a > 0.0) == (b > 0.0) {
                continue;
            }
            let t = a / (a - b);
            for d in 0..3 {
                sum[d] += (i >> d & 1) as f64 + if axis == 1 << d { t } else { 0.0 };
            }
            n += 1.0;
        }
    }
    std::array::from_fn(|d| c[d] as f64 + 0.5 + sum[d] / n)
}

/** `water` ist die Höhe des Meeresspiegels in Zellen, `wet` sagt je Spalte (z · T + x), ob dort Meer ist. */
pub fn mesh(ids: &[u32], density: &[f32], b: &Blocks, water: Option<(f64, &[bool])>, out: &mut Vec<u8>) {
    let solid = |p: [i64; 3]| density[at(p[0], p[1], p[2])] > 0.0;
    // Jede Kante zwischen zwei Zellmitten gehört genau einem Würfel der Fernsicht: dem ihrer unteren Zelle
    for y in 0..T {
        for z in 0..T {
            for x in 0..T {
                let p = [x, y, z];
                for d in 0..3usize {
                    let mut q = p;
                    q[d] += 1;
                    let here = solid(p);
                    if here == solid(q) {
                        continue;
                    }
                    let (u, v) = ((d + 1) % 3, (d + 2) % 3);
                    // Die vier Würfel um die Kante, von +d gesehen gegen den Uhrzeigersinn
                    let cubes = [(1, 1), (0, 1), (0, 0), (1, 0)].map(|(du, dv)| {
                        let mut c = p;
                        c[u] -= du;
                        c[v] -= dv;
                        c
                    });
                    let mut quad = cubes.map(|c| vertex(density, c));
                    let mut around = cubes;
                    if !here {
                        quad.reverse();
                        around.reverse();
                    }
                    let inside = if here { p } else { q };
                    let id = ids[at(inside[0], inside[1], inside[2])] as u16;
                    let tile = |n: V| {
                        let face = if n[1].abs() >= n[0].abs().max(n[2].abs()) { if n[1] > 0.0 { 0 } else { 1 } } else { 2 };
                        b.tile(id, face) as u8
                    };
                    for t in [[0, 1, 2], [0, 2, 3]] {
                        let tri = t.map(|i| quad[i]);
                        push(out, tri, tile(normal(tri[0], tri[1], tri[2])));
                    }
                    // Schürze an den Seiten des Würfels, damit zu anderen Stufen nichts klafft
                    for e in 0..4 {
                        let (a, c) = (around[e], around[(e + 1) % 4]);
                        if ![0, 2].iter().any(|&k| a[k] == c[k] && (a[k] == -1 || a[k] == T - 1)) {
                            continue;
                        }
                        let (s, t) = (quad[e], quad[(e + 1) % 4]);
                        let (below_s, below_t) = ([s[0], s[1] - 1.0, s[2]], [t[0], t[1] - 1.0, t[2]]);
                        let side = b.tile(id, 2) as u8;
                        for skirt in [[s, t, below_t], [s, below_t, below_s]] {
                            push(out, skirt, side);
                            push(out, [skirt[0], skirt[2], skirt[1]], side);
                        }
                    }
                }
            }
        }
    }
    let Some((height, wet)) = water else {
        return;
    };
    let tile = b.tile(WATER as u16, 0) as u8;
    for z in 0..T {
        let mut x = 0;
        while x < T {
            if !wet[(z * T + x) as usize] {
                x += 1;
                continue;
            }
            let start = x;
            while x < T && wet[(z * T + x) as usize] {
                x += 1;
            }
            let (x0, x1, z0, z1) = (start as f64, x as f64, z as f64, z as f64 + 1.0);
            push(out, [[x0, height, z0], [x0, height, z1], [x1, height, z1]], tile);
            push(out, [[x0, height, z0], [x1, height, z1], [x1, height, z0]], tile);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TABLE: [u8; 40 * 5] = [0; 40 * 5];
    const LEN: usize = ((T + 2) * (T + 2) * (T + 4)) as usize;

    fn slope(height: impl Fn(i64, i64) -> f64) -> Vec<u8> {
        let mut density = vec![-1.0f32; LEN];
        for y in -1..=T + 2 {
            for z in -1..=T {
                for x in -1..=T {
                    density[at(x, y, z)] = (height(x, z) - (y as f64 + 0.5)) as f32;
                }
            }
        }
        let mut out = Vec::new();
        mesh(&vec![STONE; LEN], &density, &Blocks(&TABLE), None, &mut out);
        out
    }

    #[test]
    fn a_flat_floor_lies_at_its_true_height() {
        let out = slope(|_, _| 5.25);
        // Die ersten Dreiecke sind die Haut; ihre Ecken liegen alle auf der Höhe, nur die Schürzen darunter
        let highest = out.chunks(4).map(|v| v[1]).max().unwrap();
        assert_eq!(highest as f64 / SCALE - OFFSET, 5.25);
    }

    #[test]
    fn a_tilted_floor_has_corners_between_the_cells() {
        let out = slope(|x, _| 4.0 + x as f64 * 0.25);
        let heights: std::collections::BTreeSet<u8> = out.chunks(4).map(|v| v[1]).collect();
        assert!(heights.len() > 8, "{heights:?}");
    }
}
