//! Grobe Würfel für die Fernsicht: 16³ Zellen zu je `s` = 2, 4, 8, 16 oder 32 Blöcken.
//!
//! Gezeigt werden Gelände samt Überhängen, schwebende Inseln, Wasser und bis `s` = 4 die Bäume; Höhlen nicht.
//! Was am Spieler verändert wurde, kommt als Liste von Zellen hinzu. Flächen wie in `view.rs` (je acht Bytes),
//! mit Koordinaten in Zellen; Licht gibt es hier nicht, alles liegt unter freiem Himmel.

use super::*;
use crate::view::Blocks;
use super::surface;

/** Zellen je Kante. */
pub(super) const T: i64 = 16;
/** Mit einer Zelle Rand ringsum, oben drei für die Schürzen. */
const G: i64 = T + 2;
const H: i64 = T + 4;
const SKY: u8 = 0xF0;

pub(super) fn at(x: i64, y: i64, z: i64) -> usize {
    (((y + 1) * G + z + 1) * G + x + 1) as usize
}

/** Die Zellen eines Würfels samt Rand: je Zelle der Block und, für die Polygone, wie tief ihre Mitte im Fels liegt. */
struct Cells {
    ids: Vec<u32>,
    density: Vec<f32>,
    /** Je Spalte (z · T + x): Liegt hier oder daneben der Grund unter dem Meer? */
    wet: Vec<bool>,
}

/** Die Zellen des Würfels (tx, ty, tz); leer (`None`), wenn er sicher keine Fläche hat. */
fn cells(w: &World, s: i64, tx: i64, ty: i64, tz: i64, patched: bool, smooth: bool) -> Option<Cells> {
    let size = T * s;
    let (ox, oy, oz) = (tx * size, ty * size, tz * size);
    let mut columns = Vec::with_capacity((G * G) as usize);
    let (mut low, mut high, mut isles) = (i64::MAX, SEA, false);
    let (bottom, top) = (oy - s, oy + size + 3 * s);
    for z in -1..=T {
        for x in -1..=T {
            let (wx, wz) = (ox + x * s + s / 2, oz + z * s + s / 2);
            // Im Versuch mit hohen Bergen zerbröseln die Inseln in groben Zellen: dort bleiben sie weg
            let (c, isle) = (column(w, wx, wz), if w.tall && s > 32 { None } else { island(w, wx, wz) });
            let reach = 3.0 + 34.0 * c.mountain;
            low = low.min((c.height - reach) as i64 - 1);
            high = high.max((c.height + 1.5 * reach) as i64 + 10);
            isles |= isle.is_some_and(|(a, b)| a < top && b >= bottom);
            columns.push((c, isle));
        }
    }
    // Ganz im Fels oder ganz in der Luft
    if !patched && !isles && (top < low || bottom > high) {
        return None;
    }

    let mut ids = vec![AIR; (G * G * H) as usize];
    let mut density = vec![-1.0f32; (G * G * H) as usize];
    for z in -1..=T {
        for x in -1..=T {
            let (c, isle) = columns[((z + 1) * G + x + 1) as usize];
            let (wx, wz) = (ox + x * s + s / 2, oz + z * s + s / 2);
            let reach = 3.0 + 34.0 * c.mountain;
            for y in -1..=T + 2 {
                let y0 = oy + y * s;
                let middle = y0 + s / 2;
                let depth = c.height - middle as f64;
                let mut deep = depth;
                if depth.abs() < 1.5 * reach {
                    let (nx, ny, nz) = (wx as f64, middle as f64, wz as f64);
                    let bulge = w.noise3(nx, ny, nz, 64, 40, 70) + 0.5 * w.noise3(nx, ny, nz, 32, 20, 71);
                    deep += bulge * reach;
                }
                let mut solid = deep > 0.0;
                let mut floating = false;
                if smooth {
                    // Die Polygone zeigen die wahre Form, auch die der Inseln
                    if let Some((a, b)) = isle {
                        let inside = (middle - a).min(b + 1 - middle) as f64;
                        floating = inside > 0.0;
                        deep = deep.max(inside);
                        solid = deep > 0.0;
                    }
                    density[at(x, y, z)] = deep as f32;
                } else {
                    // Die Schicht unter dem Meeresspiegel ist über tieferem Grund immer Wasser
                    if c.height < SEA as f64 && y0 < SEA && y0 + s >= SEA {
                        solid = false;
                    }
                    floating = isle.is_some_and(|(a, b)| 2 * ((b + 1).min(y0 + s) - a.max(y0)) >= s);
                }
                ids[at(x, y, z)] = if solid || floating {
                    STONE
                } else if y0 < SEA && c.height < (SEA + 40) as f64 {
                    WATER
                } else {
                    AIR
                };
            }
        }
    }

    // Oberste Zellen bekommen den Boden ihrer Spalte, darunter Erde und Fels
    for z in -1..=T {
        for x in -1..=T {
            let (c, isle) = columns[((z + 1) * G + x + 1) as usize];
            let ground = c.height as i64;
            for y in -1..=T + 2 {
                if ids[at(x, y, z)] != STONE {
                    continue;
                }
                let y0 = oy + y * s;
                let open = y == T + 2 || matches!(ids[at(x, y + 1, z)], AIR | WATER);
                let floating = isle.is_some_and(|(a, b)| y0 + s > a && y0 <= b);
                ids[at(x, y, z)] = if floating {
                    if open { GRASS } else { STONE }
                } else if open {
                    let block = soil(&c, ground, 1, w.tall);
                    // Wo die Bäume zu klein zum Zeigen sind, färbt der Wald den Boden
                    if s > 4 && block == GRASS && c.moisture > 0.15 && c.mountain <= 0.3 { LEAVES } else { block }
                } else if y0 + s / 2 > ground - 4 - s {
                    soil(&c, ground, 2, w.tall)
                } else {
                    STONE
                };
            }
        }
    }

    if s <= 4 {
        forest(w, s, ox, oy, oz, &mut ids);
        if smooth {
            // Baumkronen werden zu Buckeln
            for (id, deep) in ids.iter().zip(density.iter_mut()) {
                if *id == LEAVES && *deep <= 0.0 {
                    *deep = 0.35 * s as f32;
                }
            }
        }
    }
    let low_ground = |x: i64, z: i64| {
        let c = columns[((z + 1) * G + x + 1) as usize].0;
        c.height < SEA as f64
    };
    let wet = (0..T * T)
        .map(|i| (-1..=1).any(|dz| (-1..=1).any(|dx| low_ground(i % T + dx, i / T + dz))))
        .collect();
    Some(Cells { ids, density, wet })
}

/** Bäume wie in `trees`, auf die groben Zellen gerundet. */
fn forest(w: &World, s: i64, ox: i64, oy: i64, oz: i64, ids: &mut [u32]) {
    let size = T * s;
    for wz in oz - s - 2..oz + size + s + 2 {
        for wx in ox - s - 2..ox + size + s + 2 {
            let (qx, qz, _, _) = w.canonical(wx, wz, w.lx, w.lz);
            let roll = crate::hash(w.seed ^ 0x7EEE, qx, qz);
            if roll % 37 != 0 {
                continue;
            }
            let c = column(w, wx, wz);
            let desert = c.temperature > 0.25 && c.moisture < -0.05;
            let base = c.height as i64;
            if desert || (c.mountain > 0.3 && !w.tall) || c.height < (SEA + 3) as f64 || (c.moisture <= 0.15 && roll % 7 != 0) {
                continue;
            }
            if base > if w.tall { 380 } else { 140 } || base + 8 < oy - s || base - 8 > oy + size + 3 * s {
                continue;
            }
            let tall = 4 + (roll >> 32) as i64 % 3;
            // Bei groben Zellen nur der Kern der Krone, sonst wird aus jedem Baum ein Klotz
            let (r, lower) = if s > 2 { (1, -1) } else { (2, -2) };
            for dy in lower..=0 {
                for dz in -r..=r {
                    for dx in -r..=r {
                        let (x, y, z) = ((wx + dx - ox).div_euclid(s), (base + tall + dy - oy).div_euclid(s), (wz + dz - oz).div_euclid(s));
                        if (-1..=T).contains(&x) && (-1..=T + 2).contains(&y) && (-1..=T).contains(&z) && ids[at(x, y, z)] == AIR {
                            ids[at(x, y, z)] = LEAVES;
                        }
                    }
                }
            }
        }
    }
}

/// Flächen eines groben Würfels in der Form von `View::mesh`. `patch` sind Paare aus Zellenindex (samt Rand)
/// und Block: der veränderte Stand, der das Erzeugte ersetzt. Mit `smooth` kommen statt Vierecken die freien
/// Dreiecke (`surface`), im selben Kopf.
pub fn mesh(w: &World, s: i64, tx: i64, ty: i64, tz: i64, patch: &[(u32, u16)], smooth: bool, b: &Blocks) -> Vec<u8> {
    let mut out = vec![0u8; 8];
    let Some(Cells { mut ids, mut density, wet }) = cells(w, s, tx, ty, tz, !patch.is_empty(), smooth) else {
        return out;
    };
    for &(i, id) in patch {
        if let Some(cell) = ids.get_mut(i as usize) {
            *cell = id as u32;
            let deep = &mut density[i as usize];
            if (id as u32 == AIR) == (*deep > 0.0) {
                *deep = if id as u32 == AIR { -0.5 } else { 0.5 } * s as f32;
            }
        }
    }
    let size = if smooth {
        let level = (SEA - ty * T * s) as f64 / s as f64;
        let water = (level > 0.0 && level <= T as f64).then_some((level, wet.as_slice()));
        surface::mesh(&ids, &density, b, water, &mut out);
        12
    } else {
        quads(&ids, b, &mut out);
        8
    };
    let count = ((out.len() - 8) / size) as u32;
    out[0..4].copy_from_slice(&count.to_le_bytes());
    out
}

fn quads(ids: &[u32], b: &Blocks, out: &mut Vec<u8>) {
    let get = |c: [i64; 3]| ids[at(c[0], c[1], c[2])];
    let inside = |c: [i64; 3]| c.iter().all(|v| (0..T).contains(v));
    // Liegt in den zwei Zellen darüber etwas frei? Dann ist die Zelle nahe an der Oberfläche
    let near_air = |c: [i64; 3]| (1..=2).any(|d| c[1] + d <= T + 2 && get([c[0], c[1] + d, c[2]]) == AIR);
    let shows = |own: [i64; 3], other: [i64; 3]| {
        let (a, o) = (get(own), get(other));
        if !inside(own) || a == AIR {
            return false;
        }
        // An den Kanten des Würfels eine Schürze nahe der Oberfläche, damit zu gröberen Nachbarn nichts klafft
        // Wasser braucht keine: seine Seiten lägen nur sichtbar unter dem durchsichtigen Wasser davor
        o == AIR || (a != WATER && !inside(other) && (near_air(own) || near_air(other)))
    };
    let n = T as usize;
    let mut mask = vec![0i32; n * n];
    for d in 0..3usize {
        let (u, v) = ((d + 1) % 3, (d + 2) % 3);
        for i in 0..=T {
            // Vorder- und Rückseiten getrennt: an den Kanten kann eine Ebene beide haben
            for positive in [false, true] {
                for k in 0..n {
                    for j in 0..n {
                        let mut c = [0i64; 3];
                        c[u] = j as i64;
                        c[v] = k as i64;
                        c[d] = i - 1;
                        let first = c;
                        c[d] = i;
                        let (own, other) = if positive { (first, c) } else { (c, first) };
                        mask[k * n + j] = if shows(own, other) {
                            let face = if d != 1 { 2 } else if positive { 0 } else { 1 };
                            b.tile(get(own) as u16, face) as i32 + 1
                        } else {
                            0
                        };
                    }
                }
                for k in 0..n {
                    let mut j = 0;
                    while j < n {
                        let m = mask[k * n + j];
                        if m == 0 {
                            j += 1;
                            continue;
                        }
                        let mut width = 1;
                        while j + width < n && mask[k * n + j + width] == m {
                            width += 1;
                        }
                        let mut height = 1;
                        while k + height < n && (0..width).all(|q| mask[(k + height) * n + j + q] == m) {
                            height += 1;
                        }
                        for h in 0..height {
                            mask[(k + h) * n + j..(k + h) * n + j + width].fill(0);
                        }
                        let axis = d as u8 | if positive { 4 } else { 0 };
                        out.extend_from_slice(&[axis, i as u8, j as u8, k as u8, width as u8, height as u8, (m - 1) as u8, SKY]);
                        j += width;
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::world::Form;

    const W: World = World { seed: 7, form: Form::Torus, lx: 65536, lz: 65536, tall: false };
    const TABLE: [u8; 40 * 5] = [0; 40 * 5];

    fn count(out: &[u8]) -> usize {
        u32::from_le_bytes(out[0..4].try_into().unwrap()) as usize
    }

    #[test]
    fn deep_rock_and_high_air_have_no_faces() {
        for ty in [-20, 30] {
            assert_eq!(count(&mesh(&W, 2, 3, ty, 5, &[], false, &Blocks(&TABLE))), 0);
        }
    }

    #[test]
    fn every_level_shows_the_ground() {
        for s in [2, 4, 8, 16, 32] {
            let ground = column(&W, 40, 40).height as i64;
            let out = mesh(&W, s, 0, ground.div_euclid(16 * s), 0, &[], false, &Blocks(&TABLE));
            assert!(count(&out) > 0, "Stufe {s}");
            assert_eq!(out.len(), 8 + count(&out) * 8);
        }
    }

    #[test]
    fn a_changed_cell_in_the_air_appears() {
        let out = mesh(&W, 2, 3, 30, 5, &[(at(4, 4, 4) as u32, 3)], false, &Blocks(&TABLE));
        assert_eq!(count(&out), 6);
    }

    #[test]
    fn the_smooth_view_shows_the_ground_too() {
        for s in [2, 32] {
            let ground = column(&W, 40, 40).height as i64;
            let out = mesh(&W, s, 0, ground.div_euclid(16 * s), 0, &[], true, &Blocks(&TABLE));
            assert!(count(&out) > 0, "Stufe {s}");
            assert_eq!(out.len(), 8 + count(&out) * 12);
        }
    }
}
