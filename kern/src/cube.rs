//! Ein Würfel-Chunk aus 32³ Zellen (RICHTUNG Schritt 2, R5).
//!
//! Eine Zelle ist ein `u32`: Block-ID (Bits 0 bis 15), Zustandsbyte (16 bis 23, D5) und Füllstand
//! (24 bis 31, reserviert für Schritt 5; 0 heißt voll). Gespeichert wird eine Palette der vorkommenden
//! Werte und je Zelle ein Index. Ein gleichförmiger Würfel (nur Luft, nur Stein) braucht keine Indizes.

/// Kantenlänge.
pub const SIZE: usize = 32;
/// Zellen je Würfel.
pub const CELLS: usize = SIZE * SIZE * SIZE;
/// Erstes Byte der Kodierung. Ändert sich der Aufbau, ändert sich die Zahl.
const VERSION: u8 = 1;

/// Zellwert aus seinen Teilen.
pub fn cell(block: u16, state: u8, fill: u8) -> u32 {
    block as u32 | (state as u32) << 16 | (fill as u32) << 24
}

/// Zellenindex wie in den bisherigen Chunks: erst x, dann z, dann y.
pub fn index(x: usize, y: usize, z: usize) -> usize {
    assert!(x < SIZE && y < SIZE && z < SIZE, "Zelle außerhalb des Würfels");
    (y * SIZE + z) * SIZE + x
}

enum Store {
    Uniform(u32),
    Narrow(Vec<u32>, Vec<u8>),
    Wide(Vec<u32>, Vec<u16>),
}

pub struct Cube {
    store: Store,
}

/// Warum eine Kodierung nicht gelesen werden kann. Beschädigte Daten werden nie halb übernommen (B9).
#[derive(Debug, PartialEq, Eq)]
pub enum DecodeError {
    Version,
    Truncated,
    Palette,
    Runs,
}

impl Cube {
    pub fn filled(value: u32) -> Self {
        Cube { store: Store::Uniform(value) }
    }

    pub fn get_at(&self, i: usize) -> u32 {
        match &self.store {
            Store::Uniform(v) => {
                assert!(i < CELLS);
                *v
            }
            Store::Narrow(p, ids) => p[ids[i] as usize],
            Store::Wide(p, ids) => p[ids[i] as usize],
        }
    }

    pub fn get(&self, x: usize, y: usize, z: usize) -> u32 {
        self.get_at(index(x, y, z))
    }

    pub fn set(&mut self, x: usize, y: usize, z: usize, value: u32) {
        self.set_at(index(x, y, z), value);
    }

    pub fn set_at(&mut self, i: usize, value: u32) {
        assert!(i < CELLS);
        match &mut self.store {
            Store::Uniform(v) => {
                if *v != value {
                    let mut ids = vec![0u8; CELLS];
                    ids[i] = 1;
                    self.store = Store::Narrow(vec![*v, value], ids);
                }
            }
            Store::Narrow(p, ids) => {
                if let Some(k) = p.iter().position(|&v| v == value) {
                    ids[i] = k as u8;
                } else if p.len() < 256 {
                    ids[i] = p.len() as u8;
                    p.push(value);
                } else {
                    // Palette voll: unbenutzte Einträge loswerden, sonst auf 16 Bit wechseln
                    self.compact();
                    if let Store::Narrow(p, ids) = &mut self.store {
                        if p.len() == 256 {
                            let wide = ids.iter().map(|&k| k as u16).collect();
                            self.store = Store::Wide(std::mem::take(p), wide);
                        }
                    }
                    self.set_at(i, value);
                }
            }
            Store::Wide(p, ids) => {
                if let Some(k) = p.iter().position(|&v| v == value) {
                    ids[i] = k as u16;
                } else if p.len() < 1 << 16 {
                    ids[i] = p.len() as u16;
                    p.push(value);
                } else {
                    self.compact();
                    self.set_at(i, value);
                }
            }
        }
    }

    pub fn is_uniform(&self) -> bool {
        matches!(self.store, Store::Uniform(_))
    }

    /// Palette in der Reihenfolge des ersten Vorkommens und die Indizes dazu.
    fn palettize(value: impl Fn(usize) -> u32) -> (Vec<u32>, Vec<u16>) {
        let mut palette = Vec::new();
        let mut seen = std::collections::BTreeMap::new();
        // Meist folgt derselbe Wert noch einmal: dann ohne Suche
        let mut last: Option<(u32, u16)> = None;
        let ids = (0..CELLS)
            .map(|i| {
                let v = value(i);
                if let Some((w, k)) = last {
                    if w == v {
                        return k;
                    }
                }
                let k = *seen.entry(v).or_insert_with(|| {
                    palette.push(v);
                    (palette.len() - 1) as u16
                });
                last = Some((v, k));
                k
            })
            .collect();
        (palette, ids)
    }

    fn canonical(&self) -> (Vec<u32>, Vec<u16>) {
        Cube::palettize(|i| self.get_at(i))
    }

    /// Würfel aus allen 32³ Zellwerten auf einmal.
    pub fn from_cells(cells: impl Fn(usize) -> u32) -> Self {
        let (p, ids) = Cube::palettize(cells);
        Cube::from_parts(p, ids)
    }

    fn from_parts(palette: Vec<u32>, ids: Vec<u16>) -> Self {
        let store = match palette.len() {
            1 => Store::Uniform(palette[0]),
            n if n <= 256 => Store::Narrow(palette, ids.into_iter().map(|k| k as u8).collect()),
            _ => Store::Wide(palette, ids),
        };
        Cube { store }
    }

    /// Entfernt unbenutzte Paletteneinträge; ein wieder gleichförmiger Würfel gibt seine Indizes frei.
    pub fn compact(&mut self) {
        if !self.is_uniform() {
            let (p, ids) = self.canonical();
            *self = Cube::from_parts(p, ids);
        }
    }

    /// Lauflängen-Kodierung. Gleicher Inhalt ergibt dieselben Bytes, egal wie er entstanden ist.
    /// Aufbau: Version, Anzahl der Palettenwerte (u16), Werte (u32), dann Paare (Index u16, Länge − 1 u16),
    /// alles mit dem niedrigsten Byte zuerst.
    pub fn encode(&self) -> Vec<u8> {
        let (palette, ids) = self.canonical();
        let mut out = vec![VERSION];
        out.extend_from_slice(&(palette.len() as u16).to_le_bytes());
        for v in &palette {
            out.extend_from_slice(&v.to_le_bytes());
        }
        let mut start = 0;
        for i in 1..=CELLS {
            if i == CELLS || ids[i] != ids[start] {
                out.extend_from_slice(&ids[start].to_le_bytes());
                out.extend_from_slice(&((i - start - 1) as u16).to_le_bytes());
                start = i;
            }
        }
        out
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, DecodeError> {
        let u16_at = |at: usize| -> Result<u16, DecodeError> {
            bytes.get(at..at + 2).map(|b| u16::from_le_bytes([b[0], b[1]])).ok_or(DecodeError::Truncated)
        };
        match bytes.first() {
            None => return Err(DecodeError::Truncated),
            Some(&v) if v != VERSION => return Err(DecodeError::Version),
            _ => {}
        }
        let count = u16_at(1)? as usize;
        if count == 0 || count > CELLS {
            return Err(DecodeError::Palette);
        }
        let end = 3 + count * 4;
        let palette: Vec<u32> = bytes
            .get(3..end)
            .ok_or(DecodeError::Truncated)?
            .chunks_exact(4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
            .collect();
        let mut ids = Vec::with_capacity(CELLS);
        let mut at = end;
        while ids.len() < CELLS {
            let (id, len) = (u16_at(at)?, u16_at(at + 2)? as usize + 1);
            at += 4;
            if id as usize >= count || ids.len() + len > CELLS {
                return Err(DecodeError::Runs);
            }
            ids.resize(ids.len() + len, id);
        }
        if at != bytes.len() {
            return Err(DecodeError::Runs);
        }
        Ok(Cube::from_parts(palette, ids))
    }
}

/// Schlüssel eines Würfels aus seinen Würfel-Koordinaten. `cx` und `cz` liegen nach dem Umbruch in
/// 0 bis 2¹⁷ − 1 (2²² Blöcke), `cy` in −2¹⁶ bis 2¹⁶ − 1 (R8). 51 Bit, passt in eine JavaScript-Zahl.
pub fn key(cx: u32, cy: i32, cz: u32) -> u64 {
    assert!(cx < 1 << 17 && cz < 1 << 17 && (-(1 << 16)..1 << 16).contains(&cy), "Würfel außerhalb der Welt");
    ((cy + (1 << 16)) as u64) << 34 | (cz as u64) << 17 | cx as u64
}

/// Fester Würfel für die Referenzwerte: nativ und als WebAssembly muss dieselbe Kodierung entstehen.
pub fn sample(seed: u64) -> Cube {
    let mut c = Cube::filled(cell(0, 0, 0));
    for i in 0..4000u64 {
        let h = crate::hash(seed, 0, i as i64);
        let value = cell((h >> 40) as u16 % 700, (h >> 56) as u8 & 3, 0);
        c.set_at((h as usize) % CELLS, value);
    }
    c
}

/// Prüfsumme (FNV-1a) über eine Kodierung.
pub fn checksum(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |h, &b| (h ^ b as u64).wrapping_mul(0x0100_0000_01b3))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_uniform_cube_costs_almost_nothing() {
        let c = Cube::filled(cell(3, 0, 0));
        assert!(c.is_uniform());
        assert_eq!(c.encode().len(), 1 + 2 + 4 + 4);
    }

    #[test]
    fn set_and_get_keep_block_state_and_fill_apart() {
        let mut c = Cube::filled(0);
        c.set(31, 0, 5, cell(65535, 255, 7));
        assert_eq!(c.get(31, 0, 5), 65535 | 255 << 16 | 7 << 24);
        assert_eq!(c.get(30, 0, 5), 0);
    }

    #[test]
    fn more_than_256_values_survive_and_compact_shrinks_again() {
        let mut c = Cube::filled(0);
        for i in 0..1000 {
            c.set_at(i, i as u32 + 1);
        }
        assert!((0..1000).all(|i| c.get_at(i) == i as u32 + 1));
        for i in 0..1000 {
            c.set_at(i, 0);
        }
        c.compact();
        assert!(c.is_uniform());
    }

    #[test]
    fn full_palette_with_unused_entries_stays_correct() {
        let mut c = Cube::filled(0);
        for round in 0..2000u32 {
            c.set_at(7, round + 1);
        }
        assert_eq!(c.get_at(7), 2000);
        assert_eq!(c.get_at(8), 0);
    }

    #[test]
    fn a_cube_with_all_cells_different_can_still_be_changed() {
        let mut c = Cube::filled(0);
        for i in 0..CELLS {
            c.set_at(i, i as u32);
        }
        for n in 0..40_000u32 {
            c.set_at(5, 1_000_000 + n);
        }
        assert_eq!(c.get_at(5), 1_039_999);
        assert_eq!(c.get_at(6), 6);
    }

    #[test]
    fn encoding_roundtrips_and_ignores_history() {
        let a = sample(5);
        let bytes = a.encode();
        let b = Cube::decode(&bytes).unwrap();
        assert!((0..CELLS).all(|i| a.get_at(i) == b.get_at(i)));
        let mut c = Cube::filled(cell(9, 9, 9));
        for i in (0..CELLS).rev() {
            c.set_at(i, a.get_at(i));
        }
        assert_eq!(c.encode(), bytes);
    }

    #[test]
    fn damaged_data_is_rejected() {
        let good = sample(5).encode();
        assert_eq!(Cube::decode(&[]).err(), Some(DecodeError::Truncated));
        assert_eq!(Cube::decode(&[9, 1, 0]).err(), Some(DecodeError::Version));
        assert_eq!(Cube::decode(&[1, 0, 0]).err(), Some(DecodeError::Palette));
        assert_eq!(Cube::decode(&good[..good.len() - 1]).err(), Some(DecodeError::Truncated));
        let mut longer = good.clone();
        longer.push(0);
        assert_eq!(Cube::decode(&longer).err(), Some(DecodeError::Runs));
        for cut in (0..good.len()).step_by(97) {
            assert!(Cube::decode(&good[..cut]).is_err());
        }
    }

    #[test]
    fn keys_are_unique_and_fit_into_a_javascript_number() {
        let top = key((1 << 17) - 1, (1 << 16) - 1, (1 << 17) - 1);
        assert!(top < 1 << 53);
        assert_ne!(key(1, 0, 0), key(0, 0, 1));
        assert_ne!(key(0, -1, 0), key(0, 1, 0));
    }
}
