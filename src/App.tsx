// The app: owns all state and wires the editor, the assembler and the simulator together.
//
// - The live machine state lives in a ref and is changed in place by the simulator (in event
//   handlers and the Run loop, never during render).
// - React only renders snapshots of it: `view = { now, before }`, so panels can highlight what
//   the last step changed. Load and Reset set `before` to null.
// - `history` keeps copies for Step Back.

import { useEffect, useRef, useState } from "react";
import { assemble } from "./assembler/assembler.ts";
import type { AssemblyResult } from "./assembler/types.ts";
import { BtbPanel } from "./components/BtbPanel.tsx";
import { CodeEditor, type CodeEditorHandle, type LineMarker } from "./components/CodeEditor.tsx";
import { CycleChart } from "./components/CycleChart.tsx";
import { MemoryPanel } from "./components/MemoryPanel.tsx";
import { Messages, type RuntimeMessage } from "./components/Messages.tsx";
import { PipelineSettings } from "./components/PipelineSettings.tsx";
import { RegistersPanel } from "./components/RegistersPanel.tsx";
import { PipelineDatapath } from "./components/schematic/PipelineDatapath.tsx";
import { SingleCycleDatapath } from "./components/schematic/SingleCycleDatapath.tsx";
import { StatsPanel } from "./components/StatsPanel.tsx";
import { Toolbar, type RunSpeed, type SimulationMode } from "./components/Toolbar.tsx";
import { History } from "./simulator/history.ts";
import { createPipelineState, step as pipelineStep } from "./simulator/pipeline/pipeline.ts";
import {
  DEFAULT_SETTINGS,
  STAGES,
  type PipelineSettings as Settings,
  type PipelineState,
  type Stage,
} from "./simulator/pipeline/types.ts";
import { step as singleStep, type DatapathValues } from "./simulator/singleCycle.ts";
import { copyState, createState, type MachineState } from "./simulator/state.ts";
import { EXAMPLES, findExample } from "./utils/examples.ts";
import { hex } from "./utils/format.ts";

/** The program in the editor at start: the first example. */
const START_CODE = findExample("array-sum")?.source ?? "";

/** Run at "max" speed: time the loop may spend per tick, and the tick interval (ms). At a
 *  set speed, each tick runs one step. */
const RUN_BUDGET_MS = 12;
const RUN_INTERVAL_MS = 16;

interface View {
  now: MachineState;
  before: MachineState | null;
}

/** The panels the user can show; all hidden at the start. */
const PANELS = [
  { id: "registers", label: "Registers" },
  { id: "memory", label: "Memory" },
  { id: "stats", label: "Statistics" },
  { id: "btb", label: "BTB" },
] as const;
type PanelId = (typeof PANELS)[number]["id"];

/** The two views of the main area in pipeline mode, shown one at a time. */
const PIPELINE_VIEWS = [
  { id: "datapath", label: "Datapath" },
  { id: "chart", label: "Cycle chart" },
] as const;

type PipelineView = (typeof PIPELINE_VIEWS)[number]["id"];

/** Gutter label colours of the pipeline stages (written out in full so Tailwind finds them). */
const STAGE_CLASS: Record<Stage, string> = {
  IF: "bg-stage-if text-white",
  ID: "bg-stage-id text-white",
  EX: "bg-stage-ex text-black",
  MEM: "bg-stage-mem text-black",
  WB: "bg-stage-wb text-white",
};

function isPipeline(state: MachineState): state is PipelineState {
  return "settings" in state;
}

/** One step of whichever simulator the state belongs to: an instruction or a clock cycle.
 *  Returns false if nothing ran; `onValues` gets the single-cycle datapath values. */
function advance(state: MachineState, onValues: (values: DatapathValues) => void): boolean {
  if (isPipeline(state)) return pipelineStep(state) !== null;
  const values = singleStep(state);
  if (values) onValues(values);
  return values !== null;
}

export default function App() {
  const [code, setCode] = useState(START_CODE);
  /** The code as last loaded (start or an example): loading another one asks first if the
   *  editor holds something else. */
  const [loadedCode, setLoadedCode] = useState(START_CODE);
  const [result, setResult] = useState<AssemblyResult | null>(null);
  /** The code that `result` was assembled from. */
  const [assembledCode, setAssembledCode] = useState("");
  const [view, setView] = useState<View | null>(null);
  /** Datapath values of the last instruction run (single-cycle schematic); null after Assemble,
   *  Reset and Step Back. */
  const [datapath, setDatapath] = useState<DatapathValues | null>(null);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<RunSpeed>("max");
  const [mode, setMode] = useState<SimulationMode>("single");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /** The open side panel (one at a time, as tabs); null = side column closed. */
  const [panel, setPanel] = useState<PanelId | null>(null);
  /** Pipeline mode: the main area shows the datapath or the cycle chart. */
  const [pipelineView, setPipelineView] = useState<PipelineView>("datapath");
  /** Clicking a panel's button opens it, or closes the column if it is already open. */
  const togglePanel = (id: PanelId) => setPanel((open) => (open === id ? null : id));
  /** The editor + messages column; hiding it gives the schematic the whole width. */
  const [showCode, setShowCode] = useState(true);

  const machine = useRef<MachineState | null>(null);
  /** The editor, to jump to a line when a message is clicked. */
  const editor = useRef<CodeEditorHandle>(null);
  const [history] = useState(() => new History<MachineState>());

  const outdated = result !== null && code !== assembledCode;
  const now = view?.now ?? null;
  const canStep = now !== null && !outdated && !now.halted && now.error === null;

  /** Shows the live machine state (a copy) as the new snapshot. */
  const publish = (resetBefore = false) => {
    const live = machine.current;
    if (!live) {
      setView(null);
      return;
    }
    const snapshot = copyState(live);
    setView((previous) => ({
      now: snapshot,
      before: resetBefore ? null : (previous?.now ?? null),
    }));
  };

  /** Loads a fresh machine for `program` (Assemble, Reset, mode or settings change). */
  const load = (
    program: AssemblyResult | null,
    loadMode: SimulationMode = mode,
    loadSettings: Settings = settings,
  ) => {
    history.clear();
    if (!program?.ok) machine.current = null;
    else if (loadMode === "pipeline") machine.current = createPipelineState(program, loadSettings);
    else machine.current = createState(program);
    setDatapath(null);
    publish(true);
  };

  /** Assembles `source` and loads it into a fresh machine. */
  const assembleAndLoad = (source: string) => {
    const assembled = assemble(source);
    if (!assembled.ok) setShowCode(true); // errors are listed under the editor
    setResult(assembled);
    setAssembledCode(source);
    load(assembled);
  };

  const handleAssemble = () => assembleAndLoad(code);

  /** Puts an example in the editor and assembles it; asks first if the code was changed. */
  const handleLoadExample = (id: string) => {
    const example = findExample(id);
    if (!example) return;
    const changed = code !== loadedCode && code.trim() !== "";
    if (changed && !window.confirm(`Replace your code with the example "${example.title}"?`)) {
      return;
    }
    setCode(example.source);
    setLoadedCode(example.source);
    assembleAndLoad(example.source);
  };

  const handleStep = () => {
    const live = machine.current;
    if (!live || !canStep) return;
    history.record(live);
    advance(live, setDatapath);
    publish();
  };

  /** Switching mode or changing a pipeline setting restarts the program. */
  const handleModeChange = (newMode: SimulationMode) => {
    setRunning(false);
    setMode(newMode);
    if (!outdated) load(result, newMode, settings);
  };

  const handleSettingsChange = (newSettings: Settings) => {
    setSettings(newSettings);
    if (!outdated) load(result, mode, newSettings);
  };

  const handleStepBack = () => {
    const previous = history.back();
    if (!previous) return;
    machine.current = previous;
    setDatapath(null);
    publish(true);
  };

  const handleReset = () => {
    setRunning(false);
    load(result);
  };

  // Run: at "max" speed each tick runs as many steps as fit in the time budget, then shows the
  // result once; at a set speed each tick runs one step. Changing the speed restarts the timer.
  useEffect(() => {
    if (!running) return;
    const max = speed === "max";
    const id = setInterval(
      () => {
        const live = machine.current;
        if (!live) return;
        const start = performance.now();
        // A local object, not a reassigned variable: the React Compiler rejects reassigning
        // effect variables from a callback
        const last: { values: DatapathValues | null } = { values: null };
        do {
          // Checked before recording: a finished machine must not add a Step Back entry
          if (live.halted || live.error) break;
          history.record(live);
          if (!advance(live, (values) => (last.values = values))) break;
        } while (max && performance.now() - start < RUN_BUDGET_MS);
        const snapshot = copyState(live);
        setView((previous) => ({ now: snapshot, before: previous?.now ?? null }));
        if (last.values) setDatapath(last.values);
        if (live.halted || live.error) setRunning(false);
      },
      max ? RUN_INTERVAL_MS : 1000 / speed,
    );
    return () => clearInterval(id);
  }, [running, speed, history]);

  // What the panels show
  const lineOf = result?.lineOf;
  const markers: LineMarker[] = [];
  if (now && isPipeline(now) && !now.error) {
    // Pipeline: every instruction in flight during the last cycle, labelled with its stage
    const last = now.trace.at(-1);
    for (const stage of STAGES) {
      const id = last?.stages[stage];
      const pc = now.traceInstructions.find((instruction) => instruction.id === id)?.pc;
      const line = pc !== undefined ? lineOf?.get(pc) : undefined;
      if (line !== undefined) markers.push({ line, label: stage, className: STAGE_CLASS[stage] });
    }
  } else {
    // Single-cycle (or an error): the instruction that runs next / that failed
    const markedPc = now?.error ? now.error.pc : now && !now.halted ? now.pc : null;
    const markedLine = markedPc !== null ? lineOf?.get(markedPc) : undefined;
    if (markedLine !== undefined) markers.push({ line: markedLine, label: "", className: "" });
  }

  const runtimeError: RuntimeMessage | null = now?.error
    ? { text: now.error.message, line: lineOf?.get(now.error.pc) ?? null }
    : null;

  const summary = result?.ok
    ? `Assembled: ${result.text.length} instructions, ${result.data.length} data bytes`
    : undefined;

  let status = "";
  if (outdated) status = "Code changed: assemble again";
  else if (now) {
    status = `PC ${hex(now.pc)} · ${now.instructions} instructions · ${now.cycles} cycles`;
    if (isPipeline(now) && now.instructions > 0) {
      status += ` · CPI ${(now.cycles / now.instructions).toFixed(2)}`;
    }
    if (now.halted) status += " · finished";
    if (now.error) status += " · stopped on an error";
  }

  return (
    <div className="flex h-full flex-col">
      <Toolbar
        onAssemble={handleAssemble}
        examples={EXAMPLES}
        onLoadExample={handleLoadExample}
        onStep={handleStep}
        onRunToggle={() => setRunning((r) => !r)}
        onStepBack={handleStepBack}
        onReset={handleReset}
        canStep={canStep}
        canStepBack={!running && history.size > 0 && view !== null}
        canReset={result?.ok === true}
        running={running}
        speed={speed}
        onSpeedChange={setSpeed}
        mode={mode}
        onModeChange={handleModeChange}
        pipelineAvailable={true}
        toggles={[
          { id: "code", label: "Code", on: showCode },
          ...PANELS.map((p) => ({ ...p, on: panel === p.id })),
        ]}
        onToggle={(id) => (id === "code" ? setShowCode((on) => !on) : togglePanel(id as PanelId))}
        status={status}
      />
      {mode === "pipeline" && (
        <PipelineSettings settings={settings} onChange={handleSettingsChange} disabled={running} />
      )}

      <div className="flex min-h-0 grow">
        {/* Hidden with CSS (not unmounted) so the editor keeps its scroll position and undo */}
        <div
          className={`w-[clamp(22rem,22vw,26rem)] shrink-0 flex-col border-r border-border ${
            showCode ? "flex" : "hidden"
          }`}
        >
          <div className="min-h-0 grow">
            <CodeEditor
              ref={editor}
              value={code}
              onChange={setCode}
              messages={result?.messages ?? []}
              markers={markers}
              readOnly={running}
            />
          </div>
          <div className="h-40 shrink-0 border-t border-border">
            <Messages
              messages={result?.messages ?? []}
              runtimeError={runtimeError}
              summary={summary}
              onSelectLine={(line) => editor.current?.goToLine(line)}
            />
          </div>
        </div>

        {mode === "pipeline" ? (
          <main className="flex min-w-0 grow flex-col">
            {/* Tabs: the datapath or the cycle chart, in the same place */}
            <div className="flex shrink-0 items-end border-b border-border" role="tablist">
              {PIPELINE_VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={pipelineView === v.id}
                  onClick={() => setPipelineView(v.id)}
                  className={`-mb-px cursor-pointer border-b-2 px-3 py-1 ${
                    pipelineView === v.id
                      ? "border-accent text-accent"
                      : "border-transparent text-muted hover:text-text"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <div className="min-h-0 grow" role="tabpanel">
              {pipelineView === "datapath" ? (
                <div className="h-full p-2">
                  <PipelineDatapath state={now && isPipeline(now) ? now : null} />
                </div>
              ) : (
                <CycleChart
                  trace={now && isPipeline(now) ? now.trace : []}
                  instructions={now && isPipeline(now) ? now.traceInstructions : []}
                  lineOf={lineOf}
                />
              )}
            </div>
          </main>
        ) : (
          <main className="min-w-0 grow p-2">
            <SingleCycleDatapath values={datapath} />
          </main>
        )}

        {panel !== null && (
          <aside className="flex w-[30rem] shrink-0 flex-col border-l border-border bg-panel">
            {/* Tabs: one panel at a time */}
            <div className="flex shrink-0 items-end border-b border-border" role="tablist">
              {PANELS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={panel === p.id}
                  onClick={() => setPanel(p.id)}
                  className={`-mb-px cursor-pointer border-b-2 px-3 py-1 ${
                    panel === p.id
                      ? "border-accent text-accent"
                      : "border-transparent text-muted hover:text-text"
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPanel(null)}
                title="Close the panel"
                aria-label="Close the panel"
                className="ml-auto cursor-pointer px-3 py-1 text-muted hover:text-text"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 grow" role="tabpanel">
              {panel === "registers" && <RegistersPanel now={now} before={view?.before ?? null} />}
              {panel === "memory" && <MemoryPanel now={now} before={view?.before ?? null} />}
              {panel === "stats" && <StatsPanel now={now} />}
              {panel === "btb" && (
                <BtbPanel now={now} before={view?.before ?? null} lineOf={lineOf} />
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
