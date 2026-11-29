// Geometry helpers for the schematic parts: where to connect wires to a mux. Kept out of
// parts.tsx so that file only exports components (React Fast Refresh).

export type Point = readonly [number, number];

/** Width of a mux in SVG units. */
export const MUX_WIDTH = 18;

/** The position and size of a mux, as passed to <Mux>. */
export interface MuxBox {
  x: number;
  y: number;
  height: number;
  inputs: number;
}

/** Where input `i` of a mux is (inputs are evenly spaced down the left side). */
export function muxInput(mux: MuxBox, i: number): Point {
  return [mux.x, mux.y + (mux.height * (i + 1)) / (mux.inputs + 1)];
}

/** Where the output of a mux is (middle of the right side). */
export function muxOutput(mux: MuxBox): Point {
  return [mux.x + MUX_WIDTH, mux.y + mux.height / 2];
}

/** Where the select line of a mux enters (top middle). */
export function muxSelect(mux: MuxBox): Point {
  return [mux.x + MUX_WIDTH / 2, mux.y];
}
