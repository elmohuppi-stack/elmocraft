//! Versuch mit hohen Bergen: Wie verteilen sich die Höhen? `cargo run --release --example hoehen`
use elmo_kern::terrain;
use elmo_kern::world::{Form, World};

fn main() {
    for (seed, tall) in [(1u64, false), (1, true), (77, true), (4711, true)] {
        let w = World { seed, form: Form::Torus, lx: 65536, lz: 65536, tall };
        let (mut n, mut land, mut over, mut max) = (0, 0, [0; 4], 0f64);
        for z in (0..65536).step_by(128) {
            for x in (0..65536).step_by(128) {
                let h = terrain::column(&w, x, z).height - terrain::SEA as f64;
                n += 1;
                land += (h > 0.0) as i64;
                for (i, t) in [300.0, 500.0, 1000.0, 2000.0].iter().enumerate() {
                    over[i] += (h > *t) as i64;
                }
                max = max.max(h);
            }
        }
        // Wie steil: Anteil des Landes, das auf 64 Blöcken mehr als 64 steigt (steiler als 45°)
        let (mut steep, mut sampled) = (0, 0);
        for z in (0..65536).step_by(211) {
            for x in (0..65536).step_by(211) {
                let c = terrain::column(&w, x, z).height;
                if c > terrain::SEA as f64 {
                    let dx = terrain::column(&w, x + 64, z).height - c;
                    let dz = terrain::column(&w, x, z + 64).height - c;
                    sampled += 1;
                    steep += (dx * dx + dz * dz > 64.0 * 64.0) as i64;
                }
            }
        }
        println!("  steiler als 45°: {:.1} % des Landes", 100.0 * steep as f64 / sampled as f64);
        let share = |v: i64| 100.0 * v as f64 / n as f64;
        println!("Seed {seed}: Land {:.0} %, über 300 m {:.1} %, 500 m {:.1} %, 1000 m {:.1} %, 2000 m {:.2} %, höchster {max:.0} m",
            share(land), share(over[0]), share(over[1]), share(over[2]), share(over[3]));
    }
}
