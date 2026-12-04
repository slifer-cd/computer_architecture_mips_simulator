// The pipeline cycle chart: one row per instruction (in fetch order), one column per clock
// cycle, each cell the stage the instruction was in.
//
// - Stall: the instruction held in ID is drawn striped, with the reason in its tooltip.
// - Flush: the cell where a wrong-path instruction is removed is red and crossed out; its row
//   is greyed.
// - Forwarding: an EX cell (ALU inputs) or an ID cell (jr / branch compared in ID) that
//   received a forwarded value shows an arrow (tooltip: which operand, from EX/MEM or MEM/WB).
// - Branch / jump resolution: the cell shows ✓ (predicted right) or ✗ (mispredicted).
//
// Every cycle the simulator keeps (the last TRACE_LIMIT) is drawn; the view keeps scrolled to
// the newest cycle. Each row only has cells for the cycles its instruction was in the pipeline;
// the empty parts before and after are one spanning cell each, so the table stays small.

import { useEffect, useRef } from "react";
import type { CycleRecord, Stage, TraceInstruction } from "../simulator/pipeline/types.ts";
import { STAGES, TRACE_LIMIT } from "../simulator/pipeline/types.ts";

interface Props {
  trace: CycleRecord[];
  instructions: TraceInstruction[];
  /** Address -> source line, to show the line of each instruction. */
  lineOf: Map<number, number> | undefined;
}

/** Cell colours per stage (written out in full so Tailwind finds them). */
const STAGE_CLASS: Record<Stage, string> = {
  IF: "bg-stage-if text-white",
  ID: "bg-stage-id text-white",
  EX: "bg-stage-ex text-black",
  MEM: "bg-stage-mem text-black",
  WB: "bg-stage-wb text-white",
};

interface Cell {
  stage: Stage;
  stall: string | null;
  flushed: boolean;
  forward: string | null;
  resolved: { taken: boolean; mispredicted: boolean } | null;
}

export function CycleChart({ trace, instructions, lineOf }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const records = trace.slice(-TRACE_LIMIT);
  const lastCycle = records.at(-1)?.cycle ?? 0;

  // Keep the newest cycle (right) and the newest instructions (bottom) in view: after every new
  // cycle, and whenever the chart changes size (e.g. the side panel opens or closes)
  useEffect(() => {
    if (scroller.current) scrollToEnd(scroller.current);
  }, [lastCycle]);

  const hasChart = lastCycle > 0;
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(() => scrollToEnd(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasChart]);

  // id -> cycle -> cell
  const cells = new Map<number, Map<number, Cell>>();
  const flushedIds = new Set<number>();
  for (const record of records) {
    for (const stage of STAGES) {
      const id = record.stages[stage];
      if (id === null) continue;
      const flushed = record.flushed.includes(id);
      if (flushed) flushedIds.add(id);
      // Forwarded values: into EX (ALU inputs) or into ID (jr / branch compared in ID)
      const [a, b] =
        stage === "EX"
          ? [record.forwardA, record.forwardB]
          : stage === "ID"
            ? [record.forwardIdA, record.forwardIdB]
            : ["none", "none"];
      const forwards = [
        a !== "none" ? `rs from ${a}` : null,
        b !== "none" ? `rt from ${b}` : null,
      ].filter(Boolean);
      const cell: Cell = {
        stage,
        stall: stage === "ID" && record.stall ? record.stall.reason : null,
        flushed,
        forward: forwards.length > 0 ? `forwarded: ${forwards.join(", ")}` : null,
        resolved:
          record.resolved?.id === id
            ? { taken: record.resolved.taken, mispredicted: record.resolved.mispredicted }
            : null,
      };
      if (!cells.has(id)) cells.set(id, new Map());
      cells.get(id)?.set(record.cycle, cell);
    }
  }
  const rows = instructions.filter((instruction) => cells.has(instruction.id));

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-2 py-1">
        <span className="font-semibold">Pipeline</span>
        <Legend />
      </div>

      {rows.length === 0 ? (
        <p className="px-2 py-1 text-muted">Step or run the pipeline to fill the chart.</p>
      ) : (
        <div ref={scroller} className="min-h-0 grow overflow-auto">
          <table className="border-separate border-spacing-0 font-mono whitespace-nowrap">
            <thead>
              <tr>
                <th className="sticky top-0 left-0 z-20 bg-panel px-2 text-left font-normal text-muted">
                  Instruction
                </th>
                {records.map((record) => (
                  <th
                    key={record.cycle}
                    className={`sticky top-0 z-10 w-[4ch] min-w-[4ch] bg-panel text-center font-normal ${
                      record.cycle === lastCycle ? "text-accent" : "text-muted"
                    }`}
                  >
                    {record.cycle}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((instruction) => {
                const flushed = flushedIds.has(instruction.id);
                const line = lineOf?.get(instruction.pc);
                return (
                  <tr key={instruction.id}>
                    <td
                      className={`sticky left-0 z-10 border-r border-border bg-panel px-2 ${
                        flushed ? "text-muted line-through" : ""
                      }`}
                      title={line !== undefined ? `line ${line}` : undefined}
                    >
                      {instruction.text}
                    </td>
                    {(() => {
                      // Columns from the instruction's first to its last cycle; empty spans around
                      const row = cells.get(instruction.id);
                      const used = records
                        .map((record, column) => (row?.has(record.cycle) ? column : -1))
                        .filter((column) => column >= 0);
                      const first = used[0] ?? 0;
                      const last = used.at(-1) ?? -1;
                      return (
                        <>
                          {first > 0 && <td colSpan={first} />}
                          {records.slice(first, last + 1).map((record) => {
                            const cell = row?.get(record.cycle);
                            return (
                              <td key={record.cycle} className="p-px">
                                {cell && <ChartCell cell={cell} />}
                              </td>
                            );
                          })}
                          {last < records.length - 1 && <td colSpan={records.length - 1 - last} />}
                        </>
                      );
                    })()}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function scrollToEnd(element: HTMLElement) {
  element.scrollLeft = element.scrollWidth;
  element.scrollTop = element.scrollHeight;
}

function ChartCell({ cell }: { cell: Cell }) {
  const titles = [
    cell.stage,
    cell.stall ? `stall (${cell.stall})` : null,
    cell.flushed ? "flushed (wrong path)" : null,
    cell.forward,
    cell.resolved
      ? `${cell.resolved.taken ? "taken" : "not taken"}, ${
          cell.resolved.mispredicted ? "mispredicted" : "predicted right"
        }`
      : null,
  ].filter(Boolean);

  let look = STAGE_CLASS[cell.stage];
  if (cell.flushed) look = "bg-flush text-white line-through";
  else if (cell.stall) {
    look = `${STAGE_CLASS[cell.stage]} bg-[repeating-linear-gradient(135deg,transparent_0_3px,rgb(0_0_0/0.25)_3px_6px)]`;
  }

  return (
    <div className={`rounded-sm text-center ${look}`} title={titles.join(" · ")}>
      {cell.stage === "MEM" ? "M" : cell.stage}
      {cell.forward && "←"}
      {cell.resolved && (cell.resolved.mispredicted ? "✗" : "✓")}
    </div>
  );
}

function Legend() {
  return (
    <span className="flex flex-wrap items-center gap-x-3 text-muted">
      <span>
        <span className="rounded-sm bg-stage-id bg-[repeating-linear-gradient(135deg,transparent_0_3px,rgb(0_0_0/0.25)_3px_6px)] px-1 text-white">
          ID
        </span>{" "}
        stall
      </span>
      <span>
        <span className="rounded-sm bg-flush px-1 text-white line-through">IF</span> flushed
      </span>
      <span>← forwarded</span>
      <span>✓ / ✗ branch predicted right / wrong</span>
    </span>
  );
}
