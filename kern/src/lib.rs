//! Weltkern von elmocraft (siehe docs/RICHTUNG.md, Plattform).
//!
//! Dazu kommen die Würfel-Daten für Schritt 2 (`cube`), noch nicht im Spiel verdrahtet.
//!
//! Alles hier ist reine Ganzzahl-Arithmetik. Dadurch liefern nativer Code und WebAssembly
//! bitgleiche Ergebnisse, anders als bei `sin`, `cos` oder `powf`, die je Plattform abweichen können.
//! Die Funktionen werden mit `golden.txt` geprüft: derselbe Eintrag muss nativ und im Browser
//! denselben Wert liefern.

pub mod cube;
mod ffi;
pub mod terrain;
pub mod view;
pub mod world;

/// Mischt einen 64-Bit-Wert (Finalizer aus SplitMix64).
fn mix(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Zufallswert aus Seed und Gitterkoordinaten.
pub fn hash(seed: u64, x: i64, z: i64) -> u64 {
    let h = mix(seed ^ 0x9E37_79B9_7F4A_7C15 ^ (x as u64));
    mix(h ^ (z as u64).wrapping_mul(0xD6E8_FEB8_6659_FD93))
}

/// Glättung `3t² − 2t³` in Festkommazahl: Eingabe 0 bis 256 (= 0 bis 1), Ergebnis 0 bis 256.
fn smooth(t: i64) -> i64 {
    (t * t * (3 * 256) - 2 * t * t * t) / (256 * 256)
}

/// Wertrauschen auf dem Torus, Ergebnis 0 bis 65535.
///
/// `x` und `z` sind Blockkoordinaten. Die Welt wiederholt sich nach `world` Blöcken in beiden
/// Richtungen. Die Gitterzellen sind `cell` Blöcke groß; `cell` muss `world` teilen.
/// Beide Werte sind Zweierpotenzen (siehe RICHTUNG.md, R6).
pub fn noise(seed: u64, x: i64, z: i64, cell: i64, world: i64) -> i32 {
    assert!(cell > 0 && world > 0 && world % cell == 0, "cell muss world teilen");
    let n = world / cell;
    let wx = x.rem_euclid(world);
    let wz = z.rem_euclid(world);
    let (cx, fx) = (wx / cell, wx % cell);
    let (cz, fz) = (wz / cell, wz % cell);
    let (cx1, cz1) = ((cx + 1) % n, (cz + 1) % n);
    let sx = smooth(fx * 256 / cell);
    let sz = smooth(fz * 256 / cell);
    let v = |i: i64, j: i64| (hash(seed, i, j) >> 48) as i64;
    let top = v(cx, cz) * (256 - sx) + v(cx1, cz) * sx;
    let bottom = v(cx, cz1) * (256 - sx) + v(cx1, cz1) * sx;
    ((top * (256 - sz) + bottom * sz) >> 16) as i32
}

/// Schnittstelle für WebAssembly. Der Browser übergibt 64-Bit-Werte als BigInt.
#[no_mangle]
pub extern "C" fn kern_hash(seed: u64, x: i64, z: i64) -> u64 {
    hash(seed, x, z)
}

/// Schnittstelle für WebAssembly, siehe `noise`.
#[no_mangle]
pub extern "C" fn kern_noise(seed: u64, x: i64, z: i64, cell: i64, world: i64) -> i32 {
    noise(seed, x, z, cell, world)
}

#[cfg(test)]
mod tests {
    use super::*;

    const WORLD: i64 = 1 << 22;

    #[test]
    fn noise_stays_in_range() {
        for i in 0..2000i64 {
            let v = noise(7, i * 37 - 5000, i * 91 + 13, 32, WORLD);
            assert!((0..=65535).contains(&v), "außerhalb: {v}");
        }
    }

    #[test]
    fn noise_wraps_around_the_torus() {
        for &(x, z) in &[(0i64, 0i64), (5, -7), (-1000, 2_000_000), (WORLD - 1, 1)] {
            for &cell in &[16i64, 32, 256] {
                let a = noise(99, x, z, cell, WORLD);
                assert_eq!(a, noise(99, x + WORLD, z, cell, WORLD));
                assert_eq!(a, noise(99, x, z - WORLD, cell, WORLD));
            }
        }
    }

    #[test]
    fn noise_is_continuous_inside_a_cell() {
        // Benachbarte Blöcke unterscheiden sich wenig, über Zellgrenzen hinweg auch.
        let mut prev = noise(3, 0, 0, 32, WORLD);
        for x in 1..200 {
            let v = noise(3, x, 0, 32, WORLD);
            assert!((v - prev).abs() < 4000, "Sprung bei x={x}: {prev} -> {v}");
            prev = v;
        }
    }

    #[test]
    fn seeds_give_different_worlds() {
        assert_ne!(hash(1, 10, 10), hash(2, 10, 10));
        assert_ne!(noise(1, 10, 10, 16, WORLD), noise(2, 10, 10, 16, WORLD));
    }
}
