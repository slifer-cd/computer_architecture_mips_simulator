// Geometry helpers for the schematic parts: where to connect wires to a mux or an oval. Kept
// out of parts.tsx so that file only exports components (React Fast Refresh).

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

/** Bottom middle of a mux (the book draws some select lines from below). */
export function muxBottom(mux: MuxBox): Point {
  return [mux.x + MUX_WIDTH / 2, mux.y + mux.height];
}

/** An oval unit (Control, Sign-extend, Shift left 2, ALU control): centre and radii. */
export interface Oval {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** The point on the right (or left) edge of an oval at height `y`. */
export function ovalEdge(o: Oval, y: number, side: "left" | "right" = "right"): Point {
  const dy = (y - o.cy) / o.ry;
  const dx = o.rx * Math.sqrt(Math.max(0, 1 - dy * dy));
  return [side === "right" ? o.cx + dx : o.cx - dx, y];
}

/** The point on the top (or bottom) edge of an oval at `x`. */
export function ovalTop(o: Oval, x: number, side: "top" | "bottom" = "top"): Point {
  const dx = (x - o.cx) / o.rx;
  const dy = o.ry * Math.sqrt(Math.max(0, 1 - dx * dx));
  return [x, side === "top" ? o.cy - dy : o.cy + dy];
}
