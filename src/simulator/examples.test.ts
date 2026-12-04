// The example programs (examples/*.asm) as tests:
// - each assembles without errors and gives what its header comment promises;
// - the pipeline, in all 30 setting combinations, ends with the same registers and memory as
//   the single-cycle simulator (this catches missing forwarding, stalls and flushes).

import { describe, expect, it } from "vite-plus/test";
import { assemble } from "../assembler/assembler.ts";
import { REG, registerNumber } from "../isa/registers.ts";
import { EXAMPLES, findExample } from "../utils/examples.ts";
import { load } from "./memory.ts";
import { createPipelineState, step as pipelineStep } from "./pipeline/pipeline.ts";
import type {
  BranchStage,
  PipelineSettings,
  PipelineState,
  PredictionKind,
} from "./pipeline/types.ts";
import { step as singleStep } from "./singleCycle.ts";
import { createState, type MachineState } from "./state.ts";

/** Steps before a run counts as stuck. */
const MAX_STEPS = 100_000;

const BRANCH_STAGES: BranchStage[] = ["ID", "EX", "MEM"];
const PREDICTIONS: PredictionKind[] = ["none", "not-taken", "taken", "1-bit", "2-bit"];
const ALL_SETTINGS: PipelineSettings[] = [true, false].flatMap((forwarding) =>
  BRANCH_STAGES.flatMap((branchStage) =>
    PREDICTIONS.map((prediction) => ({ forwarding, branchStage, prediction })),
  ),
);

function program(id: string) {
  const example = findExample(id);
  if (!example) throw new Error(`no example ${id}`);
  const result = assemble(example.source);
  expect(result.messages.filter((m) => m.severity === "error")).toEqual([]);
  return result;
}

/** Runs single-cycle to the end; `onStep` sees the state after every instruction. */
function runSingle(id: string, onStep?: (state: MachineState) => void): MachineState {
  const state = createState(program(id));
  for (let n = 0; n < MAX_STEPS && singleStep(state); n++) onStep?.(state);
  expect(state.error).toBeNull();
  expect(state.halted).toBe(true);
  return state;
}

function runPipeline(id: string, settings?: Partial<PipelineSettings>): PipelineState {
  const state = createPipelineState(program(id), {
    forwarding: true,
    branchStage: "ID",
    prediction: "not-taken",
    ...settings,
  });
  for (let n = 0; n < MAX_STEPS && pipelineStep(state); n++);
  expect(state.error).toBeNull();
  expect(state.halted).toBe(true);
  return state;
}

function reg(state: MachineState, name: string): number {
  const number = registerNumber(name);
  if (number === undefined) throw new Error(`no register ${name}`);
  return state.registers[number] | 0;
}

const word = (state: MachineState, address: number) => load(state.memory, address, 4) | 0;

/** CPI as the Statistics panel shows it (2 decimals). */
const cpi = (state: MachineState) => (state.cycles / state.instructions).toFixed(2);

describe("example headers", () => {
  it("array-sum: $t2 = 15, sum (0x2014) = 15", () => {
    const state = runSingle("array-sum");
    expect(reg(state, "$t2")).toBe(15);
    expect(word(state, 0x2014)).toBe(15);
  });

  it("function-call: $s1 = 7, $s0 = 100", () => {
    const state = runSingle("function-call");
    expect(reg(state, "$s1")).toBe(7);
    expect(reg(state, "$s0")).toBe(100);
  });

  it("recursion: $v0 = 13, deepest $sp = 0x3fb4, 407 instructions", () => {
    let lowestSp = Infinity;
    const state = runSingle("recursion", (s) => {
      lowestSp = Math.min(lowestSp, s.registers[REG.sp]);
    });
    expect(reg(state, "$v0")).toBe(13);
    expect(lowestSp).toBe(0x3fb4);
    expect(state.registers[REG.sp]).toBe(0x3ffc);
    expect(state.instructions).toBe(407);
  });

  it("forwarding: on 1 stall, CPI 1.56; off 8 stalls, CPI 2.33", () => {
    const on = runPipeline("forwarding", { forwarding: true });
    expect(on.stats.stalls).toBe(1);
    expect(cpi(on)).toBe("1.56");
    const off = runPipeline("forwarding", { forwarding: false });
    expect(off.stats.stalls).toBe(8);
    expect(cpi(off)).toBe("2.33");
    expect(reg(on, "$t2")).toBe(8);
    expect(reg(on, "$t4")).toBe(16);
    expect(reg(on, "$t7")).toBe(9);
  });

  it("branch-prediction: $t0 = 12; 15 branches; wrong predictions 11 / 6 / 8 / 6", () => {
    expect(reg(runSingle("branch-prediction"), "$t0")).toBe(12);
    const expected: [PredictionKind, number][] = [
      ["none", 11],
      ["not-taken", 11],
      ["taken", 6],
      ["1-bit", 8],
      ["2-bit", 6],
    ];
    for (const [prediction, mispredictions] of expected) {
      const state = runPipeline("branch-prediction", { prediction });
      expect(state.stats.branches, prediction).toBe(15);
      expect(state.stats.mispredictions, prediction).toBe(mispredictions);
    }
  });

  it("ll-sc: value (0x2000) = 42, $s1 = 1, $s2 = 0", () => {
    const state = runSingle("ll-sc");
    expect(word(state, 0x2000)).toBe(42);
    expect(reg(state, "$s1")).toBe(1);
    expect(reg(state, "$s2")).toBe(0);
  });
});

describe("pipeline = single-cycle", () => {
  it("there are examples", () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(6);
  });

  for (const example of EXAMPLES) {
    it(`${example.id}: same registers and memory in all 30 settings`, () => {
      const single = runSingle(example.id);
      for (const settings of ALL_SETTINGS) {
        const pipeline = runPipeline(example.id, settings);
        const label = JSON.stringify(settings);
        expect(pipeline.registers, label).toEqual(single.registers);
        expect(pipeline.memory, label).toEqual(single.memory);
        expect(pipeline.instructions, label).toBe(single.instructions);
      }
    });
  }
});
