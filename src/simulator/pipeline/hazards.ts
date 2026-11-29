// The forwarding unit and the hazard detection unit. Pure functions over the pipeline registers;
// pipeline.ts calls them every cycle.
//
// Where a value is needed:
// - Normally in EX (ALU inputs; a store's data travels with it from EX).
// - In ID for jumps through a register (jr) and for beq / bne when branches resolve in ID: the
//   comparison happens there.
//
// Where a value comes from (the register file is written in the first half of a cycle and read
// in the second, so an instruction in WB never causes a hazard):
// - EX/MEM: the ALU result (or PC + 8 for jal). A load's or sc's value isn't known until the
//   end of MEM.
// - MEM/WB: the value being written back.
//
// With forwarding off, an instruction waits in ID until every value it reads has been written
// back (its producer has reached WB).

import type { ControlSignals } from "../../isa/control.ts";
import type { Decoded } from "../decode.ts";
import type {
  CycleRecord,
  ExMem,
  ForwardSource,
  IdEx,
  IfId,
  MemWb,
  PipelineSettings,
} from "./types.ts";

/** The registers an instruction reads ($zero left out: it is never a hazard). */
export function sourceRegisters(decoded: Decoded, control: ControlSignals): number[] {
  const { rs, rt } = decoded;
  let registers: number[];
  switch (decoded.def?.operands) {
    case "rd, rs, rt":
    case "rs, rt, label":
      registers = [rs, rt];
      break;
    case "rd, rt, shamt":
      registers = [rt];
      break;
    case "rs":
    case "rt, rs, imm":
      registers = [rs];
      break;
    case "rt, imm(rs)":
      registers = control.memWrite ? [rs, rt] : [rs]; // stores (and sc) also read rt
      break;
    default: // lui, j, jal, invalid
      registers = [];
  }
  return registers.filter((register) => register !== 0);
}

/** True when the instruction needs its register values in ID (jr, or beq / bne resolved in
 *  ID). */
export function needsValuesInId(control: ControlSignals, settings: PipelineSettings): boolean {
  if (control.jump === "register") return true;
  return control.branch !== "none" && settings.branchStage === "ID";
}

/** The value EX/MEM can forward, or null if it isn't known yet (loads, sc). */
export function exMemValue(exMem: ExMem): number | null {
  switch (exMem.control.memToReg) {
    case "alu":
      return exMem.aluResult;
    case "pc+8":
      return (exMem.pc + 8) >>> 0;
    default:
      return null;
  }
}

/** True when `producer` will write `register` (and it isn't $zero). */
function writes(producer: { writeRegister: number | null } | null, register: number): boolean {
  return producer !== null && register !== 0 && producer.writeRegister === register;
}

export type HazardReason = NonNullable<CycleRecord["stall"]>["reason"];

/** Hazard detection: must the instruction in ID wait this cycle? Returns the reason, or null.
 *  `idEx` is the instruction now in EX, `exMem` the one now in MEM. */
export function detectHazard(
  ifId: IfId | null,
  idEx: IdEx | null,
  exMem: ExMem | null,
  settings: PipelineSettings,
): HazardReason | null {
  if (!ifId || !ifId.decoded.control) return null;
  const control = ifId.decoded.control;
  const sources = sourceRegisters(ifId.decoded, control);
  if (sources.length === 0) return null;

  const inId = needsValuesInId(control, settings);

  for (const register of sources) {
    if (!settings.forwarding) {
      // Wait until the producer has reached WB
      if (writes(idEx, register) || writes(exMem, register)) return "data";
      continue;
    }

    if (inId) {
      // The value is needed now, in ID: anything in EX hasn't computed it yet, and a load / sc
      // in MEM hasn't read it yet. An ALU result in MEM is forwarded (forwardId).
      if (writes(idEx, register)) return "branch-data";
      if (exMem && writes(exMem, register) && exMemValue(exMem) === null) return "branch-data";
    } else if (
      idEx &&
      writes(idEx, register) &&
      (idEx.control.memRead || idEx.control.atomic === "sc")
    ) {
      // Needed in EX next cycle, but a load's value only exists after MEM: one bubble
      return "load-use";
    }
  }
  return null;
}

export interface Forwarding {
  /** Source of the rs value. */
  forwardA: ForwardSource;
  /** Source of the rt value. */
  forwardB: ForwardSource;
}

/** Forwarding unit for EX: where the ALU inputs (and the store data) of `idEx` come from. */
export function forwardEx(
  idEx: IdEx | null,
  exMem: ExMem | null,
  memWb: MemWb | null,
  settings: PipelineSettings,
): Forwarding {
  if (!idEx || !settings.forwarding) return { forwardA: "none", forwardB: "none" };
  const source = (register: number): ForwardSource => {
    if (register === 0) return "none";
    if (exMem && writes(exMem, register) && exMemValue(exMem) !== null) return "EX/MEM";
    if (memWb && writes(memWb, register)) return "MEM/WB";
    return "none";
  };
  return { forwardA: source(idEx.decoded.rs), forwardB: source(idEx.decoded.rt) };
}

/** Forwarding into ID (branch comparator / jr) from EX/MEM; MEM/WB isn't needed because the
 *  register file is written before ID reads it. */
export function forwardId(
  ifId: IfId | null,
  exMem: ExMem | null,
  settings: PipelineSettings,
): Forwarding {
  if (!ifId || !settings.forwarding) return { forwardA: "none", forwardB: "none" };
  const source = (register: number): ForwardSource =>
    register !== 0 && exMem && writes(exMem, register) && exMemValue(exMem) !== null
      ? "EX/MEM"
      : "none";
  return { forwardA: source(ifId.decoded.rs), forwardB: source(ifId.decoded.rt) };
}

/** The value for an operand: forwarded, or the register value read in ID. */
export function forwardedValue(
  source: ForwardSource,
  registerValue: number,
  exMem: ExMem | null,
  memWb: MemWb | null,
): number {
  if (source === "EX/MEM" && exMem) return exMemValue(exMem) ?? registerValue;
  if (source === "MEM/WB" && memWb) return memWb.writeData ?? registerValue;
  return registerValue;
}
