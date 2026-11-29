// The toolbar: Assemble, the simulation controls, the mode switch, the panel toggles and a
// status text. It holds no state; App decides what is enabled.

import type { ReactNode } from "react";

export type SimulationMode = "single" | "pipeline";

/** A button that shows or hides a panel (Registers, Memory, Statistics, ...). */
export interface PanelToggle {
  id: string;
  label: string;
  on: boolean;
}

interface Props {
  onAssemble: () => void;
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

      <Separator />

      <Button onClick={props.onStep} disabled={running || !canStep} title="Run one step">
        Step
      </Button>
      <Button onClick={props.onRunToggle} disabled={!running && !canStep}>
        {running ? "Stop" : "Run"}
      </Button>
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

      <div className="flex overflow-hidden rounded border border-border" role="group">
        <ModeButton
          label="Single-cycle"
          active={props.mode === "single"}
          disabled={running}
          onClick={() => props.onModeChange("single")}
        />
        <ModeButton
          label="Pipeline"
          active={props.mode === "pipeline"}
          disabled={running || !props.pipelineAvailable}
          onClick={() => props.onModeChange("pipeline")}
        />
      </div>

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

function ModeButton(props: {
  label: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      aria-pressed={props.active}
      className={`px-2 py-0.5 enabled:cursor-pointer disabled:opacity-40 ${
        props.active ? "bg-accent text-white" : "bg-panel enabled:hover:bg-accent-soft"
      }`}
    >
      {props.label}
    </button>
  );
}

function Separator() {
  return <span className="h-5 w-px bg-border" aria-hidden />;
}
