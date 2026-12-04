// The single-cycle simulator: what each kind of instruction does (green sheet semantics, plus the
// choices in CLAUDE.md: overflow wraps, jal writes PC + 8, ll / sc, big-endian memory), how a
// program ends, and runtime errors. Register values are checked unsigned, as the simulator
// stores them.

import { describe, expect, it } from "vite-plus/test";
import { assemble } from "../assembler/assembler.ts";
import type { AssemblyResult } from "../assembler/types.ts";
import { registerNumber } from "../isa/registers.ts";
import { load } from "./memory.ts";
import { step } from "./singleCycle.ts";
import { createState, type MachineState } from "./state.ts";

const MAX_STEPS = 10_000;

function assembled(source: string): AssemblyResult {
  const result = assemble(source);
  expect(result.messages.filter((m) => m.severity === "error")).toEqual([]);
  return result;
}

/** Runs to the end (or to a runtime error). */
function run(program: string | AssemblyResult): MachineState {
  const state = createState(typeof program === "string" ? assembled(program) : program);
  for (let n = 0; n < MAX_STEPS && step(state); n++);
  return state;
}

/** Runs and expects a normal end. */
function finish(source: string): MachineState {
  const state = run(source);
  expect(state.error).toBeNull();
  expect(state.halted).toBe(true);
  return state;
}

function reg(state: MachineState, name: string): number {
  const number = registerNumber(name);
  if (number === undefined) throw new Error(`no register ${name}`);
  return state.registers[number];
}

const lines = (...source: string[]) => source.join("\n");

describe("ALU instructions", () => {
  it("add / addi overflow wraps around (no trap)", () => {
    const state = finish(
      lines("lui $t0, 0x7fff", "ori $t0, $t0, 0xffff", "addi $t1, $t0, 1", "add $t2, $t0, $t0"),
    );
    expect(reg(state, "$t1")).toBe(0x80000000);
    expect(reg(state, "$t2")).toBe(0xfffffffe);
  });

  it("sub / subu", () => {
    const state = finish(
      lines("addi $t0, $zero, 3", "addi $t1, $zero, 5", "sub $t2, $t0, $t1", "subu $t3, $t1, $t0"),
    );
    expect(reg(state, "$t2")).toBe(0xfffffffe); // -2
    expect(reg(state, "$t3")).toBe(2);
  });

  it("slt / slti are signed, sltu / sltiu unsigned (sltiu's immediate is sign-extended)", () => {
    const state = finish(
      lines(
        "addi  $t0, $zero, -1",
        "addi  $t1, $zero, 1",
        "slt   $t2, $t0, $t1", // -1 < 1
        "sltu  $t3, $t0, $t1", // 0xffffffff < 1: no
        "slti  $t4, $t0, 0", // -1 < 0
        "sltiu $t5, $t1, -1", // 1 < 0xffffffff
      ),
    );
    expect([reg(state, "$t2"), reg(state, "$t3"), reg(state, "$t4"), reg(state, "$t5")]).toEqual([
      1, 0, 1, 1,
    ]);
  });

  it("andi / ori zero-extend; and / or / nor", () => {
    const state = finish(
      lines(
        "addi $t0, $zero, -1",
        "andi $t1, $t0, 0xff00",
        "ori  $t2, $zero, 0x8000",
        "and  $t3, $t1, $t2",
        "or   $t4, $t1, $t2",
        "nor  $t5, $zero, $zero",
      ),
    );
    expect(reg(state, "$t1")).toBe(0x0000ff00);
    expect(reg(state, "$t2")).toBe(0x00008000);
    expect(reg(state, "$t3")).toBe(0x00008000);
    expect(reg(state, "$t4")).toBe(0x0000ff00);
    expect(reg(state, "$t5")).toBe(0xffffffff);
  });

  it("sll / srl (srl is logical); lui", () => {
    const state = finish(
      lines("addi $t0, $zero, -1", "sll $t1, $t0, 28", "srl $t2, $t0, 28", "lui $t3, 0x1234"),
    );
    expect(reg(state, "$t1")).toBe(0xf0000000);
    expect(reg(state, "$t2")).toBe(0x0000000f);
    expect(reg(state, "$t3")).toBe(0x12340000);
  });

  it("writes to $zero are ignored", () => {
    expect(reg(finish("addi $zero, $zero, 5"), "$zero")).toBe(0);
  });
});

describe("memory", () => {
  const data = lines(".data", "w: .word 0x80ff1234", "x: .word 0", ".text");

  it("big-endian; lbu / lhu zero-extend", () => {
    const state = finish(
      lines(
        data,
        "lw  $t0, 0($gp)",
        "lbu $t1, 0($gp)",
        "lbu $t2, 1($gp)",
        "lhu $t3, 0($gp)",
        "lhu $t4, 2($gp)",
      ),
    );
    expect(reg(state, "$t0")).toBe(0x80ff1234);
    expect(reg(state, "$t1")).toBe(0x80);
    expect(reg(state, "$t2")).toBe(0xff);
    expect(reg(state, "$t3")).toBe(0x80ff);
    expect(reg(state, "$t4")).toBe(0x1234);
  });

  it("sb / sh write only their bytes, most significant first", () => {
    const state = finish(
      lines(data, "lui $t0, 0xaabb", "ori $t0, $t0, 0xccdd", "sh $t0, 4($gp)", "sb $t0, 7($gp)"),
    );
    expect(load(state.memory, 0x2004, 4)).toBe(0xccdd00dd);
    expect(load(state.memory, 0x2000, 4)).toBe(0x80ff1234); // the word before is unchanged
  });

  it("$gp and $sp start at 0x2000 and 0x3ffc", () => {
    const state = finish("add $t0, $zero, $zero");
    expect(reg(state, "$gp")).toBe(0x2000);
    expect(reg(state, "$sp")).toBe(0x3ffc);
  });
});

describe("ll / sc", () => {
  const data = lines(".data", "v: .word 41", "u: .word 0", ".text");

  it("sc right after ll stores and writes 1", () => {
    const state = finish(
      lines(data, "ll $t0, 0($gp)", "addi $t0, $t0, 1", "sc $t0, 0($gp)", "lw $t1, 0($gp)"),
    );
    expect(reg(state, "$t0")).toBe(1);
    expect(reg(state, "$t1")).toBe(42);
  });

  it("a store to the linked word in between: sc stores nothing and writes 0", () => {
    const state = finish(
      lines(
        data,
        "ll   $t0, 0($gp)",
        "addi $t2, $zero, 7",
        "sb   $t2, 3($gp)", // touches the linked word
        "addi $t0, $zero, 99",
        "sc   $t0, 0($gp)",
        "lw   $t1, 0($gp)",
      ),
    );
    expect(reg(state, "$t0")).toBe(0);
    expect(reg(state, "$t1")).toBe(7);
  });

  it("a store to another word keeps the link", () => {
    const state = finish(lines(data, "ll $t0, 0($gp)", "sw $t0, 4($gp)", "sc $t0, 0($gp)"));
    expect(reg(state, "$t0")).toBe(1);
  });

  it("sc without ll, or a second sc, writes 0 (sc always clears the link)", () => {
    const state = finish(
      lines(data, "sc $t0, 0($gp)", "ll $t1, 0($gp)", "sc $t1, 0($gp)", "sc $t2, 0($gp)"),
    );
    expect([reg(state, "$t0"), reg(state, "$t1"), reg(state, "$t2")]).toEqual([0, 1, 0]);
  });
});

describe("control flow", () => {
  it("jal writes PC + 8 (past the nop); jr returns there", () => {
    const state = finish(
      lines(
        "main: jal  f", //             0 (nop at 4)
        "      addi $t1, $zero, 1", // 8
        "      j    end", //           12
        "f:    add  $t0, $ra, $zero", // 16
        "      jr   $ra", //           20
        "end:",
      ),
    );
    expect(reg(state, "$ra")).toBe(8);
    expect(reg(state, "$t0")).toBe(8);
    expect(reg(state, "$t1")).toBe(1);
    expect(state.instructions).toBe(5); // jal, add, jr, addi, j: the nop is never run
  });

  it("beq / bne loops; single-cycle: one cycle per instruction", () => {
    const state = finish(
      lines(
        "      addi $t0, $zero, 4",
        "loop: addi $t1, $t1, 2",
        "      addi $t0, $t0, -1",
        "      bne  $t0, $zero, loop",
        "      beq  $t0, $zero, skip",
        "      addi $t1, $zero, 100",
        "skip:",
      ),
    );
    expect(reg(state, "$t1")).toBe(8);
    expect(state.instructions).toBe(1 + 4 * 3 + 1);
    expect(state.cycles).toBe(state.instructions);
  });

  it("the run ends when the PC passes the last instruction; step then does nothing", () => {
    const state = finish("addi $t0, $zero, 1");
    expect(state.pc).toBe(4);
    expect(step(state)).toBeNull();
    expect(state.instructions).toBe(1);
  });

  it("an empty program has already finished", () => {
    expect(createState(assembled("# nothing")).halted).toBe(true);
  });
});

describe("runtime errors", () => {
  /** Runs `source`, expects it to stop with an error at `pc` whose message matches `pattern`. */
  function fails(source: string | AssemblyResult, pc: number, pattern: RegExp) {
    const state = run(source);
    expect(state.error?.message).toMatch(pattern);
    expect(state.error?.pc).toBe(pc);
    expect(state.halted).toBe(false);
    const instructions = state.instructions;
    expect(step(state)).toBeNull(); // stays stopped
    expect(state.instructions).toBe(instructions);
  }

  it("unaligned word access", () => {
    fails(lines("add $t0, $zero, $zero", "lw $t1, 2($gp)"), 4, /unaligned/i);
  });

  it("unaligned halfword access", () => {
    fails("sh $t1, 1($gp)", 0, /unaligned/i);
  });

  it("store into .text", () => {
    fails("sw $t0, 0($zero)", 0, /\.text/);
  });

  it("address outside memory", () => {
    fails("lw $t0, 0x4000($zero)", 0, /outside memory/);
  });

  it("invalid instruction", () => {
    const program = assembled(lines("add $t0, $zero, $zero", "add $t0, $zero, $zero"));
    program.text[1] = 0xffffffff;
    fails(program, 4, /invalid instruction/i);
  });

  it("the instruction that failed changes nothing", () => {
    const state = run(lines("addi $t1, $zero, 5", "lw $t1, 2($gp)"));
    expect(reg(state, "$t1")).toBe(5);
    expect(state.pc).toBe(4);
  });
});
