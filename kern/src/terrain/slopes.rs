//! 45°-Fernsicht (Versuch): eine Haut über die Zellen der groben Würfel (Marching Cubes mit nur voll oder
//! leer). Die Ecken liegen in der Mitte zwischen zwei Zellen, deshalb entstehen ebene und 45° schräge Flächen,
//! an räumlichen Ecken auch steilere Dreiecke.
//!
//! Je Ecke vier Bytes: x, y, z in halben Zellen (um `OFFSET` verschoben) und die Kachel; je drei Ecken ein
//! Dreieck. Wasser bleibt eine ebene Fläche.

use super::lod::{at, T};
use super::*;
use crate::view::Blocks;
use std::sync::OnceLock;

/** Damit auch Schürzen unter dem Würfel als Byte passen. */
pub const OFFSET: i64 = 8;

type P = [i64; 3];

fn corner(i: usize) -> P {
    [(i & 1) as i64, (i >> 1 & 1) as i64, (i >> 2) as i64]
}

fn sub(a: P, b: P) -> P {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn normal(a: P, b: P, c: P) -> P {
    let (u, v) = (sub(b, a), sub(c, a));
    [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
}

/** Wie schlecht ein Dreieck ist: groß, oder flach auf einer Seite der Zelle (dort läge es doppelt). */
fn cost(a: P, b: P, c: P) -> f64 {
    let n = normal(a, b, c);
    let flat_on_side = (0..3).any(|d| a[d] == b[d] && a[d] == c[d] && a[d] != 1);
    ((n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) as f64).sqrt() + if flat_on_side { 1000.0 } else { 0.0 }
}

/** Die günstigste Zerlegung eines Vielecks in Dreiecke. */
fn split(ring: &[P]) -> (f64, Vec<[P; 3]>) {
    let n = ring.len();
    if n < 3 {
        return (0.0, Vec::new());
    }
    let mut best = (f64::MAX, Vec::new());
    for m in 1..n - 1 {
        let (left, mut tris) = split(&ring[..=m]);
        // Das Dreieck steht auf der Kante vom ersten zum letzten Punkt, links und rechts bleibt je ein Stück
        let (right, more) = split(&ring[m..]);
        let total = left + right + cost(ring[0], ring[m], ring[n - 1]);
        if total < best.0 {
            tris.extend(more);
            tris.push([ring[0], ring[m], ring[n - 1]]);
            best = (total, tris);
        }
    }
    best
}

/**
 * Dreiecke für jede der 256 Belegungen der acht Ecken, in halben Kantenlängen (0 bis 2), von außen gegen den
 * Uhrzeigersinn. Gebaut aus den Schnittkanten auf den sechs Seiten; bei zwei schräg gegenüber liegenden vollen
 * Ecken bleiben diese getrennt. Das hängt nur von der Seite ab, also passen Nachbarzellen zusammen.
 */
fn table() -> &'static Vec<Vec<[P; 3]>> {
    static TABLE: OnceLock<Vec<Vec<[P; 3]>>> = OnceLock::new();
    TABLE.get_or_init(|| {
        // Die Seiten als Ecken im Umlauf, von außen gesehen
        const FACES: [[usize; 4]; 6] =
            [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
        let middle = |a: usize, b: usize| {
            let (p, q) = (corner(a), corner(b));
            [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
        };
        (0..256)
            .map(|bits| {
                let full = |c: usize| bits >> c & 1 == 1;
                let mut next: Vec<(P, P)> = Vec::new();
                for f in FACES {
                    for i in 0..4 {
                        // Ein Lauf voller Ecken beginnt bei i
                        if !full(f[i]) || full(f[(i + 3) % 4]) {
                            continue;
                        }
                        let mut j = i;
                        while full(f[(j + 1) % 4]) {
                            j += 1;
                        }
                        next.push((middle(f[(i + 3) % 4], f[i]), middle(f[j % 4], f[(j + 1) % 4])));
                    }
                }
                let mut tris = Vec::new();
                while let Some((start, mut to)) = next.pop() {
                    let mut ring = vec![start];
                    while to != start {
                        ring.push(to);
                        let i = next.iter().position(|e| e.0 == to).expect("Ring schließt sich");
                        to = next.swap_remove(i).1;
                    }
                    tris.extend(split(&ring).1);
                }
                tris
            })
            .collect()
    })
}

/**
 * Ebene Quadrate, um sie zusammenzufassen: (Achse, nach außen positiv, Ebene, Versatz) → Kachel je Feld.
 * Der Versatz ist 1 für die Haut (ihr Gitter liegt auf den Zellmitten) und 0 für Wasser.
 */
type Flats = std::collections::BTreeMap<(usize, bool, i64, i64), Vec<u16>>;

const SPAN: usize = (T + 1) as usize;

/** `a`, `b` sind der Anfang des Quadrats entlang der beiden anderen Achsen, in halben Zellen. */
fn put_flat(flats: &mut Flats, key: (usize, bool, i64, i64), a: i64, b: i64, tile: u8) {
    let index = |v: i64| ((v - key.3) / 2 + 1) as usize;
    let mask = flats.entry(key).or_insert_with(|| vec![0; SPAN * SPAN]);
    mask[index(b) * SPAN + index(a)] = tile as u16 + 1;
}

fn push(out: &mut Vec<u8>, tri: [P; 3], tile: u8) {
    for p in tri {
        out.extend_from_slice(&[(p[0] + OFFSET) as u8, (p[1] + OFFSET) as u8, (p[2] + OFFSET) as u8, tile]);
    }
}

/** Die Ecken stehen in halben Zellen, die Zellmitte der Zelle i also bei 2i + 1. */
pub fn mesh(ids: &[u32], b: &Blocks, out: &mut Vec<u8>) {
    let solid = |id: u32| id != AIR && id != WATER;
    let table = table();
    let mut flats = Flats::new();
    // Eine Zelle mehr als der Würfel breit ist: so überlappen Nachbarn statt Ritzen zu lassen
    for y in -1..T {
        for z in -1..T {
            for x in -1..T {
                let cells: [u32; 8] = std::array::from_fn(|i| {
                    let c = corner(i);
                    ids[at(x + c[0], y + c[1], z + c[2])]
                });
                let bits = (0..8).fold(0, |bits, i| bits | (solid(cells[i]) as usize) << i);
                if bits == 0 || bits == 255 {
                    continue;
                }
                // Die oberste volle Ecke färbt
                let id = (0..8).rev().filter(|i| solid(cells[*i])).max_by_key(|i| corner(*i)[1]).map(|i| cells[i]).unwrap();
                let origin = [2 * x + 1, 2 * y + 1, 2 * z + 1];
                // Vier volle Ecken auf einer Seite und sonst nichts: ein ebenes Quadrat
                let flat = [(0x55, 0, true), (0xAA, 0, false), (0x33, 1, true), (0xCC, 1, false), (0x0F, 2, true), (0xF0, 2, false)]
                    .into_iter()
                    .find(|f| f.0 == bits);
                for t in &table[bits] {
                    let tri = t.map(|p| [p[0] + origin[0], p[1] + origin[1], p[2] + origin[2]]);
                    let n = normal(tri[0], tri[1], tri[2]);
                    let face = if n[1].abs() >= n[0].abs().max(n[2].abs()) { if n[1] > 0 { 0 } else { 1 } } else { 2 };
                    let tile = b.tile(id as u16, face) as u8;
                    if flat.is_none() {
                        push(out, tri, tile);
                    }
                    // Schürze an den Seiten des Würfels, damit zu anderen Stufen nichts klafft
                    for e in 0..3 {
                        let (p, q) = (tri[e], tri[(e + 1) % 3]);
                        let edge = [0, 2].iter().any(|&d| p[d] == q[d] && (p[d] == -1 || p[d] == 2 * T + 1));
                        if edge {
                            let (below_p, below_q) = ([p[0], p[1] - 2, p[2]], [q[0], q[1] - 2, q[2]]);
                            let side = b.tile(id as u16, 2) as u8;
                            for skirt in [[p, q, below_q], [p, below_q, below_p]] {
                                push(out, skirt, side);
                                push(out, [skirt[0], skirt[2], skirt[1]], side);
                            }
                        }
                    }
                }
                if let Some((_, d, positive)) = flat {
                    let (u, v) = ((d + 1) % 3, (d + 2) % 3);
                    let face = if d != 1 { 2 } else if positive { 0 } else { 1 };
                    put_flat(&mut flats, (d, positive, origin[d] + 1, 1), origin[u], origin[v], b.tile(id as u16, face) as u8);
                }
            }
        }
    }
    // Wasser: nur die Oberfläche, auf der Zellgrenze wie in der Klötzchen-Sicht
    for y in 0..T {
        for z in 0..T {
            for x in 0..T {
                if ids[at(x, y, z)] == WATER && ids[at(x, y + 1, z)] == AIR {
                    put_flat(&mut flats, (1, true, 2 * y + 2, 0), 2 * z, 2 * x, b.tile(WATER as u16, 0) as u8);
                }
            }
        }
    }
    for ((d, positive, plane, shift), mut mask) in flats {
        let (u, v) = ((d + 1) % 3, (d + 2) % 3);
        for k in 0..SPAN {
            let mut j = 0;
            while j < SPAN {
                let m = mask[k * SPAN + j];
                if m == 0 {
                    j += 1;
                    continue;
                }
                let mut w = 1;
                while j + w < SPAN && mask[k * SPAN + j + w] == m {
                    w += 1;
                }
                let mut h = 1;
                while k + h < SPAN && (0..w).all(|q| mask[(k + h) * SPAN + j + q] == m) {
                    h += 1;
                }
                for r in 0..h {
                    mask[(k + r) * SPAN + j..(k + r) * SPAN + j + w].fill(0);
                }
                let corners = [(0, 0), (w, 0), (w, h), (0, h)].map(|(a, c)| {
                    let mut p = [0i64; 3];
                    p[d] = plane;
                    p[u] = 2 * (j + a) as i64 - 2 + shift;
                    p[v] = 2 * (k + c) as i64 - 2 + shift;
                    p
                });
                let order: [usize; 6] = if positive { [0, 1, 2, 0, 2, 3] } else { [0, 2, 1, 0, 3, 2] };
                for t in order.chunks(3) {
                    push(out, [corners[t[0]], corners[t[1]], corners[t[2]]], (m - 1) as u8);
                }
                j += w;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn one_full_corner_faces_away_from_it() {
        let t = &table()[1];
        assert_eq!(t.len(), 1);
        let n = normal(t[0][0], t[0][1], t[0][2]);
        assert!(n[0] > 0 && n[1] > 0 && n[2] > 0, "{n:?}");
    }

    #[test]
    fn the_skin_is_closed() {
        const N: i64 = 6;
        let mut edges: HashMap<(P, P), i32> = HashMap::new();
        let full = |p: P| p.iter().all(|v| (1..N).contains(v)) && crate::hash(5, p[0] * 7 + p[1], p[2]) % 2 == 0;
        for y in 0..N {
            for z in 0..N {
                for x in 0..N {
                    let bits = (0..8).fold(0, |bits, i| {
                        let c = corner(i);
                        bits | (full([x + c[0], y + c[1], z + c[2]]) as usize) << i
                    });
                    for t in &table()[bits] {
                        let t = t.map(|p| [p[0] + 2 * x, p[1] + 2 * y, p[2] + 2 * z]);
                        for e in 0..3 {
                            *edges.entry((t[e], t[(e + 1) % 3])).or_default() += 1;
                        }
                    }
                }
            }
        }
        // Jede Kante kommt so oft hin wie zurück
        for (&(a, b), &n) in &edges {
            assert_eq!(Some(&n), edges.get(&(b, a)), "{a:?} {b:?}");
        }
    }
}
