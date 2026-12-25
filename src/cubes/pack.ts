import { IS_OPAQUE } from '../blocks/BlockRegistry';
import type { CubeFactory } from '../kern/cube';
import { floorOf } from '../kern/view';

/** Ein Würfel, wie ihn die Würfelwelt hält: kodiert, dazu was man zum Licht und zum Auslassen wissen muss. */
export interface Packed {
  data: Uint8Array;
  floor: Uint8Array;
  empty: boolean;
  solid: boolean;
}

export function pack(kern: CubeFactory, cells: Uint32Array): Packed {
  const uniform = cells.every((v) => v === cells[0]);
  const cube = kern.fromCells(cells);
  const data = cube.encode();
  cube.free();
  return {
    data,
    floor: floorOf(cells),
    empty: uniform && cells[0] === 0,
    solid: uniform && IS_OPAQUE[cells[0] & 0xffff] === 1,
  };
}
