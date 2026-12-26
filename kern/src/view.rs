//! Licht und Flächen eines Würfels, aus den Blöcken seiner Umgebung berechnet.
//!
//! Gerechnet wird über den Würfel samt 16 Blöcken Rand. Licht reicht höchstens 15 Schritte, deshalb
//! kommen zwei benachbarte Würfel an ihrer Grenze auf dieselben Werte, ohne aufeinander zu warten.
//!
//! Himmelslicht (E11): Ein Schatten von oben wirkt nur über eine begrenzte Entfernung und verblasst.
//! Liegt das Hindernis mehr als `SHADOW_END` Blöcke höher, ist der Himmel voll offen.

use crate::cube::{Cube, CELLS};

const N: i32 = 32;
/** Rand um den Würfel, in dem mitgerechnet wird. */
const M: i32 = 16;
const V: i32 = N + 2 * M;
/** Höhe des Blockfelds: eine halbe Würfelhöhe mehr als das Lichtfeld, für die Schatten von oben. */
const HIGH: i32 = V + M;
const SHADOW_FADE: u32 = 48;
const SHADOW_END: u32 = 64;
const LIGHT_MAX: u8 = 15;

/// Eigenschaften je Block-ID, je fünf Bytes: Merker (1 = undurchsichtig, 2 = keine Würfelflächen,
/// 4 = gekreuzte Flächen wie bei der Fackel, 8 = aus Teilkästen wie Treppe und Tür), Leuchtstärke, Kachel oben, unten, seitlich.
pub struct Blocks<'a>(pub &'a [u8]);

impl Blocks<'_> {
    fn flags(&self, id: u16) -> u8 {
        self.0[id as usize * 5]
    }
    fn opaque(&self, id: u16) -> bool {
        self.flags(id) & 1 != 0
    }
    fn emit(&self, id: u16) -> u8 {
        self.0[id as usize * 5 + 1]
    }
    pub(crate) fn tile(&self, id: u16, face: usize) -> u8 {
        self.0[id as usize * 5 + 2 + face]
    }
}

pub struct View {
    /** Block-IDs, x und z von −16 bis 47, y von −16 bis 63. */
    ids: Vec<u16>,
    /** Zustandsbytes des mittleren Würfels, für Treppen und Türen. */
    states: Vec<u8>,
    /** Unterste undurchsichtige Schicht je (x, z) der Würfel zwei und drei Ebenen darüber; 255 = keine. */
    floors: Vec<[u8; 1024]>,
}

fn at(x: i32, y: i32, z: i32) -> usize {
    (((y + M) * V + z + M) * V + x + M) as usize
}

/** Schatten in `gap` Blöcken Abstand: nah dunkel, ab `SHADOW_END` keiner mehr. */
fn sky_at(gap: u32) -> u8 {
    if gap >= SHADOW_END {
        LIGHT_MAX
    } else if gap <= SHADOW_FADE {
        0
    } else {
        ((gap - SHADOW_FADE) * LIGHT_MAX as u32 / (SHADOW_END - SHADOW_FADE)) as u8
    }
}

impl View {
    pub fn new() -> View {
        View { ids: vec![0; (V * HIGH * V) as usize], states: vec![0; CELLS], floors: vec![[255; 1024]; 18] }
    }

    /// Nachbarwürfel an der Stelle (dx, dy, dz), jeweils −1 bis 1. (0, 0, 0) ist der Würfel selbst.
    pub fn set_cube(&mut self, dx: i32, dy: i32, dz: i32, cube: &Cube) {
        for i in 0..CELLS {
            let (x, z, y) = (dx * N + (i as i32 & 31), dz * N + (i as i32 >> 5 & 31), dy * N + (i as i32 >> 10));
            if (-M..N + M).contains(&x) && (-M..N + M).contains(&z) && (-M..HIGH - M).contains(&y) {
                self.ids[at(x, y, z)] = cube.get_at(i) as u16;
            }
            if (dx, dy, dz) == (0, 0, 0) {
                self.states[i] = (cube.get_at(i) >> 16) as u8;
            }
        }
    }

    /// Unterste undurchsichtige Schicht des Würfels (dx, 2 + level, dz), `level` 0 oder 1.
    pub fn set_floor(&mut self, dx: i32, level: i32, dz: i32, floor: &[u8]) {
        let slot = ((level * 3 + dz + 1) * 3 + dx + 1) as usize;
        self.floors[slot].copy_from_slice(floor);
    }

    /** Freie Blöcke zwischen dem oberen Ende des Blockfelds und dem ersten Hindernis darüber. */
    fn gap_above(&self, x: i32, z: i32) -> u32 {
        let (cx, cz) = ((x + N) / N, (z + N) / N);
        let cell = (((z + N) % N) * N + (x + N) % N) as usize;
        for level in 0..2 {
            let f = self.floors[((level * 3 + cz) * 3 + cx) as usize][cell];
            if f < 32 {
                return (level * N) as u32 + f as u32;
            }
        }
        255
    }

    /// Licht über Würfel samt Rand (V³): oberes Halbbyte Himmel, unteres Block.
    pub fn light(&self, b: &Blocks) -> Vec<u8> {
        let n = (V * V * V) as usize;
        let mut sky = vec![0u8; n];
        let mut blk = vec![0u8; n];
        for z in -M..N + M {
            for x in -M..N + M {
                let mut gap = self.gap_above(x, z);
                let mut dim = 0u8;
                for y in (-M..HIGH - M).rev() {
                    let id = self.ids[at(x, y, z)];
                    if b.opaque(id) {
                        gap = 0;
                        dim = 0;
                        continue;
                    }
                    // Wasser und Glas schwächen das Licht von oben
                    if id != 0 {
                        dim = (dim + 1).min(LIGHT_MAX);
                    }
                    if y < N + M {
                        sky[at(x, y, z)] = sky_at(gap).saturating_sub(dim);
                        blk[at(x, y, z)] = b.emit(id);
                    }
                    gap = (gap + 1).min(255);
                }
            }
        }
        self.spread(b, &mut sky);
        self.spread(b, &mut blk);
        sky.iter().zip(&blk).map(|(&s, &l)| (s << 4) | l).collect()
    }

    /** Breitensuche: jeder Schritt schwächt um eine Stufe, nur durch durchsichtige Zellen. */
    fn spread(&self, b: &Blocks, level: &mut [u8]) {
        let steps = [(-1, 0, 0), (1, 0, 0), (0, -1, 0), (0, 1, 0), (0, 0, -1), (0, 0, 1)];
        let v = V as usize;
        let inside = |x: i32| (0..V).contains(&x);
        let around = |i: usize| {
            let (x, z, y) = ((i % v) as i32, (i / v % v) as i32, (i / (v * v)) as i32);
            steps.iter().filter_map(move |&(dx, dy, dz)| {
                let (x, y, z) = (x + dx, y + dy, z + dz);
                (inside(x) && inside(y) && inside(z)).then(|| ((y * V + z) * V + x) as usize)
            })
        };
        // Das Lichtfeld liegt unten im Blockfeld, die Indizes stimmen deshalb überein
        let open = |j: usize, l: &[u8], from: u8| l[j] + 1 < from && !b.opaque(self.ids[j]);
        let mut queue: Vec<u32> = (0..level.len())
            .filter(|&i| level[i] >= 2 && around(i).any(|j| open(j, level, level[i])))
            .map(|i| i as u32)
            .collect();
        let mut head = 0;
        while head < queue.len() {
            let i = queue[head] as usize;
            head += 1;
            let from = level[i];
            for j in around(i) {
                if open(j, level, from) {
                    level[j] = from - 1;
                    if from > 2 {
                        queue.push(j as u32);
                    }
                }
            }
        }
    }

    /// Flächen des Würfels, gleiche benachbarte zusammengefasst (Greedy-Meshing).
    /// Ausgabe: Anzahl undurchsichtiger und durchsichtiger Vierecke (je vier Bytes), dann je Viereck
    /// acht Bytes: Achse + 4 · Vorderseite, Schicht i, j, k, Breite, Höhe, Kachel, Licht.
    /// Gekreuzte Flächen haben Achse 3: dann x, y, z, welche Diagonale, 0, Kachel, Licht.
    /// Blöcke aus Teilkästen haben Achse 7: dann x, y, z, Zustand, Block-ID, 0, Licht. Ihre Form kennt nur
    /// das Spiel (BlockRegistry), dort entstehen die Flächen.
    pub fn mesh(&self, b: &Blocks) -> Vec<u8> {
        let light = self.light(b);
        let mut out = vec![0u8; 8];
        for (pass, transparent) in [false, true].into_iter().enumerate() {
            let start = out.len();
            self.quads(b, &light, transparent, &mut out);
            if !transparent {
                self.boxed(b, &light, &mut out);
            } else {
                self.crosses(b, &light, &mut out);
            }
            let count = ((out.len() - start) / 8) as u32;
            out[pass * 4..pass * 4 + 4].copy_from_slice(&count.to_le_bytes());
        }
        out
    }

    fn boxed(&self, b: &Blocks, light: &[u8], out: &mut Vec<u8>) {
        for y in 0..N {
            for z in 0..N {
                for x in 0..N {
                    let id = self.ids[at(x, y, z)];
                    if b.flags(id) & 8 != 0 {
                        let state = self.states[((y * N + z) * N + x) as usize];
                        out.extend_from_slice(&[7, x as u8, y as u8, z as u8, state, id as u8, 0, light[at(x, y, z)]]);
                    }
                }
            }
        }
    }

    fn crosses(&self, b: &Blocks, light: &[u8], out: &mut Vec<u8>) {
        for y in 0..N {
            for z in 0..N {
                for x in 0..N {
                    let id = self.ids[at(x, y, z)];
                    if b.flags(id) & 4 != 0 {
                        for diagonal in 0..2 {
                            let tile = b.tile(id, 2);
                            out.extend_from_slice(&[3, x as u8, y as u8, z as u8, diagonal, 0, tile, light[at(x, y, z)]]);
                        }
                    }
                }
            }
        }
    }

    fn quads(&self, b: &Blocks, light: &[u8], transparent: bool, out: &mut Vec<u8>) {
        let n = N as usize;
        let in_pass = |id: u16| id != 0 && b.flags(id) & 2 == 0 && b.opaque(id) != transparent;
        let visible = |own: u16, other: u16| other == 0 || (own != other && !b.opaque(other));
        let mut mask = vec![0i32; n * n];
        for d in 0..3usize {
            let (u, v) = ((d + 1) % 3, (d + 2) % 3);
            for i in 0..=N {
                for k in 0..n {
                    for j in 0..n {
                        let mut c = [0i32; 3];
                        c[u] = j as i32;
                        c[v] = k as i32;
                        c[d] = i - 1;
                        let a = at(c[0], c[1], c[2]);
                        c[d] = i;
                        let z = at(c[0], c[1], c[2]);
                        let (first, second) = (self.ids[a], self.ids[z]);
                        // Das Licht kommt von der Zelle vor der Fläche
                        let key = |id: u16, l: u8| ((id as i32) << 8 | l as i32) + 1;
                        mask[k * n + j] = if first == second {
                            0
                        } else if i > 0 && in_pass(first) && visible(first, second) {
                            key(first, light[z])
                        } else if i < N && in_pass(second) && visible(second, first) {
                            -key(second, light[a])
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
                        let mut w = 1;
                        while j + w < n && mask[k * n + j + w] == m {
                            w += 1;
                        }
                        let mut h = 1;
                        while k + h < n && (0..w).all(|q| mask[(k + h) * n + j + q] == m) {
                            h += 1;
                        }
                        for hh in 0..h {
                            mask[(k + hh) * n + j..(k + hh) * n + j + w].fill(0);
                        }
                        let key = m.unsigned_abs() - 1;
                        let (id, l) = ((key >> 8) as u16, key as u8);
                        let face = if d != 1 { 2 } else if m > 0 { 0 } else { 1 };
                        out.extend_from_slice(&[d as u8 | if m > 0 { 4 } else { 0 }, i as u8, j as u8, k as u8, w as u8, h as u8, b.tile(id, face), l]);
                        j += w;
                    }
                }
            }
        }
    }
}

impl Default for View {
    fn default() -> View {
        View::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STONE: u16 = 1;
    /** Luft, Stein, Fackel. */
    const TABLE: [u8; 15] = [0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 2, 14, 2, 2, 2];
    const B: Blocks = Blocks(&TABLE);

    /** Stein, wo `f` es sagt, in allen 27 Würfeln (Koordinaten relativ zum mittleren). */
    fn view(f: impl Fn(i32, i32, i32) -> u16) -> View {
        let mut v = View::new();
        for dy in -1..2 {
            for dz in -1..2 {
                for dx in -1..2 {
                    let cube = Cube::from_cells(|i| {
                        let i = i as i32;
                        f(dx * N + (i & 31), dy * N + (i >> 10), dz * N + (i >> 5 & 31)) as u32
                    });
                    v.set_cube(dx, dy, dz, &cube);
                }
            }
        }
        v
    }

    fn sky(l: &[u8], x: i32, y: i32, z: i32) -> u8 {
        l[at(x, y, z)] >> 4
    }

    #[test]
    fn open_sky_is_fully_lit_and_closed_room_is_dark() {
        assert_eq!(sky(&View::new().light(&B), 5, 5, 5), 15);
        let room = view(|_, y, _| if y == 10 { STONE } else { 0 });
        let l = room.light(&B);
        assert_eq!(sky(&l, 5, 12, 5), 15);
        assert_eq!(sky(&l, 5, 9, 5), 0);
    }

    #[test]
    fn light_spreads_sideways_from_an_opening() {
        // Decke mit einem Rand: links von x = 10 offen
        let v = view(|x, y, _| if y == 20 && x >= 10 { STONE } else { 0 });
        let l = v.light(&B);
        assert_eq!(sky(&l, 9, 19, 5), 15);
        assert_eq!(sky(&l, 10, 19, 5), 14);
        assert_eq!(sky(&l, 17, 19, 5), 7);
        assert_eq!(sky(&l, 30, 19, 5), 0);
    }

    #[test]
    fn shadows_fade_with_distance() {
        assert_eq!(sky_at(0), 0);
        assert_eq!(sky_at(SHADOW_FADE), 0);
        assert!(sky_at(56) > 0 && sky_at(56) < 15);
        assert_eq!(sky_at(SHADOW_END), 15);
        // Ein Dach drei Würfel höher kommt nur über die Schattenhöhe an
        let mut v = View::new();
        for dz in -1..2 {
            for dx in -1..2 {
                v.set_floor(dx, 1, dz, &[0; 1024]);
            }
        }
        let l = v.light(&B);
        assert_eq!(sky(&l, 0, 0, 0), 15); // 96 Blöcke darunter
        assert_eq!(sky(&l, 0, 47, 0), 0); // 49 Blöcke darunter
    }

    #[test]
    fn neighbouring_cubes_agree_at_their_border() {
        let world = |x: i32, y: i32, z: i32| if y == 8 && !(x % 40 == 0 && z % 40 == 0) { STONE } else { 0 };
        let left = view(world).light(&B);
        let right = view(|x, y, z| world(x + N, y, z)).light(&B);
        for y in 0..N {
            for z in 0..N {
                for x in -1..2 {
                    assert_eq!(left[at(N + x, y, z)], right[at(x, y, z)], "bei {x} {y} {z}");
                }
            }
        }
    }

    #[test]
    fn glowing_blocks_light_their_surroundings() {
        let v = view(|x, y, z| if y == 20 { STONE } else if (x, y, z) == (8, 5, 8) { 2 } else { 0 });
        let l = v.light(&B);
        assert_eq!(l[at(9, 5, 8)] & 15, 13);
    }

    #[test]
    fn a_torch_is_drawn_as_two_crossed_faces() {
        let table: [u8; 10] = [0, 0, 0, 0, 0, 2 | 4, 14, 7, 7, 7];
        let v = view(|x, y, z| ((x, y, z) == (3, 4, 5)) as u16);
        let out = v.mesh(&Blocks(&table));
        assert_eq!(&out[0..8], &[0, 0, 0, 0, 2, 0, 0, 0]);
        assert_eq!(&out[8..14], &[3, 3, 4, 5, 0, 0]);
        assert_eq!(out[14], 7);
    }

    #[test]
    fn a_boxed_block_reports_its_place_and_state() {
        let table: [u8; 10] = [0, 0, 0, 0, 0, 2 | 8, 0, 7, 7, 7];
        let v = view(|x, y, z| ((x, y, z) == (3, 4, 5)) as u16);
        let mut with_state = v;
        with_state.states[(4 * 32 + 5) * 32 + 3] = 2;
        let out = with_state.mesh(&Blocks(&table));
        assert_eq!(&out[0..8], &[1, 0, 0, 0, 0, 0, 0, 0]);
        assert_eq!(&out[8..15], &[7, 3, 4, 5, 2, 1, 0]);
    }

    #[test]
    fn a_full_cube_in_air_has_six_faces() {
        let v = view(|x, y, z| if [x, y, z].iter().all(|c| (0..N).contains(c)) { STONE } else { 0 });
        let out = v.mesh(&B);
        // Unten liegt der Würfel im eigenen Schatten, mit Licht vom Rand: mehrere Streifen möglich
        let opaque = u32::from_le_bytes(out[0..4].try_into().unwrap()) as usize;
        let area: u32 = out[8..8 + opaque * 8].chunks(8).map(|q| q[4] as u32 * q[5] as u32).sum();
        assert_eq!(area, 6 * 32 * 32);
        assert_eq!(&out[4..8], &[0, 0, 0, 0]);
    }
}
