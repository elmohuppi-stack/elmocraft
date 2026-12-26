//! Schreibt die Referenzwerte nach `kern/golden.txt`:
//!
//!     cargo run --example golden > golden.txt
//!
//! Dieselbe Datei prüfen der Rust-Test (`cargo test`) und der Browser-Test (`npm test`).
//! Nur neu erzeugen, wenn sich ein Wert absichtlich ändern soll. Dann die Generatorversion erhöhen.

use elmo_kern::cube::{checksum, sample};
use elmo_kern::terrain;
use elmo_kern::world::{Form, World};
use elmo_kern::{hash, noise};

/** Würfel, deren Gelände festgehalten ist: Form, Umfang, Würfel. Oberfläche, Höhlen, Inseln, Spiegelbild. */
const TERRAIN: [(usize, i64, i64, i64, i64); 12] = [
    (0, 65536, 0, 2, 0),
    (0, 65536, 40, 1, 7),
    (0, 65536, 10, -3, 20),
    (0, 4_194_304, 3000, 3, -50),
    (0, 65536, 3, 10, 3),
    (0, 8192, 258, 2, 5),
    (1, 8192, 0, 2, 0),
    (1, 8192, 5, 2, 260),
    (1, 8192, 12, -2, -3),
    (2, 8192, 0, 2, 0),
    (2, 8192, 259, 2, 7),
    (2, 8192, 7, 2, 259),
];
const FORMS: [Form; 3] = [Form::Torus, Form::Klein, Form::Projective];

fn main() {
    println!("generator {}", terrain::VERSION);
    for (form, size, cx, cy, cz) in TERRAIN {
        let w = World { seed: 77, form: FORMS[form], lx: size, lz: size, tall: false };
        let sum = checksum(&terrain::cube(&w, cx, cy, cz).encode());
        println!("terrain {form} {size} {cx} {cy} {cz} {sum}");
    }
    let seeds: [u64; 3] = [0, 1, 4_242_424_242];
    let points: [(i64, i64); 5] = [(0, 0), (5, -7), (-1000, 2_000_000), (4_194_303, 1), (123_456_789, -987_654_321)];
    let world: i64 = 1 << 22;

    for &seed in &seeds {
        for &(x, z) in &points {
            println!("hash {seed} {x} {z} {}", hash(seed, x, z));
            for &cell in &[16i64, 32, 256] {
                println!("noise {seed} {x} {z} {cell} {world} {}", noise(seed, x, z, cell, world));
            }
        }
        println!("cube {seed} {}", checksum(&sample(seed).encode()));
    }
}
