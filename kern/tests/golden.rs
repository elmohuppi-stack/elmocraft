//! Prüft die Referenzwerte in `golden.txt` (erzeugt mit `cargo run --example golden`).

use elmo_kern::cube::{checksum, sample};
use elmo_kern::{hash, noise};

#[test]
fn golden_values_match() {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/golden.txt"))
        .expect("golden.txt fehlt");
    let mut checked = 0;
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        let f: Vec<&str> = line.split_whitespace().collect();
        match f[0] {
            "hash" => {
                let got = hash(f[1].parse().unwrap(), f[2].parse().unwrap(), f[3].parse().unwrap());
                assert_eq!(got.to_string(), f[4], "{line}");
            }
            "noise" => {
                let got = noise(
                    f[1].parse().unwrap(),
                    f[2].parse().unwrap(),
                    f[3].parse().unwrap(),
                    f[4].parse().unwrap(),
                    f[5].parse().unwrap(),
                );
                assert_eq!(got.to_string(), f[6], "{line}");
            }
            "cube" => {
                let got = checksum(&sample(f[1].parse().unwrap()).encode());
                assert_eq!(got.to_string(), f[2], "{line}");
            }
            other => panic!("unbekannte Zeile: {other}"),
        }
        checked += 1;
    }
    assert!(checked > 0, "keine Referenzwerte gefunden");
}
