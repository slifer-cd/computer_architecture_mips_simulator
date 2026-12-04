// Shared SVG pieces for the two datapath schematics, in the style of Patterson & Hennessy's
// figures: wires, units, ovals, the ALU, muxes, the AND gate, pipeline registers, labels and
// value tags. They only draw; the schematics decide positions and what is active.
//
// Coordinates are SVG user units (the schematic's viewBox scales them to the screen). Colours
// come from the theme: inactive parts are drawn muted, the parts the current instruction uses in
// the accent colour, forwarding paths in the forwarding colour.

import type { ReactNode } from "react";
import { MUX_WIDTH, muxInput, type Oval, type Point } from "./geometry.ts";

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
export const FONT = 14;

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

/** Height of one control field (WB / M / EX) on top of a pipeline register. */
export const SECTION_HEIGHT = 24;

/** A pipeline register: a tall bar with its name on top and the instruction it holds. As in the
 *  book, the control fields it carries (WB, M, EX) are stacked on top of the bar, the last one
 *  just above `y`; the name goes above them. */
export function PipeRegister(props: {
  x: number;
  y: number;
  height: number;
  label: string;
  /** The instruction in it, or null for a bubble. */
  holds: string | null;
  /** Drawn as flushed / stalled. */
  state?: "flushed" | "stalled" | null;
  width?: number;
  /** Control fields, top to bottom, e.g. ["WB", "M", "EX"]. */
  sections?: string[];
  /** Moves the name sideways (when a wire comes into the top of the bar). */
  labelDx?: number;
}) {
  const width = props.width ?? 16;
  const sections = props.sections ?? [];
  const top = props.y - sections.length * SECTION_HEIGHT;
  const fill =
    props.state === "flushed"
      ? "fill-flush/30"
      : props.state === "stalled"
        ? "fill-stall/40"
        : "fill-panel";
  const stroke = props.holds ? "stroke-accent" : "stroke-border";
  return (
    <g>
      <title>{`${props.label}: ${props.holds ?? "bubble"}${props.state ? ` (${props.state})` : ""}`}</title>
      {sections.map((name, i) => (
        <g key={name}>
          <rect
            x={props.x}
            y={top + i * SECTION_HEIGHT}
            width={width}
            height={SECTION_HEIGHT}
            className={`${fill} ${stroke}`}
            strokeWidth={1.5}
          />
          <text
            x={props.x + width / 2}
            y={top + i * SECTION_HEIGHT + SECTION_HEIGHT / 2 + FONT / 3}
            textAnchor="middle"
            fontSize={FONT * 0.85}
            className={`font-sans ${props.holds ? "fill-accent" : "fill-muted"}`}
          >
            {name}
          </text>
        </g>
      ))}
      <rect
        x={props.x}
        y={props.y}
        width={width}
        height={props.height}
        rx={3}
        className={`${fill} ${stroke}`}
        strokeWidth={2}
      />
      <text
        x={props.x + width / 2 + (props.labelDx ?? 0)}
        y={top - 6}
        textAnchor="middle"
        fontSize={FONT}
        className="fill-text font-sans font-semibold"
      >
        {props.label}
      </text>
    </g>
  );
}

/** An oval unit (Control, Sign-extend, Shift left 2, ALU control, ...) with centred lines of
 *  text. Use `ovalEdge` / `ovalTop` (geometry.ts) to connect wires. */
export function OvalUnit(props: Oval & { lines: string[]; look?: Look; title?: string }) {
  const look = props.look ?? "idle";
  const { cx, cy, rx, ry, lines } = props;
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        className={`fill-panel ${STROKE[look]}`}
        strokeWidth={look === "idle" ? 1.5 : 2}
      />
      {lines.map((line, i) => (
        <text
          key={i}
          x={cx}
          y={cy + (i - (lines.length - 1) / 2) * FONT * 1.15 + FONT / 3}
          textAnchor="middle"
          fontSize={FONT}
          className={`font-sans font-semibold ${TEXT[look]}`}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

/** An AND gate, inputs on the left (at 1/4 and 3/4 of the height), output on the right.
 *  `invertBottom` draws a bubble on the lower input (bne inverts Zero). */
export function AndGate(props: {
  x: number;
  y: number;
  width: number;
  height: number;
  look?: Look;
  invertBottom?: boolean;
  title?: string;
}) {
  const look = props.look ?? "idle";
  const { x, y, width: w, height: h } = props;
  const r = h / 2;
  const d = `M${x},${y} L${x + w - r},${y} A${r},${r} 0 0 1 ${x + w - r},${y + h} L${x},${y + h} z`;
  return (
    <g>
      {props.title && <title>{props.title}</title>}
      <path
        d={d}
        className={`fill-panel ${STROKE[look]}`}
        strokeWidth={look === "idle" ? 1.5 : 2}
      />
      {props.invertBottom && (
        <circle
          cx={x - 4}
          cy={y + (h * 3) / 4}
          r={4}
          className={`fill-panel ${STROKE[look]}`}
          strokeWidth={1.5}
        />
      )}
    </g>
  );
}

/** Port names written inside a unit, next to where a wire connects (several lines are centred
 *  on the port). */
export function PortLabel(props: {
  at: Point;
  lines: string[];
  anchor: "start" | "end";
  look?: Look;
}) {
  const [x, y] = props.at;
  const dx = props.anchor === "start" ? 5 : -5;
  const first = y - ((props.lines.length - 1) * FONT * 1.1) / 2 + FONT / 3;
  return (
    <g>
      {props.lines.map((line, i) => (
        <text
          key={i}
          x={x + dx}
          y={first + i * FONT * 1.1}
          textAnchor={props.anchor}
          fontSize={FONT}
          className={`font-sans ${TEXT[props.look ?? "idle"]}`}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

/** A name written just above a wire, e.g. "Instruction [25–21]" or "ID/EX.MemRead". */
export function WireLabel(props: {
  at: Point;
  text: string;
  anchor?: "start" | "middle" | "end";
  /** Control signal names are written in the accent colour, as in the book. */
  kind?: "data" | "control";
}) {
  return (
    <text
      x={props.at[0]}
      y={props.at[1] - 5}
      textAnchor={props.anchor ?? "start"}
      fontSize={FONT}
      className={`font-sans ${props.kind === "control" ? "fill-accent" : "fill-muted"}`}
    >
      {props.text}
    </text>
  );
}

/** The bus-width mark: a short slash across a horizontal wire and the number of bits. */
export function BusWidth(props: { at: Point; bits: number }) {
  const [x, y] = props.at;
  return (
    <g>
      <line x1={x - 4} y1={y + 6} x2={x + 4} y2={y - 6} className="stroke-muted" strokeWidth={1} />
      <text
        x={x}
        y={y - 9}
        textAnchor="middle"
        fontSize={FONT * 0.85}
        className="fill-muted font-sans"
      >
        {props.bits}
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
