// The toolbar: Assemble, the simulation controls, the mode switch, the panel toggles and a
// status text. It holds no state; App decides what is enabled.

import type { ReactNode } from "react";
import { Segmented } from "./Segmented.tsx";

export type SimulationMode = "single" | "pipeline";

/** Run speed: steps per second, or "max" (as many as the browser can show smoothly). */
export type RunSpeed = 1 | 2 | 5 | 10 | 25 | "max";

const SPEEDS: { value: RunSpeed; label: string }[] = [
  { value: 1, label: "1 / s" },
  { value: 2, label: "2 / s" },
  { value: 5, label: "5 / s" },
  { value: 10, label: "10 / s" },
  { value: 25, label: "25 / s" },
  { value: "max", label: "Max" },
];

/** A button that shows or hides a panel (Registers, Memory, Statistics, ...). */
export interface PanelToggle {
  id: string;
  label: string;
  on: boolean;
}

/** An entry of the Examples menu. */
export interface ExampleEntry {
  id: string;
  title: string;
}

interface Props {
  onAssemble: () => void;
  examples: readonly ExampleEntry[];
  /** Loads an example into the editor (App asks before replacing changed code). */
  onLoadExample: (id: string) => void;
  onStep: () => void;
  onRunToggle: () => void;
  onStepBack: () => void;
  onReset: () => void;
  /** A program is loaded and can still run. */
  canStep: boolean;
  canStepBack: boolean;
  /** Reset is possible (a program is loaded). */
  canReset: boolean;
  running: boolean;
  /** Run speed; can be changed while running. */
  speed: RunSpeed;
  onSpeedChange: (speed: RunSpeed) => void;

  mode: SimulationMode;
  onModeChange: (mode: SimulationMode) => void;
  /** False while the pipeline simulator isn't available. */
  pipelineAvailable: boolean;

  toggles: PanelToggle[];
  onToggle: (id: string) => void;

  /** Shown on the right, e.g. "PC 0x00000010 · 4 instructions · 4 cycles". */
  status: string;
}

export function Toolbar(props: Props) {
  const { running, canStep } = props;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-panel px-2 py-1">
      <Button onClick={props.onAssemble} disabled={running} primary>
        Assemble
      </Button>
      {/* A menu, not a setting: it shows "Examples…" again after a choice */}
      <select
        value=""
        disabled={running || props.examples.length === 0}
        onChange={(event) => props.onLoadExample(event.target.value)}
        title="Load an example program"
        aria-label="Examples"
        className="rounded border border-border bg-panel px-1 py-0.5 enabled:cursor-pointer disabled:opacity-40"
      >
        <option value="" disabled>
          Examples…
        </option>
        {props.examples.map((example) => (
          <option key={example.id} value={example.id}>
            {example.title}
          </option>
        ))}
      </select>

      <Separator />

      <Button onClick={props.onStep} disabled={running || !canStep} title="Run one step">
        Step
      </Button>
      <Button onClick={props.onRunToggle} disabled={!running && !canStep}>
        {running ? "Stop" : "Run"}
      </Button>
      <label className="flex items-center gap-1" title="Run speed (steps per second)">
        <span className="text-muted">Speed</span>
        <select
          value={props.speed}
          onChange={(event) =>
            props.onSpeedChange(
              event.target.value === "max" ? "max" : (Number(event.target.value) as RunSpeed),
            )
          }
          className="rounded border border-border bg-panel px-1 py-0.5 enabled:cursor-pointer"
        >
          {SPEEDS.map((speed) => (
            <option key={speed.value} value={speed.value}>
              {speed.label}
            </option>
          ))}
        </select>
      </label>
      <Button
        onClick={props.onStepBack}
        disabled={running || !props.canStepBack}
        title="Undo the last step"
      >
        Step Back
      </Button>
      <Button
        onClick={props.onReset}
        disabled={!props.canReset}
        title="Back to the start of the program"
      >
        Reset
      </Button>

      <Separator />

      <Segmented
        label="Simulation mode"
        options={[
          { value: "single", label: "Single-cycle" },
          { value: "pipeline", label: "Pipeline", disabled: !props.pipelineAvailable },
        ]}
        value={props.mode}
        onChange={props.onModeChange}
        disabled={running}
        tall
      />

      {props.toggles.length > 0 && <Separator />}
      {props.toggles.map((toggle) => (
        <Button
          key={toggle.id}
          onClick={() => props.onToggle(toggle.id)}
          pressed={toggle.on}
          title={`${toggle.on ? "Hide" : "Show"} ${toggle.label}`}
        >
          {toggle.label}
        </Button>
      ))}

      <span className="ml-auto font-mono text-muted">{props.status}</span>
    </div>
  );
}

interface ButtonProps {
  onClick: () => void;
  disabled?: boolean;
  /** The main action (Assemble). */
  primary?: boolean;
  /** For toggles: shown as pressed when on. */
  pressed?: boolean;
  title?: string;
  children: ReactNode;
}

function Button({ onClick, disabled, primary, pressed, title, children }: ButtonProps) {
  const look = primary
    ? "border-accent bg-accent text-white enabled:hover:brightness-110"
    : pressed
      ? "border-accent bg-accent-soft enabled:hover:brightness-95"
      : "border-border bg-panel enabled:hover:bg-accent-soft";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={pressed}
      className={`rounded border px-2 py-0.5 enabled:cursor-pointer disabled:opacity-40 ${look}`}
    >
      {children}
    </button>
  );
}

function Separator() {
  return <span className="h-5 w-px bg-border" aria-hidden />;
}
