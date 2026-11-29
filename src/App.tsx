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
import { CodeEditor, type LineMarker } from "./components/CodeEditor.tsx";
import { MemoryPanel } from "./components/MemoryPanel.tsx";
import { Messages, type RuntimeMessage } from "./components/Messages.tsx";
import { RegistersPanel } from "./components/RegistersPanel.tsx";
import { Toolbar, type SimulationMode } from "./components/Toolbar.tsx";
import { History } from "./simulator/history.ts";
import { step } from "./simulator/singleCycle.ts";
import { copyState, createState, type MachineState } from "./simulator/state.ts";
import { hex } from "./utils/format.ts";

const SAMPLE = `# Sum of an array
        .data
array:  .word 3, 4, -2, 10
count:  .word 4

        .text
main:   lui  $t0, 0
        ori  $t0, $t0, 0x2000   # $t0 = address of array
        lw   $t1, 16($t0)       # $t1 = count
        add  $t2, $zero, $zero  # $t2 = sum
loop:   ble  $t1, $zero, done
        lw   $t3, 0($t0)
        add  $t2, $t2, $t3
        addi $t0, $t0, 4
        addi $t1, $t1, -1
        j    loop
done:
`;

/** Time the Run loop may spend per tick, and the tick interval (ms). */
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
] as const;
type PanelId = (typeof PANELS)[number]["id"];

export default function App() {
  const [code, setCode] = useState(SAMPLE);
  const [result, setResult] = useState<AssemblyResult | null>(null);
  /** The code that `result` was assembled from. */
  const [assembledCode, setAssembledCode] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState<SimulationMode>("single");
  const [shown, setShown] = useState<Record<PanelId, boolean>>({
    registers: false,
    memory: false,
  });
  const anyPanelShown = PANELS.some((panel) => shown[panel.id]);

  const machine = useRef<MachineState | null>(null);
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

  /** Loads a fresh machine for `program` (Assemble, Reset). */
  const load = (program: AssemblyResult | null) => {
    history.clear();
    machine.current = program?.ok ? createState(program) : null;
    publish(true);
  };

  const handleAssemble = () => {
    const assembled = assemble(code);
    setResult(assembled);
    setAssembledCode(code);
    load(assembled);
  };

  const handleStep = () => {
    const live = machine.current;
    if (!live || !canStep) return;
    history.record(live);
    step(live);
    publish();
  };

  const handleStepBack = () => {
    const previous = history.back();
    if (!previous) return;
    machine.current = previous;
    publish(true);
  };

  const handleReset = () => {
    setRunning(false);
    load(result);
  };

  // Run: each tick runs as many steps as fit in the time budget, then shows the result once.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const live = machine.current;
      if (!live) return;
      const start = performance.now();
      while (performance.now() - start < RUN_BUDGET_MS) {
        history.record(live);
        if (!step(live)) break;
      }
      const snapshot = copyState(live);
      setView((previous) => ({ now: snapshot, before: previous?.now ?? null }));
      if (live.halted || live.error) setRunning(false);
    }, RUN_INTERVAL_MS);
    return () => clearInterval(id);
  }, [running, history]);

  // What the panels show
  const lineOf = result?.lineOf;
  const markers: LineMarker[] = [];
  const markedPc = now?.error ? now.error.pc : now && !now.halted ? now.pc : null;
  const markedLine = markedPc !== null ? lineOf?.get(markedPc) : undefined;
  if (markedLine !== undefined) markers.push({ line: markedLine, label: "", className: "" });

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
    if (now.halted) status += " · finished";
    if (now.error) status += " · stopped on an error";
  }

  return (
    <div className="flex h-full flex-col">
      <Toolbar
        onAssemble={handleAssemble}
        onStep={handleStep}
        onRunToggle={() => setRunning((r) => !r)}
        onStepBack={handleStepBack}
        onReset={handleReset}
        canStep={canStep}
        canStepBack={!running && history.size > 0 && view !== null}
        canReset={result?.ok === true}
        running={running}
        mode={mode}
        onModeChange={setMode}
        pipelineAvailable={false}
        toggles={PANELS.map((panel) => ({ ...panel, on: shown[panel.id] }))}
        onToggle={(id) => setShown((s) => ({ ...s, [id]: !s[id as PanelId] }))}
        status={status}
      />

      <div className="flex min-h-0 grow">
        <div className="flex w-[40%] min-w-80 flex-col border-r border-border">
          <div className="min-h-0 grow">
            <CodeEditor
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
            />
          </div>
        </div>

        <main className="flex min-w-0 grow items-center justify-center text-muted">
          Datapath schematic (coming soon)
        </main>

        {anyPanelShown && (
          <aside className="flex w-[36rem] shrink-0 flex-col border-l border-border">
            {shown.registers && (
              <div className="min-h-0 flex-1">
                <RegistersPanel now={now} before={view?.before ?? null} />
              </div>
            )}
            {shown.memory && (
              <div className="min-h-0 flex-1 border-t border-border first:border-t-0">
                <MemoryPanel now={now} before={view?.before ?? null} />
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
