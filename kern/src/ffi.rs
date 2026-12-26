//! WebAssembly-Schnittstelle für die Würfel. Daten laufen über Puffer im Speicher des Kerns:
//! Der Aufrufer holt sich mit `kern_alloc` einen Puffer und gibt ihn mit `kern_free` zurück.

use crate::cube::{Cube, CELLS};
use crate::terrain;
use crate::view::{Blocks, View};
use crate::world::{Form, World};

#[no_mangle]
pub extern "C" fn kern_alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` und `len` stammen aus demselben `kern_alloc` und wurden noch nicht freigegeben.
#[no_mangle]
pub unsafe extern "C" fn kern_free(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

#[no_mangle]
pub extern "C" fn kern_cube_new(value: u32) -> *mut Cube {
    Box::into_raw(Box::new(Cube::filled(value)))
}

/// Würfel aus 32³ Zellwerten (je vier Bytes, niedrigstes zuerst).
///
/// # Safety
/// `ptr` zeigt auf 4 · 32³ lesbare Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_from_cells(ptr: *const u8) -> *mut Cube {
    let b = std::slice::from_raw_parts(ptr, CELLS * 4);
    let cell = |i: usize| u32::from_le_bytes([b[4 * i], b[4 * i + 1], b[4 * i + 2], b[4 * i + 3]]);
    Box::into_raw(Box::new(Cube::from_cells(cell)))
}

/// # Safety
/// `cube` stammt aus `kern_cube_new` oder `kern_cube_decode` und wird danach nicht mehr benutzt.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_free(cube: *mut Cube) {
    drop(Box::from_raw(cube));
}

/// # Safety
/// `cube` ist gültig, `i` kleiner als 32³.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_get(cube: *const Cube, i: usize) -> u32 {
    (*cube).get_at(i)
}

/// # Safety
/// `cube` ist gültig, `i` kleiner als 32³.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_set(cube: *mut Cube, i: usize, value: u32) {
    (*cube).set_at(i, value);
}

/// Schreibt alle Zellwerte nach `out`.
///
/// # Safety
/// `cube` ist gültig, `out` zeigt auf mindestens 4 · 32³ Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_cells(cube: *const Cube, out: *mut u8) {
    let out = std::slice::from_raw_parts_mut(out, CELLS * 4);
    for (i, b) in out.chunks_exact_mut(4).enumerate() {
        b.copy_from_slice(&(*cube).get_at(i).to_le_bytes());
    }
}

/// Kodiert den Würfel in einen neuen Puffer. Die ersten vier Bytes sind die Länge der Kodierung,
/// freizugeben mit `kern_free(ptr, Länge + 4)`.
///
/// # Safety
/// `cube` ist gültig.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_encode(cube: *const Cube) -> *mut u8 {
    let data = (*cube).encode();
    let mut out = (data.len() as u32).to_le_bytes().to_vec();
    out.extend_from_slice(&data);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}

/// Liest eine Kodierung. Null, wenn die Daten beschädigt oder zu neu sind.
///
/// # Safety
/// `ptr` zeigt auf `len` lesbare Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_cube_decode(ptr: *const u8, len: usize) -> *mut Cube {
    match Cube::decode(std::slice::from_raw_parts(ptr, len)) {
        Ok(c) => Box::into_raw(Box::new(c)),
        Err(_) => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "C" fn kern_view_new() -> *mut View {
    Box::into_raw(Box::new(View::new()))
}

/// Nachbarwürfel aus seiner Kodierung. 0, wenn die Daten nicht lesbar sind.
///
/// # Safety
/// `view` stammt aus `kern_view_new`, `ptr` zeigt auf `len` lesbare Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_view_cube(view: *mut View, dx: i32, dy: i32, dz: i32, ptr: *const u8, len: usize) -> u32 {
    match Cube::decode(std::slice::from_raw_parts(ptr, len)) {
        Ok(c) => {
            (*view).set_cube(dx, dy, dz, &c);
            1
        }
        Err(_) => 0,
    }
}

/// # Safety
/// `view` ist gültig, `ptr` zeigt auf 1024 lesbare Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_view_floor(view: *mut View, dx: i32, level: i32, dz: i32, ptr: *const u8) {
    (*view).set_floor(dx, level, dz, std::slice::from_raw_parts(ptr, 1024));
}

/// Berechnet Licht und Flächen und gibt die Ansicht frei. Die ersten vier Bytes des Ergebnisses sind
/// die Länge, freizugeben mit `kern_free(ptr, Länge + 4)`.
///
/// # Safety
/// `view` ist gültig und wird danach nicht mehr benutzt, `table` zeigt auf `len` lesbare Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_view_mesh(view: *mut View, table: *const u8, len: usize) -> *mut u8 {
    let view = Box::from_raw(view);
    let data = view.mesh(&Blocks(std::slice::from_raw_parts(table, len)));
    let mut out = (data.len() as u32).to_le_bytes().to_vec();
    out.extend_from_slice(&data);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}

fn world(seed: u64, form: u32, lx: u32, lz: u32) -> World {
    // Ab 8: Versuch mit hohen Bergen
    let tall = form >= 8;
    let form = match form % 8 {
        1 => Form::Klein,
        2 => Form::Projective,
        _ => Form::Torus,
    };
    World { seed, form, lx: lx as i64, lz: lz as i64, tall }
}

/// Erzeugt den Würfel (cx, cy, cz) einer Welt. `form`: 0 Torus, 1 Kleinsche Flasche, 2 projektive Ebene.
#[no_mangle]
pub extern "C" fn kern_cube_generate(seed: u64, form: u32, lx: u32, lz: u32, cx: i32, cy: i32, cz: i32) -> *mut Cube {
    Box::into_raw(Box::new(terrain::cube(&world(seed, form, lx, lz), cx as i64, cy as i64, cz as i64)))
}

/// Flächen eines groben Würfels für die Fernsicht (`terrain::lod`). `patch` sind je Eintrag zwei 32-Bit-Zahlen:
/// Zellenindex und Block. Ergebnis wie bei `kern_view_mesh`.
///
/// # Safety
/// `table` zeigt auf `table_len` lesbare Bytes, `patch` auf `8 · patch_len` lesbare Bytes.
#[no_mangle]
pub unsafe extern "C" fn kern_lod(
    seed: u64, form: u32, lx: u32, lz: u32, size: u32, tx: i32, ty: i32, tz: i32,
    table: *const u8, table_len: usize, patch: *const u8, patch_len: usize, smooth: u32,
) -> *mut u8 {
    let word = |b: &[u8]| u32::from_le_bytes([b[0], b[1], b[2], b[3]]);
    let patch: Vec<(u32, u16)> = std::slice::from_raw_parts(patch, patch_len * 8)
        .chunks_exact(8)
        .map(|e| (word(&e[0..4]), word(&e[4..8]) as u16))
        .collect();
    let data = terrain::lod::mesh(
        &world(seed, form, lx, lz), size as i64, tx as i64, ty as i64, tz as i64,
        &patch, smooth != 0, &Blocks(std::slice::from_raw_parts(table, table_len)),
    );
    let mut out = (data.len() as u32).to_le_bytes().to_vec();
    out.extend_from_slice(&data);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}

/// Höhe des Geländes an einer Spalte, für den Startplatz.
#[no_mangle]
pub extern "C" fn kern_height(seed: u64, form: u32, lx: u32, lz: u32, x: i32, z: i32) -> i32 {
    terrain::column(&world(seed, form, lx, lz), x as i64, z as i64).height as i32
}
