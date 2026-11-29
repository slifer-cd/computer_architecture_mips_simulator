// Shared SVG pieces for the two datapath schematics: wires, units, the ALU, muxes, pipeline
// registers and value tags. They only draw; the schematics decide positions and what is active.
//
// Coordinates are SVG user units (the schematic's viewBox scales them to the screen). Colours
// come from the theme: inactive parts are drawn muted, the parts the current instruction uses in
// the accent colour, forwarding paths in the forwarding colour.

import type { ReactNode } from "react";
import { MUX_WIDTH, muxInput, type Point } from "./geometry.ts";

/** How a part is drawn: unused, used by the current instruction, or a forwarding path. */
export type Look = "idle" | "active" | "forward";

// Class names are written out in full: Tailwind only generates classes it finds in the source.
const STROKE: Record<Look, string> = {
  idle: "stroke-border",
  active: "stroke-accent",
  forward: "stroke-forward",
};

/** Fill in the same colour as the stroke (arrowheads, junction dots). */
const FILL: Record<Look, string> = {
  idle: "fill-border",
  active: "fill-accent",
  forward: "fill-forward",
};

const TEXT: Record<Look, string> = {
  idle: "fill-muted",
  active: "fill-text",
  forward: "fill-forward",
};

/** Font size of every label (the schematic scales as a whole). */
export const FONT = 12;

/** Arrowheads; put once inside each <svg>. */
export function SchematicDefs() {
  return (
    <defs>
      {(Object.keys(STROKE) as Look[]).map((look) => (
        <marker
          key={look}
          id={`arrow-${look}`}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M0,0 L10,5 L0,10 z" className={FILL[look]} />
        </marker>
      ))}
    </defs>
  );
}

/** A wire through `points`, with an arrowhead at the end. `title` is shown on hover. */
export function Wire(props: {
  points: readonly Point[];
  look?: Look;
  arrow?: boolean;
  /** Bus (several bits): drawn thicker. */
  bus?: boolean;
  title?: string;
}) {
  const look = props.look ?? "idle";
  const d = props.points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join(" ");
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      {/* A wide invisible stroke makes the hover target easier to hit */}
      {props.title && <path d={d} className="fill-none stroke-transparent" strokeWidth={10} />}
      <path
        d={d}
        className={`fill-none ${STROKE[look]}`}
        strokeWidth={props.bus ? 2.5 : 1.5}
        markerEnd={props.arrow === false ? undefined : `url(#arrow-${look})`}
      />
    </g>
  );
}

/** A small dot where wires join. */
export function Dot({ at, look = "idle" }: { at: Point; look?: Look }) {
  return <circle cx={at[0]} cy={at[1]} r={3} className={FILL[look]} />;
}

/** A rectangular unit (PC, memories, register file, control, ...) with a title and optional
 *  extra lines. */
export function Unit(props: {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  look?: Look;
  /** Lines under the label (e.g. the current value). */
  lines?: string[];
  title?: string;
  /** Rounded (ellipse-like) shape, e.g. for the control unit. */
  round?: boolean;
  children?: ReactNode;
}) {
  const look = props.look ?? "idle";
  const { x, y, width, height } = props;
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={props.round ? Math.min(width, height) / 2 : 4}
        className={`fill-panel ${STROKE[look]}`}
        strokeWidth={look === "idle" ? 1.5 : 2}
      />
      <text
        x={x + width / 2}
        y={y + height / 2 - ((props.lines?.length ?? 0) * FONT) / 2 + FONT / 3}
        textAnchor="middle"
        fontSize={FONT}
        className={`font-sans font-semibold ${TEXT[look]}`}
      >
        {props.label}
      </text>
      {props.lines?.map((line, i) => (
        <text
          key={i}
          x={x + width / 2}
          y={
            y +
            height / 2 -
            ((props.lines?.length ?? 0) * FONT) / 2 +
            FONT / 3 +
            (i + 1) * FONT * 1.2
          }
          textAnchor="middle"
          fontSize={FONT}
          className="fill-text font-mono"
        >
          {line}
        </text>
      ))}
      {props.children}
    </g>
  );
}

/** The ALU: the classic notched shape, inputs on the left (A top, B bottom), result on the
 *  right. */
export function Alu(props: {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  look?: Look;
  title?: string;
}) {
  const look = props.look ?? "idle";
  const { x, y, width: w, height: h } = props;
  const notch = h * 0.12;
  const d = [
    `M${x},${y}`,
    `L${x + w},${y + h * 0.3}`,
    `L${x + w},${y + h * 0.7}`,
    `L${x},${y + h}`,
    `L${x},${y + h / 2 + notch}`,
    `L${x + w * 0.25},${y + h / 2}`,
    `L${x},${y + h / 2 - notch}`,
    "z",
  ].join(" ");
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      <path
        d={d}
        className={`fill-panel ${STROKE[look]}`}
        strokeWidth={look === "idle" ? 1.5 : 2}
      />
      <text
        x={x + w * 0.62}
        y={y + h / 2 + FONT / 3}
        textAnchor="middle"
        fontSize={FONT}
        className={`font-sans font-semibold ${TEXT[look]}`}
      >
        {props.label}
      </text>
    </g>
  );
}

/** A vertical mux: `inputs` evenly spaced on the left, output on the right, select on top.
 *  The selected input is marked. Use `muxInput` / `muxOutput` / `muxSelect` (geometry.ts) to
 *  connect wires. */
export function Mux(props: {
  x: number;
  y: number;
  height: number;
  inputs: number;
  /** Index of the selected input, or null when the mux isn't used. */
  selected: number | null;
  /** Labels next to the inputs, e.g. ["0", "1"]. */
  inputLabels?: string[];
  look?: Look;
  title?: string;
}) {
  const look = props.look ?? "idle";
  const { x, y, height, inputs } = props;
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      <rect
        x={x}
        y={y}
        width={MUX_WIDTH}
        height={height}
        rx={MUX_WIDTH / 2}
        className={`fill-panel ${STROKE[look]}`}
        strokeWidth={look === "idle" ? 1.5 : 2}
      />
      {Array.from({ length: inputs }, (_, i) => {
        const [ix, iy] = muxInput(props, i);
        const chosen = props.selected === i;
        return (
          <g key={i}>
            {chosen && (
              <line
                x1={ix}
                y1={iy}
                x2={x + MUX_WIDTH}
                y2={y + height / 2}
                className={STROKE[look]}
                strokeWidth={1.5}
              />
            )}
            {props.inputLabels?.[i] && (
              <text
                x={ix + 3}
                y={iy + FONT / 3}
                fontSize={FONT * 0.8}
                className={chosen ? "fill-text" : "fill-muted"}
              >
                {props.inputLabels[i]}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

/** A pipeline register: a tall bar with its name on top and the instruction it holds. */
export function PipeRegister(props: {
  x: number;
  y: number;
  height: number;
  label: string;
  /** The instruction in it, or null for a bubble. */
  holds: string | null;
  /** Drawn as flushed / stalled. */
  state?: "flushed" | "stalled" | null;
}) {
  const width = 16;
  const fill =
    props.state === "flushed"
      ? "fill-flush/30"
      : props.state === "stalled"
        ? "fill-stall/40"
        : "fill-panel";
  return (
    <g>
      <title>{`${props.label}: ${props.holds ?? "bubble"}${props.state ? ` (${props.state})` : ""}`}</title>
      <rect
        x={props.x}
        y={props.y}
        width={width}
        height={props.height}
        rx={3}
        className={`${fill} ${props.holds ? "stroke-accent" : "stroke-border"}`}
        strokeWidth={2}
      />
      <text
        x={props.x + width / 2}
        y={props.y - 6}
        textAnchor="middle"
        fontSize={FONT}
        className="fill-text font-sans font-semibold"
      >
        {props.label}
      </text>
    </g>
  );
}

/** A value shown on the schematic (wire value, control signal), with a background so it stays
 *  readable over wires. */
export function ValueTag(props: {
  at: Point;
  text: string;
  /** Which side of `at` the text goes. */
  anchor?: "start" | "middle" | "end";
  look?: Look;
  /** Control signals are drawn in a different style from data values. */
  kind?: "data" | "control";
  title?: string;
}) {
  const anchor = props.anchor ?? "middle";
  const width = props.text.length * FONT * 0.62 + 6;
  const left =
    anchor === "start"
      ? props.at[0]
      : anchor === "end"
        ? props.at[0] - width
        : props.at[0] - width / 2;
  const control = props.kind === "control";
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      <rect
        x={left}
        y={props.at[1] - FONT * 0.85}
        width={width}
        height={FONT * 1.2}
        rx={3}
        className={control ? "fill-accent-soft" : "fill-panel"}
        opacity={0.92}
      />
      <text
        x={left + width / 2}
        y={props.at[1]}
        textAnchor="middle"
        fontSize={FONT}
        className={`font-mono ${props.look === "forward" ? "fill-forward" : control ? "fill-accent" : "fill-text"}`}
      >
        {props.text}
      </text>
    </g>
  );
}
