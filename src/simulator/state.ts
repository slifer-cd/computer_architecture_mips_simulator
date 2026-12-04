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

/** Arrays whose items never change once added: the pipeline's trace (pipeline/types.ts). The
 *  simulator only appends items and drops old ones, so a copy gets its own array but shares the
 *  items. Cloning the 256 cycle records on every step was ~99% of the cost of a step with Step
 *  Back (~0.4 ms). Keep it that way: never change a trace item after adding it. */
const SHARED_ITEM_ARRAYS = new Set(["trace", "traceInstructions"]);

/** A copy that later steps can't change: a deep copy (registers and memory included), except the
 *  items of SHARED_ITEM_ARRAYS. Works for the pipeline's extended state too. */
export function copyState<T extends MachineState>(state: T): T {
  const empty: Record<string, unknown[]> = {};
  const shared: Record<string, unknown[]> = {};
  for (const [key, value] of Object.entries(state)) {
    if (SHARED_ITEM_ARRAYS.has(key) && Array.isArray(value)) {
      empty[key] = [];
      shared[key] = [...value];
    }
  }
  // Clone everything else (the shared arrays emptied first), then put the array copies back
  return Object.assign(structuredClone({ ...state, ...empty }), shared);
}

/** Writes a register; writes to $zero are ignored. */
export function writeRegister(state: MachineState, register: number, value: number) {
  if (register !== REG.zero) state.registers[register] = value >>> 0;
}
