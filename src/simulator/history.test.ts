// Step Back: History (ring buffer of copies) and copyState. Going back must give exactly the
// state a fresh run reaches after that many steps, including the pipeline registers, the BTB,
// the statistics and the trace (whose items copyState shares instead of cloning).

import { describe, expect, it } from "vite-plus/test";
import { assemble } from "../assembler/assembler.ts";
import type { AssemblyResult } from "../assembler/types.ts";
import { findExample } from "../utils/examples.ts";
import { History } from "./history.ts";
import { createPipelineState, step as pipelineStep } from "./pipeline/pipeline.ts";
import { TRACE_LIMIT, type PipelineSettings, type PipelineState } from "./pipeline/types.ts";
import { step as singleStep } from "./singleCycle.ts";
import { copyState, createState } from "./state.ts";

function example(id: string): AssemblyResult {
  const source = findExample(id)?.source;
  if (source === undefined) throw new Error(`no example ${id}`);
  return assemble(source);
}

const SETTINGS: PipelineSettings = { forwarding: true, branchStage: "EX", prediction: "2-bit" };

/** A fresh pipeline run of `cycles` cycles. */
function pipelineAfter(program: AssemblyResult, cycles: number): PipelineState {
  const state = createPipelineState(program, SETTINGS);
  for (let n = 0; n < cycles; n++) pipelineStep(state);
  return state;
}

describe("History", () => {
  it("back() with nothing recorded is undefined", () => {
    expect(new History().back()).toBeUndefined();
  });

  it("keeps at most `capacity` entries, dropping the oldest", () => {
    const program = assemble("addi $t0, $t0, 1\n".repeat(10));
    const state = createState(program);
    const history = new History(3);
    for (let n = 0; n < 5; n++) {
      history.record(state);
      singleStep(state);
    }
    expect(history.size).toBe(3);
    // The oldest kept entry is the state before step 3 (2 instructions done)
    const oldest = history.back(10);
    expect(oldest?.instructions).toBe(2);
    expect(history.size).toBe(0);
  });

  it("back(1) twice = the last two recorded states, newest first", () => {
    const state = createState(assemble("addi $t0, $t0, 1\n".repeat(5)));
    const history = new History();
    for (let n = 0; n < 4; n++) {
      history.record(state);
      singleStep(state);
    }
    expect(history.back()?.instructions).toBe(3);
    expect(history.back()?.instructions).toBe(2);
    expect(history.size).toBe(2);
  });

  it("clear() forgets everything", () => {
    const history = new History();
    history.record(createState(assemble("addi $t0, $t0, 1")));
    history.clear();
    expect(history.size).toBe(0);
    expect(history.back()).toBeUndefined();
  });
});

describe("copyState", () => {
  it("later steps don't change the copy (registers, memory, pipeline, trace)", () => {
    const state = pipelineAfter(example("array-sum"), 10);
    const copy = copyState(state);
    const before = structuredClone(copy);
    for (let n = 0; n < 20; n++) pipelineStep(state);
    expect(copy).toEqual(before);
    expect(state.cycles).toBe(30);
  });

  it("the trace array is the copy's own, its items are shared", () => {
    const state = pipelineAfter(example("array-sum"), 10);
    const copy = copyState(state);
    expect(copy.trace).not.toBe(state.trace);
    expect(copy.trace[0]).toBe(state.trace[0]);
    expect(copy.registers).not.toBe(state.registers);
    expect(copy.memory).not.toBe(state.memory);
  });
});

describe("Step Back = a fresh run to the same cycle", () => {
  // Recursion: calls, loads, stores, branches, so the BTB, the stalls and flushes all change;
  // more cycles than TRACE_LIMIT, so the trace has dropped old cycles too
  const program = example("recursion");
  const cycles = 500; // the program takes 593 cycles with SETTINGS

  it("pipeline, going back 1, 7, 100 and 300 cycles", () => {
    const state = createPipelineState(program, SETTINGS);
    const history = new History<PipelineState>();
    for (let n = 0; n < cycles; n++) {
      history.record(state);
      pipelineStep(state);
    }
    expect(state.halted).toBe(false);
    expect(state.trace.length).toBe(TRACE_LIMIT);
    let at = cycles;
    for (const steps of [1, 7, 100, 300]) {
      const back = history.back(steps);
      at -= steps;
      expect(back?.cycles).toBe(at);
      expect(back).toEqual(pipelineAfter(program, at));
    }
  });

  it("single-cycle, going back 50 instructions", () => {
    const state = createState(program);
    const history = new History();
    for (let n = 0; n < 200; n++) {
      history.record(state);
      singleStep(state);
    }
    const fresh = createState(program);
    for (let n = 0; n < 150; n++) singleStep(fresh);
    expect(history.back(50)).toEqual(fresh);
  });
});
