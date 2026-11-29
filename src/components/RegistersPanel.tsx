// The registers panel: PC and the 32 registers, in hex and signed decimal. Values the last step
// changed are highlighted (compared with the snapshot before the step).

import { REGISTER_NAMES } from "../isa/registers.ts";
import type { MachineState } from "../simulator/state.ts";
import { hex, signed } from "../utils/format.ts";

interface Props {
  now: MachineState | null;
  /** The state before the last step; null after Assemble / Reset (nothing highlighted). */
  before: MachineState | null;
}

export function RegistersPanel({ now, before }: Props) {
  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="shrink-0 border-b border-border px-2 py-1 font-semibold">Registers</div>

      {now === null ? (
        <p className="px-2 py-1 text-muted">Assemble a program to see the registers.</p>
      ) : (
        <div className="min-h-0 grow overflow-auto">
          <table className="w-full font-mono">
            <thead className="sticky top-0 bg-panel text-muted">
              <tr>
                <th className="px-2 text-left font-normal">Name</th>
                <th className="px-2 text-right font-normal">#</th>
                <th className="px-2 text-right font-normal">Hex</th>
                <th className="px-2 text-right font-normal">Decimal</th>
              </tr>
            </thead>
            <tbody>
              <Row
                name="pc"
                number=""
                value={now.pc}
                changed={before !== null && before.pc !== now.pc}
              />
              {REGISTER_NAMES.map((name, i) => (
                <Row
                  key={name}
                  name={name}
                  number={String(i)}
                  value={now.registers[i]}
                  changed={before !== null && before.registers[i] !== now.registers[i]}
                />
              ))}
            </tbody>
          </table>
          {now.link !== null && (
            <p className="px-2 py-1 text-muted">
              ll link: <span className="font-mono">{hex(now.link)}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Row(props: { name: string; number: string; value: number; changed: boolean }) {
  return (
    <tr className={props.changed ? "bg-changed" : ""}>
      <td className="px-2 text-syntax-register">{props.name}</td>
      <td className="px-2 text-right text-muted">{props.number}</td>
      <td className="px-2 text-right">{hex(props.value)}</td>
      <td className="px-2 text-right">{signed(props.value)}</td>
    </tr>
  );
}
