// The BTB panel: the 16 entries of the branch target buffer (pipeline mode). An entry the last
// step changed is highlighted.

import { counterMeaning, usesBtb } from "../simulator/pipeline/predictor.ts";
import type { BtbEntry, PipelineState } from "../simulator/pipeline/types.ts";
import type { MachineState } from "../simulator/state.ts";
import { binary, hex } from "../utils/format.ts";

interface Props {
  now: MachineState | null;
  /** The state before the last step; null after Assemble / Reset (nothing highlighted). */
  before: MachineState | null;
  /** Address -> source line, to show where each branch is. */
  lineOf: Map<number, number> | undefined;
}

export function BtbPanel({ now, before, lineOf }: Props) {
  const pipeline = now && "btb" in now ? (now as PipelineState) : null;
  const previous = before && "btb" in before ? (before as PipelineState) : null;

  let note: string | null = null;
  if (!now) note = "Assemble a program to see the BTB.";
  else if (!pipeline) note = "The BTB only exists in pipeline mode.";
  else if (!usesBtb(pipeline.settings.prediction)) {
    note = "Not used: this prediction always fetches PC + 4. Choose static taken, 1-bit or 2-bit.";
  }

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="shrink-0 border-b border-border px-2 py-1 font-semibold">
        Branch target buffer
      </div>
      {note && <p className="px-2 py-1 text-muted">{note}</p>}
      {pipeline && (
        <div className="min-h-0 grow overflow-auto">
          <table className="w-full font-mono whitespace-nowrap">
            <thead className="sticky top-0 bg-panel text-muted">
              <tr>
                <th className="px-2 text-right font-normal">#</th>
                <th className="px-2 text-left font-normal">Branch PC</th>
                <th className="px-2 text-left font-normal">Target</th>
                <th className="px-2 text-left font-normal">History</th>
              </tr>
            </thead>
            <tbody>
              {pipeline.btb.map((entry, i) => (
                <Row
                  key={i}
                  index={i}
                  entry={entry}
                  changed={previous !== null && !sameEntry(previous.btb[i], entry)}
                  line={entry.valid ? lineOf?.get(entry.pc) : undefined}
                  kind={pipeline.settings.prediction}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Row(props: {
  index: number;
  entry: BtbEntry;
  changed: boolean;
  line: number | undefined;
  kind: PipelineState["settings"]["prediction"];
}) {
  const { entry, kind } = props;
  const bits =
    kind === "2-bit" ? binary(entry.counter, 2, 0) : kind === "1-bit" ? String(entry.counter) : "";
  return (
    <tr className={`${props.changed ? "bg-changed" : ""} ${entry.valid ? "" : "text-muted"}`}>
      <td className="px-2 text-right text-muted">{props.index}</td>
      {entry.valid ? (
        <>
          <td className="px-2">
            {hex(entry.pc)}
            {props.line !== undefined && <span className="text-muted"> (line {props.line})</span>}
          </td>
          <td className="px-2">{hex(entry.target)}</td>
          <td className="px-2">
            {bits && <span className="mr-2">{bits}</span>}
            <span className="font-sans text-muted">{counterMeaning(entry.counter, kind)}</span>
          </td>
        </>
      ) : (
        <td className="px-2" colSpan={3}>
          empty
        </td>
      )}
    </tr>
  );
}

function sameEntry(a: BtbEntry | undefined, b: BtbEntry): boolean {
  return (
    a !== undefined &&
    a.valid === b.valid &&
    a.pc === b.pc &&
    a.target === b.target &&
    a.counter === b.counter
  );
}
