// The pipeline settings bar: forwarding, the stage where beq / bne are resolved and the branch
// prediction. It holds no state; App applies a change (and restarts the program with it).

import type {
  BranchStage,
  PipelineSettings as Settings,
  PredictionKind,
} from "../simulator/pipeline/types.ts";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  disabled?: boolean;
}

const STAGES: [BranchStage, string][] = [
  ["ID", "ID"],
  ["EX", "EX"],
  ["MEM", "MEM"],
];

const PREDICTIONS: [PredictionKind, string][] = [
  ["none", "Off"],
  ["not-taken", "Static: not taken"],
  ["taken", "Static: taken"],
  ["1-bit", "Dynamic: 1-bit"],
  ["2-bit", "Dynamic: 2-bit"],
];

export function PipelineSettings({ settings, onChange, disabled = false }: Props) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-panel px-2 py-1">
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={settings.forwarding}
          disabled={disabled}
          onChange={(event) => onChange({ ...settings, forwarding: event.target.checked })}
          className="accent-accent"
        />
        Forwarding
      </label>

      <div className="flex items-center gap-1.5">
        <span>Branches resolved in</span>
        <div className="flex overflow-hidden rounded border border-border" role="group">
          {STAGES.map(([stage, label]) => (
            <button
              key={stage}
              type="button"
              disabled={disabled}
              aria-pressed={settings.branchStage === stage}
              onClick={() => onChange({ ...settings, branchStage: stage })}
              className={`px-2 enabled:cursor-pointer disabled:opacity-40 ${
                settings.branchStage === stage
                  ? "bg-accent text-white"
                  : "bg-panel enabled:hover:bg-accent-soft"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-1.5">
        Prediction
        <select
          value={settings.prediction}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...settings, prediction: event.target.value as PredictionKind })
          }
          className="rounded border border-border bg-panel px-1 enabled:cursor-pointer disabled:opacity-40"
        >
          {PREDICTIONS.map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <span className="text-muted">
        Jumps are resolved in ID. Changing a setting restarts the program.
      </span>
    </div>
  );
}
