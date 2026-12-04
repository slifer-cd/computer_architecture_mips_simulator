// Types of the 5-stage pipeline: its settings, the four pipeline registers, the branch predictor
// and the per-cycle trace for the cycle chart. Everything lives in `PipelineState`, which extends
// MachineState, so Step Back (history.ts) and copyState() work unchanged.
//
//   IF ──IF/ID── ID ──ID/EX── EX ──EX/MEM── MEM ──MEM/WB── WB
//
// A pipeline register holding `null` holds a bubble (nop).

import type { ControlSignals } from "../../isa/control.ts";
import type { Decoded } from "../decode.ts";
import type { MachineState } from "../state.ts";

export type Stage = "IF" | "ID" | "EX" | "MEM" | "WB";
export const STAGES: readonly Stage[] = ["IF", "ID", "EX", "MEM", "WB"];

// ── Settings ─────────────────────────────────────────────────────────────────────────────────

/** Stage where conditional branches (beq, bne) are resolved. Jumps (j, jal, jr) are always
 *  resolved in ID. */
export type BranchStage = "ID" | "EX" | "MEM";

/** "none" behaves like "not-taken": fetch sequentially, flush when a branch is taken. */
export type PredictionKind = "none" | "not-taken" | "taken" | "1-bit" | "2-bit";

export interface PipelineSettings {
  /** Forwarding unit on. Off: a dependent instruction waits in ID until the value is written
   *  back. */
  forwarding: boolean;
  branchStage: BranchStage;
  prediction: PredictionKind;
}

export const DEFAULT_SETTINGS: PipelineSettings = {
  forwarding: true,
  branchStage: "ID",
  prediction: "not-taken",
};

/** Number of BTB entries (fixed), direct-mapped: entry = (PC / 4) mod BTB_SIZE. */
export const BTB_SIZE = 16;

// ── Pipeline registers ───────────────────────────────────────────────────────────────────────

/** What every pipeline register carries about its instruction. */
export interface InFlight {
  /** Sequence number in fetch order: one row of the cycle chart. */
  id: number;
  pc: number;
  decoded: Decoded;
  /** The PC that IF fetched next after this instruction (what was predicted). */
  predictedNext: number;
}

export interface IfId extends InFlight {
  /** True when the BTB predicted this instruction as a taken branch / jump. */
  predictedTaken: boolean;
}

export interface IdEx extends InFlight {
  control: ControlSignals;
  /** R[rs], R[rt] as read in ID (before forwarding in EX). */
  readData1: number;
  readData2: number;
  /** The register this instruction will write (rd, rt or $ra), or null. */
  writeRegister: number | null;
}

export interface ExMem extends InFlight {
  control: ControlSignals;
  aluResult: number;
  zero: boolean;
  overflow: boolean;
  /** The value a store writes (R[rt] after forwarding). */
  storeData: number;
  writeRegister: number | null;
}

export interface MemWb extends InFlight {
  control: ControlSignals;
  aluResult: number;
  /** Loaded value (loads), or null. */
  memData: number | null;
  /** The value written in WB (ALU result, loaded value, PC + 8 or sc's 1 / 0). */
  writeData: number | null;
  writeRegister: number | null;
}

// ── Branch prediction ────────────────────────────────────────────────────────────────────────

export interface BtbEntry {
  valid: boolean;
  /** PC of the branch / jump. */
  pc: number;
  target: number;
  /** 1-bit: 0 / 1. 2-bit: saturating counter 0..3 (2, 3 = predict taken). Unused otherwise. */
  counter: number;
}

// ── What happened in a cycle (cycle chart and schematic) ─────────────────────────────────────

export type ForwardSource = "none" | "EX/MEM" | "MEM/WB";

export interface CycleRecord {
  cycle: number;
  /** Instruction id in each stage this cycle; null = bubble / empty. */
  stages: Record<Stage, number | null>;
  /** The stage that held back the instructions behind it this cycle, and why. */
  stall: { stage: Stage; reason: "load-use" | "data" | "branch-data" } | null;
  /** Instructions removed this cycle (wrong path after a mispredicted branch / jump). */
  flushed: number[];
  /** Forwarding into the ALU inputs (EX instruction). */
  forwardA: ForwardSource;
  forwardB: ForwardSource;
  /** Forwarding into ID (ID instruction): rs / rt of jr or of a branch compared in ID; always
   *  from EX/MEM (the register file is written before ID reads it). "none" when ID doesn't use
   *  the value. */
  forwardIdA: ForwardSource;
  forwardIdB: ForwardSource;
  /** The branch / jump resolved this cycle, if any. */
  resolved: { id: number; taken: boolean; mispredicted: boolean } | null;
}

/** Chart row for an instruction, set when it is fetched (the UI finds the source line from `pc`
 *  with the assembler's lineOf). */
export interface TraceInstruction {
  id: number;
  pc: number;
  text: string;
}

// ── State ────────────────────────────────────────────────────────────────────────────────────

export interface PipelineStats {
  /** Cycles in which an instruction was held in ID (stall bubbles inserted). */
  stalls: number;
  /** Instructions flushed. */
  flushes: number;
  /** Conditional branches and jumps resolved. */
  branches: number;
  mispredictions: number;
  btbHits: number;
}

export interface PipelineState extends MachineState {
  settings: PipelineSettings;
  ifId: IfId | null;
  idEx: IdEx | null;
  exMem: ExMem | null;
  memWb: MemWb | null;
  /** Next instruction id. */
  nextId: number;
  btb: BtbEntry[];
  stats: PipelineStats;
  /** Recent cycles, oldest first (at most TRACE_LIMIT). */
  trace: CycleRecord[];
  /** Instructions referenced by `trace`. */
  traceInstructions: TraceInstruction[];
}

/** How many cycles the trace keeps (it is copied for every Step Back entry). */
export const TRACE_LIMIT = 256;
