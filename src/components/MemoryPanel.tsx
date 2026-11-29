// The memory panel: memory as rows of 16 bytes (4 big-endian words), for one region at a time:
//
//   Data   from DATA_BASE to a little past the last non-zero byte
//   Stack  from the row holding $sp to the end of memory
//   Text   the program's machine words
//
// Words the last step changed are highlighted (compared with the snapshot before the step).

import { useState } from "react";
import { DATA_BASE, MEMORY_SIZE, TEXT_BASE } from "../isa/memoryMap.ts";
import { REG } from "../isa/registers.ts";
import type { MachineState } from "../simulator/state.ts";
import { hex, signed } from "../utils/format.ts";

interface Props {
  now: MachineState | null;
  /** The state before the last step; null after Assemble / Reset (nothing highlighted). */
  before: MachineState | null;
}

type Region = "data" | "stack" | "text";
type Format = "hex" | "dec";

const ROW_BYTES = 16;
/** Empty rows shown after the last non-zero data byte. */
const DATA_SPARE_ROWS = 2;
const DATA_MIN_ROWS = 8;

export function MemoryPanel({ now, before }: Props) {
  const [region, setRegion] = useState<Region>("data");
  const [format, setFormat] = useState<Format>("hex");

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1">
        <span className="font-semibold">Memory</span>
        <Choice
          options={[
            ["data", "Data"],
            ["stack", "Stack"],
            ["text", "Text"],
          ]}
          value={region}
          onChange={setRegion}
        />
        <span className="ml-auto" />
        <Choice
          options={[
            ["hex", "Hex"],
            ["dec", "Dec"],
          ]}
          value={format}
          onChange={setFormat}
        />
      </div>

      {now === null ? (
        <p className="px-2 py-1 text-muted">Assemble a program to see the memory.</p>
      ) : (
        <MemoryRows now={now} before={before} region={region} format={format} />
      )}
    </div>
  );
}

function MemoryRows(props: {
  now: MachineState;
  before: MachineState | null;
  region: Region;
  format: Format;
}) {
  const { now, before, format } = props;
  const sp = now.registers[REG.sp];
  const [start, end] = regionBounds(now, props.region);

  const rows: number[] = [];
  for (let address = start; address < end; address += ROW_BYTES) rows.push(address);

  return (
    <div className="min-h-0 grow overflow-auto">
      <table className="w-full font-mono whitespace-nowrap">
        <thead className="sticky top-0 bg-panel text-muted">
          <tr>
            <th className="px-2 text-left font-normal">Address</th>
            {[0, 4, 8, 12].map((offset) => (
              <th key={offset} className="px-2 text-right font-normal">
                +{offset}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((rowAddress) => {
            const holdsSp = sp >= rowAddress && sp < rowAddress + ROW_BYTES;
            return (
              <tr key={rowAddress}>
                <td
                  className={`px-2 ${holdsSp ? "text-accent" : "text-muted"}`}
                  title={holdsSp ? "$sp points into this row" : undefined}
                >
                  {hex(rowAddress)}
                  {holdsSp ? " ←$sp" : ""}
                </td>
                {[0, 4, 8, 12].map((offset) => {
                  const address = rowAddress + offset;
                  const value = wordAt(now.memory, address);
                  const changed = before !== null && wordAt(before.memory, address) !== value;
                  return (
                    <td
                      key={offset}
                      className={`px-2 text-right ${changed ? "bg-changed" : ""} ${
                        value === 0 ? "text-muted" : ""
                      } ${address === sp ? "underline decoration-accent" : ""}`}
                    >
                      {format === "hex" ? hex(value) : signed(value)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-2 py-1 text-muted">Empty.</p>}
    </div>
  );
}

/** [start, end) of the rows to show for a region. */
function regionBounds(state: MachineState, region: Region): [number, number] {
  if (region === "text") return [TEXT_BASE, roundUp(state.textEnd)];

  if (region === "stack") {
    const sp = Math.min(state.registers[REG.sp], MEMORY_SIZE - 1);
    return [Math.max(DATA_BASE, sp - (sp % ROW_BYTES)), MEMORY_SIZE];
  }

  // Data: up to a little past the last non-zero byte, but not into the stack rows
  let last = DATA_BASE;
  for (let address = MEMORY_SIZE - 1; address >= DATA_BASE; address--) {
    if (state.memory[address] !== 0) {
      last = address + 1;
      break;
    }
  }
  const end = Math.max(
    roundUp(last) + DATA_SPARE_ROWS * ROW_BYTES,
    DATA_BASE + DATA_MIN_ROWS * ROW_BYTES,
  );
  return [DATA_BASE, Math.min(end, MEMORY_SIZE)];
}

function roundUp(address: number): number {
  return Math.ceil(address / ROW_BYTES) * ROW_BYTES;
}

/** The big-endian word at `address` (no checks: only used for aligned addresses in memory). */
function wordAt(memory: Uint8Array, address: number): number {
  return (
    ((memory[address] << 24) |
      (memory[address + 1] << 16) |
      (memory[address + 2] << 8) |
      memory[address + 3]) >>>
    0
  );
}

/** A small group of buttons where one is selected. */
function Choice<T extends string>(props: {
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex overflow-hidden rounded border border-border" role="group">
      {props.options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
          className={`px-2 enabled:cursor-pointer ${
            props.value === value ? "bg-accent text-white" : "bg-panel hover:bg-accent-soft"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
