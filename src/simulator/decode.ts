// Decode: machine word -> its fields, its instruction and its control signals. Used by both
// simulators (the ID stage) and by the UI (disassembly in the cycle chart and the schematics).
//
//   R:  opcode 31:26 | rs 25:21 | rt 20:16 | rd 15:11 | shamt 10:6 | funct 5:0
//   I:  opcode 31:26 | rs 25:21 | rt 20:16 | immediate 15:0
//   J:  opcode 31:26 | address 25:0
//
// All 32-bit values in the simulator are unsigned numbers (0 .. 2^32 - 1); `| 0` gives the
// signed view where it matters.

import { controlFor, type ControlSignals } from "../isa/control.ts";
import { findByCode, type InstructionDef } from "../isa/instructions.ts";
import { REGISTER_NAMES } from "../isa/registers.ts";

export interface Decoded {
  word: number;
  opcode: number;
  rs: number;
  rt: number;
  rd: number;
  shamt: number;
  funct: number;
  /** The raw 16-bit immediate. */
  imm: number;
  /** The immediate extended as the control unit says (sign or zero), as an unsigned 32-bit
   *  value. */
  extImm: number;
  /** The raw 26-bit jump address. */
  target: number;
  /** Undefined for an invalid instruction (a runtime error when it is executed). */
  def: InstructionDef | undefined;
  control: ControlSignals | undefined;
}

export function decode(word: number): Decoded {
  const opcode = word >>> 26;
  const funct = word & 0x3f;
  const imm = word & 0xffff;
  const def = findByCode(opcode, funct);
  const control = def ? controlFor(def.mnemonic) : undefined;
  const extImm = control?.extOp === "zero" ? imm : signExtend16(imm);

  return {
    word: word >>> 0,
    opcode,
    rs: (word >>> 21) & 0x1f,
    rt: (word >>> 16) & 0x1f,
    rd: (word >>> 11) & 0x1f,
    shamt: (word >>> 6) & 0x1f,
    funct,
    imm,
    extImm,
    target: word & 0x03ff_ffff,
    def,
    control,
  };
}

/** 16-bit value -> sign-extended unsigned 32-bit value (SignExtImm, green sheet note 2). */
export function signExtend16(value: number): number {
  return ((value << 16) >> 16) >>> 0;
}

/** Branch target: PC + 4 + SignExtImm * 4 (green sheet note 4). */
export function branchTarget(decoded: Decoded, pc: number): number {
  return (pc + 4 + ((decoded.imm << 16) >> 14)) >>> 0;
}

/** Jump target: the top 4 bits of PC + 4, then the 26-bit address * 4 (green sheet note 5). */
export function jumpTarget(decoded: Decoded, pc: number): number {
  return (((pc + 4) & 0xf000_0000) | (decoded.target << 2)) >>> 0;
}

/** Assembly text of a decoded word, e.g. "lw $t1, 8($sp)". `pc` is the word's address, so
 *  branch and jump targets can be shown as addresses. */
export function disassemble(decoded: Decoded, pc: number): string {
  const { def, rs, rt, rd } = decoded;
  if (!def) return `(invalid ${hex(decoded.word)})`;
  if (decoded.word === 0) return "nop"; // sll $zero, $zero, 0

  const r = (n: number) => REGISTER_NAMES[n];
  const m = def.mnemonic;
  const signedImm = (decoded.imm << 16) >> 16;

  switch (def.operands) {
    case "rd, rs, rt":
      return `${m} ${r(rd)}, ${r(rs)}, ${r(rt)}`;
    case "rd, rt, shamt":
      return `${m} ${r(rd)}, ${r(rt)}, ${decoded.shamt}`;
    case "rs":
      return `${m} ${r(rs)}`;
    case "rt, rs, imm":
      return `${m} ${r(rt)}, ${r(rs)}, ${def.imm === "zero" ? hex16(decoded.imm) : signedImm}`;
    case "rt, imm":
      return `${m} ${r(rt)}, ${hex16(decoded.imm)}`;
    case "rs, rt, label":
      return `${m} ${r(rs)}, ${r(rt)}, ${hex(branchTarget(decoded, pc))}`;
    case "rt, imm(rs)":
      return `${m} ${r(rt)}, ${signedImm}(${r(rs)})`;
    case "label":
      return `${m} ${hex(jumpTarget(decoded, pc))}`;
  }
}

function hex(value: number): string {
  return "0x" + value.toString(16).padStart(8, "0");
}

function hex16(value: number): string {
  return "0x" + value.toString(16).padStart(4, "0");
}
