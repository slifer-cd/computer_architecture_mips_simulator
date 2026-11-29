// The machine state: everything a simulator needs to continue, in one plain object, so Step Back
// is just a copy (history.ts). The pipeline adds its own fields (pipeline/types.ts) on top of
// these.
//
// Rule: any new piece of hidden state must live in this object (or the pipeline's extension),
// or Step Back breaks.

import type { AssemblyResult } from "../assembler/types.ts";
import { GP_INIT, SP_INIT, TEXT_BASE } from "../isa/memoryMap.ts";
import { REG } from "../isa/registers.ts";
import { createMemory } from "./memory.ts";

export interface RuntimeError {
  message: string;
  /** Address of the instruction that caused it. */
  pc: number;
}

export interface MachineState {
  pc: number;
  /** The 32 registers, unsigned. $zero stays 0: write through `writeRegister`. */
  registers: Uint32Array;
  /** The whole address space (memory.ts). */
  memory: Uint8Array;
  /** Address set by `ll`; null when there is no link. `sc` checks it. */
  link: number | null;
  /** Address after the last instruction: when the PC gets here the program has finished. */
  textEnd: number;
  /** True once the program has finished (the PC ran past the last instruction). */
  halted: boolean;
  /** Set when a runtime error stopped the run. */
  error: RuntimeError | null;
  /** Clock cycles so far (single-cycle: one per instruction). */
  cycles: number;
  /** Instructions completed so far. */
  instructions: number;
}

/** The state at power-on, with the assembled program loaded. */
export function createState(program: AssemblyResult): MachineState {
  const registers = new Uint32Array(32);
  registers[REG.gp] = GP_INIT;
  registers[REG.sp] = SP_INIT;

  const textEnd = TEXT_BASE + program.text.length * 4;
  return {
    pc: TEXT_BASE,
    registers,
    memory: createMemory(program.text, program.data),
    link: null,
    textEnd,
    halted: textEnd === TEXT_BASE, // an empty program has nothing to run
    error: null,
    cycles: 0,
    instructions: 0,
  };
}

/** A deep copy (registers and memory included). Works for the pipeline's extended state too. */
export function copyState<T extends MachineState>(state: T): T {
  return structuredClone(state);
}

/** Writes a register; writes to $zero are ignored. */
export function writeRegister(state: MachineState, register: number, value: number) {
  if (register !== REG.zero) state.registers[register] = value >>> 0;
}
