// The 5-stage pipeline. `step()` advances one clock cycle: every stage works on the pipeline
// register in front of it, and the results become the new pipeline registers.
//
// Order inside a cycle (it matters):
//   WB   writes the register file first (first half of the cycle) ...
//   MEM  data memory; resolves beq / bne when branchStage = MEM
//   EX   ALU with forwarding; resolves beq / bne when branchStage = EX
//   ID   ... then reads it (second half); hazard detection may stall here; resolves jumps, and
//        beq / bne when branchStage = ID
//   IF   fetches at the PC; the predictor (BTB) picks the next PC
// Then the resolved branches / jumps are checked, oldest first: a wrong prediction flushes every
// younger instruction and sets the PC to the right address.
//
// Stall: the instruction in ID stays in IF/ID, a bubble goes into ID/EX and IF doesn't fetch.
// The program has finished when the PC is past the last instruction and the pipeline is empty.

import type { AssemblyResult } from "../../assembler/types.ts";
import type { ControlSignals } from "../../isa/control.ts";
import { REG } from "../../isa/registers.ts";
import { alu } from "../alu.ts";
import { branchTarget, decode, disassemble, jumpTarget, type Decoded } from "../decode.ts";
import { fetch, load, MemoryError, store, type AccessSize } from "../memory.ts";
import { createState, writeRegister } from "../state.ts";
import { detectHazard, forwardedValue, forwardEx, forwardId } from "./hazards.ts";
import { createBtb, predict, updateBtb } from "./predictor.ts";
import { hex } from "../../utils/format.ts";
import {
  DEFAULT_SETTINGS,
  TRACE_LIMIT,
  type CycleRecord,
  type ExMem,
  type IdEx,
  type IfId,
  type InFlight,
  type MemWb,
  type PipelineSettings,
  type PipelineState,
  type Stage,
} from "./types.ts";

/** The state at power-on with the program loaded and an empty pipeline. */
export function createPipelineState(
  program: AssemblyResult,
  settings: PipelineSettings = DEFAULT_SETTINGS,
): PipelineState {
  return {
    ...createState(program),
    settings: { ...settings },
    ifId: null,
    idEx: null,
    exMem: null,
    memWb: null,
    nextId: 0,
    btb: createBtb(),
    stats: { stalls: 0, flushes: 0, branches: 0, mispredictions: 0, btbHits: 0 },
    trace: [],
    traceInstructions: [],
  };
}

/** A branch or jump resolved this cycle. */
interface Resolution {
  stage: Stage;
  instruction: InFlight;
  taken: boolean;
  /** Where it goes when taken. */
  target: number;
  /** beq / bne (counted in the prediction statistics and written to the BTB). */
  conditional: boolean;
}

const SIZE: Record<ControlSignals["memSize"], AccessSize> = { word: 4, half: 2, byte: 1 };

/** Advances one clock cycle. Returns what happened (also added to `state.trace`), or null if
 *  the program has finished or stopped on an error. */
export function step(state: PipelineState): CycleRecord | null {
  if (state.halted || state.error) return null;

  const settings = state.settings;
  const { ifId, idEx, exMem, memWb } = state;
  const record: CycleRecord = {
    cycle: state.cycles + 1,
    stages: {
      IF: null,
      ID: ifId?.id ?? null,
      EX: idEx?.id ?? null,
      MEM: exMem?.id ?? null,
      WB: memWb?.id ?? null,
    },
    stall: null,
    flushed: [],
    forwardA: "none",
    forwardB: "none",
    forwardIdA: "none",
    forwardIdB: "none",
    resolved: null,
  };
  /** Oldest first. */
  const resolutions: Resolution[] = [];

  /** Stops the run with a runtime error caused by `instruction`. */
  const fail = (message: string, instruction: InFlight) => {
    const where = `'${disassemble(instruction.decoded, instruction.pc)}' at ${hex(instruction.pc)}`;
    state.error = { message: `${message} (${where})`, pc: instruction.pc };
    state.cycles = record.cycle;
    addToTrace(state, record);
    return null;
  };

  // ── WB ────────────────────────────────────────────────────────────────────────────────────
  if (memWb) {
    if (memWb.writeRegister !== null && memWb.writeData !== null) {
      writeRegister(state, memWb.writeRegister, memWb.writeData);
    }
    state.instructions++;
  }

  // ── MEM ───────────────────────────────────────────────────────────────────────────────────
  let newMemWb: MemWb | null = null;
  if (exMem) {
    try {
      newMemWb = memoryStage(state, exMem);
    } catch (error) {
      if (error instanceof MemoryError) return fail(error.message, exMem);
      throw error;
    }
    if (settings.branchStage === "MEM" && exMem.control.branch !== "none") {
      resolutions.push({
        stage: "MEM",
        instruction: exMem,
        taken: branchTaken(exMem.control, exMem.zero),
        target: branchTarget(exMem.decoded, exMem.pc),
        conditional: true,
      });
    }
  }

  // ── EX ────────────────────────────────────────────────────────────────────────────────────
  let newExMem: ExMem | null = null;
  if (idEx) {
    const forwarding = forwardEx(idEx, exMem, memWb, settings);
    record.forwardA = forwarding.forwardA;
    record.forwardB = forwarding.forwardB;
    const a = forwardedValue(forwarding.forwardA, idEx.readData1, exMem, memWb);
    const b = forwardedValue(forwarding.forwardB, idEx.readData2, exMem, memWb);
    const control = idEx.control;
    const aluB = control.aluSrc === "imm" ? idEx.decoded.extImm : b;
    const result = alu(control.aluOp, a, aluB, idEx.decoded.shamt);

    newExMem = {
      id: idEx.id,
      pc: idEx.pc,
      decoded: idEx.decoded,
      predictedNext: idEx.predictedNext,
      control,
      aluResult: result.result,
      zero: result.zero,
      overflow: result.overflow,
      storeData: b,
      writeRegister: idEx.writeRegister,
    };
    if (settings.branchStage === "EX" && control.branch !== "none") {
      resolutions.push({
        stage: "EX",
        instruction: idEx,
        taken: branchTaken(control, result.zero),
        target: branchTarget(idEx.decoded, idEx.pc),
        conditional: true,
      });
    }
  }

  // ── ID ────────────────────────────────────────────────────────────────────────────────────
  let newIdEx: IdEx | null = null;
  let stalled = false;
  if (ifId) {
    const hazard = detectHazard(ifId, idEx, exMem, settings);
    if (hazard) {
      stalled = true;
      record.stall = { stage: "ID", reason: hazard };
      state.stats.stalls++;
    } else {
      const decoded = ifId.decoded;
      const control = decoded.control;
      if (!decoded.def || !control) {
        return fail(`Invalid instruction ${hex(decoded.word)}`, ifId);
      }
      const readData1 = state.registers[decoded.rs];
      const readData2 = state.registers[decoded.rt];
      newIdEx = {
        id: ifId.id,
        pc: ifId.pc,
        decoded,
        predictedNext: ifId.predictedNext,
        control,
        readData1,
        readData2,
        writeRegister: destination(decoded, control),
      };

      // Values needed in ID (jr, beq / bne resolved in ID), with forwarding from EX/MEM
      const forwarding = forwardId(ifId, exMem, settings);
      const a = forwardedValue(forwarding.forwardA, readData1, exMem, null);
      const b = forwardedValue(forwarding.forwardB, readData2, exMem, null);

      // Recorded only for the operands ID uses: rs of jr, rs and rt of a branch compared here
      const branchInId = control.branch !== "none" && settings.branchStage === "ID";
      if (control.jump === "register" || branchInId) record.forwardIdA = forwarding.forwardA;
      if (branchInId) record.forwardIdB = forwarding.forwardB;

      if (control.jump !== "none") {
        resolutions.push({
          stage: "ID",
          instruction: ifId,
          taken: true,
          target: control.jump === "target" ? jumpTarget(decoded, ifId.pc) : a,
          conditional: false,
        });
      } else if (branchInId) {
        resolutions.push({
          stage: "ID",
          instruction: ifId,
          taken: branchTaken(control, a === b),
          target: branchTarget(decoded, ifId.pc),
          conditional: true,
        });
      }
    }
  }

  // ── IF ────────────────────────────────────────────────────────────────────────────────────
  let newIfId: IfId | null = stalled ? ifId : null;
  let fetchError: string | null = null;
  const fetchPc = state.pc;
  if (!stalled && fetchPc < state.textEnd) {
    try {
      const decoded = decode(fetch(state.memory, fetchPc));
      const prediction = predict(state.btb, fetchPc, settings.prediction);
      if (prediction.hit) state.stats.btbHits++;
      const next =
        prediction.taken && prediction.target !== null ? prediction.target : (fetchPc + 4) >>> 0;

      newIfId = {
        id: state.nextId++,
        pc: fetchPc,
        decoded,
        predictedNext: next,
        predictedTaken: prediction.taken,
      };
      state.traceInstructions.push({
        id: newIfId.id,
        pc: fetchPc,
        text: disassemble(decoded, fetchPc),
      });
      record.stages.IF = newIfId.id;
      state.pc = next;
    } catch (error) {
      if (!(error instanceof MemoryError)) throw error;
      // Report it only if this fetch is on the right path (checked below)
      fetchError = `${error.message} (fetch at ${hex(fetchPc)})`;
    }
  }

  // ── Resolved branches / jumps, oldest first ───────────────────────────────────────────────
  let redirected = false;
  for (const resolution of resolutions) {
    const { instruction, taken, target } = resolution;
    const actualNext = taken ? target : (instruction.pc + 4) >>> 0;
    const mispredicted = actualNext !== instruction.predictedNext;

    if (resolution.conditional) {
      state.stats.branches++;
      if (mispredicted) state.stats.mispredictions++;
      updateBtb(state.btb, instruction.pc, target, taken, settings.prediction);
    }
    record.resolved = { id: instruction.id, taken, mispredicted };

    if (mispredicted) {
      // Flush every instruction younger than the resolved one
      const flush = <T extends InFlight>(slot: T | null): null => {
        if (slot) {
          record.flushed.push(slot.id);
          state.stats.flushes++;
        }
        return null;
      };
      if (resolution.stage === "MEM") newExMem = flush(newExMem);
      if (resolution.stage === "MEM" || resolution.stage === "EX") newIdEx = flush(newIdEx);
      newIfId = flush(newIfId);
      state.pc = actualNext;
      redirected = true;
      break; // younger resolutions were on the wrong path
    }
  }

  if (fetchError && !redirected) {
    state.error = { message: fetchError, pc: fetchPc };
  }

  // ── Clock edge ────────────────────────────────────────────────────────────────────────────
  state.ifId = newIfId;
  state.idEx = newIdEx;
  state.exMem = newExMem;
  state.memWb = newMemWb;
  state.cycles = record.cycle;

  const empty = !newIfId && !newIdEx && !newExMem && !newMemWb;
  if (!state.error && empty && state.pc >= state.textEnd) state.halted = true;

  addToTrace(state, record);
  return record;
}

/** MEM: loads, stores, ll / sc (the same rules as the single-cycle simulator). */
function memoryStage(state: PipelineState, exMem: ExMem): MemWb {
  const control = exMem.control;
  const address = exMem.aluResult;
  const size = SIZE[control.memSize];
  let memData: number | null = null;
  let scSuccess = 0;

  if (control.memRead) {
    memData = load(state.memory, address, size);
    if (control.atomic === "ll") state.link = address;
  }
  if (control.memWrite) {
    if (control.atomic === "sc") {
      if (state.link === address) {
        store(state.memory, address, size, exMem.storeData);
        scSuccess = 1;
      }
      state.link = null;
    } else {
      store(state.memory, address, size, exMem.storeData);
      if (state.link !== null && address < state.link + 4 && address + size > state.link) {
        state.link = null;
      }
    }
  }

  let writeData: number | null = null;
  if (control.regWrite) {
    switch (control.memToReg) {
      case "alu":
        writeData = exMem.aluResult;
        break;
      case "mem":
        writeData = memData ?? 0;
        break;
      case "pc+8":
        writeData = (exMem.pc + 8) >>> 0;
        break;
      case "sc":
        writeData = scSuccess;
        break;
    }
  }

  return {
    id: exMem.id,
    pc: exMem.pc,
    decoded: exMem.decoded,
    predictedNext: exMem.predictedNext,
    control,
    aluResult: exMem.aluResult,
    memData,
    writeData,
    writeRegister: exMem.writeRegister,
  };
}

/** The register an instruction writes, or null (also for $zero: it is never written). */
function destination(decoded: Decoded, control: ControlSignals): number | null {
  if (!control.regWrite) return null;
  const register =
    control.regDst === "rd" ? decoded.rd : control.regDst === "ra" ? REG.ra : decoded.rt;
  return register === REG.zero ? null : register;
}

/** beq: taken when equal; bne: taken when not equal. */
function branchTaken(control: ControlSignals, equal: boolean): boolean {
  return control.branch === "eq" ? equal : !equal;
}

/** Adds a cycle to the trace, keeping the last TRACE_LIMIT cycles and the instructions they
 *  use. */
function addToTrace(state: PipelineState, record: CycleRecord) {
  state.trace.push(record);
  if (state.trace.length <= TRACE_LIMIT) return;
  state.trace.splice(0, state.trace.length - TRACE_LIMIT);
  const ids = Object.values(state.trace[0].stages).filter((id): id is number => id !== null);
  const oldest = ids.length > 0 ? Math.min(...ids) : state.nextId;
  const keepFrom = state.traceInstructions.findIndex((instruction) => instruction.id >= oldest);
  if (keepFrom > 0) state.traceInstructions.splice(0, keepFrom);
}
