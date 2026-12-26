//! Gelände der Würfelwelt: Kontinente, Gebirge mit Überhängen, Höhlen, Meer, schwebende Inseln.
//! Flüsse und das Klima aus der Karte (docs/KARTE.md) fehlen noch.
//!
//! Erzeugt wird immer der Würfel im Grundrechteck; in einem gespiegelten Abbild wird er gespiegelt.
//! So ist jede Stelle von beiden Seiten genau dieselbe.

use std::cell::RefCell;
use std::rc::Rc;

use crate::cube::{Cube, SIZE};
use crate::world::{Form, World};

/** Version des Geländes, wie `CUBE_GENERATOR` in src/cubes/save.ts. Ändern sich erzeugte Blöcke, wird sie erhöht. */
pub const VERSION: u32 = 1;
pub const SEA: i64 = 64;
/** Ab dieser Höhe ist nur noch Luft. */
pub const SKY_TOP: i64 = 416;
/** Dasselbe im Versuch mit hohen Bergen. */
pub const TALL_SKY_TOP: i64 = 3840;
/** Oberkante der schwebenden Inseln, normal und über den hohen Bergen. */
const ISLES: i64 = 336;
const TALL_ISLES: i64 = 2200;

pub fn sky_top(w: &World) -> i64 {
    if w.tall { TALL_SKY_TOP } else { SKY_TOP }
}

const AIR: u32 = 0;
const GRASS: u32 = 1;
const DIRT: u32 = 2;
const STONE: u32 = 3;
const SAND: u32 = 4;
const WATER: u32 = 5;
const WOOD: u32 = 6;
const LEAVES: u32 = 7;
const COAL: u32 = 8;
const IRON: u32 = 9;
const SNOW: u32 = 10;
const CACTUS: u32 = 11;
const GRAVEL: u32 = 15;
const GOLD: u32 = 21;
const CRYSTAL: u32 = 22;
const SPRUCE_LOG: u32 = 25;
const SPRUCE_LEAVES: u32 = 26;

pub mod lod;
pub mod surface;

const N: i64 = SIZE as i64;
/** Abstand der Stützstellen für das räumliche Rauschen, waagrecht und senkrecht. */
const STEP: i64 = 8;
const RISE: i64 = 4;
/** Rand um den Würfel, aus dem noch Baumkronen hereinragen. */
const SIDE: i64 = 4;
const BELOW: i64 = 12;
const ABOVE: i64 = 4;
const GW: usize = ((N + 2 * SIDE) / STEP + 1) as usize;
const GH: usize = ((N + BELOW + ABOVE) / RISE + 1) as usize;

fn smoothstep(a: f64, b: f64, v: f64) -> f64 {
    let t = ((v - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/** Was an einer Spalte aus der Ebene folgt. */
#[derive(Clone, Copy)]
pub struct Column {
    pub height: f64,
    /** 0 = flach, 1 = Hochgebirge. */
    pub mountain: f64,
    pub temperature: f64,
    pub moisture: f64,
}

pub fn column(w: &World, x: i64, z: i64) -> Column {
    let (x, z, _, _) = w.canonical(x, z, w.lx, w.lz);
    let (x, z) = (x as f64 + 0.5, z as f64 + 0.5);
    let sum = |cells: &[i64], salt: u64| {
        cells.iter().enumerate().map(|(i, &c)| w.noise2(x, z, c, salt + i as u64) / (1u32 << i) as f64).sum::<f64>()
    };
    let continent = sum(&[2048, 1024, 512, 256, 128], 10) + 0.12;
    let mountain = smoothstep(0.05, 0.45, w.noise2(x, z, 1024, 20) + 0.4 * w.noise2(x, z, 256, 21)) * smoothstep(0.0, 0.2, continent);
    let ridge = (1.0 - (sum(&[256, 128, 64], 30) * 1.3).abs()).max(0.0);
    let mut height = 66.0 + continent * 50.0 + sum(&[64, 32, 16], 40) * 7.0 + mountain * ridge * ridge * 130.0;
    let mut mountain = mountain;
    if w.tall {
        // Die kleinen Grate der normalen Welt wären auf den großen Bergen zu steil
        height -= mountain * ridge * ridge * 90.0;
        let land = smoothstep(0.0, 0.25, continent);
        let crest = |cells: &[i64], salt: u64| (1.0 - (sum(cells, salt) * 1.3).abs()).max(0.0);
        // Häufige Berge von einigen hundert Metern
        let hills = smoothstep(-0.2, 0.5, w.noise2(x, z, 8192, 90) + 0.4 * w.noise2(x, z, 2048, 91));
        let low = crest(&[4096, 2048, 1024], 92);
        // Seltene Gebirge, in denen die höchsten Gipfel stehen
        // Breiter als die Welt darf kein Rauschen sein, sonst gäbe es am Rand eine Kante
        let wide = |cell: i64| cell.min(w.lx.min(w.lz));
        let range = smoothstep(-0.05, 0.7, w.noise2(x, z, wide(32768), 95) + 0.45 * w.noise2(x, z, wide(16384), 96));
        // Breit genug, dass 3000 m als Berg dastehen und nicht als Wand
        let high = crest(&[wide(16384), wide(8192), 4096, 2048], 97);
        height += land * (hills * low * low * 800.0 + range * range * high * high * 2800.0);
        mountain = mountain.max(land * smoothstep(0.1, 0.5, range.max(hills * low)));
    }
    Column {
        height,
        mountain,
        temperature: w.noise2(x, z, 2048, 50) + 0.3 * w.noise2(x, z, 512, 51),
        moisture: w.noise2(x, z, 1024, 60) + 0.3 * w.noise2(x, z, 256, 61),
    }
}

type Isle = Option<(i64, i64)>;

/** Alle Spalten einer Würfelsäule samt Inseln und der höchsten Stelle, an der etwas sein kann. */
struct Plane {
    columns: Vec<(Column, Isle)>,
    top: i64,
}

/** So viele Würfelsäulen bleiben im Zwischenspeicher. */
const PLANES: usize = 96;

thread_local! {
    static CACHE: RefCell<Vec<((u64, Form, i64, i64, i64, i64), Rc<Plane>)>> = const { RefCell::new(Vec::new()) };
}

fn plane(w: &World, cx: i64, cz: i64) -> Rc<Plane> {
    let key = (w.seed, w.form, w.lx, w.lz, cx, cz);
    if let Some(found) = CACHE.with(|c| c.borrow().iter().find(|e| e.0 == key).map(|e| e.1.clone())) {
        return found;
    }
    let mut top = SEA;
    let columns = (0..N * N)
        .map(|i| {
            let (x, z) = (cx * N + i % N, cz * N + i / N);
            let (c, isle) = (column(w, x, z), island(w, x, z));
            // Höchstes Gelände samt Überhang und Baum, oder die Oberseite der Insel
            top = top.max((c.height + 1.5 * (3.0 + 34.0 * c.mountain)) as i64 + 10).max(isle.map_or(0, |(_, t)| t));
            (c, isle)
        })
        .collect();
    let made = Rc::new(Plane { columns, top });
    CACHE.with(|c| {
        let mut c = c.borrow_mut();
        if c.len() >= PLANES {
            c.remove(0);
        }
        c.push((key, made.clone()));
    });
    made
}

/** Werte des räumlichen Rauschens: Überhang, große Höhlen und zwei Felder, deren Schnitt Gänge ergibt. */
struct Field {
    values: Vec<[f64; 4]>,
    low: i64,
}

impl Field {
    fn new(w: &World, cx: i64, low: i64, cz: i64) -> Field {
        let mut values = Vec::with_capacity(GW * GW * GH);
        for j in 0..GH as i64 {
            for k in 0..GW as i64 {
                for i in 0..GW as i64 {
                    let x = (cx * N - SIDE + i * STEP) as f64;
                    let y = (low - BELOW + j * RISE) as f64;
                    let z = (cz * N - SIDE + k * STEP) as f64;
                    values.push([
                        w.noise3(x, y, z, 64, 40, 70) + 0.5 * w.noise3(x, y, z, 32, 20, 71),
                        w.noise3(x, y, z, 128, 48, 72) + 0.5 * w.noise3(x, y, z, 64, 24, 73),
                        w.noise3(x, y, z, 64, 40, 74),
                        w.noise3(x, y, z, 64, 40, 75),
                    ]);
                }
            }
        }
        Field { values, low }
    }

    /** Zwischen den Stützstellen gemittelt; x und z relativ zum Würfel, y in Weltkoordinaten. */
    fn at(&self, x: i64, y: i64, z: i64) -> [f64; 4] {
        let (x, y, z) = (x + SIDE, y - self.low + BELOW, z + SIDE);
        let (i, j, k) = ((x / STEP) as usize, (y / RISE) as usize, (z / STEP) as usize);
        let (fx, fy, fz) = ((x % STEP) as f64 / STEP as f64, (y % RISE) as f64 / RISE as f64, (z % STEP) as f64 / STEP as f64);
        let (i1, j1, k1) = ((i + 1).min(GW - 1), (j + 1).min(GH - 1), (k + 1).min(GW - 1));
        let v = |i: usize, j: usize, k: usize| self.values[(j * GW + k) * GW + i];
        std::array::from_fn(|n| {
            let mix = |a: f64, b: f64, t: f64| a + (b - a) * t;
            let layer = |j: usize| mix(mix(v(i, j, k)[n], v(i1, j, k)[n], fx), mix(v(i, j, k1)[n], v(i1, j, k1)[n], fx), fz);
            mix(layer(j), layer(j1), fy)
        })
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Ground {
    Open,
    Cave,
    Rock,
}

/** Fels, Höhle oder frei über dem Gelände. */
fn ground(c: &Column, f: [f64; 4], y: i64) -> Ground {
    let height = c.height;
    let reach = 3.0 + 34.0 * c.mountain;
    if height - y as f64 + f[0] * reach <= 0.0 {
        return Ground::Open;
    }
    let depth = height - y as f64;
    // Unter dem Meer bleibt eine Decke, sonst stünde das Wasser ohne Halt über der Höhle
    if height < (SEA + 3) as f64 && depth < 10.0 {
        return Ground::Rock;
    }
    let cavern = f[1] > 0.44 && depth > 14.0;
    let tunnel = f[2] * f[2] + f[3] * f[3] < 0.0075;
    if cavern || tunnel { Ground::Cave } else { Ground::Rock }
}

/** Schwebende Insel an dieser Spalte: unterste und oberste Schicht. */
fn island(w: &World, x: i64, z: i64) -> Option<(i64, i64)> {
    let (x, z, _, _) = w.canonical(x, z, w.lx, w.lz);
    let (x, z) = (x as f64 + 0.5, z as f64 + 0.5);
    let mass = w.noise2(x, z, 256, 80) + 0.35 * w.noise2(x, z, 64, 81) - 0.48;
    if mass <= 0.0 {
        return None;
    }
    let top = if w.tall { TALL_ISLES } else { ISLES } + (w.noise2(x, z, 128, 82) * 24.0 + w.noise2(x, z, 32, 83) * 5.0).floor() as i64;
    let under = mass * 90.0 * (1.0 + 0.4 * w.noise2(x, z, 16, 84));
    Some((top - 2 - under.floor() as i64, top))
}

/** Oberste Gesteins- und Erdschicht nach Klima und Höhe. `depth` 1 = liegt frei. */
fn soil(c: &Column, y: i64, depth: u32, tall: bool) -> u32 {
    let desert = c.temperature > 0.25 && c.moisture < -0.05;
    let cold = c.temperature < -0.35;
    if y > if tall { 1100 + (c.temperature * 500.0) as i64 } else { 150 + (c.temperature * 30.0) as i64 } {
        return if depth == 1 { SNOW } else { STONE };
    }
    if c.mountain > 0.5 && y > if tall { 420 } else { 105 } {
        return STONE;
    }
    if y < SEA - 4 {
        return GRAVEL;
    }
    if y <= SEA + 1 || desert {
        return SAND;
    }
    if depth == 1 { if cold { SNOW } else { GRASS } } else { DIRT }
}

fn ore(w: &World, x: i64, y: i64, z: i64) -> u32 {
    let h = crate::hash(w.seed ^ 0x04E5, (x >> 1) ^ (y >> 1 << 40), z >> 1) % 1000;
    match h {
        0..=11 => COAL,
        12..=18 if y < 80 => IRON,
        19..=20 if y < 20 => GOLD,
        21 if y < -40 => CRYSTAL,
        _ => STONE,
    }
}

/** Würfel im Grundrechteck. */
fn canonical_cube(w: &World, cx: i64, cy: i64, cz: i64) -> Vec<u32> {
    let mut cells = vec![AIR; (N * N * N) as usize];
    let low = cy * N;
    if low >= sky_top(w) {
        return cells;
    }
    let plane = plane(w, cx, cz);
    if low > plane.top {
        return cells;
    }
    let field = Field::new(w, cx, low, cz);
    let set = |x: i64, y: i64, z: i64| (((y * N) + z) * N + x) as usize;
    for z in 0..N {
        for x in 0..N {
            let (wx, wz) = (cx * N + x, cz * N + z);
            let (c, isle) = plane.columns[(z * N + x) as usize];
            let mut depth = 0u32;
            for y in (low..low + N + ABOVE).rev() {
                let mut kind = ground(&c, field.at(x, y, z), y);
                let mut floating = false;
                if let Some((bottom, top)) = isle {
                    if y >= bottom && y <= top {
                        kind = Ground::Rock;
                        floating = true;
                    }
                }
                depth = if kind == Ground::Rock { depth + 1 } else { 0 };
                if y >= low + N {
                    continue;
                }
                let value = match kind {
                    Ground::Cave => AIR,
                    // Wasser nur, wo über dem Gelände frei ist, nicht in den Höhlen
                    Ground::Open => if y <= SEA && c.height < (SEA + 40) as f64 { WATER } else { AIR },
                    Ground::Rock if floating => match depth { 1 => GRASS, 2..=4 => DIRT, _ => STONE },
                    Ground::Rock if depth <= 4 && (y as f64) > c.height - 8.0 - 34.0 * c.mountain => soil(&c, y, depth, w.tall),
                    Ground::Rock => ore(w, wx, y, wz),
                };
                cells[set(x, y - low, z)] = value;
            }
        }
    }
    trees(w, cx, low, cz, &field, &mut cells);
    cells
}

fn trees(w: &World, cx: i64, low: i64, cz: i64, field: &Field, cells: &mut [u32]) {
    let tree_line = if w.tall { 380 } else { 140 };
    if low > tree_line + 60 || low + N < SEA {
        return;
    }
    for z in -2..N + 2 {
        for x in -2..N + 2 {
            let (wx, wz) = (cx * N + x, cz * N + z);
            let (qx, qz, _, _) = w.canonical(wx, wz, w.lx, w.lz);
            let roll = crate::hash(w.seed ^ 0x7EEE, qx, qz);
            if roll % 37 != 0 {
                continue;
            }
            let c = column(w, wx, wz);
            let desert = c.temperature > 0.25 && c.moisture < -0.05;
            let dense = c.moisture > 0.15;
            if (c.mountain > 0.3 && !w.tall) || c.height < (SEA + 3) as f64 || (!dense && !desert && roll % 7 != 0) {
                continue;
            }
            // Der Boden muss in dem Höhenbereich liegen, den die Stützstellen abdecken
            let base = (low - BELOW + 1..low + N)
                .rev()
                .find(|&y| ground(&c, field.at(x, y, z), y) == Ground::Rock && ground(&c, field.at(x, y + 1, z), y + 1) == Ground::Open);
            let Some(base) = base else { continue };
            if base <= SEA + 1 || base > tree_line {
                continue;
            }
            let mut put = |dx: i64, y: i64, dz: i64, value: u32| {
                let (x, y, z) = (x + dx, y - low, z + dz);
                if (0..N).contains(&x) && (0..N).contains(&y) && (0..N).contains(&z) {
                    let i = (((y * N) + z) * N + x) as usize;
                    if cells[i] == AIR || cells[i] == LEAVES || cells[i] == SPRUCE_LEAVES {
                        cells[i] = value;
                    }
                }
            };
            let tall = 4 + (roll >> 32) as i64 % 3;
            if desert {
                if roll % 3 == 0 {
                    for y in 1..=2 {
                        put(0, base + y, 0, CACTUS);
                    }
                }
                continue;
            }
            let (log, leaf) = if c.temperature < -0.15 { (SPRUCE_LOG, SPRUCE_LEAVES) } else { (WOOD, LEAVES) };
            for dy in -2i64..=1 {
                let r = if dy < 0 { 2 } else { 1 };
                for dz in -r..=r {
                    let dz: i64 = dz;
                    for dx in -r..=r {
                        let dx: i64 = dx;
                        if !(dx.abs() == r && dz.abs() == r) {
                            put(dx, base + tall + dy, dz, leaf);
                        }
                    }
                }
            }
            for y in 1..tall {
                put(0, base + y, 0, log);
            }
        }
    }
}

/// Würfel (cx, cy, cz) der Darstellung. Jenseits eines Randes ist es ein Würfel des Grundrechtecks,
/// je nach Form gespiegelt.
pub fn cube(w: &World, cx: i64, cy: i64, cz: i64) -> Cube {
    let (qx, qz, mx, mz) = w.canonical(cx, cz, w.lx / N, w.lz / N);
    let cells = canonical_cube(w, qx, cy, qz);
    Cube::from_cells(|i| {
        let (x, z, y) = (i % SIZE, i / SIZE % SIZE, i / (SIZE * SIZE));
        let x = if mx { SIZE - 1 - x } else { x };
        let z = if mz { SIZE - 1 - z } else { z };
        cells[(y * SIZE + z) * SIZE + x]
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const FORMS: [Form; 3] = [Form::Torus, Form::Klein, Form::Projective];

    #[test]
    fn the_ground_has_no_step_at_any_edge() {
        for form in FORMS {
            let w = World { seed: 11, form, lx: 8192, lz: 8192, tall: false };
            let step = |a: (i64, i64), b: (i64, i64)| (column(&w, a.0, a.1).height - column(&w, b.0, b.1).height).abs();
            for t in (0..8192).step_by(7) {
                // Ränder des Grundrechtecks und, wo früher die Naht lag, die Mitte
                for edge in [0, 4096, 8192] {
                    assert!(step((edge - 1, t), (edge, t)) < 8.0, "{form:?} x={edge} z={t}: {}", step((edge - 1, t), (edge, t)));
                    assert!(step((t, edge - 1), (t, edge)) < 8.0, "{form:?} z={edge} x={t}: {} davor {} danach {}", step((t, edge - 1), (t, edge)), step((t, edge - 2), (t, edge - 1)), step((t, edge), (t, edge + 1)));
                }
            }
        }
    }

    #[test]
    fn a_cube_beyond_the_edge_is_the_mirrored_cube() {
        let w = World { seed: 2, form: Form::Projective, lx: 4096, lz: 4096, tall: false };
        let n = 4096 / N;
        // Über den x-Rand: z gespiegelt
        let (a, b) = (cube(&w, 3, 2, 5), cube(&w, n + 3, 2, n - 1 - 5));
        for i in 0..SIZE * SIZE * SIZE {
            let (x, z, y) = (i % SIZE, i / SIZE % SIZE, i / (SIZE * SIZE));
            assert_eq!(a.get_at(i), b.get_at((y * SIZE + (SIZE - 1 - z)) * SIZE + x));
        }
    }

    #[test]
    fn there_are_caves_below_and_nothing_in_the_sky() {
        let w = World { seed: 7, form: Form::Torus, lx: 65536, lz: 65536, tall: false };
        let (mut air, mut rock) = (0, 0);
        for cx in 0..6 {
            let c = cube(&w, cx * 5, -3, cx * 3);
            for i in 0..SIZE * SIZE * SIZE {
                if c.get_at(i) == AIR { air += 1 } else { rock += 1 }
            }
        }
        let share = air as f64 / (air + rock) as f64;
        assert!(share > 0.03 && share < 0.4, "Anteil Höhlen {share}");
        let sky = cube(&w, 0, 20, 0);
        assert!((0..SIZE * SIZE * SIZE).all(|i| sky.get_at(i) == AIR));
    }
}
