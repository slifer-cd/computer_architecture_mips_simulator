// The statistics panel: cycles, instructions and CPI; in pipeline mode also stalls, flushes and
// the branch prediction results.

import type { PipelineState } from "../simulator/pipeline/types.ts";
import type { MachineState } from "../simulator/state.ts";

interface Props {
  now: MachineState | null;
}

export function StatsPanel({ now }: Props) {
  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="shrink-0 border-b border-border px-2 py-1 font-semibold">Statistics</div>
      {now === null ? (
        <p className="px-2 py-1 text-muted">Assemble a program to see the statistics.</p>
      ) : (
        <div className="min-h-0 grow overflow-auto py-1">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 px-2">
            <Item label="Clock cycles" value={now.cycles} />
            <Item label="Instructions completed" value={now.instructions} />
            <Item label="CPI (cycles / instruction)" value={ratio(now.cycles, now.instructions)} />
            {"stats" in now && <PipelineItems state={now as PipelineState} />}
          </dl>
        </div>
      )}
    </div>
  );
}

function PipelineItems({ state }: { state: PipelineState }) {
  const { stats } = state;
  const correct = stats.branches - stats.mispredictions;
  return (
    <>
      <Separator />
      <Item label="Stall cycles" value={stats.stalls} />
      <Item label="Instructions flushed" value={stats.flushes} />
      <Separator />
      <Item label="Branches (beq / bne)" value={stats.branches} />
      <Item
        label="Predicted right"
        value={stats.branches > 0 ? `${correct} (${percent(correct, stats.branches)})` : "-"}
      />
      <Item label="Mispredicted" value={stats.mispredictions} />
      <Item label="BTB hits" value={stats.btbHits} />
    </>
  );
}

function Item({ label, value }: { label: string; value: string | number }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-mono">{value}</dd>
    </>
  );
}

function Separator() {
  return <div className="col-span-2 my-1 border-t border-border" />;
}

function ratio(a: number, b: number): string {
  return b > 0 ? (a / b).toFixed(2) : "-";
}

function percent(a: number, b: number): string {
  return `${Math.round((100 * a) / b)}%`;
}
