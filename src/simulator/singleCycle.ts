// The single-cycle simulator: one instruction per step, through the five phases of the textbook
// datapath (fetch, decode / register read, ALU, memory, write back). It changes the state in
// place; history.ts copies the state before each step for Step Back.
//
// `step()` also returns the values on the datapath's wires, for the schematic.
//
// ll / sc (one processor, green sheet note 7):
// - ll loads the word and sets the link to its address.
// - Any store that touches the linked word clears the link.
// - sc stores and writes 1 to rt only if the link is still set to its address; otherwise it
//   stores nothing and writes 0. sc always clears the link.

import type { ControlSignals } from "../isa/control.ts";
import { alu } from "./alu.ts";
import { branchTarget, decode, disassemble, jumpTarget, type Decoded } from "./decode.ts";
import { fetch, load, MemoryError, store, type AccessSize } from "./memory.ts";
import { writeRegister, type MachineState } from "./state.ts";

/** The values on the datapath's wires during one instruction. */
export interface DatapathValues {
  pc: number;
  /** PC + 4. */
  pcPlus4: number;
  /** The PC after this instruction. */
  nextPc: number;
  /** Which input the PC mux took. */
  pcSource: "pc+4" | "branch" | "jump" | "register";
  /** The fetched word, decoded. */
  decoded: Decoded;
  control: ControlSignals;
  /** Register file outputs: R[rs], R[rt]. */
  readData1: number;
  readData2: number;
  /** ALU inputs and outputs. */
  aluA: number;
  aluB: number;
  aluResult: number;
  zero: boolean;
  overflow: boolean;
  /** Branch target (PC + 4 + offset * 4), computed for every instruction like the hardware. */
  branchTarget: number;
  branchTaken: boolean;
  /** Data memory: the value read (loads) and written (stores); null when not used. */
  memReadData: number | null;
  memWriteData: number | null;
  /** The register written and its value; null when nothing is written. */
  writeRegister: number | null;
  writeData: number | null;
}

const SIZE: Record<ControlSignals["memSize"], AccessSize> = { word: 4, half: 2, byte: 1 };

/** Runs one instruction. Returns null (and changes nothing) if the program has finished or has
 *  stopped on an error; on a runtime error it sets `state.error` and returns null. */
export function step(state: MachineState): DatapathValues | null {
  if (state.halted || state.error) return null;

  const pc = state.pc;
  let decoded: Decoded | undefined;

  try {
    // ── IF: fetch ─────────────────────────────────────────────────────────────
    decoded = decode(fetch(state.memory, pc));
    const pcPlus4 = (pc + 4) >>> 0;

    // ── ID: decode, read registers ────────────────────────────────────────────
    const control = decoded.control;
    if (!decoded.def || !control) {
      state.error = { message: `Invalid instruction ${hex(decoded.word)} at ${hex(pc)}`, pc };
      return null;
    }
    const readData1 = state.registers[decoded.rs];
    const readData2 = state.registers[decoded.rt];

    // ── EX: ALU, branch target ────────────────────────────────────────────────
    const aluA = readData1;
    const aluB = control.aluSrc === "imm" ? decoded.extImm : readData2;
    const { result: aluResult, zero, overflow } = alu(control.aluOp, aluA, aluB, decoded.shamt);
    const target = branchTarget(decoded, pc);
    const branchTaken = (control.branch === "eq" && zero) || (control.branch === "ne" && !zero);

    // ── MEM: data memory ──────────────────────────────────────────────────────
    const size = SIZE[control.memSize];
    let memReadData: number | null = null;
    let memWriteData: number | null = null;
    let scSuccess = 0;

    if (control.memRead) {
      memReadData = load(state.memory, aluResult, size);
      if (control.atomic === "ll") state.link = aluResult;
    }
    if (control.memWrite) {
      if (control.atomic === "sc") {
        if (state.link === aluResult) {
          store(state.memory, aluResult, size, readData2);
          memWriteData = readData2;
          scSuccess = 1;
        }
        state.link = null;
      } else {
        store(state.memory, aluResult, size, readData2);
        memWriteData = readData2;
        // A store that touches the linked word breaks the link
        if (state.link !== null && aluResult < state.link + 4 && aluResult + size > state.link) {
          state.link = null;
        }
      }
    }

    // ── WB: write back ────────────────────────────────────────────────────────
    let writeReg: number | null = null;
    let writeData: number | null = null;
    if (control.regWrite) {
      writeReg = control.regDst === "rd" ? decoded.rd : control.regDst === "ra" ? 31 : decoded.rt;
      switch (control.memToReg) {
        case "alu":
          writeData = aluResult;
          break;
        case "mem":
          writeData = memReadData ?? 0;
          break;
        case "pc+8":
          writeData = (pc + 8) >>> 0;
          break;
        case "sc":
          writeData = scSuccess;
          break;
      }
      writeRegister(state, writeReg, writeData);
    }

    // ── Next PC ───────────────────────────────────────────────────────────────
    let nextPc = pcPlus4;
    let pcSource: DatapathValues["pcSource"] = "pc+4";
    if (control.jump === "target") {
      nextPc = jumpTarget(decoded, pc);
      pcSource = "jump";
    } else if (control.jump === "register") {
      nextPc = readData1;
      pcSource = "register";
    } else if (branchTaken) {
      nextPc = target;
      pcSource = "branch";
    }

    state.pc = nextPc;
    state.cycles++;
    state.instructions++;
    if (nextPc >= state.textEnd) state.halted = true;

    return {
      pc,
      pcPlus4,
      nextPc,
      pcSource,
      decoded,
      control,
      readData1,
      readData2,
      aluA,
      aluB,
      aluResult,
      zero,
      overflow,
      branchTarget: target,
      branchTaken,
      memReadData,
      memWriteData,
      writeRegister: writeReg,
      writeData,
    };
  } catch (error) {
    if (!(error instanceof MemoryError)) throw error;
    const where = decoded ? `'${disassemble(decoded, pc)}' at ${hex(pc)}` : `fetch at ${hex(pc)}`;
    state.error = { message: `${error.message} (${where})`, pc };
    return null;
  }
}

function hex(value: number): string {
  return "0x" + value.toString(16).padStart(8, "0");
}
