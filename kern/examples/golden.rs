//! Schreibt die Referenzwerte nach `kern/golden.txt`:
//!
//!     cargo run --example golden > golden.txt
//!
//! Dieselbe Datei prüfen der Rust-Test (`cargo test`) und der Browser-Test (`npm test`).
//! Nur neu erzeugen, wenn sich ein Wert absichtlich ändern soll. Dann die Generatorversion erhöhen.

use elmo_kern::cube::{checksum, sample};
use elmo_kern::{hash, noise};

fn main() {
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
