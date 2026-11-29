// Pass 2: statements -> machine words (.text) and bytes (.data), with range checks.
//
//   R:  opcode(6) rs(5) rt(5) rd(5) shamt(5) funct(6)
//   I:  opcode(6) rs(5) rt(5) immediate(16)
//   J:  opcode(6) address(26)
//
// - Branch offsets are in words, relative to PC + 4.
// - j / jal store the target's word address (26 bits); the top 4 bits come from PC + 4.
// - Data is stored big-endian (green sheet, Data Alignment).
// - Immediates are checked against their kind: sign-extended -32768..32767, zero-extended (andi,
//   ori, lui) 0..65535.

import { findByMnemonic } from "../isa/instructions.ts";
import { DATA_BASE, TEXT_BASE } from "../isa/memoryMap.ts";
import type {
  AssemblerMessage,
  DirectiveStatement,
  InstructionStatement,
  Operand,
  Statement,
  SymbolInfo,
} from "./types.ts";

export interface Pass2Result {
  /** Machine words, starting at TEXT_BASE. */
  text: Uint32Array;
  /** Data bytes, starting at DATA_BASE. */
  data: Uint8Array;
  /** Address of each text word -> its source line. */
  lineOf: Map<number, number>;
  messages: AssemblerMessage[];
}

/** Allowed value range of each data directive (signed or unsigned). */
const DATA_RANGE: Record<string, { size: number; min: number; max: number }> = {
  ".word": { size: 4, min: -0x8000_0000, max: 0xffff_ffff },
  ".half": { size: 2, min: -0x8000, max: 0xffff },
  ".byte": { size: 1, min: -0x80, max: 0xff },
};

export function pass2(
  statements: Statement[],
  addresses: (number | undefined)[],
  symbols: Map<string, SymbolInfo>,
): Pass2Result {
  const messages: AssemblerMessage[] = [];
  const lineOf = new Map<number, number>();

  const error = (line: number, text: string) => {
    messages.push({ line, severity: "error", text });
  };

  // Sizes of the two images: up to the end of the last instruction / data item
  let textEnd = TEXT_BASE;
  let dataEnd = DATA_BASE;
  statements.forEach((statement, i) => {
    const address = addresses[i];
    if (address === undefined) return;
    if (statement.kind === "instruction") textEnd = Math.max(textEnd, address + 4);
    else
      dataEnd = Math.max(
        dataEnd,
        address + DATA_RANGE[statement.name].size * statement.args.length,
      );
  });
  const text = new Uint32Array((textEnd - TEXT_BASE) / 4);
  const data = new Uint8Array(dataEnd - DATA_BASE);

  /** Checks that `value` is in min..max; reports and returns false if not. */
  const inRange = (value: number, min: number, max: number, what: string, line: number) => {
    if (value >= min && value <= max) return true;
    error(line, `${what} ${value} is out of range (${min} to ${max})`);
    return false;
  };

  /** The address of a label in .text; reports and returns undefined if there is none. */
  const codeLabel = (name: string, line: number) => {
    const symbol = symbols.get(name);
    if (!symbol) {
      error(line, `Undefined label '${name}'`);
      return undefined;
    }
    if (symbol.segment !== "text") {
      error(line, `'${name}' is a data label; branches and jumps need a label in .text`);
      return undefined;
    }
    return symbol.address;
  };

  const encodeInstruction = (statement: InstructionStatement, pc: number): number => {
    const def = findByMnemonic(statement.mnemonic);
    const ops = statement.operands;
    const line = statement.line;
    if (!def) return 0; // can't happen: the parser and expand.ts only leave real instructions

    const r = (rs: number, rt: number, rd: number, shamt: number) =>
      (def.opcode << 26) | (rs << 21) | (rt << 16) | (rd << 11) | (shamt << 6) | (def.funct ?? 0);
    const i = (rs: number, rt: number, imm: number) =>
      (def.opcode << 26) | (rs << 21) | (rt << 16) | (imm & 0xffff);

    /** Range of the immediate of this instruction. */
    const [min, max] = def.imm === "sign" ? [-0x8000, 0x7fff] : [0, 0xffff];

    switch (def.operands) {
      case "rd, rs, rt":
        return r(reg(ops[1]), reg(ops[2]), reg(ops[0]), 0);

      case "rd, rt, shamt": {
        const shamt = num(ops[2]);
        if (!inRange(shamt, 0, 31, "Shift amount", line)) return 0;
        return r(0, reg(ops[1]), reg(ops[0]), shamt);
      }

      case "rs":
        return r(reg(ops[0]), 0, 0, 0);

      case "rt, rs, imm": {
        const imm = num(ops[2]);
        if (!inRange(imm, min, max, "Immediate", line)) return 0;
        return i(reg(ops[1]), reg(ops[0]), imm);
      }

      case "rt, imm": {
        const imm = num(ops[1]);
        if (!inRange(imm, 0, 0xffff, "Immediate", line)) return 0;
        return i(0, reg(ops[0]), imm);
      }

      case "rs, rt, label": {
        const target = codeLabel(labelName(ops[2]), line);
        if (target === undefined) return 0;
        const offset = (target - (pc + 4)) / 4;
        if (!inRange(offset, -0x8000, 0x7fff, "Branch offset", line)) return 0;
        return i(reg(ops[0]), reg(ops[1]), offset);
      }

      case "rt, imm(rs)": {
        const memory = ops[1];
        if (memory.kind !== "memory") return 0;
        if (!inRange(memory.offset, -0x8000, 0x7fff, "Offset", line)) return 0;
        return i(memory.base, reg(ops[0]), memory.offset);
      }

      case "label": {
        const target = codeLabel(labelName(ops[0]), line);
        if (target === undefined) return 0;
        if (((target ^ (pc + 4)) & 0xf000_0000) !== 0) {
          error(line, `Jump target '${labelName(ops[0])}' is outside the current 256 MB region`);
          return 0;
        }
        return (def.opcode << 26) | ((target >>> 2) & 0x03ff_ffff);
      }
    }
  };

  const encodeData = (statement: DirectiveStatement, address: number) => {
    const { size, min, max } = DATA_RANGE[statement.name];
    statement.args.forEach((arg, k) => {
      let value: number;
      if (arg.kind === "label") {
        const symbol = symbols.get(arg.name);
        if (!symbol) {
          error(statement.line, `Undefined label '${arg.name}'`);
          return;
        }
        value = symbol.address;
      } else {
        value = num(arg);
        if (!inRange(value, min, max, `'${statement.name}' value`, statement.line)) return;
      }
      // Big-endian: most significant byte first
      const at = address - DATA_BASE + k * size;
      for (let b = 0; b < size; b++) {
        data[at + b] = (value >>> (8 * (size - 1 - b))) & 0xff;
      }
    });
  };

  statements.forEach((statement, index) => {
    const address = addresses[index];
    if (address === undefined) return; // .text / .data, or in the wrong segment (pass 1 reported)
    if (statement.kind === "instruction") {
      text[(address - TEXT_BASE) / 4] = encodeInstruction(statement, address) >>> 0;
      lineOf.set(address, statement.line);
    } else {
      encodeData(statement, address);
    }
  });

  return { text, data, lineOf, messages };
}

// The parser has checked each operand's kind, so these only narrow the type.

function reg(operand: Operand): number {
  return operand.kind === "register" ? operand.reg : 0;
}

function num(operand: Operand): number {
  return operand.kind === "number" ? operand.value : 0;
}

function labelName(operand: Operand): string {
  return operand.kind === "label" ? operand.name : "";
}
